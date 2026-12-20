// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import TrafficCharts from "./TrafficCharts.jsx";

afterEach(cleanup);
test("orders windows, distinguishes gaps from zero, and updates on selection", () => {
  const recentWindows = [
    { windowEnd: "2026-06-01T12:00:00Z", control: { errorPercent: 2 } },
    { windowEnd: "2026-06-01T11:59:00Z", treatment: { p95LatencyMs: 0 }, control: { errorPercent: 0 } }
  ];
  const flag = { recentWindows, guardrails: { consecutiveBreachesToTrip: 4 },
    runtime: { consecutiveBreaches: 0, lastVerdict: "SHARED_OUTAGE" } };
  const { rerender } = render(<TrafficCharts flag={flag} />);
  screen.getByText(/Shared outage/);
  expect(screen.getByRole("meter").value).toBe(0);
  const rows = screen.getAllByRole("row", { hidden: true });
  within(rows[1]).getByText("0%");
  within(rows[1]).getByText("0 ms");
  within(rows[2]).getByText("2%");
  expect(within(rows[2]).getAllByText("Unavailable")).toHaveLength(3);
  rerender(<TrafficCharts flag={{ runtime: { lastVerdict: "FEATURE_REGRESSION" } }} />);
  screen.getByText(/Feature regression/);
  expect(screen.queryByText("2%")).toBeNull();
});
