import { afterEach, describe, expect, it, vi } from "vitest";

import { LEAVE_TIMEOUT_MS, leave } from "@/components/forms/server-form";

// `leave` (D-121, #369's review): the form's transition stays pending while the page goes, and
// always ends, on `pagehide` (a page the back button restores is usable again) or after a timeout
// (a navigation that never happens).

function fakeWindow() {
  const listeners = new Map<string, () => void>();
  const assign = vi.fn();
  vi.stubGlobal("window", {
    location: { assign },
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
    clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
  });
  return { assign, fire: (type: string) => listeners.get(type)?.(), listeners };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("leave", () => {
  it("navigates, and settles when the page goes", async () => {
    vi.useFakeTimers();
    const page = fakeWindow();
    let settled = false;
    const left = leave("/account").then(() => (settled = true));
    expect(page.assign).toHaveBeenCalledWith("/account");
    await vi.advanceTimersByTimeAsync(LEAVE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    page.fire("pagehide");
    await left;
    expect(settled).toBe(true);
    expect(page.listeners.has("pagehide")).toBe(false);
  });

  it("settles after the timeout when the page never goes", async () => {
    vi.useFakeTimers();
    const page = fakeWindow();
    let settled = false;
    const left = leave("/account").then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(LEAVE_TIMEOUT_MS);
    await left;
    expect(settled).toBe(true);
    expect(page.listeners.has("pagehide")).toBe(false);
  });
});
