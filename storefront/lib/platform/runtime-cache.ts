import { createHash } from "node:crypto";

import { getCache } from "@vercel/functions";

import { env, type Deployment } from "@/lib/config/env";

// The runtime cache (spec 09, section 9): Vercel's Runtime Cache on Vercel, an in-process map with
// lifetimes and tag expiry elsewhere. Used by the proxy's route cache; proxy-safe (no next/* import).

export type RuntimeCacheOptions = { readonly ttlSeconds: number; readonly tags: readonly string[] };

export type RuntimeCache = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options: RuntimeCacheOptions): Promise<void>;
};

const ON_VERCEL: readonly Deployment[] = ["preview", "staging", "production"];

// @vercel/functions hashes keys with a 32-bit hash by default, which collides within a few thousand
// URLs; SHA-256 does not. Callers still store their key in the value and check it on read.
function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function vercelCache(): RuntimeCache {
  const cache = getCache({ keyHashFunction: hashKey });
  return {
    get: (key) => cache.get(key),
    set: (key, value, { ttlSeconds, tags }) =>
      cache.set(key, value, { ttl: ttlSeconds, tags: [...tags], name: "" }),
  };
}

type LocalEntry = { readonly json: string; readonly expiresAt: number; readonly tags: Set<string> };

const MAX_LOCAL_ENTRIES = 10_000;
type LocalHolder = Record<symbol, Map<string, LocalEntry> | undefined>;

// One map per process, under a global key: the proxy and the revalidation route handler are
// separate bundles, so a module-level map would exist once in each.
function localEntries(): Map<string, LocalEntry> {
  const existing = (globalThis as unknown as LocalHolder)[
    Symbol.for("shubo.storefront.runtime-cache")
  ];
  if (existing) return existing;
  const entries = new Map<string, LocalEntry>();
  (globalThis as unknown as LocalHolder)[Symbol.for("shubo.storefront.runtime-cache")] = entries;
  return entries;
}

const localCache: RuntimeCache = {
  async get(key) {
    const entries = localEntries();
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      entries.delete(key);
      return null;
    }
    return JSON.parse(entry.json) as unknown;
  },
  async set(key, value, { ttlSeconds, tags }) {
    const entries = localEntries();
    entries.delete(key);
    entries.set(key, {
      json: JSON.stringify(value),
      expiresAt: Date.now() + ttlSeconds * 1000,
      tags: new Set(tags),
    });
    if (entries.size > MAX_LOCAL_ENTRIES) {
      const oldest = entries.keys().next();
      if (!oldest.done) entries.delete(oldest.value);
    }
  },
};

/** Vercel's Runtime Cache on Vercel; the in-process map elsewhere. */
export function runtimeCache(): RuntimeCache {
  return ON_VERCEL.includes(env.deployment) ? vercelCache() : localCache;
}

/**
 * Off Vercel, removes the in-process entries carrying any of `tags`. On Vercel the invalidation
 * calls reach Runtime Cache entries by themselves (D-043), so the wrappers call this only off Vercel.
 */
export function expireLocalTags(tags: readonly string[]): void {
  if (tags.length === 0) return;
  const entries = localEntries();
  for (const [key, entry] of entries) {
    if (tags.some((tag) => entry.tags.has(tag))) entries.delete(key);
  }
}
