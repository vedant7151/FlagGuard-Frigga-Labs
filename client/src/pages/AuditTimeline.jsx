import { useEffect, useState } from "react";
import { History, SlidersHorizontal } from "lucide-react";
import { listAuditEvents } from "../api/client.js";
import IncidentExport from "../components/IncidentExport.jsx";

const button = "rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50";
const fields = [
  ["flagKey", "Flag key", "cart-demo"],
  ["action", "Action", "ROLLOUT_CHANGED"],
  ["source", "Source", "manual"]
];

function AuditEvent({ event }) {
  const details = [
    ["Before", event.before], ["After", event.after], ["Metadata", event.metadata]
  ].filter(([, value]) => value != null);

  return (
    <article className="relative min-w-0 py-5 pl-7 wrap-anywhere">
      <span className="absolute top-7 -left-1.5 size-3 rounded-full bg-indigo-500 ring-4 ring-white" />
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{event.flagKey ?? "Workspace"}</h3>
        <span className="rounded bg-indigo-50 px-2 py-1 font-mono text-xs text-indigo-800">{event.action}</span>
        {event.isConfigChange && <span className="text-xs font-medium text-teal-800">Configuration change</span>}
        <time className="text-sm text-slate-500 sm:ml-auto" dateTime={event.createdAt}>
          {new Date(event.createdAt).toLocaleString()}
        </time>
      </div>
      {event.summary && <p className="mt-2">{event.summary}</p>}
      {event.correlation && (
        <div className="mt-3 rounded-lg border-l-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">{event.action === "AUTO_TRIPPED"
            ? "Preceding change · " + (event.correlation.summary || "Configuration updated")
            : "Linked to " + event.correlation.tripCount + " automatic trip(s)"}</p>
          <p>Change reference {event.correlation.changeRef} · Timing alone does not establish cause.</p>
        </div>
      )}
      <p className="mt-1 text-sm text-slate-600">{event.actor} · {event.source}</p>
      {details.length > 0 && (
        <details className="mt-3">
          <summary className="w-fit cursor-pointer text-sm font-semibold text-indigo-700">View details</summary>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-lg bg-slate-950 p-4 text-slate-100">
                <h4 className="mb-2 text-sm font-medium text-indigo-200">{label}</h4>
                <pre className="max-h-80 overflow-auto text-xs" tabIndex={0}>{JSON.stringify(value, null, 2)}</pre>
              </div>
            ))}
          </div>
        </details>
      )}
    </article>
  );
}

export default function AuditTimeline() {
  const [query, setQuery] = useState({});
  const [events, setEvents] = useState([]);
  const [nextBefore, setNextBefore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    listAuditEvents(query, controller.signal).then((page) => {
      if (controller.signal.aborted) return;
      setEvents((previous) => query.before ? [...previous, ...page.events] : page.events);
      setNextBefore(page.nextBefore);
      setLoading(false);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setError(failure.message || "Could not load audit history.");
      setLoading(false);
    });
    return () => controller.abort();
  }, [query]);

  function load(params) {
    if (!params.before) {
      setEvents([]);
      setNextBefore(null);
    }
    setLoading(true);
    setError("");
    setQuery(params);
  }

  function applyFilters(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    load(Object.fromEntries(fields.map(([name]) => [name, data.get(name).trim()])));
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 md:px-10">
      <h1 className="text-3xl font-bold tracking-tight">Audit timeline</h1>
      <p className="mt-2 mb-8 text-slate-600">Review flag and workspace changes, newest first. Times are local.</p>
      <form className="panel" onSubmit={applyFilters} onReset={() => load({})}>
        <h2><SlidersHorizontal /> Filter events</h2>
        <div className="grid items-end gap-4 p-6 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr_auto]">
          {fields.map(([name, label, placeholder]) => (
            <label key={name}>{label}
              <input name={name} placeholder={placeholder} maxLength={64} autoCapitalize="none" spellCheck={false} />
            </label>
          ))}
          <div className="flex gap-2">
            <button className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">Apply filters</button>
            <button className={button} type="reset">Clear</button>
          </div>
        </div>
      </form>
      <IncidentExport query={query} events={events} nextBefore={nextBefore} disabled={loading} />
      <section className="panel mt-6" aria-labelledby="history">
        <h2 id="history"><History /> Event history</h2>
        <div className="px-6 py-2">
          <div className="ml-1.5 divide-y divide-slate-100 border-l border-slate-200">
            {events.map((event, index) => (
              <AuditEvent key={index} event={event} />
            ))}
          </div>
          {loading && <p role="status" className="py-6 text-slate-600">Loading events…</p>}
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-4 py-5 text-red-800">
              {error}
              <button className={button} onClick={() => load({ ...query })}>Retry</button>
            </div>
          )}
          {!loading && !error && !events.length && (
            <div className="py-10 text-center">
              <p className="font-semibold">No events found</p>
              <p className="mt-1 text-sm text-slate-600">Check spelling and capitalization or clear the filters.</p>
            </div>
          )}
          {!loading && !error && nextBefore && (
            <button className={button + " my-4 w-full"} onClick={() => load({ ...query, before: nextBefore })}>
              Load older events
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
