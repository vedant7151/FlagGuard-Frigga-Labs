// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App.jsx";

const flags = [
  { name: "Checkout", key: "cart-flow", state: "ACTIVE", criticality: "critical", rolloutPercent: 100, stale: true },
  { name: "Offers", key: "sale", state: "CANARY", criticality: "non-critical", rolloutPercent: 40, canaryStage: 5, stale: false },
  { name: "Legacy", key: "old", state: "ARCHIVED", criticality: "critical", rolloutPercent: 0, stale: false }
];
const workspace = {
  name: "Test shop", emergencyDegradeMode: true, emergencyReason: "Outage",
  summary: {
    total: 3, archived: 1, byCriticality: { critical: 2, "non-critical": 1 },
    byState: { ACTIVE: 1, CANARY: 1, ARCHIVED: 1, WARNING: 0, TRIPPED: 0 }
  }
};
const fetchData = vi.fn();
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  window.history.replaceState({}, "", "/overview");
  vi.stubGlobal("fetch", fetchData.mockReset().mockImplementation(async (url) => {
    if (url.endsWith("/workspace")) return Response.json(workspace);
    if (url.endsWith("/flags?view=overview")) return Response.json(flags);
    throw new Error("Unexpected request");
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

test("shows signed deltas, measured zero and missing measurements", async () => {
  fetchData.mockImplementation(async (url) => Response.json(url.endsWith("/workspace") ? workspace :
    flags.map((item, index) => ({ ...item, errorDeltaPercent: [1.5, 0, null][index] }))));
  render(<App />);
  await screen.findByText("Error delta +1.5 pp");
  screen.getByText("Error delta 0 pp");
  screen.getByText("Error delta unavailable");
});

test("shows workspace status and distinguishes configured rollout from canary stage", async () => {
  render(<App />);
  await screen.findByText("Test shop");
  screen.getByText("Emergency mode on");
  screen.getByText("Outage");
  screen.getByText("0%");
  screen.getByText("40%");
  screen.getByText("Canary stage 5%");
  screen.getByText("Stale");
  expect(screen.getByText("Archived").nextElementSibling.textContent).toBe("1");
  for (const [name, path] of [["Control overview", "/overview"], ["Preview as User", "/simulator"], ["Audit timeline", "/audit"]]) {
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(path);
  }
});

test("combines local filters and clears them without changing totals", async () => {
  render(<App />);
  await screen.findByText("Checkout");
  change("Search flags", "CART");
  screen.getByText("Checkout");
  expect(screen.queryByText("Offers")).toBeNull();
  change("Search flags", "check");
  change("State", "ACTIVE");
  change("Criticality", "critical");
  fireEvent.click(screen.getByLabelText("Stale only"));
  screen.getByText("Checkout");
  change("State", "CANARY");
  screen.getByText("No matching flags");
  expect(screen.getByText("Total flags").nextElementSibling.textContent).toBe("3");
  click("Clear filters");
  screen.getByText("Offers");
  screen.getByText("Legacy");
  expect(fetchData).toHaveBeenCalledTimes(2);
});

test("retries a failed read and refreshes both sources", async () => {
  fetchData.mockRejectedValueOnce(new Error("Offline"));
  render(<App />);
  await screen.findByRole("alert");
  click("Retry");
  await screen.findByText("Offers");
  fetchData.mockImplementation(async (url) => Response.json(url.endsWith("/workspace")
    ? { ...workspace, emergencyDegradeMode: false, summary: { ...workspace.summary, total: 0 } }
    : []));
  click("Refresh");
  await screen.findByText("Emergency mode off");
  screen.getByText("No flags yet");
  expect(screen.queryByText("Outage")).toBeNull();
  expect(fetchData).toHaveBeenCalledTimes(6);
});

test("cancels both pending reads when leaving the overview", () => {
  fetchData.mockImplementation(() => new Promise(() => {}));
  const { unmount } = render(<App />);
  screen.getByRole("status");
  unmount();
  expect(fetchData).toHaveBeenCalledTimes(2);
  for (const [, options] of fetchData.mock.calls) expect(options.signal.aborted).toBe(true);
});
