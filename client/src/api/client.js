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

export function preview(flagKey, context, signal) {
  return request("/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ flagKey, context }),
    signal
  });
}
