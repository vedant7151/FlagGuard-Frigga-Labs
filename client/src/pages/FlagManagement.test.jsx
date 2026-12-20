// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import App from "../App.jsx";

const flag = {
  key: "cart-flow", name: "Cart", controlValue: "old", treatmentValue: "new",
  fallbackValue: "safe", criticality: "non-critical", state: "DRAFT", rolloutPercent: 0
};
const write = vi.fn();
const read = vi.fn();
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const field = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const dialog = () => within(screen.getByRole("dialog"));

beforeEach(() => {
  window.history.replaceState({}, "", "/flags/cart-flow");
  read.mockReset().mockImplementation(async () => Response.json(flag));
  write.mockReset().mockImplementation(async () => Response.json(flag));
  vi.stubGlobal("fetch", async (url, options) => {
    if (options.method) return write(url, options.method, JSON.parse(options.body));
    if (url.endsWith("/workspace")) return Response.json({
      name: "Demo", summary: { byState: {}, byCriticality: {}, total: 0 }
    });
    if (url.endsWith("/flags?view=overview")) return Response.json([]);
    return read(url);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

async function openCreate() {
  window.history.replaceState({}, "", "/overview");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Create flag" }));
  field("Name", " Cart ");
  field("Control value", "old");
  field("Treatment value", "new");
  field("Fallback value", "safe");
}

test("validates the key and required values, then opens the server-created draft", async () => {
  await openCreate();
  field("Flag key", "Bad_key");
  click("Create draft");
  expect(write).not.toHaveBeenCalled();
  field("Flag key", flag.key);
  field("Name", "   ");
  click("Create draft");
  expect(write).not.toHaveBeenCalled();
  field("Name", " Cart ");
  click("Create draft");
  await screen.findByText("DRAFT");
  expect(window.location.pathname).toBe("/flags/cart-flow");
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/flags$/), "POST", {
    key: flag.key, name: flag.name, controlValue: "old", treatmentValue: "new",
    fallbackValue: "safe", criticality: "non-critical", actor: "local"
  });
});

test("retains inputs on duplicate key and restores focus on Escape", async () => {
  write.mockResolvedValueOnce(Response.json({ error: { message: "Duplicate flag key." } }, { status: 409 }));
  await openCreate();
  field("Flag key", flag.key);
  click("Create draft");
  await screen.findByText("Duplicate flag key.");
  expect(screen.getByLabelText("Treatment value").value).toBe("new");
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Create flag" }));
  expect(write).toHaveBeenCalledTimes(1);
});

test("warns about canary progress, prevents empty edits and sends only changed fields once", async () => {
  const original = { ...flag, owner: "dev", state: "CANARY", canaryStage: 5 };
  read.mockResolvedValueOnce(Response.json(original))
    .mockResolvedValueOnce(Response.json({ ...original, name: "Updated" }));
  let finish;
  write.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  render(<App />);
  await screen.findByText("CANARY");
  click("Edit flag");
  dialog().getByText(/resets.*healthy/i);
  expect(dialog().queryByLabelText("Flag key")).toBeNull();
  expect(dialog().getByRole("button", { name: "Save changes" }).disabled).toBe(true);
  field("Name", "Updated");
  field("Owner", "");
  click("Save changes");
  expect(write).not.toHaveBeenCalled();
  field("Owner", "dev");
  field("Actor", "ops");
  field("Reason", "Rename");
  const save = dialog().getByRole("button", { name: "Save changes" });
  fireEvent.click(save);
  fireEvent.click(save);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/flags\/cart-flow$/), "PATCH", {
    name: "Updated", actor: "ops", reason: "Rename"
  });
  await act(async () => { finish(Response.json({ ...original, name: "Updated" })); });
  await screen.findByRole("heading", { name: "Updated" });
});

test.each(["DRAFT", "ACTIVE", "TRIPPED", "OFF"])("requires confirmation to archive %s and preserves history", async (state) => {
  read.mockResolvedValueOnce(Response.json({ ...flag, state }))
    .mockResolvedValueOnce(Response.json({ ...flag, state: "ARCHIVED" }));
  render(<App />);
  await screen.findByText(state);
  click("Archive flag");
  dialog().getByText(/cart-flow/);
  click("Cancel");
  expect(write).not.toHaveBeenCalled();
  click("Archive flag");
  field("Reason", "Retired");
  click("Confirm archive");
  await screen.findByText("ARCHIVED");
  expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/flags\/cart-flow$/), "DELETE", {
    actor: "local", reason: "Retired"
  });
  expect(screen.queryByRole("button", { name: "Edit flag" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Archive flag" })).toBeNull();
});

test.each(["WARNING", "CANARY", "ARCHIVED"])("blocks archive for %s", async (state) => {
  read.mockResolvedValueOnce(Response.json({ ...flag, state }));
  render(<App />);
  await screen.findByText(state);
  expect(screen.queryByRole("button", { name: "Archive flag" })).toBeNull();
});

test("retry after a saved edit and failed refresh only rereads the detail", async () => {
  read.mockResolvedValueOnce(Response.json(flag)).mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValueOnce(Response.json({ ...flag, owner: "ops" }));
  render(<App />);
  await screen.findByText("DRAFT");
  click("Edit flag");
  field("Owner", "ops");
  click("Save changes");
  expect((await screen.findByRole("alert")).textContent).toMatch(/saved/i);
  click("Retry");
  await screen.findByText("ops");
  expect(write).toHaveBeenCalledTimes(1);
});
