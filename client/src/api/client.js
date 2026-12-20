const base = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, "");

async function request(path, options) {
  const response = await fetch(base + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Request failed.");
  return data;
}

export function listFlags(signal) {
  return request("/flags", { signal });
}

export async function loadOverview(signal) {
  const [workspace, flags] = await Promise.all([
    request("/workspace", { signal }),
    request("/flags?view=overview", { signal })
  ]);
  return { workspace, flags };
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
