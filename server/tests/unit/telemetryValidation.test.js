import { expect, test } from "vitest";
import { telemetrySchemas } from "../../src/middleware/validation.js";

const stats = { requests: 0, errors: 0, p95LatencyMs: 0 };
const data = {
  flagKey: "cart", control: stats, treatment: stats,
  windowStart: "2025-01-01T00:00:00Z", windowEnd: "2025-01-01T00:01:00Z"
};

test("zero samples and ISO dates are accepted", () => {
  expect(telemetrySchemas.window.parse(data).windowStart).toEqual(new Date(data.windowStart));
});

test.each([
  { windowEnd: "invalid" }, { windowStart: data.windowEnd }, { windowEnd: "2999-01-01T00:00:00Z" },
  { control: { ...stats, requests: 1.5 } }, { treatment: { ...stats, errors: 1 } },
  { treatment: { ...stats, requests: Number.MAX_SAFE_INTEGER + 1 } },
  { actor: "system" }, { consecutiveBreachesAfter: 1 }, { verdict: "HEALTHY" }
])("rejects malformed or computed data %j", (changes) => {
  expect(telemetrySchemas.window.safeParse({ ...data, ...changes }).success).toBe(false);
});

test("history accepts a bounded scalar limit", () => {
  expect(telemetrySchemas.query.parse({}).limit).toBe(10);
  expect(telemetrySchemas.query.parse({ limit: "100" }).limit).toBe(100);
  for (const limit of ["0", "101", "1.1", ["1", "2"]]) {
    expect(telemetrySchemas.query.safeParse({ limit }).success).toBe(false);
  }
});
