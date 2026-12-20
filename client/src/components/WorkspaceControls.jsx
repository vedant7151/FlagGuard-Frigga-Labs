import { useEffect, useRef, useState } from "react";
import { resetDemo, setEmergency } from "../api/client.js";

const button = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50";

function Confirmation({ title, children, close, save, refresh }) {
  const ref = useRef(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const node = ref.current;
    if (node.showModal) node.showModal();
    else node.open = true;
    node.querySelector("input").focus();
    return () => node.close?.();
  }, []);

  function cancel() {
    if (pending.current) return;
    ref.current.close?.();
    close();
  }

  async function submit(event) {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const actor = data.get("actor").trim();
    if (!actor) return setError("Enter an actor.");
    pending.current = true;
    setBusy(true);
    try {
      await save(actor, data);
    } catch (failure) {
      pending.current = false;
      setBusy(false);
      setError(failure.message || "Check workspace state before trying again.");
      return;
    }
    if (ref.current?.isConnected) {
      ref.current.close?.();
      close();
      refresh(true);
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="workspace-title"
      className="panel m-auto max-h-[90dvh] w-[min(30rem,94vw)] overflow-auto backdrop:bg-slate-900/50"
      onCancel={(event) => { event.preventDefault(); cancel(); }}>
      <form onSubmit={submit}>
        <h2 id="workspace-title">{title}</h2>
        <fieldset disabled={busy} className="grid gap-4 p-5 text-sm">
          <label>Actor<input name="actor" required maxLength={256} /></label>
          {children}
          {error && <p role="alert" className="text-red-800">{error}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={button} onClick={cancel}>Cancel</button>
            <button className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white">Confirm change</button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

export function DemoReset({ refresh, disabled = false }) {
  const [open, setOpen] = useState(false);
  function save(actor, data) {
    const confirmation = data.get("confirm");
    if (confirmation !== "RESET_SHOPFLOW") throw new Error("Confirmation does not match.");
    return resetDemo(actor, confirmation);
  }
  return (
    <>
      <button className={button + " text-red-800"} disabled={disabled} onClick={() => setOpen(true)}>Reset demo</button>
      {open && <Confirmation title="Reset demo workspace" close={() => setOpen(false)} save={save} refresh={refresh}>
        <p>This replaces settings, measurements and audit history for new-checkout-flow, ai-recommendations, smart-search and express-refunds. Custom flags and their history survive.</p>
        <p>Workspace defaults are restored and emergency mode is disabled. This cannot be undone.</p>
        <label>Type RESET_SHOPFLOW to confirm<input name="confirm" required pattern="RESET_SHOPFLOW" autoComplete="off" /></label>
      </Confirmation>}
    </>
  );
}

export default function WorkspaceControls({ flags, enabled, refresh }) {
  const [open, setOpen] = useState(false);
  const relevant = flags.filter((flag) => flag.criticality === "non-critical");
  const fallback = relevant.filter((flag) => ["OFF", "TRIPPED", "ARCHIVED"].includes(flag.state)).length;
  const title = enabled ? "Disable emergency mode" : "Enable emergency mode";
  const impact = (relevant.length - fallback) + " potentially affected · " + fallback + " already in fallback by state";

  function save(actor, data) {
    const reason = data.get("reason").trim();
    if (!reason) throw new Error("Enter a reason.");
    return setEmergency({ enabled: !enabled, actor, reason });
  }

  return (
    <>
      <button className={button} onClick={() => setOpen(true)}>{title}</button>
      <p className="w-full text-sm">Non-critical flags · {impact}</p>
      {open && <Confirmation title={title} close={() => setOpen(false)} save={save} refresh={refresh}>
        <p>{enabled ? "Resume normal evaluation for non-critical flags." : "Force fallback for every non-critical flag, including allowed users."} Critical flags keep their own guardrails.</p>
        <p>{impact}</p>
        <label>Reason<textarea name="reason" required maxLength={256} /></label>
      </Confirmation>}
    </>
  );
}
