import { GitBranch, ListOrdered } from "lucide-react";

export default function TraceViewer({ decision, busy }) {
  return (
    <section className="panel flex flex-col" aria-live="polite">
      <h2><ListOrdered /> Decision trace</h2>
      {!decision ? (
        <div className="grid min-h-72 flex-1 place-content-center justify-items-center p-6 text-center">
          <div className="mb-6 rounded-2xl bg-indigo-100 p-4 text-indigo-600 ring-8 ring-indigo-50">
            <GitBranch size={32} />
          </div>
          <h3 className="font-semibold">{busy ? "Waiting for the server" : "No preview yet"}</h3>
          <p className="mt-2 max-w-xs text-sm text-slate-500">
            {busy ? "Evaluating the selected flag…" : "Run a preview to see the returned value and each step of the decision."}
          </p>
        </div>
      ) : (
        <div className="p-6 [overflow-wrap:anywhere]">
          <div className="rounded-xl bg-indigo-50 p-5 text-indigo-950">
            <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold uppercase tracking-wider">
              <span>{decision.variant}</span><span>{decision.flagState}</span>
            </div>
            <h3 className="my-2 text-2xl font-bold">{decision.value}</h3>
            <code className="text-xs">{decision.reason}</code>
          </div>
          <dl className="my-6 grid grid-cols-2 border-b border-slate-200 pb-5 text-sm text-slate-600">
            <div><dt>Hash bucket</dt><dd>{decision.bucket ?? "Unused"}</dd></div>
            <div><dt>Effective rollout</dt><dd>{decision.effectivePercent == null ? "Unused" : decision.effectivePercent + "%"}</dd></div>
          </dl>
          <ol className="list-decimal space-y-4 pl-5 text-sm marker:font-bold marker:text-indigo-600">
            {decision.trace.map((step, index) => <li className="pl-2" key={index}>{step}</li>)}
          </ol>
        </div>
      )}
    </section>
  );
}
