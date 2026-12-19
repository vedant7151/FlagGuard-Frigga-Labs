function matches(context, { attribute, operator, value }) {
  let actual = context;
  for (const key of attribute.split(".")) {
    if (!actual || typeof actual !== "object" || !Object.hasOwn(actual, key)) return false;
    actual = actual[key];
  }
  switch (operator) {
    case "eq": return actual === value;
    case "neq": return actual !== value;
    case "in": return Array.isArray(value) && value.includes(actual);
    case "not_in": return Array.isArray(value) && !value.includes(actual);
    case "contains":
      if (Array.isArray(actual)) return actual.includes(value);
      return typeof actual === "string" && typeof value === "string" && actual.includes(value);
    default: return false;
  }
}

export function matchesRule(rule, context) {
  return rule.conditions.length > 0 && rule.conditions.every((condition) => matches(context, condition));
}
