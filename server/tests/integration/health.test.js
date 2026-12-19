import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";

test("health reflects the MongoDB connection", async () => {
  const app = createApp("http://localhost:5173");
  try {
    await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
    await request(app).get("/api/health").expect(200, { status: "ok", db: "connected" });
  } finally {
    await disconnectDatabase();
  }
  const response = await request(app).get("/api/health").expect(503);
  expect(response.body.db).toBe("disconnected");
}, 10000);
