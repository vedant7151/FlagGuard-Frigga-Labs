// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App.jsx";

const base = {
  key: "cart-flow", name: "Cart", criticality: "critical", rolloutPercent: 40, savedRolloutPercent: 40
};
const audit = { actor: "ops", reason: "Release check" };
const read = vi.fn();
const write = vi.fn();
const workspace = vi.fn();
const button = (name) => screen.getByRole("button", { name });
const click = (name) => fireEvent.click(button(name));
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const state = (name, canaryStage = null, healthy = 0) => ({
  ...base, state: name, canaryStage, runtime: { canaryHealthyWindows: healthy }
});

function confirm() {
  change("Actor", " ops ");
  change("Reason", " Release check ");
  click("Confirm transition");
}

beforeEach(() => {
  window.history.replaceState({}, "", "/flags/cart-flow");
  read.mockReset();
  write.mockReset().mockImplementation(async () => Response.json({}));
  workspace.mockReset().mockImplementation(async () => Response.json({
    name: "Shop", summary: { total: 1, byState: { ACTIVE: 1, TRIPPED: 0 }, byCriticality: {} }
  }));
  vi.stubGlobal("fetch", async (url, options) => {
    if (options.method) return write(url, options.method, JSON.parse(options.body));
    if (url.endsWith("/workspace")) return workspace();
    return Response.json(await read());
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

test("paused recovery offers a restart instead of direct enable", async () => {
  read.mockResolvedValue({ ...state("OFF"), runtime: { recoveryPaused: true } });
  render(<App />);
  await screen.findByText("OFF");
  expect(screen.queryByRole("button", { name: "Enable" })).toBeNull();
  expect(button("Start canary at 5%").disabled).toBe(false);
});

test.each(["DRAFT", "OFF"])("enables %s only after explicit confirmation with valid attribution", async (from) => {
  read.mockResolvedValueOnce(state(from)).mockResolvedValueOnce(state("ACTIVE"));
  render(<App />);
  await screen.findByText(from);
  click("Enable");
  change("Actor", " ");
  change("Reason", " ");
  click("Confirm transition");
  expect(write).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(document.activeElement).toBe(button("Enable"));
  click("Enable");
  confirm();
  await screen.findByText("ACTIVE");
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/flags\/cart-flow\/transition$/), "POST",
    { ...audit, targetState: "ACTIVE" });
});

test.each(["ACTIVE", "WARNING", "CANARY"])("manual kill from %s submits TRIPPED once", async (from) => {
  let finish;
  write.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  read.mockResolvedValueOnce(state(from, from === "CANARY" ? 5 : null)).mockResolvedValueOnce(state("TRIPPED"));
  render(<App />);
  await screen.findByText(from);
  click("Manual kill");
  click("Cancel");
  expect(write).not.toHaveBeenCalled();
  click("Manual kill");
  confirm();
  expect(button("Confirm transition").disabled).toBe(true);
  click("Confirm transition");
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0][2]).toEqual({ ...audit, targetState: "TRIPPED" });
  await act(async () => { finish(Response.json(state("TRIPPED"))); });
  await screen.findByText("TRIPPED");
  expect(screen.queryByRole("button", { name: "Enable" })).toBeNull();
});

test("requires acknowledgement and new healthy evidence at each canary stage", async () => {
  read.mockResolvedValueOnce(state("TRIPPED"))
    .mockResolvedValueOnce(state("CANARY", 5)).mockResolvedValueOnce(state("CANARY", 5, 1))
    .mockResolvedValueOnce(state("CANARY", 25)).mockResolvedValueOnce(state("CANARY", 25, 1))
    .mockResolvedValueOnce(state("ACTIVE"));
  render(<App />);
  await screen.findByText("TRIPPED");
  click("Start canary at 5%");
  confirm();
  expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  click("Confirm transition");
  for (const name of ["Advance to 25%", "Promote to active"]) {
    expect((await screen.findByRole("button", { name })).disabled).toBe(true);
    click("Refresh evidence");
    expect((await screen.findByRole("button", { name })).disabled).toBe(false);
    click(name);
    confirm();
  }
  await screen.findByText("ACTIVE");
  expect(write.mock.calls.map((call) => call[2])).toEqual([
    { ...audit, targetState: "CANARY", canaryStage: 5, acknowledgeTrip: true },
    { ...audit, targetState: "CANARY", canaryStage: 25 },
    { ...audit, targetState: "ACTIVE" }
  ]);
});

test("archived flags have no write controls", async () => {
  read.mockResolvedValueOnce(state("ARCHIVED"));
  render(<App />);
  await screen.findByText("ARCHIVED");
  expect(screen.getAllByRole("button").map((item) => item.textContent)).toEqual(["Copy command"]);
});

test.each(["conflict", "lost response"])("handles a %s with a read instead of repeating the transition", async (failure) => {
  read.mockResolvedValueOnce(state("ACTIVE")).mockResolvedValueOnce(state("TRIPPED"));
  if (failure === "conflict") {
    write.mockResolvedValueOnce(Response.json({ error: { message: "Already changed" } }, { status: 409 }));
  } else {
    write.mockRejectedValueOnce(new Error("Offline"));
  }
  render(<App />);
  await screen.findByText("ACTIVE");
  click("Manual kill");
  confirm();
  expect((await screen.findByRole("alert")).textContent).toContain(failure === "conflict" ? "Already changed" : "Offline");
  click("Refresh state");
  await screen.findByText("TRIPPED");
  expect(write).toHaveBeenCalledTimes(1);
});

test("overview keeps filters and retries only the read after a saved kill", async () => {
  window.history.replaceState({}, "", "/overview");
  read.mockResolvedValueOnce([state("ACTIVE")]).mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValueOnce([state("TRIPPED")]);
  render(<App />);
  await screen.findByText("Cart");
  change("Search flags", "cart");
  click("Manual kill for cart-flow");
  confirm();
  expect((await screen.findByRole("alert")).textContent).toMatch(/saved/i);
  click("Retry");
  await screen.findByText("Cart");
  expect(screen.getByLabelText("Search flags").value).toBe("cart");
  expect(screen.queryByRole("button", { name: /Manual kill/ })).toBeNull();
  expect(workspace).toHaveBeenCalledTimes(3);
  expect(write).toHaveBeenCalledTimes(1);
});
