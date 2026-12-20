// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TargetingEditor from "./TargetingEditor.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const flag = { key: "cart", state: "ACTIVE", rolloutPercent: 20, overrides: { allowUserIds: ["old"] } };
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

test.each([0, 100])("saves %i percent and only changed overrides", async (percent) => {
  const save = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  render(<TargetingEditor flag={flag} onSaved={save} />);
  click("Edit targeting");
  change("Rollout percent", String(percent));
  expect(screen.getByRole("slider").value).toBe(String(percent));
  change("Allowed user IDs", "a\na\nb");
  click("Save targeting");
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    actor: "local", rolloutPercent: percent, overrides: { allowUserIds: ["a", "b"] }
  });
});

test("locks rollout, supports clearing and preserves edits on conflict until cancel", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "Conflict" } }, { status: 409 })));
  render(<TargetingEditor flag={{ ...flag, state: "CANARY" }} />);
  click("Edit targeting");
  expect(screen.getByRole("slider").disabled).toBe(true);
  click("Save targeting");
  expect(fetch).not.toHaveBeenCalled();
  click("Clear allowed");
  click("Save targeting");
  await screen.findByText("Conflict");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ actor: "local", overrides: { allowUserIds: [] } });
  click("Cancel");
  click("Edit targeting");
  expect(screen.getByLabelText("Allowed user IDs").value).toBe("old");
});
