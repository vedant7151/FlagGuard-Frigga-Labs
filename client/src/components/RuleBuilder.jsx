const condition = () => ({ attribute: "", operator: "eq", value: '""' });
const link = "text-sm font-semibold text-indigo-700 disabled:text-slate-400";

export function draftRules(rules = []) {
  return rules.map((rule) => ({
    ...rule, conditions: rule.conditions.map((item) => ({ ...item, value: JSON.stringify(item.value) }))
  }));
}

function parseCondition(item) {
  const attribute = item.attribute.trim();
  if (attribute.split(".").some((part) => !part.trim() || part.startsWith("$") ||
    ["__proto__", "constructor", "prototype"].includes(part))) throw new Error("Invalid attribute path.");
  let value;
  try {
    value = JSON.parse(item.value);
  } catch {
    throw new Error("Use valid JSON. Put quotes around text values.");
  }
  const list = ["in", "not_in"].includes(item.operator);
  const items = list ? value : [value];
  if (list !== Array.isArray(value) || !items.length || !items.every((v) =>
    typeof v === "boolean" || Number.isFinite(v) || (typeof v === "string" && v.trim() && v.trim().length <= 256))) {
    throw new Error(list ? "Enter a non-empty list of text, numbers or booleans." : "Enter one text, number or boolean value.");
  }
  return { attribute, operator: item.operator, value };
}

export function parseRules(drafts) {
  return drafts.map(({ id, name, conditions, serveVariant, rolloutPercent }) => {
    if (!name.trim()) throw new Error("Enter a name for every rule.");
    const rule = { id, name: name.trim(), conditions: conditions.map(parseCondition), serveVariant };
    if (rolloutPercent !== "" && rolloutPercent != null) rule.rolloutPercent = Number(rolloutPercent);
    return rule;
  });
}

function Order({ items, index, label, update }) {
  function move(offset) {
    const next = [...items];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    update(next);
  }
  const target = label + " " + (index + 1);
  return (
    <div className="flex flex-wrap gap-3">
      <button className={link} type="button" disabled={!index} aria-label={"Move " + target + " up"} onClick={() => move(-1)}>Up</button>
      <button className={link} type="button" disabled={index === items.length - 1} aria-label={"Move " + target + " down"} onClick={() => move(1)}>Down</button>
      <button className={link} type="button" disabled={label === "condition" && items.length === 1}
        aria-label={"Remove " + target} onClick={() => update(items.filter((_, i) => i !== index))}>Remove</button>
    </div>
  );
}

export default function RuleBuilder({ rules, setRules }) {
  return (
    <section className="space-y-4 border-t border-slate-200 pt-4">
      <h3 className="font-semibold">Ordered rules</h3>
      <p className="text-sm">All conditions must match. Use JSON values such as {"\"pro\", 42, true"}. For in and not_in use a list such as {"[\"US\", \"SG\"]"}.</p>
      {rules.map((rule, index) => {
        function edit(fields) {
          setRules(rules.map((entry, i) => i === index ? { ...entry, ...fields } : entry));
        }
        const conditions = rule.conditions;
        return (
          <fieldset key={rule.id} className="grid min-w-0 gap-4 rounded-xl border border-slate-200 p-4">
            <legend className="font-semibold">Rule {index + 1}</legend>
            <Order items={rules} index={index} label="rule" update={setRules} />
            <div className="grid gap-3 sm:grid-cols-3">
              <label>Rule name<input required maxLength={256} value={rule.name} onChange={(e) => edit({ name: e.target.value })} /></label>
              <label>Variant<select value={rule.serveVariant} onChange={(e) => edit({ serveVariant: e.target.value })}>
                {["control", "treatment", "fallback"].map((v) => <option key={v}>{v}</option>)}
              </select></label>
              <label>Rule rollout (%)<input type="number" min="0" max="100" step="1" placeholder="100"
                value={rule.rolloutPercent ?? ""} onChange={(e) => edit({ rolloutPercent: e.target.value })} /></label>
            </div>
            {conditions.map((item, i) => {
              function change(field, value) {
                edit({ conditions: conditions.map((c, j) => i === j ? { ...c, [field]: value } : c) });
              }
              return (
                <div key={i} className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3">
                  <label>Attribute<input required maxLength={256} value={item.attribute} onChange={(e) => change("attribute", e.target.value)} /></label>
                  <label>Operator<select value={item.operator} onChange={(e) => change("operator", e.target.value)}>
                    {["eq", "neq", "in", "not_in", "contains"].map((op) => <option key={op}>{op}</option>)}
                  </select></label>
                  <label>Value (JSON)<input required value={item.value} onChange={(e) => change("value", e.target.value)} /></label>
                  <Order items={conditions} index={i} label="condition" update={(items) => edit({ conditions: items })} />
                </div>
              );
            })}
            <button type="button" className={link} onClick={() => edit({ conditions: [...conditions, condition()] })}>Add condition</button>
          </fieldset>
        );
      })}
      <button type="button" className={link} onClick={() => setRules([...rules, {
        id: crypto.randomUUID(), name: "", serveVariant: "treatment", conditions: [condition()]
      }])}>Add rule</button>
    </section>
  );
}
