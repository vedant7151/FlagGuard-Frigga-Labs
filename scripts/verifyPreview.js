import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import express from "express";
import { build } from "vite";
import { createApp } from "../server/src/app.js";
import { connectDatabase, disconnectDatabase } from "../server/src/config/db.js";
import { previewCases } from "./previewCases.js";
import { waitForPreviewPage } from "./waitForPreviewPage.js";

const output = resolve("client/dist/preview-check");
// Keep the last screenshot outside the directory Vite empties on every retry.
const site = resolve(output, "site");
const executable = process.env.PREVIEW_BROWSER || [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium", "/usr/bin/google-chrome"
].find((path) => existsSync(path));

async function checkBrowser(origin) {
  const profileRoot = resolve("node_modules");
  const profile = await mkdtemp(resolve(profileRoot, "preview-profile-"));
  const browser = spawn(executable, [
    "--headless", "--no-first-run", "--disable-sync", "--disable-background-networking",
    "--remote-debugging-port=0", "--user-data-dir=" + profile, "--window-size=1440,1000",
    origin + "/simulator"
  ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  let socket;
  try {
    const port = await new Promise((accept, reject) => {
      const timer = setTimeout(() => reject(new Error("Browser startup timed out")), 15000);
      browser.once("error", reject);
      browser.once("exit", () => {
        clearTimeout(timer);
        reject(new Error("Browser exited before the debugger was ready"));
      });
      browser.stderr.on("data", (data) => {
        const match = data.toString().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timer);
          accept(match[1]);
        }
      });
    });
    let page;
    for (let attempt = 0; attempt < 100 && !page; attempt++) {
      await delay(100);
      const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      page = tabs.find((tab) => tab.type === "page" && tab.url === origin + "/simulator");
    }
    assert.ok(page, "Preview page did not open");
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await once(socket, "open", { signal: AbortSignal.timeout(10000) });
    let id = 0;
    async function send(method, params) {
      socket.send(JSON.stringify({ id: ++id, method, params }));
      const signal = AbortSignal.timeout(30000);
      while (true) {
        const [message] = await once(socket, "message", { signal });
        const reply = JSON.parse(message.data);
        if (reply.id !== id) continue;
        if (reply.error) throw new Error(reply.error.message);
        return reply.result;
      }
    }
    await waitForPreviewPage(send, origin + "/simulator");
    const evaluation = await send("Runtime.evaluate", {
      expression: `(${previewCases.toString()})()`, awaitPromise: true, returnByValue: true
    });
    if (evaluation.exceptionDetails) throw new Error(evaluation.exceptionDetails.exception.description);
    const screenshot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    await writeFile(resolve(output, "preview.png"), Buffer.from(screenshot.data, "base64"));
    return evaluation.result.value;
  } finally {
    socket?.close();
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const exited = once(browser, "exit");
      browser.kill();
      await exited;
    }
    if (dirname(profile) === profileRoot) {
      await rm(profile, { recursive: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}

async function run() {
  // Read the existing local demo only. Never load credentials or auto-seed a configured database.
  try {
    await connectDatabase("mongodb://127.0.0.1:27017/flagguard");
  } catch (error) {
    const code = error.message.includes("EACCES") ? "Permission denied" : "Connection failed";
    throw new Error(`${code} for local MongoDB on 127.0.0.1:27017. Check the service and local network access.`);
  }
  const app = createApp("http://localhost:5173");
  app.use(express.static(site));
  app.get("/simulator", (req, res) => res.sendFile(resolve(site, "index.html")));
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const health = await (await fetch(origin + "/api/health")).json();
    assert.equal(health.db, "connected");
    const results = await checkBrowser(origin);
    const expected = ["OVERRIDE_ALLOWED", "OVERRIDE_BLOCKED", "FLAG_TRIPPED_SAFE_MODE", "RULE_MATCH"];
    assert.equal(results.length, 5);
    for (const [index, { decision, displayed, query }] of results.entries()) {
      const { flag, ...context } = query;
      const post = await fetch(origin + "/api/evaluate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flagKey: flag, context })
      });
      assert.equal(post.status, 200);
      assert.deepEqual(await post.json(), decision);
      if (index < expected.length) assert.equal(decision.reason, expected[index]);
      assert.deepEqual(displayed, {
        reason: decision.reason, value: decision.value, trace: decision.trace,
        labels: [decision.variant, decision.flagState],
        metrics: [decision.bucket == null ? "Unused" : String(decision.bucket),
          decision.effectivePercent == null ? "Unused" : decision.effectivePercent + "%"]
      });
      console.log(decision.flagKey, decision.variant, decision.reason);
    }
    assert.ok(Number.isInteger(results.at(-1).decision.bucket));
    return results;
  } finally {
    await new Promise((done) => server.close(done));
    await disconnectDatabase();
  }
}

assert.ok(executable, "Set PREVIEW_BROWSER to an installed Chromium browser executable.");
await build({
  root: resolve("client"), define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify("/api") },
  build: { outDir: site }
});
const first = await run();
assert.deepEqual(await run(), first);
console.log("Preview decisions and traces matched after restart. Screenshot in client/dist/preview-check/preview.png");
