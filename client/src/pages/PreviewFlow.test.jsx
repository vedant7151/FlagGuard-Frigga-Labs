// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { demoFlags } from "../../../server/src/seed/demo.js";
import { evaluateFlag } from "../../../server/src/domain/evaluateFlag.js";
import App from "../App.jsx";
import { previewCases } from "../../../scripts/previewCases.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("browser walkthrough submits the same user context to both API methods", async () => {
  const posts = [];
  vi.stubGlobal("fetch", async (url, request) => {
    if (url.endsWith("/flags")) return Response.json(demoFlags.map(({ key }) => ({ key })));
    const { flag, ...context } = Object.fromEntries(new URL(url, window.location.href).searchParams);
    const data = request?.body ? JSON.parse(request.body) : { flagKey: flag, context };
    if (request?.body) posts.push(data);
    const item = demoFlags.find((entry) => entry.key === data.flagKey);
    return Response.json(evaluateFlag(item, data.context, { emergencyDegradeMode: false }));
  });
  render(<App />);
  const results = await previewCases();
  expect(posts).toHaveLength(5);
  results.forEach(({ query, displayed, decision }, index) => {
    const { flag, ...context } = query;
    expect(posts[index]).toEqual({ flagKey: flag, context });
    expect(displayed.trace).toEqual(decision.trace);
    expect(displayed.labels).toEqual([decision.variant, decision.flagState]);
  });
});

test("the debugger displays seeded server decisions and traces across remounts", async () => {
  const workspace = { emergencyDegradeMode: false };
  const options = demoFlags.map(({ key, name, state }) => ({ key, name, state }));
  let response;
  const api = vi.fn(async (url, request) => {
    if (url.endsWith("/flags")) return Response.json(options);
    const { flagKey, context } = JSON.parse(request.body);
    const flag = demoFlags.find((item) => item.key === flagKey);
    response = evaluateFlag(flag, context, workspace);
    return Response.json(response);
  });
  vi.stubGlobal("fetch", api);

  async function check(key, userId, variant, reason) {
    const select = await screen.findByRole("combobox");
    await screen.findByText("new-checkout-flow");
    expect(screen.getAllByRole("option")).toHaveLength(4);
    fireEvent.change(select, { target: { value: key } });
    fireEvent.change(screen.getByLabelText("User ID"), { target: { value: userId } });
    fireEvent.click(screen.getByRole("button", { name: "Run preview" }));
    await screen.findAllByRole("listitem");
    const expected = response;
    expect(JSON.parse(api.mock.calls.at(-1)[1].body)).toEqual({ flagKey: key, context: { userId } });
    expect(screen.getByText(expected.reason)).toBeTruthy();
    if (variant) expect(expected.variant).toBe(variant);
    if (reason) expect(expected.reason).toBe(reason);
    expect(screen.getByText(expected.variant)).toBeTruthy();
    expect(screen.getByText(expected.value)).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(expected.trace);
    if (expected.bucket !== null) {
      expect(screen.getByText(String(expected.bucket))).toBeTruthy();
      expect(screen.getByText(expected.effectivePercent + "%")).toBeTruthy();
    }
    return expected;
  }

  const checkout = "new-checkout-flow";
  render(<App />);
  await check(checkout, "qa_user_1", "treatment", "OVERRIDE_ALLOWED");
  expect(window.location.pathname).toBe("/simulator");
  await check(checkout, "vip_hold_9", "control", "OVERRIDE_BLOCKED");
  await check("ai-recommendations", "qa_user_1", "fallback", "FLAG_TRIPPED_SAFE_MODE");
  const first = await check(checkout, "regular");
  cleanup();
  render(<App />);
  expect(await check(checkout, "regular")).toEqual(first);
});
