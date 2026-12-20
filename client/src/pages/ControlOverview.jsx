import { useEffect, useState } from "react";
import { Flag, RefreshCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import FlagForm from "../components/FlagForm.jsx";
import FlagLifecycle from "../components/FlagLifecycle.jsx";
import WorkspaceControls, { DemoReset } from "../components/WorkspaceControls.jsx";
import { loadOverview } from "../api/client.js";

const button = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50";
const tones = {
  ACTIVE: "bg-emerald-50 text-emerald-800",
  CANARY: "bg-indigo-50 text-indigo-800",
  WARNING: "bg-amber-50 text-amber-900",
  TRIPPED: "bg-red-50 text-red-800"
};

function WorkspaceSummary({ workspace, flags, refresh }) {
  const { summary, emergencyDegradeMode, emergencyReason } = workspace;
  const { byState, byCriticality } = summary;
  const totals = [
    ["Total flags", summary.total], ["Active", byState.ACTIVE], ["Warning", byState.WARNING],
    ["Tripped", byState.TRIPPED], ["Canary", byState.CANARY],
    ["Non-critical", byCriticality["non-critical"]], ["Archived", summary.archived]
  ];
  return (
    <section aria-label="Workspace summary" className="my-6">
      <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-5 py-4 ${
        emergencyDegradeMode ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-white"
      }`}>
        <h2 className="mr-auto font-semibold">{workspace.name}</h2>
        <strong className="text-sm">Emergency mode {emergencyDegradeMode ? "on" : "off"}</strong>
        <WorkspaceControls flags={flags} enabled={emergencyDegradeMode} refresh={refresh} />
        {emergencyDegradeMode && emergencyReason && <p className="w-full wrap-anywhere">{emergencyReason}</p>}
      </div>
      <dl className="panel totals mt-4 grid grid-cols-2 gap-4 p-5 sm:grid-cols-4 lg:grid-cols-7">
        {totals.map(([label, count]) => (
          <div key={label}>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className="text-2xl tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function FlagRow({ flag, refresh }) {
  const delta = flag.errorDeltaPercent;
  return (
    <li className="grid items-center gap-3 px-6 py-5 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_8rem]">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="font-semibold">
          <Link to={"/flags/" + encodeURIComponent(flag.key)} className="text-indigo-700 hover:underline">
            {flag.name}
          </Link>
        </h3>
        <code className="text-xs text-slate-600">{flag.key}</code>
        <p className="mt-1 text-xs tabular-nums text-slate-600" title="Latest treatment minus control error rate in percentage points">
          Error delta {delta == null ? "unavailable" : (delta > 0 ? "+" : "") + Number(delta.toFixed(3)) + " pp"}
        </p>
      </div>
      <div>
        <span className={`rounded-md px-2 py-1 text-xs font-bold ${tones[flag.state] ?? "bg-slate-100 text-slate-700"}`}>
          {flag.state}
        </span>
        {flag.stale && <span className="ml-2 text-xs font-semibold text-amber-800">Stale</span>}
      </div>
      <span className="text-sm text-slate-700">{flag.criticality}</span>
      <div className="text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-slate-600">Rollout</span>
          <strong>{flag.rolloutPercent}%</strong>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-indigo-600" style={{ width: flag.rolloutPercent + "%" }} />
        </div>
        {flag.canaryStage != null && <p className="mt-1 text-xs text-indigo-800">Canary stage {flag.canaryStage}%</p>}
      </div>
      <FlagLifecycle flag={flag} overview refresh={refresh} />
    </li>
  );
}

const defaults = { search: "", state: "", criticality: "", stale: false };

function FlagList({ flags, states, filters, setFilters, refresh }) {
  const search = filters.search.trim().toLowerCase();
  const visible = flags.filter((flag) =>
    (flag.name.toLowerCase().includes(search) || flag.key.toLowerCase().includes(search)) &&
    (!filters.state || filters.state === flag.state) &&
    (!filters.criticality || filters.criticality === flag.criticality) &&
    (!filters.stale || flag.stale)
  );

  function change(event) {
    const { name, value, checked, type } = event.target;
    setFilters({ ...filters, [name]: type === "checkbox" ? checked : value });
  }

  return (
    <section className="panel">
      <h2><Flag /> Flags <span className="ml-auto text-sm text-slate-500">{visible.length} of {flags.length}</span></h2>
      <div className="grid items-end gap-4 border-b border-slate-200 p-6 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto_auto]">
        <label>Search flags
          <input type="search" name="search" placeholder="Name or key" value={filters.search} onChange={change} />
        </label>
        <label>State
          <select name="state" value={filters.state} onChange={change}>
            <option value="">All states</option>
            {states.map((state) => <option key={state}>{state}</option>)}
          </select>
        </label>
        <label>Criticality
          <select name="criticality" value={filters.criticality} onChange={change}>
            <option value="">All levels</option>
            <option value="critical">Critical flags</option>
            <option value="non-critical">Non-critical flags</option>
          </select>
        </label>
        <label className="flex items-center gap-2 py-3">
          <input type="checkbox" name="stale" className="mt-0! size-4! accent-indigo-600" checked={filters.stale} onChange={change} />
          Stale only
        </label>
        <button className={button} onClick={() => setFilters(defaults)}>Clear filters</button>
      </div>
      {visible.length ? (
        <ul className="divide-y divide-slate-100">
          {visible.map((flag) => <FlagRow key={flag.key} flag={flag} refresh={refresh} />)}
        </ul>
      ) : <p className="p-10 text-center">{flags.length ? "No matching flags" : "No flags yet"}</p>}
    </section>
  );
}

export default function ControlOverview() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState(defaults);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadOverview(controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch(() => {
      if (controller.signal.aborted) return;
      controller.abort();
      setFailed(true);
    });
    return () => controller.abort();
  }, [version]);

  function refresh(confirmed = false) {
    setSaved(confirmed);
    setData(null);
    setFailed(false);
    setVersion((current) => current + 1);
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 md:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Control overview</h1>
        {(data || failed) && <DemoReset refresh={refresh} />}
        {data && <div className="flex flex-wrap items-center gap-3">
          <button className={button + " flex items-center gap-2"} onClick={() => refresh()}>
            <RefreshCw size={16} /> Refresh
          </button>
          <FlagForm mode="create" onSaved={(flag) => navigate("/flags/" + encodeURIComponent(flag.key), {
            state: { createdKey: flag.key }
          })} />
        </div>}
      </div>
      {failed && <div role="alert" className="panel mt-6 flex flex-wrap items-center gap-4 p-6">
        {saved ? "Change saved. Could not refresh the workspace and flags." : "Could not load the workspace and flags. Check the API connection. If reset was interrupted, confirm Reset demo again."}
        <button className={button} onClick={() => refresh(saved)}>Retry</button>
      </div>}
      {!data && !failed && <p role="status" className="mt-6">Loading overview…</p>}
      {data && <>
        <WorkspaceSummary workspace={data.workspace} flags={data.flags} refresh={refresh} />
        <FlagList flags={data.flags} states={Object.keys(data.workspace.summary.byState)}
          filters={filters} setFilters={setFilters} refresh={refresh} />
      </>}
    </main>
  );
}
