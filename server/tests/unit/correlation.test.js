import { expect, test } from "vitest";
import { precedingChange } from "../../src/domain/correlation.js";

const change = (ms) => ({
  _id: String(ms), flagKey: "cart", isConfigChange: true, createdAt: new Date(ms), actor: "ops", summary: "Ramp"
});

test("only the latest eligible change at or before the window is reported", () => {
  const events = [change(2000), change(1000), change(5000),
    { ...change(3000), flagKey: "other" }, { ...change(3500), isConfigChange: false }];
  expect(precedingChange(events, "cart", new Date(4000))).toEqual({
    auditId: "2000", actor: "ops", summary: "Ramp", changedAt: new Date(2000), elapsedSeconds: 2
  });
  expect(precedingChange(events, "cart", new Date(1000)).elapsedSeconds).toBe(0);
  expect(precedingChange(events, "cart", new Date(999))).toBeNull();
});
