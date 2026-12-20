import { useState } from "react";
import ConfigForm from "./ConfigForm.jsx";
import RuleBuilder, { draftRules, parseRules } from "./RuleBuilder.jsx";

const lists = [["allowUserIds", "Allowed"], ["blockUserIds", "Blocked"]];

function Editor({ flag, onSaved, cancel }) {
  const [rules, setRules] = useState(() => draftRules(flag.rules));
  const [percent, setPercent] = useState(String(flag.rolloutPercent));
  const [ids, setIds] = useState(() => Object.fromEntries(lists.map(([key]) =>
    [key, (flag.overrides?.[key] ?? []).join("\n")])));
  const locked = ["TRIPPED", "CANARY"].includes(flag.state) || flag.runtime?.recoveryPaused;

  function changes() {
    const patch = {};
    if (JSON.stringify(rules) !== JSON.stringify(draftRules(flag.rules))) patch.rules = parseRules(rules);
    if (!locked && Number(percent) !== flag.rolloutPercent) patch.rolloutPercent = Number(percent);
    const overrides = {};
    for (const [key] of lists) {
      const original = flag.overrides?.[key] ?? [];
      if (ids[key] === original.join("\n")) continue;
      const values = [...new Set(ids[key].split("\n").map((id) => id.trim()).filter(Boolean))];
      if (values.some((id) => id.length > 256)) throw new Error("User IDs must be at most 256 characters.");
      if (JSON.stringify(original) !== JSON.stringify(values)) overrides[key] = values;
    }
    if (Object.keys(overrides).length) patch.overrides = overrides;
    return patch;
  }

  return (
    <ConfigForm title="targeting" {...{ flag, onSaved, cancel, changes }}>
      <div className="grid items-end gap-4 sm:grid-cols-[1fr_10rem]">
        <label>Rollout
          <input type="range" min="0" max="100" disabled={locked} value={percent || 0}
            onChange={(event) => setPercent(event.target.value)} />
        </label>
        <label>Rollout percent
          <input type="number" required min="0" max="100" step="1" disabled={locked} value={percent}
            onChange={(event) => setPercent(event.target.value)} />
        </label>
      </div>
      {locked && <p>Rollout is locked during a trip or recovery.</p>}
      <p className="text-sm">Enter one ID per line. Blocked IDs take precedence over allowed IDs.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {lists.map(([key, label]) => (
          <div key={key}>
            <label>{label} user IDs
              <textarea rows={4} value={ids[key]} onChange={(event) => setIds({ ...ids, [key]: event.target.value })} />
            </label>
            <button type="button" className="text-sm text-indigo-700" onClick={() => setIds({ ...ids, [key]: "" })}>
              Clear {label.toLowerCase()}
            </button>
          </div>
        ))}
      </div>
      <RuleBuilder rules={rules} setRules={setRules} />
    </ConfigForm>
  );
}

export default function TargetingEditor({ flag, onSaved }) {
  const [open, setOpen] = useState(false);
  if (flag.state === "ARCHIVED") return null;
  return open ? <Editor flag={flag} onSaved={onSaved} cancel={() => setOpen(false)} /> : (
    <button className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700"
      onClick={() => setOpen(true)}>Edit targeting</button>
  );
}
