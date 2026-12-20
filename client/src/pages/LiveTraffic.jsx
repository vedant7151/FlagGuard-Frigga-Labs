import { useEffect, useRef, useState } from "react";
import { Activity, Play, SlidersHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { getFlagDetail, listFlags, runSimulation } from "../api/client.js";
import { DemoReset } from "../components/WorkspaceControls.jsx";
import TrafficCharts from "../components/TrafficCharts.jsx";

const scenarios = {
  normal: "Normal traffic",
  bad_deploy: "Bad deployment",
  shared_outage: "Shared outage",
  low_sample: "Low sample"
};
const servingStates = ["ACTIVE", "WARNING", "CANARY"];
const secondary = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50";
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

function metric(value, unit) {
  return value == null ? "Unavailable" : number.format(value) + unit;
}

function Results({ run }) {
  const { results, state, error, batches, threshold, scenario } = run;
  const earlyTrip = state === "TRIPPED" && results.length < batches;
  return (
    <section className="panel overflow-hidden">
      <h2><Activity /> Last run</h2>
      <div className="space-y-2 px-6 py-4" aria-live="polite">
        <p className="font-semibold">{scenarios[scenario]} · {results.length} of {batches} batches saved</p>
        <p>State after last saved batch: <strong>{state}</strong></p>
        {error && <p role="alert" className="text-amber-900">Partial run. {error.message}</p>}
        {earlyTrip && <p className="text-red-800">Stopped early because the flag tripped.</p>}
      </div>
      <div className="overflow-x-auto" tabIndex={0}>
        <table className="w-full text-left text-sm tabular-nums [&_td]:p-3 [&_th]:p-3">
          <caption className="sr-only">Saved measurements in batch order</caption>
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {["Batch", "Verdict", "Control errors", "Treatment errors", "Control p95", "Treatment p95", "Breaches", "State"].map((label) => (
                <th scope="col" key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 whitespace-nowrap">
            {results.map(({ window: sample, verdict, state: batchState }, index) => (
              <tr key={index}>
                <th scope="row">{index + 1}</th>
                <td className="font-mono text-xs">{verdict}</td>
                <td>{metric(sample.control?.errorPercent, "%")}</td>
                <td>{metric(sample.treatment?.errorPercent, "%")}</td>
                <td>{metric(sample.control?.p95LatencyMs, " ms")}</td>
                <td>{metric(sample.treatment?.p95LatencyMs, " ms")}</td>
                <td>{sample.consecutiveBreachesAfter ?? "—"} / {threshold ?? "—"}</td>
                <td className={batchState === "TRIPPED" ? "font-bold text-red-800" : "font-semibold"}>{batchState}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TrafficControls({ flags, afterReset }) {
  const [key, setKey] = useState(() => {
    const eligible = flags.filter((item) => servingStates.includes(item.state));
    return eligible.find((item) => item.key === "new-checkout-flow")?.key ?? eligible[0]?.key ?? flags[0].key;
  });
  const [flag, setFlag] = useState(null);
  const [readError, setReadError] = useState("");
  const [revision, setRevision] = useState(0);
  const [scenario, setScenario] = useState("normal");
  const [batches, setBatches] = useState(1);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [writeError, setWriteError] = useState("");
  const submitting = useRef(false);
  const eligible = flag && servingStates.includes(flag.state);

  useEffect(() => {
    const controller = new AbortController();
    getFlagDetail(key, controller.signal).then((data) => {
      if (!controller.signal.aborted) setFlag(data);
    }).catch((error) => {
      if (!controller.signal.aborted) setReadError(error.message || "Could not read flag.");
    });
    return () => controller.abort();
  }, [key, revision]);

  function refresh() {
    setFlag(null);
    setReadError("");
    setRevision((current) => current + 1);
  }

  function selectFlag(event) {
    setKey(event.target.value);
    setResult(null);
    setWriteError("");
    refresh();
  }

  async function run() {
    if (submitting.current || !eligible) return;
    submitting.current = true;
    setRunning(true);
    setWriteError("");
    setResult(null);
    try {
      const response = await runSimulation(key, scenario, batches);
      setResult({ ...response, scenario, batches, threshold: flag.guardrails?.consecutiveBreachesToTrip });
    } catch (error) {
      setWriteError(error.message || "No response from server.");
    } finally {
      refresh();
      setRunning(false);
      submitting.current = false;
    }
  }

  return (
    <>
      <section className="panel">
        <h2><SlidersHorizontal /> Simulation settings</h2>
        <div className="space-y-5 p-6">
          <div className="grid gap-5 md:grid-cols-[2fr_2fr_1fr]">
            <label>Feature flag
              <select value={key} disabled={running} onChange={selectFlag}>
                {flags.map((item) => <option key={item.key} value={item.key}>{item.name} ({item.key})</option>)}
              </select>
            </label>
            <label>Scenario
              <select value={scenario} disabled={running} onChange={(event) => setScenario(event.target.value)}>
                {Object.entries(scenarios).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label>Batches
              <select value={batches} disabled={running} onChange={(event) => setBatches(Number(event.target.value))}>
                {[1, 2, 3, 4, 5].map((count) => <option key={count}>{count}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {flag && <>
              <strong className="rounded-md bg-slate-100 px-3 py-1">{flag.state}</strong>
              <span>Consecutive breaches: {flag.runtime?.consecutiveBreaches ?? "—"} / {flag.guardrails?.consecutiveBreachesToTrip ?? "—"}</span>
            </>}
            {!flag && !readError && <span role="status">Checking flag state…</span>}
            {readError && <span role="alert" className="text-red-800">Could not refresh flag. {readError}</span>}
            {(flag || readError) && <button className={secondary} disabled={running} onClick={refresh}>Refresh flag</button>}
            <Link to={"/flags/" + encodeURIComponent(key)} className="font-semibold text-indigo-700 hover:underline">Flag details</Link>
            <DemoReset disabled={running} refresh={afterReset} />
          </div>
          {flag && !eligible && <p role="status">Only ACTIVE, WARNING and CANARY flags can receive traffic.</p>}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-amber-50 p-4">
            <p className="max-w-xl text-sm text-amber-950 wrap-anywhere">
              Running this simulation saves telemetry and can trip <strong>{key}</strong>. Use a disposable demo workspace.
            </p>
            <button onClick={run} disabled={!eligible || running}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              <Play size={16} /> {running ? "Running…" : "Run simulation"}
            </button>
          </div>
          {writeError && <p role="alert" className="text-red-800">
            {writeError} Batches may have been saved. Check flag details before starting another run.
          </p>}
        </div>
      </section>
      {result && <Results run={result} />}
      {flag && <TrafficCharts flag={flag} />}
    </>
  );
}

export default function LiveTraffic() {
  const [flags, setFlags] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [resetSaved, setResetSaved] = useState(false);

  function afterReset() {
    setResetSaved(true);
    setFlags(null);
    setFailed(false);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    listFlags(controller.signal).then((data) => {
      if (!controller.signal.aborted) setFlags(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-10 md:px-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Live traffic</h1>
        <p className="mt-2 text-slate-600">Send simulated requests and compare control and treatment measurements.</p>
      </div>
      {failed && <div role="alert" className="panel flex items-center gap-4 p-6">
        {resetSaved ? "Reset saved. Could not reload flags." : "Could not load flags. If reset was interrupted, confirm Reset demo again."}
        <button className={secondary} onClick={() => {
          setFailed(false);
          setAttempt((current) => current + 1);
        }}>Retry</button>
      </div>}
      {!flags && !failed && <p role="status">Loading flags…</p>}
      {flags?.length === 0 && <p>No flags available. Seed the demo workspace first.</p>}
      {(failed || flags?.length === 0) && <DemoReset refresh={afterReset} />}
      {flags?.length > 0 && <TrafficControls flags={flags} afterReset={afterReset} />}
    </main>
  );
}
