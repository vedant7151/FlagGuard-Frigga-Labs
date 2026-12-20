export function precedingChange(events, flagKey, windowStart) {
  let latest = null;
  for (const event of events) {
    if (event.flagKey !== flagKey || !event.isConfigChange || event.createdAt > windowStart) continue;
    if (!latest || event.createdAt > latest.createdAt) latest = event;
  }
  if (!latest) return null;
  return {
    auditId: latest._id, summary: latest.summary, actor: latest.actor, changedAt: latest.createdAt,
    elapsedSeconds: Math.floor((windowStart - latest.createdAt) / 1000)
  };
}
