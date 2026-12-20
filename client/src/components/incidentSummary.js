function summarize(event) {
  const { flagKey, createdAt, actor, action, source, summary, correlation } = event;
  return {
    flagKey, createdAt, actor, action, source, summary, verdict: event.metadata?.verdict,
    correlation: correlation && {
      changeRef: correlation.changeRef, changedAt: correlation.changedAt,
      summary: correlation.summary, tripCount: correlation.tripCount
    }
  };
}

function escapeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").replace(/[&<>]/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char])
    .replace(/[\\`*_{}[\]()#+.!|~-]/g, "\\$&");
}

export function formatIncident(rows, filters, format) {
  const events = rows.map(summarize);
  if (format === "json") return JSON.stringify({ scope: "All matching events", filters, events }, null, 2);
  const lines = ["# FlagGuard incident summary", "", "All matching events (" + events.length + ")", ""];
  for (const [key, value] of Object.entries(filters)) lines.push("- " + key + " · " + escapeText(value));
  for (const event of events) {
    const link = event.correlation;
    lines.push("", "## " + escapeText(event.flagKey ?? "Workspace") + " · " + escapeText(event.action),
      "", [event.createdAt, event.source, event.actor].map(escapeText).join(" · "),
      "", escapeText(event.summary));
    if (event.verdict) lines.push("", "Verdict · " + escapeText(event.verdict));
    if (link) lines.push("", "Related change · " + [link.changeRef, link.changedAt, link.summary]
      .filter(Boolean).map(escapeText).join(" · "));
    if (link?.tripCount) lines.push("", "Linked trips · " + escapeText(link.tripCount));
  }
  return lines.join("\n");
}
