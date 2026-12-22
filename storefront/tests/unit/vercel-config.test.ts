import type { Route } from "@vercel/config/v1";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { config } from "../../vercel";

// Which pushes deploy on their own (spec 09 section 7, D-179). Vercel matches the keys with
// minimatch; Node's `matchesGlob` agrees with it for `*` and `**`, which is all the keys use.
function deploys(branch: string): boolean {
  const rules = config.git?.deploymentEnabled;
  if (typeof rules !== "object" || rules === null) throw new Error("expected per-branch rules");
  const matched = Object.entries(rules).filter(([pattern]) =>
    path.posix.matchesGlob(branch, pattern),
  );
  // Vercel: a branch matching several rules deploys when at least one is true; unnamed ones deploy.
  return matched.length === 0 || matched.some(([, enabled]) => enabled);
}

describe("vercel.ts git.deploymentEnabled", () => {
  it("deploys staging on every push", () => {
    expect(deploys("staging")).toBe(true);
  });

  it("does not deploy main until P7-1", () => {
    expect(deploys("main")).toBe(false);
  });

  it("does not deploy the task branches, however many slashes", () => {
    expect(deploys("claude/497-wishlist-boards")).toBe(false);
    expect(deploys("claude/520-vercel-previews")).toBe(false);
    expect(deploys("claude/a/b")).toBe(false);
  });

  it("leaves other branches to Vercel's default", () => {
    expect(deploys("claude")).toBe(true);
    expect(deploys("feature-x")).toBe(true);
  });

  it("keeps production builds skipped (D-060)", () => {
    expect(config.ignoreCommand).toBe('[ "$VERCEL_ENV" = production ]');
  });
});

// Each would reach another part of Magento, with the shop's origin secret, if a path were passed on.
const NOT_THE_WEBHOOK = [
  "/stripe/webhooks/%2e%2e/%2e%2e/graphql",
  "/stripe/webhooks/%252e%252e/%252e%252e/graphql",
  "/stripe/webhooks/..%2f..%2fgraphql",
  "/stripe/webhooks/../../rest/V1/orders",
  "/stripe/webhooks//graphql",
  "/stripe/webhooks//",
  "//stripe/webhooks/",
  "/stripe/webhooks/index/index",
  "/stripe/webhooks%2f",
  "/stripe/webhooks;/graphql",
  "/stripe/webhooksx",
  "/stripe/",
  "/stripe/other/index/",
  "/x/stripe/webhooks/",
];

describe("vercel.ts routes", () => {
  it("are plain literals in the file: Vercel reads them before any build", () => {
    const source = readFileSync(path.join(import.meta.dirname, "../../vercel.ts"), "utf8");
    expect(source).toContain('dest: "$MAGENTO_ORIGIN/stripe/webhooks/"');
    expect(source).toContain('args: "$ORIGIN_SECRET"');
    expect(source).not.toMatch(/^import (?!type )/m);
  });

  // As Vercel receives it (spec 09, section 4).
  const route = config.routes?.[0] as Route;

  it("sends POSTs of exactly Stripe's webhook path to one fixed address", () => {
    expect(config.routes).toHaveLength(1);
    expect(config.rewrites).toBeUndefined();
    expect(route.methods).toEqual(["POST"]);
    // No `$1`: nothing of the caller's path reaches Magento.
    expect(route.dest).toBe("$MAGENTO_ORIGIN/stripe/webhooks/");
    expect(route.env).toEqual(["MAGENTO_ORIGIN"]);
    const src = new RegExp(route.src ?? "");
    expect("/stripe/webhooks").toMatch(src);
    expect("/stripe/webhooks/").toMatch(src);
  });

  it.each(NOT_THE_WEBHOOK)("does not send %s to Magento", (path) => {
    expect(path).not.toMatch(new RegExp(route.src ?? ""));
  });

  it("sets the origin secret from the environment passes no cookie either way, and keeps the answer out of the cache", () => {
    expect(route.transforms).toEqual([
      {
        type: "request.headers",
        op: "set",
        target: { key: "x-origin-secret" },
        args: "$ORIGIN_SECRET",
        env: ["ORIGIN_SECRET"],
      },
      { type: "request.headers", op: "delete", target: { key: "cookie" } },
      { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
      {
        type: "response.headers",
        op: "set",
        target: { key: "x-vercel-enable-rewrite-caching" },
        args: "0",
      },
    ]);
  });
});
