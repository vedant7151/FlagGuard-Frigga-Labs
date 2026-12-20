// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import EvaluationCommand, { buildCommand } from "./EvaluationCommand.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
test("uses the supplied base, encodes shell characters and drops credentials", () => {
  const command = buildCommand("cart-flow", "https://dev:secret@example.org/a'b/api/");
  expect(command).toBe("curl 'https://example.org/a%27b/api/evaluate?flag=cart-flow&userId=demo-user'");
});
test("clipboard denial offers manual copying without evaluating", async () => {
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
  render(<EvaluationCommand flagKey="cart-flow" />);
  fireEvent.click(screen.getByRole("button", { name: "Copy command" }));
  await screen.findByText(/Copy manually/);
  expect(fetch).not.toHaveBeenCalled();
});
