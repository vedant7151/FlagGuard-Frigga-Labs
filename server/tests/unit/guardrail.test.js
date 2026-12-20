import { expect, test } from "vitest";
import { evaluateGuardrail } from "../../src/domain/guardrail.js";

const guardrails = {
  minSamplesPerVariant: 10, sharedOutageErrorPercent: 10, maxErrorDeltaPercent: 4,
  maxLatencyRatio: 2, latencyOffsetMs: 250, consecutiveBreachesToTrip: 3
};
const stats = (errors, p95LatencyMs = 100, requests = 100) => ({ requests, errors, p95LatencyMs });
const evaluate = (control, treatment, count = 0, state = "ACTIVE") =>
  evaluateGuardrail({ guardrails, state, runtime: { consecutiveBreaches: count } }, control, treatment);

test("empty or small samples preserve the counter", () => {
  expect(evaluate(stats(0, 0, 0), stats(50), 2)).toMatchObject({
    verdict: "INSUFFICIENT_DATA", consecutiveBreachesAfter: 2, errorDeltaPercent: null, shouldTrip: false
  });
  expect(evaluate(stats(0), stats(9, 900, 9), 1).consecutiveBreachesAfter).toBe(1);
  expect(evaluate(stats(0), stats(1, 100, 10)).verdict).toBe("FEATURE_REGRESSION");
});

test("thresholds are strict and rates use per-variant denominators", () => {
  expect(evaluate(stats(3), stats(7, 450), 2, "WARNING")).toMatchObject({
    verdict: "HEALTHY", consecutiveBreachesAfter: 0, targetState: "ACTIVE"
  });
  expect(evaluate(stats(0), stats(0, 451)).triggerReason).toBe("LATENCY_EXCEEDED");
  expect(evaluate(stats(0), stats(1, 100, 24)).verdict).toBe("FEATURE_REGRESSION");
});

test("shared outages take precedence over latency and baseline anomalies never count as healthy", () => {
  expect(evaluate(stats(10), stats(13, 900), 2)).toMatchObject({
    verdict: "SHARED_OUTAGE", consecutiveBreachesAfter: 2, shouldTrip: false
  });
  expect(evaluate(stats(10), stats(14)).verdict).toBe("HEALTHY");
  expect(evaluate(stats(15), stats(1), 1)).toMatchObject({
    verdict: "BASELINE_ANOMALY", consecutiveBreachesAfter: 1, shouldTrip: false
  });
});

test("warns before the configured count and trips immediately during recovery", () => {
  expect(evaluate(stats(0), stats(5))).toMatchObject({ targetState: "WARNING", consecutiveBreachesAfter: 1 });
  expect(evaluate(stats(0), stats(5), 1, "WARNING").shouldTrip).toBe(false);
  expect(evaluate(stats(0), stats(5), 2, "WARNING").targetState).toBe("TRIPPED");
  expect(evaluate(stats(0), stats(5), 0, "CANARY")).toMatchObject({
    shouldTrip: true, targetState: "TRIPPED", consecutiveBreachesAfter: 3
  });
});
