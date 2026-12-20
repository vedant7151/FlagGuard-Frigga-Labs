// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import TargetingEditor from "./TargetingEditor.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const rule = { id: "a", name: "First", serveVariant: "control", rolloutPercent: 0,
  conditions: [{ attribute: "org.age", operator: "in", value: [1, "1", false] }] };
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
function open(rules) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  render(<TargetingEditor flag={{ key: "cart", rules, rolloutPercent: 10 }} onSaved={vi.fn()} />);
  click("Edit targeting");
}
test("moves rules with IDs and typed values intact", async () => {
  const other = { ...rule, id: "b", name: "Second" };
  open([rule, other]);
  click("Move rule 2 up");
  click("Save targeting");
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(JSON.parse(fetch.mock.calls[0][1].body).rules).toEqual([other, rule]);
});

test("rejects unsafe paths and empty lists and allows clearing all rules", async () => {
  open([rule]);
  const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  set("Attribute", "org.__proto__");
  click("Save targeting");
  screen.getByRole("alert");
  set("Attribute", "age");
  set("Value (JSON)", "[]");
  click("Save targeting");
  expect(fetch).not.toHaveBeenCalled();
  click("Remove rule 1");
  click("Save targeting");
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(JSON.parse(fetch.mock.calls[0][1].body).rules).toEqual([]);
});
