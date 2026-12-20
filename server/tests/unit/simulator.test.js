import { expect, test } from "vitest";
import { generateSamples } from "../../src/domain/simulator.js";
import { evaluateGuardrail } from "../../src/domain/guardrail.js";
import { Flag } from "../../src/models/Flag.js";

const flag = new Flag({ state: "ACTIVE" }).toObject();

function within(value, min, max) {
  expect(Number.isInteger(value)).toBe(true);
  expect(value).toBeGreaterThanOrEqual(min);
  expect(value).toBeLessThanOrEqual(max);
}

test.each([
  ["normal", "HEALTHY", [130, 160], [140, 175]],
  ["bad_deploy", "FEATURE_REGRESSION", [135, 155], [520, 720]],
  ["shared_outage", "SHARED_OUTAGE", [900, 1200], [900, 1200]],
  ["low_sample", "INSUFFICIENT_DATA", [130, 160], [140, 175]]
])("%s produces valid counts and the expected default verdict", (scenario, verdict, cRange, tRange) => {
  for (const value of [0, 0.25, 0.5, 0.85, 1 - Number.EPSILON]) {
    const { control, treatment } = generateSamples(scenario, () => value);
    const result = evaluateGuardrail(flag, control, treatment);
    expect(result.verdict).toBe(verdict);
    within(control.p95LatencyMs, ...cRange);
    within(treatment.p95LatencyMs, ...tRange);
    for (const sample of [control, treatment]) {
      within(sample.errors, 0, sample.requests);
      if (scenario === "low_sample") {
        within(sample.requests, 2, 6);
        within(sample.errors, 1, 2);
      } else {
        within(sample.requests, 35, 55);
      }
      if (scenario === "shared_outage") {
        expect(sample.errors / sample.requests).toBeGreaterThanOrEqual(0.16);
        expect(sample.errors / sample.requests).toBeLessThanOrEqual(0.22);
      }
    }
    if (scenario === "bad_deploy") {
      expect(treatment.errors / treatment.requests).toBeGreaterThanOrEqual(0.075);
      expect(treatment.errors / treatment.requests).toBeLessThanOrEqual(0.115);
      expect(treatment.p95LatencyMs).toBeGreaterThan(control.p95LatencyMs * 2 + 250);
    }
  }
});

test("custom thresholds control the verdict", () => {
  const { control, treatment } = generateSamples("bad_deploy", () => 0.5);
  const guardrails = { ...flag.guardrails, maxErrorDeltaPercent: 20, maxLatencyRatio: 10 };
  expect(evaluateGuardrail({ ...flag, guardrails }, control, treatment).verdict).toBe("HEALTHY");
});

test("unknown scenarios fail instead of generating traffic", () => {
  expect(() => generateSamples("other")).toThrow();
});
