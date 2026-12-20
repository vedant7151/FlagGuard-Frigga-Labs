import { afterEach, expect, test, vi } from "vitest";
import * as telemetry from "../../src/services/telemetryService.js";
import { runSimulation } from "../../src/services/simulatorService.js";
import { simulationSchema } from "../../src/middleware/validation.js";

afterEach(() => vi.restoreAllMocks());

test("simulation defaults to one batch and rejects injected fields and out-of-range counts", () => {
  expect(simulationSchema.parse({ scenario: "normal" }).batches).toBe(1);
  for (const data of [{ batches: 0 }, { batches: 6 }, { batches: "1" }, { source: "api" }]) {
    expect(simulationSchema.safeParse({ scenario: "normal", ...data }).success).toBe(false);
  }
});

test("simulator stops on a trip and uses completed, ordered windows", async () => {
  const ingest = vi.spyOn(telemetry, "ingestWindow")
    .mockResolvedValueOnce({ state: "WARNING" })
    .mockResolvedValueOnce({ state: "TRIPPED" });
  const result = await runSimulation("cart", { scenario: "bad_deploy", batches: 5 });
  expect(result.state).toBe("TRIPPED");
  expect(ingest).toHaveBeenCalledTimes(2);
  const [[first, source], [second]] = ingest.mock.calls;
  expect(source).toBe("simulator");
  expect(first.windowStart < first.windowEnd).toBe(true);
  expect(second.windowStart >= first.windowEnd).toBe(true);
  expect(second.windowEnd.getTime()).toBeLessThanOrEqual(Date.now());
});

test("conflicts report completed batches without replaying them", async () => {
  const saved = { state: "ACTIVE", verdict: "HEALTHY" };
  const ingest = vi.spyOn(telemetry, "ingestWindow").mockResolvedValueOnce(saved)
    .mockRejectedValueOnce(new telemetry.WindowConflictError("overlap"));
  await expect(runSimulation("cart", { scenario: "normal", batches: 3 }))
    .rejects.toMatchObject({ results: [saved] });
  expect(ingest).toHaveBeenCalledTimes(2);
});
