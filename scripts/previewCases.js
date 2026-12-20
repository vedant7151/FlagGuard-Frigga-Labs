// Runs in the isolated browser tab opened by verifyPreview.js.
export async function previewCases() {
  async function waitFor(read) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const error = document.querySelector('[role="alert"]');
      if (error) throw new Error(error.textContent);
      const result = read();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("Timed out waiting for the debugger.");
  }

  const checkout = "new-checkout-flow";
  const select = await waitFor(() => document.querySelector("select:enabled"));
  const keys = Array.from(select.options, (option) => option.value);
  for (const key of [checkout, "ai-recommendations", "smart-search", "express-refunds"]) {
    if (!keys.includes(key)) throw new Error("Missing seed flag " + key);
  }
  if (select.value !== checkout) throw new Error("Expected checkout as the default flag.");

  const results = [];
  for (const [flag, userId, plan, region] of [
    [checkout, "qa_user_1"],
    [checkout, "vip_hold_9"],
    ["ai-recommendations", "qa_user_1"],
    [checkout, "regular", "pro", "SG"],
    [checkout, "regular"]
  ]) {
    select.value = flag;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    for (const [name, value] of Object.entries({ userId, plan, region })) {
      document.querySelector(`input[name="${name}"]`).value = value ?? "";
    }
    await waitFor(() => !document.querySelector("section code"));
    document.querySelector("form button").click();
    const reason = await waitFor(() => document.querySelector("section code"));
    const query = new URLSearchParams({ flag, userId });
    if (plan) query.set("plan", plan);
    if (region) query.set("region", region);
    const response = await fetch("/api/evaluate?" + query);
    if (!response.ok) throw new Error("GET failed for " + flag);
    const decision = await response.json();
    const text = (selector) => Array.from(document.querySelectorAll(selector), (node) => node.textContent);
    const displayed = {
      reason: reason.textContent,
      value: text("section h3")[0],
      trace: text("section li"),
      labels: text("section span"),
      metrics: text("section dd")
    };
    results.push({ decision, displayed, query: Object.fromEntries(query) });
  }
  return results;
}
