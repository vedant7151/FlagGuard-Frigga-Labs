// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App.jsx";

const fetchPage = vi.fn();
const event = {
  flagKey: "cart-demo", source: "manual", actor: "dev", action: "ROLLOUT_CHANGED",
  createdAt: "2026-01-02T10:00:00.000Z", summary: "Raised rollout", isConfigChange: true,
  before: { rolloutPercent: 10 }, after: { rolloutPercent: 20 }, metadata: { windowId: "w1" }
};
const workspace = {
  flagKey: null, source: "manual", actor: "admin", action: "DEMO_RESET",
  createdAt: "2026-01-01T10:00:00.000Z", summary: "Reset demo"
};
const page = (events, nextBefore = null) => Response.json({ events, nextBefore });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastUrl = () => new URL(fetchPage.mock.lastCall[0], window.location.href);

test("shows server correlations across pages without inferring causes", async () => {
  const correlation = { changeRef: "abc123", summary: "Raised rollout", tripCount: 1 };
  fetchPage.mockResolvedValueOnce(page([{ ...event, action: "AUTO_TRIPPED", isConfigChange: false, correlation }], "next"))
    .mockResolvedValueOnce(page([{ ...event, correlation }]));
  render(<App />);
  await screen.findByText(/Preceding change/);
  click("Load older events");
  await screen.findByText(/Linked to 1 automatic trip/);
  expect(screen.getAllByText(/abc123/)).toHaveLength(2);
});

beforeEach(() => {
  window.history.replaceState({}, "", "/audit");
  vi.stubGlobal("fetch", fetchPage.mockReset());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

test("shows workspace and flag records, expands snapshots and navigates back to preview", async () => {
  fetchPage.mockResolvedValueOnce(page([event, workspace])).mockResolvedValueOnce(Response.json([]));
  render(<App />);
  await screen.findByText("Reset demo");
  expect(lastUrl().pathname.endsWith("/audit")).toBe(true);
  expect(lastUrl().search).toBe("");
  screen.getByText("Workspace");
  screen.getByText("Configuration change");
  expect(screen.getAllByRole("article")).toHaveLength(2);
  const toggle = screen.getByText("View details");
  fireEvent.click(toggle);
  expect(toggle.closest("details").open).toBe(true);
  screen.getByText(/"rolloutPercent": 10/);
  screen.getByText(/"rolloutPercent": 20/);
  screen.getByText(/"windowId": "w1"/);
  fireEvent.click(screen.getByRole("link", { name: "Preview as User" }));
  await screen.findByRole("heading", { name: "Preview as User" });
  expect(screen.getByRole("link", { name: "Audit timeline" }).getAttribute("href")).toBe("/audit");
});

test("applies exact filters, pages with the applied values and clears the cursor", async () => {
  fetchPage.mockResolvedValueOnce(page([workspace], "old"))
    .mockResolvedValueOnce(page([event], "next_token"))
    .mockResolvedValueOnce(page([{ ...event, summary: "Earlier change" }]))
    .mockResolvedValueOnce(page([]));
  render(<App />);
  await screen.findByText("Reset demo");
  change("Flag key", "cart-demo");
  change("Action", event.action);
  change("Source", "manual");
  click("Apply filters");
  await screen.findByText("Raised rollout");
  const filters = { flagKey: "cart-demo", action: event.action, source: "manual" };
  expect(Object.fromEntries(lastUrl().searchParams)).toEqual(filters);
  change("Flag key", "unsaved");
  click("Load older events");
  await screen.findByText("Earlier change");
  expect(Object.fromEntries(lastUrl().searchParams)).toEqual({ ...filters, before: "next_token" });
  expect(screen.getAllByRole("article")[0].textContent).toContain("Raised rollout");
  expect(screen.queryByText("Load older events")).toBeNull();
  click("Clear");
  await screen.findByText("No events found");
  expect(lastUrl().search).toBe("");
  expect(screen.getByLabelText("Flag key").value).toBe("");
  expect(screen.queryByRole("article")).toBeNull();
});

test("ignores a late response after a filter change", async () => {
  let resolve;
  fetchPage.mockImplementationOnce(() => new Promise((done) => { resolve = done; }))
    .mockResolvedValueOnce(page([event]));
  render(<App />);
  change("Source", "manual");
  click("Apply filters");
  await screen.findByText("Raised rollout");
  expect(fetchPage.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => { resolve(page([workspace])); });
  expect(screen.queryByText("Reset demo")).toBeNull();
  screen.getByText("Raised rollout");
});

test("retries initial and older pages without losing or duplicating records", async () => {
  fetchPage.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(page([event], "older"))
    .mockResolvedValueOnce(Response.json({ error: { message: "Busy" } }, { status: 409 }))
    .mockResolvedValueOnce(page([workspace]));
  render(<App />);
  await screen.findByRole("alert");
  click("Retry");
  await screen.findByText("Raised rollout");
  click("Load older events");
  await screen.findByRole("alert");
  screen.getByText("Raised rollout");
  click("Retry");
  await screen.findByText("Reset demo");
  expect(lastUrl().searchParams.get("before")).toBe("older");
  expect(screen.getAllByRole("article")).toHaveLength(2);
});
