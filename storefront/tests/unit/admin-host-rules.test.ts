import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// The admin listener's refusal of the storefront APIs (#770) is a set of nginx `if ($request_uri ~* …)`
// guards in magento/docker/web/default.conf.template. This reads those guards straight from the
// template (so the test cannot drift from the rule) and fuzzes addresses against an over-approximating
// model of how Magento picks the area, catching a weakened guard without a running Magento. The live
// behaviour is admin-host.spec.ts.

/** The `$request_uri` guards, taken from the template's `listen 8081` server so they cannot drift. */
function templateGuards(): RegExp[] {
  const template = readFileSync(
    path.resolve(process.cwd(), "../magento/docker/web/default.conf.template"),
    "utf8",
  );
  const admin = template.slice(template.indexOf("listen 8081"));
  const guards = [...admin.matchAll(/if \(\$request_uri ~\* "([^"]*)"\)/g)].map(
    (match) => new RegExp(match[1]!, "i"),
  );
  if (guards.length < 4)
    throw new Error(`expected the admin listener's $request_uri guards, found ${guards.length}`);
  return guards;
}

const GUARDS = templateGuards();
const refused = (uri: string, guards = GUARDS) => guards.some((g) => g.test(uri));

const API = new Set(["graphql", "rest", "soap"]);
const STORE = new Set(["default", "store", "admin"]);

function front(pathname: string, base: string): string {
  let rest = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  if (rest.startsWith("/")) rest = `/${rest.replace(/^\/+/, "")}`;
  const segs = rest.split("/").filter(Boolean);
  if (segs.length === 0) return "";
  const first = segs[0]!.toLowerCase();
  if (STORE.has(first) && segs[1]) return segs[1].toLowerCase();
  return first;
}

/** Over-approximates the area Magento could reach: base = '' or up to any index.php; # kept and stripped. */
function reachesApi(uri: string): boolean {
  const raw = uri.split("?", 1)[0]!;
  for (const pathname of [raw, raw.split("#", 1)[0]!]) {
    const bases = new Set<string>([""]);
    for (const m of pathname.matchAll(/index(?:\.|%2e)php/gi))
      bases.add(pathname.slice(0, m.index! + m[0].length));
    for (const base of bases) if (API.has(front(pathname, base))) return true;
  }
  return false;
}

const PARTS = [
  "graphql",
  "rest",
  "soap",
  "GraphQL",
  "REST",
  "index.php",
  "index%2ephp",
  ".",
  "..",
  "%2e",
  "%2e%2e",
  "%2f",
  "//",
  "\\",
  ";",
  "#",
  "default",
  "admin",
  "x",
  "",
];

/** mulberry32: a full-period 32-bit generator, so the fuzz covers many distinct addresses. */
function addresses(count: number): string[] {
  let seed = 0x9e3779b9;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const k = 1 + Math.floor(rnd() * 6);
    let uri = "/";
    for (let s = 0; s < k; s++) uri += (rnd() < 0.5 ? "/" : "") + pick(PARTS);
    if (rnd() < 0.25) uri += `?${pick(["", "a=1", "q=../x", "graphql"])}`;
    out.push(uri);
  }
  return out;
}

describe("the admin host's API guards", () => {
  const fuzz = addresses(40_000);

  it("generates many distinct addresses", () => {
    expect(new Set(fuzz).size).toBeGreaterThan(5_000);
  });

  it("refuses every generated address that could reach an API area", () => {
    const holes = fuzz.filter((uri) => reachesApi(uri) && !refused(uri));
    expect(holes.slice(0, 5)).toEqual([]);
  });

  it("the model is sensitive: without the fragment guard it finds holes", () => {
    const weakened = GUARDS.filter((g) => g.source !== "^[^?]*#");
    expect(fuzz.some((uri) => reachesApi(uri) && !refused(uri, weakened))).toBe(true);
  });
});
