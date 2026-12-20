import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { Flag } from "../../src/models/Flag.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { Workspace } from "../../src/models/Workspace.js";

const api = request(createApp("http://localhost:5173"));
const flagKey = "simulator-test";
const url = `/api/simulator/${flagKey}/run`;
const run = (scenario, batches) => api.post(url).send({ scenario, batches });
let workspaceId;

async function cleanup() {
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await MetricWindow.deleteMany({ flagKey });
  await AuditLog.deleteMany({ flagKey });
  await Flag.deleteOne({ key: flagKey });
}

beforeAll(async () => {
  await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
  await Promise.all([Flag.init(), MetricWindow.init(), AuditLog.init()]);
  const workspace = await Workspace.updateOne({ slug: "default" },
    { $setOnInsert: { name: "Simulator fixture" } }, { upsert: true, timestamps: false });
  workspaceId = workspace.upsertedId;
});

beforeEach(async () => {
  await cleanup();
  await Flag.create({
    key: flagKey, name: "Simulator", state: "ACTIVE", criticality: "critical",
    controlValue: "old", treatmentValue: "new", fallbackValue: "safe",
    rolloutPercent: 100, savedRolloutPercent: 100
  });
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await cleanup();
      if (workspaceId) await Workspace.deleteOne({ _id: workspaceId });
    }
  } finally {
    await disconnectDatabase();
  }
});

test("bad deployment stops at the trip and records ordered simulator windows", async () => {
  const { body } = await run("bad_deploy", 5).expect(200);
  expect(body.state).toBe("TRIPPED");
  expect(body.results.map((item) => item.state)).toEqual(["WARNING", "WARNING", "TRIPPED"]);
  const rows = await MetricWindow.find({ flagKey }).sort({ windowStart: 1 }).lean();
  expect(rows).toHaveLength(3);
  for (const [index, row] of rows.entries()) {
    expect(row.source).toBe("simulator");
    expect(row.windowStart < row.windowEnd).toBe(true);
    expect(row.windowEnd.getTime()).toBeLessThanOrEqual(Date.now());
    if (index) expect(row.windowStart >= rows[index - 1].windowEnd).toBe(true);
  }
  await run("normal").expect(409);
  expect(await AuditLog.countDocuments({ flagKey, action: "AUTO_TRIPPED" })).toBe(1);
});

test("low samples and shared outages preserve the warning until normal traffic", async () => {
  await run("bad_deploy").expect(200);
  for (const [scenario, verdict] of [["low_sample", "INSUFFICIENT_DATA"], ["shared_outage", "SHARED_OUTAGE"]]) {
    const { body } = await run(scenario).expect(200);
    expect(body.results).toHaveLength(1);
    expect(body.results[0]).toMatchObject({ verdict, state: "WARNING", window: { consecutiveBreachesAfter: 1 } });
  }
  expect((await run("normal").expect(200)).body.state).toBe("ACTIVE");
});

test("rejects invalid commands, unknown flags and forged simulator sources", async () => {
  for (const batches of [0, 6, 1.5, "2"]) await run("normal", batches).expect(400);
  await run("unknown").expect(400);
  await api.post(url).send({ scenario: "normal", verdict: "HEALTHY" }).expect(400);
  await api.post("/api/simulator/unknown-flag/run").send({ scenario: "normal" }).expect(404);
  const sample = { requests: 50, errors: 0, p95LatencyMs: 150 };
  await api.post("/api/telemetry/window").send({
    flagKey, windowStart: new Date(1000), windowEnd: new Date(2000),
    control: sample, treatment: sample, source: "simulator"
  }).expect(400);
  expect(await MetricWindow.countDocuments({ flagKey })).toBe(0);
});

test("simulated windows change live decisions and supply fresh evidence for each promotion", async () => {
  const context = { userId: "simulator-shopper" };
  async function decision() {
    const get = await api.get("/api/evaluate").query({ flag: flagKey, ...context }).expect(200);
    const post = await api.post("/api/evaluate").send({ flagKey, context }).expect(200);
    expect(get.body).toEqual(post.body);
    return get.body;
  }
  function move(targetState, options = {}) {
    return api.post(`/api/flags/${flagKey}/transition`).send({
      targetState, actor: "simulator-test", reason: "Recovery drill", ...options
    });
  }

  const original = await decision();
  expect(original.variant).toBe("treatment");
  await run("shared_outage", 3).expect(200);
  expect(await decision()).toEqual(original);
  await run("bad_deploy", 3).expect(200);
  expect(await decision()).toMatchObject({ variant: "fallback", reason: "FLAG_TRIPPED_SAFE_MODE" });
  await move("ACTIVE").expect(409);
  await move("CANARY", { acknowledgeTrip: true, canaryStage: 5 }).expect(200);
  expect((await decision()).effectivePercent).toBe(5);
  await run("low_sample").expect(200);
  await move("CANARY", { canaryStage: 25 }).expect(409);
  await run("normal").expect(200);
  await move("CANARY", { canaryStage: 25 }).expect(200);
  expect((await decision()).effectivePercent).toBe(25);
  await move("ACTIVE").expect(409);
  await run("normal").expect(200);
  await move("ACTIVE").expect(200);
  expect(await decision()).toEqual(original);
});
