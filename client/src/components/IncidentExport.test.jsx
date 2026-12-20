// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import IncidentExport from "./IncidentExport.jsx";
import { formatIncident } from "./incidentSummary.js";

const entry = {
  flagKey: "cart", actor: "dev", createdAt: "2026-01-01T00:00:00Z", source: "auto", action: "AUTO_TRIPPED",
  summary: "<b>Unsafe</b>\n# heading", metadata: { verdict: "FEATURE_REGRESSION", private: "secret" },
  before: { targeting: "secret" }, correlation: { changeRef: "ref", internal: "secret" }
};
const props = { events: [entry], nextBefore: "second", query: { source: "auto", before: "old" } };
const click = () => fireEvent.click(screen.getByText("Export JSON"));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
test("allowlists summary fields and escapes Markdown", () => {
  const md = formatIncident([entry], {}, "md");
  expect(md).not.toContain("<b>");
  expect(md).not.toContain("\n# heading");
  expect(md).not.toContain("secret");
  expect(md).toContain("ref");
  const json = formatIncident([entry], { source: "auto" }, "json");
  expect(json).not.toContain("secret");
  expect(JSON.parse(json).events[0].verdict).toBe("FEATURE_REGRESSION");
});

test("exports remaining pages with applied filters and releases the object URL", async () => {
  const create = vi.fn(() => "blob:summary");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ events: [entry], nextBefore: null })));
  render(<IncidentExport {...props} />);
  click();
  await screen.findByText("Exported 2 events.");
  const url = new URL(fetch.mock.calls[0][0], window.location.href);
  expect(Object.fromEntries(url.searchParams)).toEqual({ source: "auto", before: "second" });
  expect(download).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:summary"));
});

test("rejects repeated cursors without partial downloads", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ events: [entry], nextBefore: "second" })));
  render(<IncidentExport {...props} />);
  click();
  await screen.findByRole("alert");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("empty results disable exports and changing filters cancels stale reads", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const { rerender } = render(<IncidentExport {...props} />);
  click();
  rerender(<IncidentExport query={{}} events={[]} nextBefore={null} />);
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  expect(screen.getByText("Export JSON").disabled).toBe(true);
});
