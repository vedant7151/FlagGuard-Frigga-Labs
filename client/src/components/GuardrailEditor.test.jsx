// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import GuardrailEditor from "./GuardrailEditor.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
test("validates counts, retains failed edits, and saves only changed thresholds", async () => {
  const saved = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: { message: "Conflict" } }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({})));
  render(<GuardrailEditor onSaved={saved} flag={{ key: "cart", fallbackValue: "safe", guardrails: {
    maxErrorDeltaPercent: 4, maxTreatmentErrorPercent: 8, sharedOutageErrorPercent: 10, maxLatencyRatio: 2,
    latencyOffsetMs: 250, minSamplesPerVariant: 10, consecutiveBreachesToTrip: 3
  } }} />);
  fireEvent.click(screen.getByText("Edit guardrails"));
  const count = screen.getByLabelText("Breaches to trip");
  const submit = () => fireEvent.click(screen.getByText("Save guardrails"));
  fireEvent.change(count, { target: { value: "1.5" } });
  submit();
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(count, { target: { value: "5" } });
  submit();
  await screen.findByText("Conflict");
  expect(count.value).toBe("5");
  submit();
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ actor: "local", guardrails: { consecutiveBreachesToTrip: 5 } });
});
