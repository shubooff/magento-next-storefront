import { connect, createServer, type Server, type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

import { ClientOfflineError, createClient, ErrorReply } from "@redis/client";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  del,
  disconnect,
  read,
  RedisUnavailable,
  setEx,
  takeTokens,
  withLock,
} from "@/lib/platform/redis";

// Runs against a real Redis or Valkey at REDIS_URL (vitest.config.mts).
const prefix = `test:redis:${crypto.randomUUID()}:`;
const key = (name: string) => prefix + name;

afterAll(disconnect);

describe("read, setEx, del", () => {
  it("sets, reads and deletes a value", async () => {
    await setEx(key("value"), "one", 10_000);
    expect(await read(key("value"))).toBe("one");
    expect(await del(key("value"))).toBe(true);
    expect(await read(key("value"))).toBeNull();
    expect(await del(key("value"))).toBe(false);
  });

  it("expires a value after its TTL", async () => {
    await setEx(key("expiring"), "soon", 150);
    expect(await read(key("expiring"))).toBe("soon");
    await sleep(300);
    expect(await read(key("expiring"))).toBeNull();
  });

  it("rejects a TTL that is not a positive whole number of milliseconds", async () => {
    await expect(setEx(key("bad"), "x", 0)).rejects.toThrow(RangeError);
    await expect(setEx(key("bad"), "x", 1.5)).rejects.toThrow(RangeError);
    await expect(withLock(key("bad"), -1, async () => 1)).rejects.toThrow(RangeError);
  });
});

describe("withLock", () => {
  it("runs fn while holding the lock and releases it afterwards", async () => {
    const outcome = await withLock(key("lock"), 10_000, async () => {
      expect(await read(key("lock"))).not.toBeNull();
      return 42;
    });
    expect(outcome).toEqual({ acquired: true, result: 42 });
    expect(await read(key("lock"))).toBeNull();
  });

  it("returns at once without running fn when the lock is held", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const first = withLock(key("busy"), 10_000, () => held.then(() => "first"));
    await vi.waitFor(async () => expect(await read(key("busy"))).not.toBeNull());

    const fn = vi.fn(async () => "second");
    const started = performance.now();
    expect(await withLock(key("busy"), 10_000, fn)).toEqual({ acquired: false });
    expect(performance.now() - started).toBeLessThan(500);
    expect(fn).not.toHaveBeenCalled();

    release();
    expect(await first).toEqual({ acquired: true, result: "first" });
    expect(await withLock(key("busy"), 10_000, fn)).toEqual({ acquired: true, result: "second" });
  });

  it("releases the lock when fn throws, and rethrows", async () => {
    await expect(
      withLock(key("throws"), 10_000, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await read(key("throws"))).toBeNull();
  });

  it("expires after its TTL, and an expired holder does not release the next holder's lock", async () => {
    let inner: unknown;
    const outcome = await withLock(key("expiry"), 100, async () => {
      await sleep(250);
      inner = await withLock(key("expiry"), 10_000, async () => {
        await sleep(0);
        return "next";
      });
      await setEx(key("expiry"), "next-holder", 10_000);
      return "slow";
    });
    expect(inner).toEqual({ acquired: true, result: "next" });
    expect(outcome).toEqual({ acquired: true, result: "slow" });
    expect(await read(key("expiry"))).toBe("next-holder");
    await del(key("expiry"));
  });
});

