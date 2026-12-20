// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App.jsx";

const flag = {
  key: "cart-flow", name: "Checkout", criticality: "critical", state: "ACTIVE",
  rolloutPercent: 0, fallbackValue: "classic", runtime: { consecutiveBreaches: 0 },
  guardrails: {
    maxErrorDeltaPercent: 4, maxTreatmentErrorPercent: 8, maxLatencyRatio: 2,
    latencyOffsetMs: 250, sharedOutageErrorPercent: 10, minSamplesPerVariant: 12,
    consecutiveBreachesToTrip: 3
  },
  overrides: { allowUserIds: ["private-user"] }, recentWindows: []
};
const trip = {
  trippedAt: "2026-01-02T12:00:00Z", triggerReason: "Error spike", acknowledged: false,
  controlErrorPercent: 0, treatmentErrorPercent: 18, controlP95Ms: 50, treatmentP95Ms: 580,
  precedingChange: { actor: "dev", summary: "Changed rollout", changedAt: "2026-01-02T11:00:00Z" }
};
const fetchData = vi.fn();

beforeEach(() => {
  window.history.replaceState({}, "", "/flags/cart-flow");
  vi.stubGlobal("fetch", fetchData.mockReset());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

test("opens a flag from overview, preserves zeroes and returns to the list", async () => {
  window.history.replaceState({}, "", "/overview");
  fetchData.mockImplementation(async (url) => {
    if (url.endsWith("/workspace")) return Response.json({
      name: "Demo", summary: { byState: { ACTIVE: 1 }, byCriticality: {}, total: 1 }
    });
    if (url.endsWith("/flags?view=overview")) return Response.json([flag]);
    if (url.endsWith("/flags/cart-flow")) return Response.json(flag);
    throw new Error("Unexpected URL");
  });
  render(<App />);
  fireEvent.click(await screen.findByRole("link", { name: "Checkout" }));
  await screen.findByRole("heading", { name: "Checkout", level: 1 });
  expect(window.location.pathname).toBe("/flags/cart-flow");
  for (const text of ["ACTIVE", "0%", "classic", "0", "4 pp", "250 ms", "2×", "No recent measurements"]) {
    screen.getByText(text);
  }
  expect(screen.queryByText("Last trip")).toBeNull();
  expect(screen.queryByText("private-user")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: "Back to overview" }));
  await screen.findByRole("link", { name: "Checkout" });
  expect(fetchData.mock.calls.every(([, options]) => !options.method || options.method === "GET")).toBe(true);
});

test("shows the recorded trip and recent measurements in server order", async () => {
  fetchData.mockResolvedValueOnce(Response.json({
    ...flag, state: "TRIPPED", lastTripSnapshot: trip,
    runtime: { consecutiveBreaches: 3, lastVerdict: "FEATURE_REGRESSION" },
    recentWindows: [
      { windowEnd: trip.trippedAt, verdict: "FEATURE_REGRESSION",
        control: { errorPercent: 0, p95LatencyMs: 39 }, treatment: { errorPercent: 17, p95LatencyMs: 510 } },
      { windowEnd: "2026-01-02T11:55:00Z", verdict: "INSUFFICIENT_DATA" }
    ]
  }));
  render(<App />);
  await screen.findByText("TRIPPED");
  for (const text of ["Error spike", "Changed rollout", "Not acknowledged", "580 ms", "18%"]) {
    screen.getByText(text);
  }
  const rows = within(screen.getByRole("table", { name: "Recent measurements" })).getAllByRole("row");
  for (const text of ["FEATURE_REGRESSION", "0%", "39 ms", "17%", "510 ms"]) {
    within(rows[1]).getByText(text);
  }
  within(rows[2]).getByText("INSUFFICIENT_DATA");
  expect(within(rows[2]).getAllByText("Unavailable")).toHaveLength(4);
});

test.each(["CANARY", "ACTIVE"])("retains acknowledged trip history in %s", async (state) => {
  fetchData.mockResolvedValueOnce(Response.json({
    ...flag, state, canaryStage: state === "CANARY" ? 5 : null,
    lastTripSnapshot: { ...trip, acknowledged: true, acknowledgedBy: "ops", precedingChange: null }
  }));
  render(<App />);
  await screen.findByText("Acknowledged by ops");
  screen.getByText("Error spike");
  if (state === "CANARY") screen.getByText("5%");
  expect(screen.queryByText("Changed rollout")).toBeNull();
});

test("retries a failed direct request", async () => {
  fetchData.mockResolvedValueOnce(Response.json({ error: { message: "Flag not found." } }, { status: 404 }))
    .mockResolvedValueOnce(Response.json(flag));
  render(<App />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("classic");
});

test("rejects malformed keys before fetching", async () => {
  window.history.replaceState({}, "", "/flags/bad_key");
  render(<App />);
  await screen.findByRole("alert");
  expect(fetchData).not.toHaveBeenCalled();
});

test("aborts the previous read and ignores a late response after navigating", async () => {
  let resolve;
  fetchData.mockImplementationOnce(() => new Promise((done) => { resolve = done; }))
    .mockResolvedValueOnce(Response.json({ ...flag, key: "offers", name: "Offers" }));
  render(<App />);
  screen.getByRole("status");
  act(() => {
    window.history.pushState({}, "", "/flags/offers");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await screen.findByText("Offers");
  expect(fetchData.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => { resolve(Response.json(flag)); });
  expect(screen.queryByText("Checkout")).toBeNull();
  screen.getByText("Offers");
});
