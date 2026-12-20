import { expect, test, vi } from "vitest";
import { Flag } from "../../src/models/Flag.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { listFlags } from "../../src/services/evaluationService.js";

test("overview reads deltas in one deterministic aggregation and strips internal fields", async () => {
  const find = vi.spyOn(Flag, "find").mockReturnValue({ lean: async () => [
    { key: "one", atFullRolloutSince: null }, { key: "two" }
  ] });
  const aggregate = vi.spyOn(MetricWindow, "aggregate").mockResolvedValue([{ _id: "one", delta: 0 }]);
  try {
    expect(await listFlags({ view: "overview" })).toEqual([
      { key: "one", stale: false, errorDeltaPercent: 0 }, { key: "two", stale: false, errorDeltaPercent: null }
    ]);
    expect(aggregate).toHaveBeenCalledTimes(1);
    expect(aggregate.mock.calls[0][0][1].$sort).toEqual({ flagKey: 1, windowEnd: -1, _id: -1 });
    await listFlags();
    expect(aggregate).toHaveBeenCalledTimes(1);
  } finally {
    find.mockRestore();
    aggregate.mockRestore();
  }
});
