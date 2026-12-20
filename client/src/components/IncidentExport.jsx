import { useEffect, useRef, useState } from "react";
import { listAuditEvents } from "../api/client.js";
import { formatIncident } from "./incidentSummary.js";

function download(text, format) {
  const type = format === "json" ? "application/json" : "text/markdown";
  const url = URL.createObjectURL(new Blob([text], { type: type + ";charset=utf-8" }));
  const anchor = document.createElement("a");
  try {
    anchor.href = url;
    anchor.download = "flagguard-incident." + format;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export default function IncidentExport({ query, events, nextBefore, disabled }) {
  const active = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setBusy(false);
    setError("");
    setNotice("");
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [query]);

  async function exportAll(format) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const filters = {};
      for (const key of ["flagKey", "action", "source"]) if (query[key]) filters[key] = query[key];
      const rows = [...events];
      const seen = new Set([query.before]);
      let before = nextBefore;
      while (before !== null) {
        if (!before || seen.has(before)) throw new Error("Invalid or repeated page cursor.");
        seen.add(before);
        const page = await listAuditEvents({ ...filters, before }, controller.signal);
        if (controller.signal.aborted) return;
        rows.push(...page.events);
        before = page.nextBefore;
      }
      download(formatIncident(rows, filters, format), format);
      setNotice("Exported " + rows.length + (rows.length === 1 ? " event." : " events."));
    } catch (failure) {
      if (!controller.signal.aborted) setError("Export failed. " + failure.message);
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
      <p className="mr-auto text-slate-600">All events matching applied filters · excludes raw snapshots</p>
      {["md", "json"].map((format) => (
        <button key={format} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold disabled:opacity-50"
          disabled={busy || disabled || !events.length} onClick={() => exportAll(format)}>
          Export {format === "json" ? "JSON" : "Markdown"}
        </button>
      ))}
      {error && <p role="alert" className="w-full text-red-800">{error}</p>}
      {(busy || notice) && <p role="status" className="w-full">{busy ? "Reading remaining events…" : notice}</p>}
    </div>
  );
}
