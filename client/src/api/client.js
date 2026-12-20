const base = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, "");
export { base as apiBase };

async function request(path, options) {
  const response = await fetch(base + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Request failed.");
  return data;
}

export function listFlags(signal) {
  return request("/flags", { signal });
}

function encodedFlagKey(key) {
  if (!key || key.length < 3 || key.length > 64 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(key)) {
    throw new Error("Invalid flag key.");
  }
  return encodeURIComponent(key);
}

export async function getFlagDetail(key, signal) {
  return request("/flags/" + encodedFlagKey(key), { signal });
}

function writeFlag(path, method, payload) {
  return request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
}

export function createFlag(payload) {
  return writeFlag("/flags", "POST", payload);
}

export function updateFlag(key, changes) {
  return writeFlag("/flags/" + encodedFlagKey(key), "PATCH", changes);
}

export function archiveFlag(key, attribution) {
  return writeFlag("/flags/" + encodedFlagKey(key), "DELETE", attribution);
}

export function transitionFlag(key, { targetState, actor, reason, canaryStage, acknowledgeTrip }) {
  return writeFlag("/flags/" + encodedFlagKey(key) + "/transition", "POST", {
    targetState, actor: actor.trim(), reason: reason.trim(), canaryStage, acknowledgeTrip
  });
}

export async function runSimulation(key, scenario, batches) {
  const response = await fetch(base + "/simulator/" + encodedFlagKey(key) + "/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario, batches })
  });
  const data = await response.json();
  if (response.ok || (response.status === 409 && data.error?.code === "SIMULATION_CONFLICT")) {
    return data;
  }
  throw new Error(data.error?.message || "Simulation request failed.");
}

export async function loadOverview(signal) {
  const [workspace, flags] = await Promise.all([
    request("/workspace", { signal }),
    request("/flags?view=overview", { signal })
  ]);
  return { workspace, flags };
}

export function resetDemo(actor, confirm) {
  return request("/workspace/reset", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, confirm })
  });
}

export function setEmergency({ enabled, actor, reason }) {
  return request("/workspace/emergency", {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled, actor, reason })
  });
}

export function listAuditEvents({ flagKey, action, source, before }, signal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ flagKey, action, source, before })) {
    if (value) query.set(key, value);
  }
  return request(query.size ? "/audit?" + query : "/audit", { signal });
}

export function preview(flagKey, context, signal) {
  return request("/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ flagKey, context }),
    signal
  });
}
