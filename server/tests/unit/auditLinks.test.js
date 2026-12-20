import { expect, test } from "vitest";
import { linkAuditEvents } from "../../src/services/auditService.js";

test("links only recorded earlier changes on the same flag without exposing database IDs", () => {
  const change = { _id: "a", flagKey: "cart", isConfigChange: true, createdAt: new Date(1), summary: "Raised" };
  const trip = { _id: "b", flagKey: "cart", action: "AUTO_TRIPPED", createdAt: new Date(2),
    after: { lastTripSnapshot: { precedingChange: { auditId: "a" } } } };
  const [first, second] = linkAuditEvents([trip, change], [trip], [change]);
  expect(first.correlation.changeRef).toBe(second.correlation.changeRef);
  expect(first.correlation.summary).toBe("Raised");
  expect(first).not.toHaveProperty("_id");
  expect(first.after.lastTripSnapshot.precedingChange).not.toHaveProperty("auditId");
  for (const invalid of [{ ...change, flagKey: "other" }, { ...change, createdAt: new Date(3) }, { ...change, isConfigChange: false }]) {
    expect(linkAuditEvents([trip], [trip], [invalid])[0].correlation).toBeUndefined();
  }
  expect(linkAuditEvents([trip], [trip], [])[0].correlation).toBeUndefined();
});
