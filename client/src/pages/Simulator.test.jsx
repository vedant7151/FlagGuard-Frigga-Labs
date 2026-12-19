// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Simulator from "./Simulator.jsx";

const flags = [{ key: "smart-search" }, { key: "new-checkout-flow" }];
const decision = {
  flagKey: "new-checkout-flow", flagState: "ACTIVE", variant: "fallback",
  value: "legacy-checkout", reason: "MISSING_USER_CONTEXT", bucket: null,
  effectivePercent: null, trace: ["First check", "Second check"]
};

function setup() {
  const api = vi.fn().mockResolvedValueOnce(Response.json(flags));
  vi.stubGlobal("fetch", api);
  render(<Simulator />);
  return api;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function submit() {
  await screen.findByText("new-checkout-flow");
  fireEvent.click(screen.getByRole("button", { name: "Run preview" }));
}

test("loads flags, defaults to checkout and renders the server fallback in order", async () => {
  const api = setup();
  expect(screen.getByText("Loading flags…")).toBeTruthy();
  api.mockResolvedValueOnce(Response.json(decision));
  await submit();
  expect(await screen.findByText("legacy-checkout")).toBeTruthy();
  expect(screen.getByText("MISSING_USER_CONTEXT")).toBeTruthy();
  expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(decision.trace);
  expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({ flagKey: decision.flagKey, context: {} });
  fireEvent.change(screen.getByLabelText("User ID"), { target: { value: "qa_user_1" } });
  expect(screen.queryByText("legacy-checkout")).toBeNull();
});

test.each(["{", "[]", "null", '{"userId":"hidden"}'])("blocks invalid attributes %s", async (value) => {
  const api = setup();
  fireEvent.change(screen.getByLabelText(/Custom attributes/), { target: { value } });
  await submit();
  expect(screen.getByRole("alert").textContent).toMatch(/JSON/);
  expect(api).toHaveBeenCalledTimes(1);
});

test("sends custom attributes and surfaces API failures", async () => {
  const api = setup();
  api.mockResolvedValueOnce(Response.json({ error: { message: "Flag not found." } }, { status: 404 }));
  fireEvent.change(screen.getByLabelText(/Custom attributes/), { target: { value: '{"team":{"id":2}}' } });
  await submit();
  expect(await screen.findByText("Flag not found.")).toBeTruthy();
  expect(JSON.parse(api.mock.calls[1][1].body).context.team.id).toBe(2);
});

test("editing a pending preview discards its late result", async () => {
  const api = setup();
  const pending = Promise.withResolvers();
  api.mockReturnValueOnce(pending.promise);
  await submit();
  expect(screen.getByText("Evaluating…")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Region"), { target: { value: "SG" } });
  expect(api.mock.calls[1][1].signal.aborted).toBe(true);
  pending.resolve(Response.json(decision));
  await pending.promise;
  expect(screen.queryByText("legacy-checkout")).toBeNull();
});