/** A local TCP server in front of the real Redis that can stop passing bytes either way. */
async function startServer(
  handle: (socket: Socket) => void,
): Promise<{ url: string; close: () => void }> {
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
    handle(socket);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return {
    url: `redis://127.0.0.1:${address.port}`,
    close: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}

function stallableProxy(target: URL) {
  let stalled = false;
  return {
    stall: () => (stalled = true),
    handle: (socket: Socket) => {
      const upstream = connect(Number(target.port || 6379), target.hostname);
      upstream.on("error", () => undefined);
      socket.on("data", (chunk) => stalled || upstream.write(chunk));
      upstream.on("data", (chunk) => stalled || socket.write(chunk));
      socket.on("close", () => upstream.destroy());
      upstream.on("close", () => socket.destroy());
    },
  };
}

async function expectQuickRejection(started: number, call: Promise<unknown>, withinMs: number) {
  await expect(call).rejects.toThrow(RedisUnavailable);
  expect(performance.now() - started).toBeLessThan(withinMs);
}

describe("an unreachable or stalled Redis", () => {
  let stop: (() => void) | undefined;
  beforeEach(async () => {
    await disconnect();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(async () => {
    stop?.();
    stop = undefined;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await disconnect();
  });

  it("rejects a refused connection quickly, then refuses later calls at once", async () => {
    const server = await startServer((socket) => socket.destroy());
    stop = server.close;
    vi.stubEnv("REDIS_URL", server.url);

    const failure = await read(key("down")).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RedisUnavailable);
    expect((failure as Error).cause).toBeInstanceOf(Error);
    await expectQuickRejection(performance.now(), read(key("down")), 50);
  });

  it("gives up on a server that accepts the connection and never replies", async () => {
    const server = await startServer(() => undefined);
    stop = server.close;
    vi.stubEnv("REDIS_URL", server.url);

    await expectQuickRejection(performance.now(), read(key("silent")), 3_000);
    await expectQuickRejection(performance.now(), setEx(key("silent"), "x", 1_000), 50);
  });

  it("gives up on a connection that stops answering after it was ready", async () => {
    const proxy = stallableProxy(new URL(process.env.REDIS_URL ?? ""));
    const server = await startServer(proxy.handle);
    stop = server.close;
    vi.stubEnv("REDIS_URL", server.url);

    await setEx(key("stall"), "before", 10_000);
    expect(await read(key("stall"))).toBe("before");
    proxy.stall();
    await expectQuickRejection(performance.now(), read(key("stall")), 3_000);
    await expectQuickRejection(
      performance.now(),
      withLock(key("stall-lock"), 1_000, async () => 1),
      50,
    );
  });

  it("rejects a command sent while a dropped connection reconnects", async () => {
    const proxy = stallableProxy(new URL(process.env.REDIS_URL ?? ""));
    const server = await startServer(proxy.handle);
    vi.stubEnv("REDIS_URL", server.url);

    await setEx(key("dropped"), "before", 10_000);
    server.close();
    await sleep(20);
    const failure = await read(key("dropped")).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(RedisUnavailable);
    expect((failure as Error).cause).toBeInstanceOf(ClientOfflineError);
  });

  it("passes Redis's own command errors through unchanged", async () => {
    const raw = await createClient({ url: process.env.REDIS_URL }).connect();
    await raw.lPush(key("list"), "item");
    const failure = await read(key("list")).catch((error: unknown) => error);
    await raw.del(key("list"));
    await raw.close();

    expect(failure).toBeInstanceOf(ErrorReply);
    expect((failure as Error).message).toMatch(/^WRONGTYPE/);
  });

  it("recovers once Redis answers again", async () => {
    const server = await startServer((socket) => socket.destroy());
    stop = server.close;
    vi.stubEnv("REDIS_URL", server.url);
    await expect(read(key("down"))).rejects.toThrow(RedisUnavailable);

    vi.unstubAllEnvs();
    await disconnect();
    await setEx(key("up-again"), "yes", 10_000);
    expect(await read(key("up-again"))).toBe("yes");
    await del(key("up-again"));
  });
});

describe("takeTokens", () => {
  it("takes all or none, and never more than the burst", async () => {
    const bucket = key("bucket-all");
    expect(await takeTokens(bucket, 2, 1, 3)).toBe(true);
    expect(await takeTokens(bucket, 2, 1, 3)).toBe(false);
    expect(await takeTokens(bucket, 1, 1, 3)).toBe(true);
    await expect(takeTokens(bucket, 4, 1, 3)).rejects.toBeInstanceOf(RangeError);
  });

  it("refills at its rate, so callers sharing it never exceed rate × time + burst", async () => {
    const bucket = key("bucket-rate");
    const perSecond = 20;
    const burst = 10;
    // The limiter refills by Redis's clock (TIME in its script), so the bound uses the time Redis
    // saw between the first take and the last, not this process's: a stalled event loop or a
    // virtual machine's clock catching up after sleep moves the two apart (#321).
    const clock = await createClient({ url: process.env.REDIS_URL }).connect();
    const redisMs = async () => {
      const [seconds, micros] = await clock.sendCommand<[string, string]>(["TIME"]);
      return Number(seconds) * 1_000 + Math.floor(Number(micros) / 1_000);
    };
    let granted = 0;
    let elapsed: number;
    try {
      const firstMs = await redisMs();
      const started = Date.now();
      // Many concurrent callers asking for one or two tokens, as webhook requests do.
      while (Date.now() - started < 1_000) {
        const results = await Promise.all(
          Array.from({ length: 8 }, (_, i) =>
            takeTokens(bucket, (i % 2) + 1, perSecond, burst).then((ok) => (ok ? (i % 2) + 1 : 0)),
          ),
        );
        granted += results.reduce((a, b) => a + b, 0);
      }
      elapsed = ((await redisMs()) - firstMs) / 1_000;
    } finally {
      await clock.close();
    }
    // Every take's TIME lies between the two reads, so the refill is at most rate × elapsed; the
    // margin only covers the script's float rounding (tostring keeps 14 digits), not a token.
    expect(granted).toBeLessThanOrEqual(burst + perSecond * elapsed + 1e-6);
    // It refills: the loop ran a second by this process's clock. (Not by Redis's: a jump forward
    // refills at most up to the burst, so a lower bound from Redis's elapsed time could fail.)
    expect(granted).toBeGreaterThanOrEqual(burst + Math.floor(perSecond * 0.5));
  });
});
