import request from "supertest";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { Flag } from "../../src/models/Flag.js";
import { Workspace } from "../../src/models/Workspace.js";
import { demoFlags } from "../../src/seed/demo.js";

const origin = "http://localhost:5173";
const app = createApp(origin);
const flagKey = "new-checkout-flow";
const endpoint = "/api/evaluate";

// Stub only database reads so these tests can run alongside the destructive seed fixture.
beforeEach(() => {
  vi.spyOn(Flag, "findOne").mockImplementation(({ key }) => ({
    lean: async () => demoFlags.find((flag) => flag.key === key)
  }));
  vi.spyOn(Workspace, "findOne").mockReturnValue({
    lean: async () => ({ emergencyDegradeMode: false })
  });
});
afterEach(() => vi.restoreAllMocks());

test("flag options come from the database with restricted CORS and security headers", async () => {
  const options = demoFlags.map(({ key, name, state }) => ({ key, name, state }));
  vi.spyOn(Flag, "find").mockReturnValue({ lean: async () => options });
  const result = await request(app).get("/api/flags").set("Origin", origin)
    .expect("Access-Control-Allow-Origin", origin).expect("X-Content-Type-Options", "nosniff").expect(200);
  expect(result.body).toEqual(options);
  const other = await request(app).get("/api/flags").set("Origin", "https://other.example");
  expect(other.headers["access-control-allow-origin"]).toBeUndefined();
});

test.each([
  [{ userId: "qa_user_1" }, "OVERRIDE_ALLOWED"],
  [{ userId: "vip_hold_9" }, "OVERRIDE_BLOCKED"],
  [{ userId: "regular", plan: "pro", region: "SG" }, "RULE_MATCH"],
  [{}, "MISSING_USER_CONTEXT"]
])("GET and POST return identical decisions and traces for %j", async (context, reason) => {
  const get = await request(app).get(endpoint).query({ flag: flagKey, ...context }).expect(200);
  const post = await request(app).post(endpoint).send({ flagKey, context }).expect(200);
  expect(get.body).toEqual(post.body);
  expect(get.body).toMatchObject({
    flagKey, flagState: "ACTIVE", reason, bucket: null, effectivePercent: null,
    variant: expect.any(String), value: expect.any(String), trace: expect.any(Array)
  });
  expect(get.body.trace.at(-1)).toContain(reason);
});

test("nested custom attributes reach the evaluator", async () => {
  const flag = { ...demoFlags[0], rules: [{
    id: "team", name: "Team", serveVariant: "control",
    conditions: [{ attribute: "org.tags", operator: "contains", value: "beta" }]
  }] };
  Flag.findOne.mockReturnValueOnce({ lean: async () => flag });
  const context = { userId: "regular", org: { tags: ["beta"], paid: true } };
  const result = await request(app).post(endpoint).send({ flagKey, context }).expect(200);
  expect(result.body.reason).toBe("RULE_MATCH");
});

test.each(["__proto__", "constructor", "prototype", "$ne", "a.b"])("reject nested key %s", async (key) => {
  const context = { userId: "a", custom: [{ [key]: true }] };
  await request(app).post(endpoint).send({ flagKey, context }).expect(400);
  expect(Flag.findOne).not.toHaveBeenCalled();
});

test("malformed requests fail before lookup", async () => {
  await request(app).get(endpoint + "?flag=a&flag=b").expect(400);
  await request(app).post(endpoint).send({ flagKey: { $ne: null }, context: {} }).expect(400);
  await request(app).post(endpoint).send({ flagKey, context: { userId: [] } }).expect(400);
  const bad = await request(app).post(endpoint).type("json").send("{").expect(400);
  expect(bad.body.error.code).toBe("INVALID_REQUEST");
  expect(Flag.findOne).not.toHaveBeenCalled();
});

test("unknown flags and database failures return distinct safe errors", async () => {
  const missing = await request(app).get(endpoint).query({ flag: "unknown" }).expect(404);
  expect(missing.body.error.code).toBe("FLAG_NOT_FOUND");
  Flag.findOne.mockImplementationOnce(() => { throw new Error("private details"); });
  const failure = await request(app).get(endpoint).query({ flag: flagKey }).expect(500);
  expect(failure.body.error.code).toBe("INTERNAL_ERROR");
  expect(failure.text).not.toContain("private details");
});
