import { describe, expect, it, vi } from "vitest";

import { createBotIdGuard } from "@/lib/cart/bot-id";

// The bot check's client half kept to the coupon's request (D-111, #336's review): BotID's patched
// fetch is never `fetch` outside that request, and once a request fails through it (its challenge
// script blocked) it is not used again, so the cart's other actions are never held.

function setup(patched: typeof fetch) {
  const plain = vi.fn(async () => new Response("plain")) as unknown as typeof fetch;
  const host = { fetch: plain };
  const initBotId = vi.fn(() => {
    host.fetch = patched;
  });
  const guard = createBotIdGuard(async () => ({ initBotId }), host);
  return { host, plain, initBotId, guard };
}

describe("createBotIdGuard", () => {
  it("puts BotID's fetch in place only for the request it sends", async () => {
    const patched = vi.fn(async () => new Response("checked")) as unknown as typeof fetch;
    const { host, plain, initBotId, guard } = setup(patched);
    await guard.start();
    expect(initBotId).toHaveBeenCalledWith({ protect: [{ path: "/*", method: "POST" }] });
    expect(host.fetch).toBe(plain);
    let during: typeof fetch | null = null;
    await guard.send(async () => {
      during = host.fetch;
      return host.fetch("/cart", { method: "POST" });
    });
    expect(during).toBe(patched);
    expect(host.fetch).toBe(plain);
  });

  it("turns BotID off for the tab when a request fails through it (the script blocked)", async () => {
    const patched = vi.fn(async () => {
      throw new TypeError("Failed to load the challenge script");
    }) as unknown as typeof fetch;
    const { host, plain, guard } = setup(patched);
    await expect(guard.send(() => host.fetch("/cart", { method: "POST" }))).rejects.toThrow();
    expect(host.fetch).toBe(plain);
    // The next coupon request goes without the proof (the server refuses it as a bot, with a
    // message), never through the patched fetch, which would now wait for ever.
    await guard.send(() => host.fetch("/cart", { method: "POST" }));
    expect(patched).toHaveBeenCalledTimes(1);
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it("sends plainly when BotID's code cannot be loaded", async () => {
    const plain = vi.fn(async () => new Response("plain")) as unknown as typeof fetch;
    const host = { fetch: plain };
    const guard = createBotIdGuard(async () => {
      throw new Error("chunk load failed");
    }, host);
    await guard.send(() => host.fetch("/cart", { method: "POST" }));
    expect(plain).toHaveBeenCalledTimes(1);
  });
});
