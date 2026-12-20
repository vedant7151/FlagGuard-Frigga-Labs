import { lazy, Suspense } from "react";

const TrafficPlots = lazy(() => import("./TrafficPlots.jsx"));
const verdicts = {
  SHARED_OUTAGE: ["Shared outage", "bg-amber-100 text-amber-950"],
  FEATURE_REGRESSION: ["Feature regression", "bg-red-100 text-red-900"],
  HEALTHY: ["Healthy", "bg-emerald-100 text-emerald-900"]
};
const display = (value, unit) => value == null ? "Unavailable" : Number(value.toFixed(3)) + unit;

export default function TrafficCharts({ flag }) {
  const windows = [...(flag.recentWindows ?? [])].reverse();
  const { lastVerdict, consecutiveBreaches } = flag.runtime ?? {};
  const limit = flag.guardrails?.consecutiveBreachesToTrip;
  const [label, tone] = verdicts[lastVerdict] ?? [lastVerdict?.replaceAll("_", " ") ?? "No verdict", "bg-slate-100"];
  return (
    <section className="panel">
      <h2>Recent traffic</h2>
      <div className="space-y-5 p-5">
        <div className="flex flex-wrap items-center gap-4">
          <p aria-live="polite" className={"rounded-lg px-4 py-2 font-semibold " + tone}>Latest verdict · {label}</p>
          {limit > 0 && consecutiveBreaches != null && (
            <label className="grow">Breaches: {consecutiveBreaches} of {limit}
              <meter aria-label="Consecutive breaches" className="block w-full" min={0} max={limit} value={consecutiveBreaches} />
            </label>
          )}
        </div>
        {!windows.length ? <p>No saved windows yet.</p> : <>
          {typeof ResizeObserver !== "undefined" && (
            <Suspense fallback={<p>Loading plots…</p>}><TrafficPlots windows={windows} /></Suspense>
          )}
          <details open={typeof ResizeObserver === "undefined"}>
            <summary className="cursor-pointer font-semibold text-indigo-700">Measurements by window</summary>
            <div className="overflow-x-auto" tabIndex={0}>
              <table className="w-full text-left text-sm tabular-nums [&_td]:p-3 [&_th]:p-3">
                <thead><tr>{["End (local)", "Control errors", "Treatment errors", "Control p95", "Treatment p95"].map((name) =>
                  <th scope="col" key={name}>{name}</th>)}</tr></thead>
                <tbody>{windows.map((row) => (
                  <tr key={row.windowEnd}>
                    <th scope="row">{new Date(row.windowEnd).toLocaleString()}</th>
                    <td>{display(row.control?.errorPercent, "%")}</td>
                    <td>{display(row.treatment?.errorPercent, "%")}</td>
                    <td>{display(row.control?.p95LatencyMs, " ms")}</td>
                    <td>{display(row.treatment?.p95LatencyMs, " ms")}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>}
      </div>
    </section>
  );
}
