import { expect, test, vi } from "vitest";
import { demoFlags } from "../../src/seed/demo.js";
import { buildDemoHistory } from "../../src/seed/demoHistory.js";
import { resetSchema } from "../../src/middleware/validation.js";
import { workspaceAccess } from "../../src/middleware/workspaceAccess.js";

test("reset history validates and refers to the restored records", async () => {
  const now = new Date("2026-01-02T00:00:00Z");
  const { flags, windows, events } = buildDemoHistory(now);
  for (const document of [...flags, ...windows, ...events]) await document.validate();
  expect(flags.map((flag) => flag.key)).toEqual(demoFlags.map((flag) => flag.key));
  expect(windows).toHaveLength(9);
  const [checkout, ai, search, refunds] = flags;
  expect(checkout.runtime.lastVerdict).toBe("HEALTHY");
  expect(refunds.runtime.lastWindowEnd).toBeUndefined();
  expect(search.lastTripSnapshot.triggerReason).toBe("LATENCY_EXCEEDED");
  expect(search.runtime.canaryHealthyWindows).toBe(0);
  expect(search.runtime.canaryStageStartedAt).toEqual(now);
  expect(ai.lastTripSnapshot).toMatchObject({
    controlErrorPercent: 0.6, treatmentErrorPercent: 9.2, acknowledged: false
  });
  const ramp = events.find((event) => event.action === "ROLLOUT_CHANGED");
  expect(ai.lastTripSnapshot.precedingChange.auditId).toEqual(ramp._id);
  expect(now - ramp.createdAt).toBe(180000);
  for (const flag of [ai, search]) {
    const snapshot = flag.lastTripSnapshot;
    const row = windows.find((item) => item._id.equals(snapshot.windowId));
    expect(row.flagKey).toBe(flag.key);
    expect(row.windowEnd).toEqual(snapshot.trippedAt);
    expect(row.consecutiveBreachesAfter).toBe(3);
  }
});

test("reset requires the exact confirmation and a bounded actor", () => {
  const command = { actor: "ops", confirm: "RESET_SHOPFLOW" };
  expect(resetSchema.parse(command)).toEqual(command);
  for (const changes of [{ confirm: true }, { actor: "" }, { keys: [] }, { actor: "x".repeat(257) }]) {
    expect(resetSchema.safeParse({ ...command, ...changes }).success).toBe(false);
  }
});

test("workspace requests and reset exclude one another until handlers settle", async () => {
  const req = { app: { locals: { workspaceAccess: { active: 0, resetting: false, interrupted: false } } } };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const job = Promise.withResolvers();
  const active = workspaceAccess(() => job.promise)(req, res);
  const start = vi.fn();
  await workspaceAccess(start, { reset: true })(req, res);
  expect(start).not.toHaveBeenCalled();
  expect(res.status).toHaveBeenCalledWith(409);
  job.resolve();
  await active;
  const reset = Promise.withResolvers();
  const running = workspaceAccess(() => reset.promise, { reset: true })(req, res);
  await workspaceAccess(start)(req, res);
  await workspaceAccess(start, { reset: true })(req, res);
  expect(start).not.toHaveBeenCalled();
  reset.resolve();
  await running;
  await workspaceAccess(start)(req, res);
  expect(start).toHaveBeenCalledOnce();
});
