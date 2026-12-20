// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "../App.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
test.each([403, 409, 503, 200])("confirmed reset handles %i even after an interrupted load", async (status) => {
  window.history.replaceState({}, "", "/traffic");
  const reset = vi.fn(async () => Response.json(status === 200 ? {} : { error: { message: "Reset blocked" } }, { status }));
  vi.stubGlobal("fetch", async (url, options) => {
    if (options.method) return reset(url, JSON.parse(options.body));
    return reset.mock.calls.length ? Response.json([]) : Response.json({ error: { message: "Reset pending" } }, { status: 503 });
  });
  render(<App />);
  await screen.findByRole("alert");
  click("Reset demo");
  fireEvent.change(screen.getByLabelText("Actor"), { target: { value: "dev" } });
  const input = screen.getByLabelText(/Type RESET_SHOPFLOW/);
  fireEvent.change(input, { target: { value: "wrong" } });
  click("Confirm change");
  expect(reset).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "RESET_SHOPFLOW" } });
  click("Confirm change");
  if (status === 200) await screen.findByText(/No flags available/);
  else await screen.findByText(/Reset blocked/);
  expect(reset).toHaveBeenCalledWith(expect.stringMatching(/workspace\/reset$/), { actor: "dev", confirm: "RESET_SHOPFLOW" });
  expect(reset).toHaveBeenCalledTimes(1);
});
