import { useRef, useState } from "react";
import { apiBase } from "../api/client.js";

export function buildCommand(key, base = apiBase) {
  const url = new URL(base, window.location.href);
  url.username = "";
  url.password = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/\/$/, "") + "/evaluate";
  url.search = new URLSearchParams({ flag: key, userId: "demo-user" }).toString();
  return "curl '" + url.href.replaceAll("'", "%27") + "'";
}

export default function EvaluationCommand({ flagKey }) {
  const [status, setStatus] = useState("");
  const field = useRef(null);
  const command = buildCommand(flagKey);
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setStatus("Copied");
    } catch {
      field.current?.select();
      setStatus("Copy manually with Ctrl+C or Command+C.");
    }
  }
  return (
    <section className="panel">
      <h2>Evaluate a sample user</h2>
      <div className="space-y-3 p-5">
        <textarea aria-label="Shell command" value={command} readOnly rows={2} />
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-white" onClick={copy}>Copy command</button>
        <span className="ml-3 text-sm" aria-live="polite">{status}</span>
      </div>
    </section>
  );
}
