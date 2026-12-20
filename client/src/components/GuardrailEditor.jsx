import { useState } from "react";
import ConfigForm from "./ConfigForm.jsx";

const fields = [
  ["maxErrorDeltaPercent", "Error delta (percentage points)"],
  ["maxTreatmentErrorPercent", "Treatment error limit (%)"],
  ["sharedOutageErrorPercent", "Shared outage threshold (%)"],
  ["maxLatencyRatio", "Latency multiplier"],
  ["latencyOffsetMs", "Latency offset (ms)", 1, 60000],
  ["minSamplesPerVariant", "Minimum samples per variant", 1, 1000, 1],
  ["consecutiveBreachesToTrip", "Breaches to trip", 1, 10, 1]
];

export default function GuardrailEditor({ flag, onSaved }) {
  const [open, setOpen] = useState(false);
  if (flag.state === "ARCHIVED") return null;
  if (!open) return (
    <button className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700"
      onClick={() => setOpen(true)}>Edit guardrails</button>
  );

  function changes(data) {
    const guardrails = {};
    for (const [key] of fields) {
      const value = Number(data.get(key));
      if (value !== flag.guardrails[key]) guardrails[key] = value;
    }
    return Object.keys(guardrails).length ? { guardrails } : {};
  }

  return (
    <ConfigForm title="guardrails" {...{ flag, onSaved, changes }} cancel={() => setOpen(false)}>
      <p className="wrap-anywhere">Safe fallback: <strong>{flag.fallbackValue}</strong>. Change it under Edit flag.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([key, label, min = 0.1, max = 100, step = "any"]) => (
          <label key={key}>{label}
            <input type="number" name={key} defaultValue={flag.guardrails[key]} required {...{ min, max, step }} />
          </label>
        ))}
      </div>
      <p className="text-sm text-slate-600">After the sample and shared outage checks, error delta or latency can trigger a breach.
        The treatment error limit is stored for reference only. A canary trips on its first regression.</p>
    </ConfigForm>
  );
}
