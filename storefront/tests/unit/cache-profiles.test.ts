import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CACHE_PROFILES } from "@/lib/cache/profiles";
import config from "@/next.config";

const MIN = 60;
const H = 60 * MIN;
const D = 24 * H;

const profiles = config("phase-test").cacheLife ?? {};

describe("cache profiles in next.config.ts", () => {
  it("define exactly the profiles of lib/cache/profiles.ts", () => {
    expect(Object.keys(profiles).sort()).toEqual([...CACHE_PROFILES].sort());
  });

  it("carry the numbers of spec 01, section 3.1", () => {
    expect(profiles).toEqual({
      catalog: { stale: 5 * MIN, revalidate: H, expire: 7 * D },
      price: { stale: 5 * MIN, revalidate: 5 * MIN, expire: H },
      cms: { stale: 5 * MIN, revalidate: D, expire: 30 * D },
      config: { stale: 5 * MIN, revalidate: H, expire: 7 * D },
      stock: { stale: 30, revalidate: 60, expire: 2 * MIN },
    });
  });

  it("keep expire longer than revalidate, as Next.js requires", () => {
    for (const p of Object.values(profiles)) expect(p.expire!).toBeGreaterThan(p.revalidate!);
  });

  it("let every profile but stock into the static shell (stale and expire at least 300 s)", () => {
    for (const [name, p] of Object.entries(profiles)) {
      const inShell = p.stale! >= 300 && p.expire! >= 300;
      expect(inShell, name).toBe(name !== "stock");
    }
  });

  it("match the profile names scripts/check-rules.mjs accepts", () => {
    const script = readFileSync(
      fileURLToPath(new URL("../../scripts/check-rules.mjs", import.meta.url)),
      "utf8",
    );
    const match = /const CACHE_PROFILES = new Set\(\[([^\]]*)\]\)/.exec(script);
    expect(match).not.toBeNull();
    const names = [...match![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(names.sort()).toEqual([...CACHE_PROFILES].sort());
  });
});
