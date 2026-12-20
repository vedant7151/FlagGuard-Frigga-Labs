import { useEffect, useRef, useState } from "react";
import { Play, SlidersHorizontal, ShieldCheck } from "lucide-react";
import { listFlags, preview } from "../api/client.js";
import TraceViewer from "../components/TraceViewer.jsx";

function readContext(form) {
  const { attributes, ...fields } = Object.fromEntries(new FormData(form));
  const custom = JSON.parse(attributes.trim() || "{}");
  if (!custom || typeof custom !== "object" || Array.isArray(custom) ||
      Object.keys(fields).some((key) => Object.hasOwn(custom, key))) {
    throw new Error("Invalid attributes");
  }
  for (const [key, value] of Object.entries(fields)) {
    if (value.trim()) custom[key] = value.trim();
  }
  return custom;
}

export default function Simulator() {
  const [flags, setFlags] = useState([]);
  const [key, setKey] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [decision, setDecision] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    listFlags(controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      if (!items.length) return setLoadError("No flags available. Run npm run seed first.");
      setFlags(items);
      setKey(items.find((item) => item.key === "new-checkout-flow")?.key ?? items[0].key);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Could not load flags. Check the API and reload.");
    });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, []);

  function clearPreview() {
    pending.current?.abort();
    setBusy(false);
    setDecision(null);
    setError("");
  }

  async function run(event) {
    event.preventDefault();
    clearPreview();
    let context;
    try {
      context = readContext(event.currentTarget);
    } catch {
      setError("Enter a JSON object without userId, plan or region. Use the fields above for those values.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const result = await preview(key, context, controller.signal);
      if (!controller.signal.aborted) setDecision(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 md:px-10">
      <div className="preview-title">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Preview as User</h1>
          <p className="mt-2 text-slate-600">See which variant a user receives and why.</p>
        </div>
        <span className="readonly"><ShieldCheck size={16} /> Read-only preview</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[5fr_7fr]">
        <form className="panel settings" onSubmit={run} onChange={clearPreview}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              if (key && !busy) event.currentTarget.requestSubmit();
            }
          }}>
          <h2><SlidersHorizontal /> Preview settings</h2>
          <div className="grid gap-5 p-6">
            <label>Feature flag
              <select disabled={!flags.length} value={key} onChange={(e) => setKey(e.target.value)}>
                {!flags.length && <option>{loadError ? "Unavailable" : "Loading flags…"}</option>}
                {flags.map((flag) => <option key={flag.key}>{flag.key}</option>)}
              </select>
            </label>
            <label>User ID<input name="userId" placeholder="qa_user_1" /></label>
            <div className="grid grid-cols-2 gap-4">
              <label>Plan<input name="plan" placeholder="pro" /></label>
              <label>Region<input name="region" placeholder="IN" /></label>
            </div>
            <label>Custom attributes <span className="text-slate-500 font-normal">(JSON)</span>
              <textarea name="attributes" rows={3} spellCheck="false" placeholder={'{ "beta": true }'} />
            </label>
            {(loadError || error) && <p role="alert" className="text-sm text-red-700">{loadError || error}</p>}
            <button disabled={!key || busy} className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
              <Play size={16} fill="currentColor" />{busy ? "Evaluating…" : "Run preview"}
              <kbd aria-hidden="true">Ctrl + Enter</kbd>
            </button>
          </div>
        </form>
        <TraceViewer decision={decision} busy={busy} />
      </div>
    </main>
  );
}
