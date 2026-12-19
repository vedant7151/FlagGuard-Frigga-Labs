import { afterEach, expect, test, vi } from "vitest";
import mongoose from "mongoose";
import { Flag } from "../../src/models/Flag.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { flagSchemas } from "../../src/middleware/validation.js";
import { createFlag, patchFlag, retryAudit } from "../../src/services/flagService.js";

const data = {
  key: "demo-test", name: "Demo", controlValue: "old", treatmentValue: "new", fallbackValue: "safe"
};
afterEach(() => vi.restoreAllMocks());

test.each([
  { key: "new-key" }, { state: "ACTIVE" }, { runtime: { canaryHealthyWindows: 1 } },
  { $set: { name: "new" } }, { fallbackValue: " " }, { rolloutPercent: 101 },
  { overrides: { allowUserIds: [1] } }, { guardrails: { consecutiveBreachesToTrip: 11 } },
  { rules: [{ id: "r", name: "r", serveVariant: "control",
    conditions: [{ attribute: "plan", operator: "in", value: "pro" }] }] }
])("rejects unsafe patch %j", (change) => {
  expect(flagSchemas.patch.safeParse(change).success).toBe(false);
});

test("failed audit delivery retains the event and retries by original ID", async () => {
  let stored;
  vi.spyOn(Flag.prototype, "save").mockImplementation(async function () {
    await this.validate();
    stored = this.toObject();
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const write = vi.spyOn(AuditLog, "updateOne").mockRejectedValueOnce(new Error("offline")).mockResolvedValue({});
  const remove = vi.spyOn(Flag, "updateOne").mockResolvedValue({});
  const result = await createFlag(flagSchemas.create.parse(data));
  expect(result).toMatchObject({ state: "DRAFT", rolloutPercent: 0, criticality: "non-critical" });
  expect(result).not.toHaveProperty("pendingAudit");
  expect(remove).not.toHaveBeenCalled();
  vi.spyOn(Flag, "find").mockReturnValue({ select: () => ({ lean: () => [stored] }) });
  await retryAudit();
  expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
  expect(remove.mock.calls[0][1].$pull.pendingAudit._id).toEqual(stored.pendingAudit[0]._id);
});

test("a stale version aborts the write before audit delivery", async () => {
  const flag = new Flag({ ...data, state: "ACTIVE", rolloutPercent: 10, savedRolloutPercent: 10 });
  vi.spyOn(Flag, "findOne").mockReturnValue({ select: async () => flag });
  expect(Flag.schema.options.optimisticConcurrency).toBe(true);
  vi.spyOn(flag, "save").mockRejectedValue(new mongoose.Error.VersionError(flag, 1, ["name"]));
  const write = vi.spyOn(AuditLog, "updateOne");
  await expect(patchFlag(data.key, { name: "Edited", actor: "ops" })).rejects.toThrow(mongoose.Error.VersionError);
  expect(write).not.toHaveBeenCalled();
});
