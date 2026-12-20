import { afterEach, expect, test, vi } from "vitest";
import { waitForPreviewPage } from "../../scripts/waitForPreviewPage.js";

const url = "http://127.0.0.1:5000/simulator";

afterEach(() => vi.useRealTimers());

test("waits through a missing execution context and a loading page", async () => {
  const send = vi.fn()
    .mockRejectedValueOnce(new Error("Cannot find default execution context"))
    .mockResolvedValueOnce({ result: { value: false } })
    .mockResolvedValueOnce({ result: { value: true } });
  await waitForPreviewPage(send, url);
  expect(send).toHaveBeenCalledTimes(3);
});

test("surfaces unrelated browser errors immediately", async () => {
  const send = vi.fn().mockRejectedValue(new Error("Socket closed"));
  await expect(waitForPreviewPage(send, url)).rejects.toThrow("Socket closed");
  expect(send).toHaveBeenCalledTimes(1);
});

test("stops waiting if the page never becomes ready", async () => {
  vi.useFakeTimers();
  const send = vi.fn().mockResolvedValue({ result: { value: false } });
  const result = expect(waitForPreviewPage(send, url)).rejects.toThrow("15 seconds");
  await vi.advanceTimersByTimeAsync(15000);
  await result;
});
