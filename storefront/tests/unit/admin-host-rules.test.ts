import { describe, expect, it } from "vitest";

// The admin listener's refusal of the storefront APIs (#770) is a set of nginx `if ($request_uri ~* …)`
// guards in magento/docker/web/default.conf.template. This mirrors them here and fuzzes addresses
// against an over-approximating model of how Magento picks the area, so a regression in the rule is
// caught without a running Magento. The live behaviour is admin-host.spec.ts.

/** The guards on $request_uri, in order, as the template has them (case-insensitive, like `~*`). */
const GUARDS = [
  /^[^?]*#/,
  /^[^?]*\/(\.|%2e){1,2}(\/|\?|$)/i,
  /^(?!\/+index(\.|%2e)php(\/|\?|$))[^?]*index(\.|%2e)php/i,
  /^[^?]*index(\.|%2e)php[^?]*index(\.|%2e)php/i,
  /^\/+(index(\.|%2e)php\/+)?([^/?]+\/+)?(graphql|rest|soap)(\/|\?|$)/i,
];
const refused = (uri: string, guards = GUARDS) => guards.some((g) => g.test(uri));

const API = new Set(["graphql", "rest", "soap"]);
const STORE = new Set(["default", "store", "admin"]);

/** The first path segment Magento would route on, for a given base-URL guess (no ".." resolution). */
function front(path: string, base: string): string {
  let rest = path.startsWith(base) ? path.slice(base.length) : path;
  if (rest.startsWith("/")) rest = `/${rest.replace(/^\/+/, "")}`;
  const segs = rest.split("/").filter(Boolean);
  if (segs.length === 0) return "";
  const first = segs[0]!.toLowerCase();
  // A valid store code is stripped (web/url/use_store), so the next segment becomes the front name.
  if (STORE.has(first) && segs[1]) return segs[1].toLowerCase();
  return first;
}

/** Over-approximates the area Magento could reach: base = '' or up to any index.php; # kept and stripped. */
function reachesApi(uri: string): boolean {
  const raw = uri.split("?", 1)[0]!;
  for (const path of [raw, raw.split("#", 1)[0]!]) {
    const bases = new Set<string>([""]);
    for (const m of path.matchAll(/index(?:\.|%2e)php/gi))
      bases.add(path.slice(0, m.index! + m[0].length));
    for (const base of bases) if (API.has(front(path, base))) return true;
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

function* addresses(count: number): Generator<string> {
  let seed = 1;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  for (let i = 0; i < count; i++) {
    const k = 1 + Math.floor(rnd() * 6);
    let uri = "/";
    for (let s = 0; s < k; s++) uri += (rnd() < 0.5 ? "/" : "") + pick(PARTS);
    if (rnd() < 0.25) uri += `?${pick(["", "a=1", "q=../x", "graphql"])}`;
    yield uri;
  }
}

describe("the admin host's API guards", () => {
  it("refuses every generated address that could reach an API area", () => {
    const holes: string[] = [];
    for (const uri of addresses(40_000)) if (reachesApi(uri) && !refused(uri)) holes.push(uri);
    expect(holes.slice(0, 5)).toEqual([]);
  });

  it("the model is sensitive: without the fragment guard it finds holes", () => {
    const weakened = GUARDS.slice(1);
    let found = 0;
    for (const uri of addresses(40_000)) if (reachesApi(uri) && !refused(uri, weakened)) found++;
    expect(found).toBeGreaterThan(0);
  });
});
