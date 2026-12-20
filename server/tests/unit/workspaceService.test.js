import mongoose from "mongoose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Workspace } from "../../src/models/Workspace.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { Flag } from "../../src/models/Flag.js";
import { retryWorkspaceAudit, setEmergency, workspaceSummary } from "../../src/services/workspaceService.js";

const command = { actor: "ops", reason: "Drill", enabled: true };
let workspace;

beforeEach(() => {
  workspace = new Workspace({ slug: "default", name: "ShopFlow" });
  vi.spyOn(Workspace, "findOne").mockReturnValue({ select: async () => workspace });
  vi.spyOn(workspace, "save").mockImplementation(() => workspace.validate());
  vi.spyOn(AuditLog, "updateOne").mockResolvedValue({});
  vi.spyOn(Workspace, "updateOne").mockResolvedValue({});
});

afterEach(() => vi.restoreAllMocks());

test("summary includes archived and zero-count categories", async () => {
  vi.spyOn(Flag, "aggregate").mockResolvedValue([
    { _id: { state: "ACTIVE", criticality: "critical" }, count: 2 },
    { _id: { state: "ARCHIVED", criticality: "non-critical" }, count: 1 }
  ]);
  const result = await workspaceSummary();
  expect(result.summary).toMatchObject({
    total: 3, archived: 1, byState: { ACTIVE: 2, TRIPPED: 0, ARCHIVED: 1 },
    byCriticality: { critical: 2, "non-critical": 1 }
  });
  expect(result).not.toHaveProperty("pendingAudit");
});

test("repeating the same setting leaves the original activation intact", async () => {
  const result = await setEmergency(command);
  expect(result.emergencyActivatedAt).toBeInstanceOf(Date);
  expect(await setEmergency({ ...command, actor: "other" })).toEqual(result);
  expect(workspace.save).toHaveBeenCalledOnce();
  expect(AuditLog.updateOne).toHaveBeenCalledOnce();
  expect(await setEmergency({ ...command, enabled: false })).toMatchObject({
    emergencyActivatedAt: null, emergencyReason: null, emergencyDegradeMode: false
  });
});

test("conflicting saves do not publish an audit event", async () => {
  expect(Workspace.schema.options.optimisticConcurrency).toBe(true);
  workspace.save.mockRejectedValueOnce(new mongoose.Error.VersionError(workspace, 1, ["updatedBy"]));
  await expect(setEmergency(command)).rejects.toThrow(mongoose.Error.VersionError);
  expect(AuditLog.updateOne).not.toHaveBeenCalled();
});

test("retry delivers the original queued audit ID", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  AuditLog.updateOne.mockRejectedValueOnce(new Error("offline"));
  await setEmergency(command);
  expect(Workspace.updateOne).not.toHaveBeenCalled();
  vi.spyOn(Workspace, "find").mockReturnValue({ select: () => ({ lean: () => [workspace.toObject()] }) });
  await retryWorkspaceAudit();
  expect(AuditLog.updateOne.mock.calls[1]).toEqual(AuditLog.updateOne.mock.calls[0]);
  expect(Workspace.updateOne.mock.calls[0][1].$pull.pendingAudit._id).toEqual(workspace.pendingAudit[0]._id);
});

test("flag-specific audit records still require a flag key", async () => {
  const event = new AuditLog({ action: "STATE_CHANGED", actor: "ops", flagKey: null });
  await expect(event.validate()).rejects.toThrow(/flagKey/);
});
