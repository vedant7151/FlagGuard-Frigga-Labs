import { afterEach, beforeEach, expect, test, vi } from "vitest";
import mongoose from "mongoose";
import { Flag } from "../../src/models/Flag.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { ingestWindow, WindowConflictError } from "../../src/services/telemetryService.js";
import { drainPending, publicFlag } from "../../src/services/flagService.js";

const stats = { requests: 100, errors: 0, p95LatencyMs: 100 };
const input = {
  flagKey: "demo", windowStart: new Date(1000), windowEnd: new Date(2000),
  control: stats, treatment: { ...stats, errors: 9 }
};
let flag;

beforeEach(() => {
  flag = new Flag({
    key: "demo", name: "Demo", criticality: "critical", state: "ACTIVE",
    rolloutPercent: 40, savedRolloutPercent: 40,
    controlValue: "old", treatmentValue: "new", fallbackValue: "safe"
  });
  vi.spyOn(Flag, "findOne").mockReturnValue({ select: async () => flag });
  vi.spyOn(flag, "save").mockImplementation(() => flag.validate());
  vi.spyOn(MetricWindow, "updateOne").mockResolvedValue({});
  vi.spyOn(AuditLog, "updateOne").mockResolvedValue({});
  vi.spyOn(Flag, "updateOne").mockResolvedValue({});
});
afterEach(() => vi.restoreAllMocks());

test("warning and pending evidence commit together and retry with the same ID", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  MetricWindow.updateOne.mockRejectedValueOnce(new Error("offline"));
  expect(await ingestWindow(input)).toMatchObject({ state: "WARNING", verdict: "FEATURE_REGRESSION" });
  expect(flag.runtime.consecutiveBreaches).toBe(1);
  expect(flag.pendingWindow.control.errors).toBe(0);
  expect(flag.pendingWindow.treatment.errors).toBe(9);
  expect(flag.pendingAudit[0].source).toBe("auto");
  expect(publicFlag(flag)).not.toHaveProperty("pendingWindow");
  expect(Flag.updateOne).not.toHaveBeenCalled();
  await drainPending(flag);
  expect(MetricWindow.updateOne.mock.calls[1]).toEqual(MetricWindow.updateOne.mock.calls[0]);
  expect(Flag.updateOne.mock.calls[0][0]["pendingWindow._id"]).toEqual(flag.pendingWindow._id);
  expect(AuditLog.updateOne).toHaveBeenCalledOnce();
});

test("version conflict cannot publish a competing measurement or audit", async () => {
  flag.save.mockRejectedValue(new mongoose.Error.VersionError(flag, 1, ["runtime"]));
  await expect(ingestWindow(input)).rejects.toThrow(mongoose.Error.VersionError);
  expect(MetricWindow.updateOne).not.toHaveBeenCalled();
  expect(AuditLog.updateOne).not.toHaveBeenCalled();
});

test("rejects overlapping and pre-stage evidence without saving", async () => {
  flag.runtime.lastWindowEnd = input.windowEnd;
  await expect(ingestWindow(input)).rejects.toThrow(WindowConflictError);
  flag.runtime.lastWindowEnd = input.windowStart;
  flag.state = "CANARY";
  flag.canaryStage = 5;
  flag.runtime.canaryStageStartedAt = input.windowEnd;
  await expect(ingestWindow(input)).rejects.toThrow(WindowConflictError);
  expect(flag.save).not.toHaveBeenCalled();
});

test("healthy evidence clears warning, resets breaches and clears outage status", async () => {
  flag.state = "WARNING";
  flag.runtime.consecutiveBreaches = 2;
  flag.runtime.sharedOutageDetected = true;
  await ingestWindow({ ...input, treatment: stats });
  expect(flag.state).toBe("ACTIVE");
  expect(flag.runtime.consecutiveBreaches).toBe(0);
  expect(flag.runtime.sharedOutageDetected).toBe(false);
});

test("canary regression records the preceding rollout and preserves the saved percentage", async () => {
  flag.state = "CANARY";
  flag.canaryStage = 5;
  flag.runtime.canaryStageStartedAt = input.windowStart;
  const event = { flagKey: "demo", isConfigChange: true, actor: "dev", createdAt: new Date(0) };
  vi.spyOn(AuditLog, "find").mockReturnValue({
    sort: () => ({ limit: () => ({ lean: async () => [event] }) })
  });
  await ingestWindow(input);
  expect(flag.state).toBe("TRIPPED");
  expect(flag.savedRolloutPercent).toBe(40);
  expect(flag.lastTripSnapshot).toMatchObject({
    errorDeltaPercent: 9, precedingChange: { actor: "dev", elapsedSeconds: 1 }
  });
  expect(flag.pendingAudit[0].action).toBe("AUTO_TRIPPED");
});
