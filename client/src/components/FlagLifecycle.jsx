import { useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { transitionFlag } from "../api/client.js";

const actions = {
  enable: {
    label: "Enable", command: { targetState: "ACTIVE" },
    description: "Start serving this flag using its configured rollout and targeting rules."
  },
  kill: {
    label: "Manual kill", command: { targetState: "TRIPPED" },
    description: "Switch to fallback immediately. Restoring traffic requires acknowledgement and staged canary recovery."
  },
  start: {
    label: "Start canary at 5%", command: { targetState: "CANARY", canaryStage: 5, acknowledgeTrip: true },
    description: "Acknowledge the trip and resume treatment with a 5% canary cap."
  },
  advance: {
    label: "Advance to 25%", command: { targetState: "CANARY", canaryStage: 25 },
    description: "Raise the canary cap to 25%. Promotion requires a new healthy window at this stage."
  },
  promote: {
    label: "Promote to active", command: { targetState: "ACTIVE" },
    description: "End canary recovery and restore the saved rollout."
  }
};
const button = "rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const secondary = button + " border border-slate-300 bg-white hover:bg-slate-50";
const primary = button + " bg-indigo-600 text-white hover:bg-indigo-700";
const danger = button + " bg-red-700 text-white hover:bg-red-800";

function TransitionDialog({ action, flag, close, refresh }) {
  const dialog = useRef(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState("");

  useEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal();
    else node.open = true;
    node.querySelector("input")?.focus();
    return () => node.close?.();
  }, []);

  function dismiss() {
    if (submitting.current) return;
    dialog.current.close?.();
    close();
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current || error) return;
    const fields = new FormData(event.currentTarget);
    const actor = fields.get("actor").trim();
    const reason = fields.get("reason").trim();
    if (!actor || !reason || actor.length > 256 || reason.length > 256) {
      setValidation("Enter an actor and reason of 1–256 characters each.");
      return;
    }
    if (action.command.acknowledgeTrip && !fields.has("acknowledge")) {
      setValidation("Acknowledge the trip to start recovery.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setValidation("");
    try {
      await transitionFlag(flag.key, { ...action.command, actor, reason });
    } catch (failure) {
      submitting.current = false;
      setBusy(false);
      setError(failure.message || "No response from the server.");
      return;
    }
    if (dialog.current?.isConnected) {
      dialog.current.close?.();
      close();
      refresh(true);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="transition-heading" aria-describedby="transition-effect"
      className="panel m-auto max-h-[90dvh] w-[min(32rem,94vw)] overflow-auto backdrop:bg-slate-900/50"
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          dismiss();
        }
      }}>
      <form onSubmit={submit}>
        <h2 id="transition-heading" className="wrap-anywhere">{action.label} · {flag.key}</h2>
        <div className="space-y-4 p-6 text-sm">
          <p id="transition-effect">{action.description}
            {action === actions.promote && flag.savedRolloutPercent != null && (
              <strong> Saved rollout: {flag.savedRolloutPercent}%.</strong>
            )}
          </p>
          <fieldset disabled={busy || Boolean(error)} className="grid gap-4">
            <label>Actor<input name="actor" required maxLength={256} /></label>
            <label>Reason<textarea name="reason" rows={3} required maxLength={256} /></label>
            {action.command.acknowledgeTrip && (
              <label className="flex items-center gap-2">
                <input name="acknowledge" type="checkbox" required className="mt-0! size-4! accent-indigo-600" />
                I acknowledge the trip and want to start recovery.
              </label>
            )}
          </fieldset>
          {validation && <p role="alert" className="text-red-800">{validation}</p>}
          {error && <p role="alert" className="text-red-800">
            {error} Refresh the current state before taking another action.
          </p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={secondary} disabled={busy} onClick={dismiss}>Cancel</button>
            {error ? (
              <button type="button" className={primary} onClick={() => {
                dismiss();
                refresh(false);
              }}>Refresh state</button>
            ) : (
              <button type="submit" className={action === actions.kill ? danger : primary}
                disabled={busy} aria-busy={busy}>Confirm transition</button>
            )}
          </div>
        </div>
      </form>
    </dialog>
  );
}

export default function FlagLifecycle({ flag, overview = false, refresh }) {
  const [action, setAction] = useState(null);
  const trigger = useRef(null);
  const serving = ["ACTIVE", "WARNING", "CANARY"].includes(flag.state);
  const paused = flag.state === "OFF" && flag.runtime?.recoveryPaused;
  const healthy = flag.runtime?.canaryHealthyWindows ?? 0;

  function control(item, disabled = false) {
    return (
      <button type="button" disabled={disabled}
        aria-label={overview ? item.label + " for " + flag.key : undefined}
        className={item === actions.kill ? danger : primary}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          setAction(item);
        }}>{item.label}</button>
    );
  }

  return (
    <>
      {serving && control(actions.kill)}
      {!overview && !paused && ["DRAFT", "OFF"].includes(flag.state) && control(actions.enable)}
      {!overview && (flag.state === "TRIPPED" || paused) && (
        <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          <LockKeyhole size={18} aria-hidden="true" />
          <p className="grow">{paused ? "Recovery paused. Acknowledge the trip to restart at 5%."
            : "Fallback locked. Acknowledge the trip to begin recovery."}</p>
          {control(actions.start)}
        </div>
      )}
      {!overview && flag.state === "CANARY" && (
        <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-indigo-50 p-4 text-sm">
          <div className="grow">
            <p className="font-semibold">Healthy windows at this stage: {healthy}</p>
            {healthy < 1 && <p>One healthy window at the current stage is required to proceed.</p>}
          </div>
          <button type="button" className={secondary} onClick={() => refresh(false)}>Refresh evidence</button>
          {flag.canaryStage === 5 && control(actions.advance, healthy < 1)}
          {flag.canaryStage === 25 && control(actions.promote, healthy < 1)}
        </div>
      )}
      {action && <TransitionDialog flag={flag} action={action} refresh={refresh} close={() => {
        setAction(null);
        trigger.current?.focus();
      }} />}
    </>
  );
}
