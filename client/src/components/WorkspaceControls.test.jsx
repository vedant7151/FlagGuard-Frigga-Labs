// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "../App.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const change = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

function setup(enabled, write) {
  window.history.replaceState({}, "", "/overview");
  const flags = ["ACTIVE", "OFF", "WARNING"].map((state, i) => ({
    key: "key-" + i, name: "Flag " + i, state, criticality: i === 2 ? "critical" : "non-critical"
  }));
  vi.stubGlobal("fetch", async (url, options) => {
    if (options.method) return write(url, options);
    if (url.endsWith("/workspace")) {
      if (write.mock.calls.length) throw new Error("Offline");
      return Response.json({ name: "Demo", emergencyDegradeMode: enabled, summary: { byState: {}, byCriticality: {} } });
    }
    return Response.json(flags);
  });
  render(<App />);
}

test.each([true, false])("confirms emergency mode from %s with full impact and handles failed refresh", async (enabled) => {
  const write = vi.fn(async () => Response.json({}));
  setup(enabled, write);
  await screen.findByText("Demo");
  change("Search flags", "missing");
  screen.getByText(/1 potentially affected.*1 already/);
  const label = enabled ? "Disable emergency mode" : "Enable emergency mode";
  click(label);
  click("Cancel");
  expect(write).not.toHaveBeenCalled();
  click(label);
  change("Actor", "dev");
  change("Reason", "Drill");
  click("Confirm change");
  expect((await screen.findByRole("alert")).textContent).toMatch(/saved/i);
  expect(write.mock.calls[0][0].endsWith("/workspace/emergency")).toBe(true);
  expect(JSON.parse(write.mock.calls[0][1].body)).toEqual({ actor: "dev", reason: "Drill", enabled: !enabled });
});

test("does not replay conflicting emergency writes", async () => {
  const write = vi.fn(async () => Response.json({ error: { message: "Busy" } }, { status: 409 }));
  setup(false, write);
  await screen.findByText("Demo");
  click("Enable emergency mode");
  change("Actor", "dev");
  change("Reason", "Drill");
  click("Confirm change");
  await screen.findByText(/Busy/);
  expect(write).toHaveBeenCalledTimes(1);
});
