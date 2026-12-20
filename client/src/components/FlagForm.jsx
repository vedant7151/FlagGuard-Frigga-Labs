import { useEffect, useRef, useState } from "react";
import { archiveFlag, createFlag, updateFlag } from "../api/client.js";

const actions = {
  create: ["Create flag", "Create draft"],
  edit: ["Edit flag", "Save changes"],
  archive: ["Archive flag", "Confirm archive"]
};
const labels = {
  name: "Name", owner: "Owner", description: "Description", criticality: "Criticality",
  controlValue: "Control value", treatmentValue: "Treatment value", fallbackValue: "Fallback value"
};
const button = "rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const neutral = button + " border border-slate-300 bg-white hover:bg-slate-50";
const primary = button + " bg-indigo-600 text-white hover:bg-indigo-700";

function initialValues(flag) {
  const values = { key: flag?.key ?? "", actor: "local", reason: "" };
  for (const field of Object.keys(labels)) values[field] = flag?.[field] ?? "";
  values.criticality ||= "non-critical";
  return values;
}

function FlagDialog({ mode, flag, onClose, onSaved }) {
  const dialog = useRef(null);
  const pending = useRef(false);
  const [values, setValues] = useState(() => initialValues(flag));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const creating = mode === "create";
  const archiving = mode === "archive";
  const [title, submitLabel] = actions[mode];

  useEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal();
    else node.open = true;
    node.querySelector("input")?.focus();
    return () => node.close?.();
  }, []);

  const changes = {};
  if (!archiving) {
    for (const field of Object.keys(labels)) {
      const raw = values[field];
      const value = field === "description" ? raw : raw.trim();
      if (creating) {
        if (value.trim()) changes[field] = value;
      } else if (raw !== (flag[field] ?? "") && value !== (flag[field] ?? "")) {
        changes[field] = value;
      }
    }
  }

  function change(event) {
    const { name, value } = event.target;
    setValues((previous) => ({ ...previous, [name]: value }));
    setError("");
  }

  function input(name, label, required = true) {
    return (
      <label>{label}
        <input name={name} value={values[name]} onChange={change} required={required}
          maxLength={name === "key" ? 64 : 256} />
      </label>
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const key = values.key;
    if (creating && (key.length < 3 || key.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key))) {
      return setError("Use 3–64 lowercase letters or digits separated by single hyphens.");
    }
    if (!archiving) {
      for (const field of ["name", "controlValue", "treatmentValue", "fallbackValue"]) {
        if (!values[field].trim()) return setError(labels[field] + " is required.");
      }
      if (flag?.owner && !values.owner.trim()) return setError("An existing owner cannot be cleared.");
      if (!creating && !Object.keys(changes).length) return;
    }
    const actor = values.actor.trim();
    if (!actor) return setError("Actor is required.");
    const reason = values.reason.trim();
    const attribution = reason ? { actor, reason } : { actor };
    pending.current = true;
    setBusy(true);
    setError("");
    let saved;
    try {
      if (creating) saved = await createFlag({ key, ...changes, ...attribution });
      else if (archiving) saved = await archiveFlag(key, attribution);
      else saved = await updateFlag(key, { ...changes, ...attribution });
    } catch (failure) {
      pending.current = false;
      setBusy(false);
      setError(failure.message || "Could not confirm the change. Check the flag before retrying.");
      return;
    }
    if (dialog.current?.isConnected) {
      dialog.current.close?.();
      onClose();
      onSaved(saved);
    }
  }

  function cancel() {
    if (pending.current) return;
    dialog.current.close?.();
    onClose();
  }

  return (
    <dialog ref={dialog} aria-labelledby="flag-dialog-title"
      className="panel m-auto max-h-[90dvh] w-[min(38rem,94vw)] overflow-y-auto backdrop:bg-slate-900/50"
      onCancel={(event) => { event.preventDefault(); cancel(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}>
      <form onSubmit={submit}>
        <h2 id="flag-dialog-title">{title}</h2>
        <fieldset disabled={busy} className="grid min-w-0 gap-4 p-6 sm:grid-cols-2">
          <div className="space-y-2 text-sm text-slate-700 sm:col-span-2">
            {creating && <p>New flags start in DRAFT with 0% rollout. The key is permanent.</p>}
            {archiving && <p className="wrap-anywhere">Archive {flag.key}? This stops serving the flag and makes it read-only. Audit history is preserved.</p>}
            {mode === "edit" && <>
              <p className="wrap-anywhere">Editing {flag.key}. Changes can affect evaluations immediately.</p>
              {flag.state === "CANARY" && <p className="font-semibold text-amber-900">Saving resets the healthy window count for this canary stage.</p>}
            </>}
          </div>
          {!archiving && <>
            {creating && input("key", "Flag key")}
            {input("name", labels.name)}
            <label>Criticality
              <select name="criticality" value={values.criticality} onChange={change}>
                <option value="non-critical">Non-critical</option>
                <option value="critical">Critical</option>
              </select>
            </label>
            {input("controlValue", labels.controlValue)}
            {input("treatmentValue", labels.treatmentValue)}
            {input("fallbackValue", labels.fallbackValue)}
            <div>
              {input("owner", labels.owner, Boolean(flag?.owner))}
              {flag?.owner && <p className="mt-1 text-xs text-slate-600">Replace the existing owner or keep it. It cannot be cleared.</p>}
            </div>
            <label className="sm:col-span-2">Description
              <textarea name="description" value={values.description} onChange={change} maxLength={2000} rows={2} />
            </label>
          </>}
          {input("actor", "Actor")}
          {input("reason", "Reason", false)}
          <p className="text-xs text-slate-600 sm:col-span-2">Reason is optional. Actor is recorded in the audit log.</p>
        </fieldset>
        {error && <p role="alert" className="px-6 pb-4 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
          <button type="button" className={neutral} disabled={busy} onClick={cancel}>Cancel</button>
          <button className={archiving ? button + " bg-red-700 text-white" : primary}
            disabled={busy || (mode === "edit" && !Object.keys(changes).length)}>
            {busy ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function FlagForm({ mode, flag, onSaved }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <>
      <button type="button" ref={trigger} className={mode === "archive" ? neutral + " text-red-700" : primary}
        onClick={() => setOpen(true)}>{actions[mode][0]}</button>
      {open && <FlagDialog mode={mode} flag={flag} onClose={close} onSaved={onSaved} />}
    </>
  );
}
