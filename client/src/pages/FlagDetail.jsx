import { useEffect, useState } from "react";
import { Activity, ArrowLeft, History, Shield, SlidersHorizontal } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { getFlagDetail } from "../api/client.js";
import FlagForm from "../components/FlagForm.jsx";
import FlagLifecycle from "../components/FlagLifecycle.jsx";
import TargetingEditor from "../components/TargetingEditor.jsx";
import GuardrailEditor from "../components/GuardrailEditor.jsx";
import EvaluationCommand from "../components/EvaluationCommand.jsx";

const unavailable = "Unavailable";
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

function metric(value, unit) {
  return value == null ? unavailable : number.format(value) + unit;
}

function timestamp(value) {
  return value ? <time dateTime={value}>{new Date(value).toLocaleString()}</time> : unavailable;
}

function Facts({ items }) {
  return (
    <dl className="grid gap-5 p-6 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0 wrap-anywhere">
          <dt className="text-slate-600">{label}</dt>
          <dd className="tabular-nums">{value ?? unavailable}</dd>
        </div>
      ))}
    </dl>
  );
}

function Settings({ flag }) {
  const limits = flag.guardrails ?? {};
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="panel">
        <h2><SlidersHorizontal /> Configuration and status</h2>
        <Facts items={[
          ["Criticality", flag.criticality],
          ["Owner", flag.owner],
          ["Description", flag.description || "—"],
          ["Configured rollout", metric(flag.rolloutPercent, "%")],
          ...(flag.canaryStage == null ? [] : [["Canary stage", metric(flag.canaryStage, "%")]]),
          ["Control value", flag.controlValue],
          ["Treatment value", flag.treatmentValue],
          ["Fallback value", flag.fallbackValue],
          ["Consecutive breaches", flag.runtime?.consecutiveBreaches],
          ["Latest verdict", flag.runtime?.lastVerdict]
        ]} />
      </section>
      <section className="panel">
        <h2><Shield /> Guardrails</h2>
        <Facts items={[
          ["Maximum error delta", metric(limits.maxErrorDeltaPercent, " pp")],
          ["Configured treatment error limit", metric(limits.maxTreatmentErrorPercent, "%")],
          ["Latency multiplier", metric(limits.maxLatencyRatio, "×")],
          ["Latency offset", metric(limits.latencyOffsetMs, " ms")],
          ["Shared outage threshold", metric(limits.sharedOutageErrorPercent, "%")],
          ["Minimum samples per variant", limits.minSamplesPerVariant],
          ["Consecutive breaches to trip", limits.consecutiveBreachesToTrip]
        ]} />
      </section>
    </div>
  );
}

function LastTrip({ trip }) {
  const change = trip.precedingChange;
  const acknowledgement = trip.acknowledged
    ? ["Acknowledged", trip.acknowledgedBy].filter(Boolean).join(" by ")
    : "Not acknowledged";

  return (
    <section className="panel">
      <h2><History /> Last trip</h2>
      <div className="grid md:grid-cols-2">
        <div className="space-y-2 p-6 text-sm wrap-anywhere">
          <p className="font-semibold">{trip.triggerReason ?? unavailable}</p>
          <p className="text-slate-600">{timestamp(trip.trippedAt)}</p>
          <p>{acknowledgement}</p>
          {change && (
            <div className="mt-5 space-y-1 border-l-2 border-indigo-300 pl-4">
              <h3 className="font-semibold">Preceding configuration change</h3>
              <p>{change.summary}</p>
              <p>{change.actor} · {timestamp(change.changedAt)}</p>
              <p className="text-slate-600">Timing alone does not establish the cause.</p>
            </div>
          )}
        </div>
        <Facts items={[
          ["Control error rate", metric(trip.controlErrorPercent, "%")],
          ["Treatment error rate", metric(trip.treatmentErrorPercent, "%")],
          ["Control p95 latency", metric(trip.controlP95Ms, " ms")],
          ["Treatment p95 latency", metric(trip.treatmentP95Ms, " ms")],
          ["Error delta", metric(trip.errorDeltaPercent, " pp")]
        ]} />
      </div>
    </section>
  );
}

