import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidated = vi.hoisted(() => [] as Array<[string, unknown]>);
const vercel = vi.hoisted(() => ({ invalidate: [] as unknown[], remove: [] as unknown[] }));

vi.mock("next/cache", () => ({
  revalidateTag: (tag: string, profile: unknown) => revalidated.push([tag, profile]),
}));
vi.mock("@vercel/functions", () => ({
  invalidateByTag: async (tags: unknown) => void vercel.invalidate.push(tags),
  dangerouslyDeleteByTag: async (tags: unknown) => void vercel.remove.push(tags),
}));

import {
  dangerouslyDeleteByTag,
  invalidateByTag,
  PurgeApiMissing,
} from "@/lib/platform/invalidation";

const CONTEXT = Symbol.for("@vercel/request-context");
const global = globalThis as unknown as Record<symbol, unknown>;

beforeEach(() => {
  revalidated.length = 0;
  vercel.invalidate.length = 0;
  vercel.remove.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete global[CONTEXT];
});

describe("off Vercel", () => {
  it("calls revalidateTag per tag: max for invalidate, expire 0 for delete", async () => {
    await invalidateByTag(["a", "b"]);
    await dangerouslyDeleteByTag(["c"]);
    expect(revalidated).toEqual([
      ["a", "max"],
      ["b", "max"],
      ["c", { expire: 0 }],
    ]);
    expect(vercel.invalidate).toEqual([]);
  });

  it("also expires the in-process runtime cache's entries with those tags", async () => {
    const { runtimeCache } = await import("@/lib/platform/runtime-cache");
    await runtimeCache().set("kept", 1, { ttlSeconds: 60, tags: ["x"] });
    await runtimeCache().set("gone", 2, { ttlSeconds: 60, tags: ["a"] });
    await runtimeCache().set("also-gone", 3, { ttlSeconds: 60, tags: ["c"] });
    await invalidateByTag(["a"]);
    await dangerouslyDeleteByTag(["c"]);
    expect(await runtimeCache().get("kept")).toBe(1);
    expect(await runtimeCache().get("gone")).toBeNull();
    expect(await runtimeCache().get("also-gone")).toBeNull();
  });

  it("does nothing for an empty array", async () => {
    await invalidateByTag([]);
    expect(revalidated).toEqual([]);
  });
});

describe("on Vercel", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_TARGET_ENV", "production");
  });

  it("makes one call per array", async () => {
    global[CONTEXT] = { get: () => ({ purge: {} }) };
    await invalidateByTag(["a", "b"]);
    await dangerouslyDeleteByTag(["c", "d"]);
    expect(vercel.invalidate).toEqual([["a", "b"]]);
    expect(vercel.remove).toEqual([["c", "d"]]);
    expect(revalidated).toEqual([]);
  });

  it("throws when the request has no purge API, instead of silently doing nothing", async () => {
    await expect(invalidateByTag(["a"])).rejects.toBeInstanceOf(PurgeApiMissing);
    global[CONTEXT] = { get: () => ({}) };
    await expect(dangerouslyDeleteByTag(["a"])).rejects.toBeInstanceOf(PurgeApiMissing);
    expect(vercel.invalidate).toEqual([]);
  });
});
