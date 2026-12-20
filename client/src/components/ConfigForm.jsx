import { useRef, useState } from "react";
import { updateFlag } from "../api/client.js";

export default function ConfigForm({ flag, title, changes, onSaved, cancel, children }) {
  const [error, setError] = useState("");
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const fields = new FormData(event.currentTarget);
    try {
      const patch = changes(fields);
      if (!Object.keys(patch).length) throw new Error("No changes to save.");
      const actor = fields.get("actor").trim();
      const reason = fields.get("reason").trim();
      if (!actor) throw new Error("Enter an actor.");
      pending.current = true;
      setBusy(true);
      setError("");
      await updateFlag(flag.key, { ...patch, actor, ...(reason && { reason }) });
    } catch (failure) {
      setError(failure.message);
      pending.current = false;
      setBusy(false);
      return;
    }
    onSaved();
  }

  return (
    <form className="panel w-full" onSubmit={submit}>
      <h2>Edit {title} · {flag.key}</h2>
      <fieldset disabled={busy} className="grid min-w-0 gap-4 p-5">
        {flag.state === "CANARY" && <p className="text-amber-900">Saving resets healthy windows at this canary stage.</p>}
        {children}
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Actor<input defaultValue="local" name="actor" required maxLength={256} /></label>
          <label>Reason (optional)<input name="reason" maxLength={256} /></label>
        </div>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" onClick={cancel}>Cancel</button>
          <button className="rounded-lg bg-indigo-600 px-4 py-2 text-white">Save {title}</button>
        </div>
      </fieldset>
    </form>
  );
}
