// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App.jsx";

const flag = {
  key: "cart-flow", name: "Checkout", state: "ACTIVE",
  guardrails: { consecutiveBreachesToTrip: 3 }, runtime: { consecutiveBreaches: 0 }
};
const other = { ...flag, key: "offers", name: "Offers", state: "OFF" };
const batch = {
  state: "WARNING", verdict: "FEATURE_REGRESSION",
  window: {
    control: { errorPercent: 0, p95LatencyMs: 90 },
    treatment: { errorPercent: 8, p95LatencyMs: 210 },
    consecutiveBreachesAfter: 1
  }
};
const post = vi.fn();
const detail = vi.fn();
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const run = () => screen.getByRole("button", { name: "Run simulation" });

beforeEach(() => {
  window.history.replaceState({}, "", "/traffic");
  post.mockReset().mockImplementation(async () => Response.json({ results: [batch], state: batch.state }));
  detail.mockReset().mockImplementation(async () => Response.json(flag));
  vi.stubGlobal("fetch", async (url, options) => {
    if (options?.method === "POST") return post(url, options);
    if (url.endsWith("/flags")) return Response.json([flag, other]);
    if (url.endsWith("/flags/offers")) return Response.json(other);
    if (url.endsWith("/flags/cart-flow")) return detail(options);
    throw new Error("Unexpected URL");
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

test("navigation and switching flags never submit, and late reads cannot enable a blocked flag", async () => {
  let resolve;
  detail.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  window.history.replaceState({}, "", "/simulator");
  render(<App />);
  fireEvent.click(screen.getByRole("link", { name: "Live traffic" }));
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
  change("Feature flag", "offers");
  await screen.findByText("OFF");
  expect(detail.mock.calls[0][0].signal.aborted).toBe(true);
  await act(async () => { resolve(Response.json(flag)); });
  expect(run().disabled).toBe(true);
  expect(screen.getByRole("link", { name: "Flag details" }).getAttribute("href")).toBe("/flags/offers");
  expect(post).not.toHaveBeenCalled();
});

test.each(["DRAFT", "TRIPPED", "ARCHIVED"])("fresh %s detail overrides the active list entry", async (state) => {
  detail.mockResolvedValueOnce(Response.json({ ...flag, state }));
  render(<App />);
  await screen.findByText(state);
  expect(run().disabled).toBe(true);
});

test.each(["normal", "bad_deploy", "shared_outage", "low_sample"])("sends only the selected %s scenario and batches", async (scenario) => {
  render(<App />);
  await screen.findByText("ACTIVE");
  const batches = screen.getByLabelText("Batches");
  expect(batches.value).toBe("1");
  expect(Array.from(batches.options, (option) => option.value)).toEqual(["1", "2", "3", "4", "5"]);
  change("Scenario", scenario);
  fireEvent.click(run());
  await screen.findByText("FEATURE_REGRESSION");
  const [url, options] = post.mock.calls[0];
  expect(url.endsWith("/simulator/cart-flow/run")).toBe(true);
  expect(JSON.parse(options.body)).toEqual({ scenario, batches: 1 });
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
  for (const text of ["0%", "8%", "90 ms", "210 ms", "1 / 3"]) screen.getByText(text);
  change("Feature flag", "offers");
  await screen.findByText("OFF");
  expect(screen.queryByText("FEATURE_REGRESSION")).toBeNull();
});

test("locks controls during a run and shows an early trip in server order", async () => {
  let resolve;
  post.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  detail.mockResolvedValueOnce(Response.json({ ...flag, state: "WARNING" }))
    .mockResolvedValueOnce(Response.json({ ...flag, state: "TRIPPED" }));
  render(<App />);
  await screen.findByText("WARNING");
  change("Batches", "5");
  const button = run();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(post).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Feature flag").disabled).toBe(true);
  await act(async () => { resolve(Response.json({
    results: [batch, { ...batch, state: "TRIPPED" }], state: "TRIPPED"
  })); });
  await screen.findByText(/Stopped early/);
  const rows = screen.getAllByRole("row");
  expect(rows[1].textContent).toContain("WARNING");
  expect(rows[2].textContent).toContain("TRIPPED");
  expect(run().disabled).toBe(true);
});

test("keeps partial results after a failed refresh and retries only the read", async () => {
  detail.mockResolvedValueOnce(Response.json({ ...flag, state: "CANARY" }))
    .mockRejectedValueOnce(new Error("Offline"));
  post.mockResolvedValueOnce(Response.json({
    error: { code: "SIMULATION_CONFLICT", message: "Earlier batches were saved." },
    results: [batch], state: "WARNING"
  }, { status: 409 }));
  render(<App />);
  await screen.findByText("CANARY");
  change("Batches", "3");
  fireEvent.click(run());
  await screen.findByText(/Earlier batches were saved/);
  const retry = await screen.findByRole("button", { name: "Refresh flag" });
  expect(run().disabled).toBe(true);
  fireEvent.click(retry);
  await screen.findByText("ACTIVE");
  screen.getByText("FEATURE_REGRESSION");
  expect(post).toHaveBeenCalledTimes(1);
});

test("a lost response requires a fresh read without replaying the run", async () => {
  post.mockRejectedValueOnce(new Error("Disconnected"));
  detail.mockResolvedValueOnce(Response.json(flag)).mockRejectedValueOnce(new Error("Offline"));
  render(<App />);
  await screen.findByText("ACTIVE");
  fireEvent.click(run());
  await screen.findByText(/may have been saved/);
  await screen.findByRole("button", { name: "Refresh flag" });
  expect(run().disabled).toBe(true);
  expect(post).toHaveBeenCalledTimes(1);
  expect(detail).toHaveBeenCalledTimes(2);
});