function RecentMeasurements({ windows }) {
  return (
    <section className="panel overflow-hidden">
      <h2 id="recent-title"><Activity /> Recent measurements</h2>
      {!windows?.length ? (
        <p className="p-6 text-slate-600">No recent measurements</p>
      ) : (
        <div className="overflow-x-auto" tabIndex={0}>
          <table aria-labelledby="recent-title" className="w-full text-left text-sm tabular-nums [&_td]:px-4 [&_td]:py-4 [&_th]:px-4 [&_th]:py-3">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                {["Window end", "Control errors", "Treatment errors", "Control p95", "Treatment p95", "Verdict"].map((label) => (
                  <th key={label} scope="col" className="font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 whitespace-nowrap">
              {windows.map((row) => (
                <tr key={row.windowStart ?? row.windowEnd}>
                  <th scope="row" className="font-normal">{timestamp(row.windowEnd)}</th>
                  <td>{metric(row.control?.errorPercent, "%")}</td>
                  <td>{metric(row.treatment?.errorPercent, "%")}</td>
                  <td>{metric(row.control?.p95LatencyMs, " ms")}</td>
                  <td>{metric(row.treatment?.p95LatencyMs, " ms")}</td>
                  <td className="font-mono text-xs">{row.verdict ?? unavailable}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FlagReport({ flagKey }) {
  const location = useLocation();
  const [saved, setSaved] = useState(location.state?.createdKey === flagKey);
  const [flag, setFlag] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  function refresh(confirmed) {
    setSaved(confirmed);
    setFlag(null);
    setAttempt((current) => current + 1);
  }

  function refreshAfterSave() {
    refresh(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    getFlagDetail(flagKey, controller.signal).then((result) => {
      if (!controller.signal.aborted) setFlag(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message || "Could not load this flag.");
    });
    return () => controller.abort();
  }, [flagKey, attempt]);

  if (error) {
    return (
      <div role="alert" className="panel flex flex-wrap items-center gap-4 p-6">
        {saved ? "Change saved. Could not refresh flag details. " + error : error}
        <button className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white" onClick={() => {
          setError("");
          setAttempt((current) => current + 1);
        }}>Retry</button>
      </div>
    );
  }
  if (!flag) return <p role="status">Loading flag details…</p>;

  return (
    <>
      <div className="space-y-2 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight">{flag.name}</h1>
          <span className={`rounded-md px-3 py-1 text-xs font-bold ${
            flag.state === "TRIPPED" ? "bg-red-100 text-red-900" : "bg-indigo-100 text-indigo-900"
          }`}>{flag.state}</span>
        </div>
        <code className="text-sm text-slate-600">{flag.key}</code>
        {flag.state !== "ARCHIVED" && (
          <div className="flex flex-wrap gap-3 pt-2">
            <FlagForm mode="edit" flag={flag} onSaved={refreshAfterSave} />
            {["DRAFT", "ACTIVE", "TRIPPED", "OFF"].includes(flag.state) && (
              <FlagForm mode="archive" flag={flag} onSaved={refreshAfterSave} />
            )}
            <FlagLifecycle flag={flag} refresh={refresh} />
          </div>
        )}
      </div>
      <Settings flag={flag} />
      <div className="flex flex-wrap gap-3">
        <TargetingEditor flag={flag} onSaved={refreshAfterSave} />
        <GuardrailEditor flag={flag} onSaved={refreshAfterSave} />
      </div>
      {flag.lastTripSnapshot && <LastTrip trip={flag.lastTripSnapshot} />}
      <RecentMeasurements windows={flag.recentWindows} />
      <EvaluationCommand flagKey={flag.key} />
    </>
  );
}

export default function FlagDetail() {
  const { key } = useParams();
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-10 md:px-10">
      <Link to="/overview" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline">
        <ArrowLeft size={16} /> Back to overview
      </Link>
      <FlagReport key={key} flagKey={key} />
    </main>
  );
}
