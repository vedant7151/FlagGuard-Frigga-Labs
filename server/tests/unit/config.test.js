import mongoose from "mongoose";
import { afterEach, expect, test, vi } from "vitest";
import { connectDatabase } from "../../src/config/db.js";
import { loadConfig } from "../../src/config/env.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test.each([
  ["mongodb://localhost:27017", "flagguard"],
  ["mongodb://localhost:27017/", "flagguard"],
  ["mongodb+srv://cluster.example.com/?retryWrites=true&w=majority", "flagguard"],
  ["mongodb://localhost:27017/flagguard_test?directConnection=true", undefined]
])("selects the intended database for %s", async (uri, expected) => {
  vi.stubEnv("MONGODB_URI", uri);
  const connect = vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  await connectDatabase(loadConfig().MONGODB_URI);
  const [original, options] = connect.mock.calls[0];
  expect(original).toBe(uri);
  expect(options.dbName).toBe(expected);
});

test.each([
  ["development", undefined, "127.0.0.1"],
  ["production", undefined, "0.0.0.0"],
  ["production", "127.0.0.1", "127.0.0.1"]
])("binds in %s with HOST=%s", (mode, host, expected) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("HOST", host);
  vi.stubEnv("PORT", "10000");
  expect(loadConfig()).toMatchObject({ HOST: expected, PORT: 10000 });
});

test("rejects a missing MongoDB host", () => {
  vi.stubEnv("MONGODB_URI", "mongodb:///flagguard");
  expect(() => loadConfig()).toThrow();
});
