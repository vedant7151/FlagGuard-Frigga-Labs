export async function waitForPreviewPage(send, url) {
  // A tab can advertise the destination URL before Chromium creates its document.
  const expression = `location.href === ${JSON.stringify(url)} &&
    document.readyState !== "loading" && !!document.getElementById("root")`;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const reply = await send("Runtime.evaluate", { expression, returnByValue: true });
      if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text);
      if (reply.result.value === true) return;
    } catch (error) {
      if (!/Cannot find default execution context|Execution context was destroyed/i.test(error.message)) {
        throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Preview page did not finish loading within 15 seconds.");
}
