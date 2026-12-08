// The cache lifetime profiles of spec 01, section 3.1. Their numbers are in next.config.ts, which
// must define every name here; cacheLife() is called with one of these names as a string literal
// (spec 00, rule 4, checked by scripts/check-rules.mjs).

export const CACHE_PROFILES = ["catalog", "price", "cms", "config", "stock"] as const;

export type CacheProfile = (typeof CACHE_PROFILES)[number];

export type CacheProfileTimes = {
  readonly stale: number;
  readonly revalidate: number;
  readonly expire: number;
};
