// The fingerprint of a browser-test build (scripts/e2e.mjs --reuse-build; #280): what `next build`
// reads, so a kept build is reused only when a new one would be built from the same inputs.
//
// - Files: every file of the storefront that git tracks or would track (untracked but not ignored),
//   by path and content, except those that cannot reach the build (TEST_ONLY below). The test pages
//   copied in by e2e.mjs are ignored copies of tests/e2e/pages/ and tests/e2e/editor-pages/, which
//   count. So do the recordings: a fixture-origin build prerenders from them.
// - Environment: the variables the build reads (every `process.env.NAME` in lib/config/env.ts and
//   next.config.ts, spec 00 rule 11, plus Next.js's and Vercel's own), from the environment the build
//   is given, and the contents of the .env files `next build` loads. Only their hash is kept; no
//   value is ever printed or written.
// - The installed dependencies: pnpm's record of what is in node_modules (node_modules/.pnpm/
//   lock.yaml) and the installed Next.js's package.json, so a build made before `pnpm install` is
//   not reused after it.
// - Node's version and the platform.
//
// A build against local Magento also depends on Magento's data, which no fingerprint sees: such a
// build is never reused.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Files that never reach `next build`: unit, integration and design tests, specs, other fixtures. */
const TEST_ONLY = [
  /^tests\/(unit|integration|design|support)\//,
  /^tests\/e2e\/support\//,
  /^tests\/e2e\/.*\.spec\.ts$/,
  /^tests\/fixtures\/(rules|graphql|build)\//,
  /^design\/reference\//,
  /^test-results\//,
  /\.md$/,
];

/** The .env files `next build` loads (NODE_ENV=production). */
const ENV_FILES = [".env", ".env.production", ".env.local", ".env.production.local"];

/** What `pnpm install` put in node_modules: its lockfile of the installed tree, and Next.js. */
const INSTALLED = ["node_modules/.pnpm/lock.yaml", "node_modules/next/package.json"];

/** Names read by the build besides those named in the app's own readers. */
const PLATFORM_VARIABLE = /^(NEXT_|__NEXT|TURBOPACK|VERCEL_)|^(NODE_ENV|CI|NODE_OPTIONS)$/;

function git(app, args) {
  const result = spawnSync("git", args, { cwd: app, encoding: "buffer", maxBuffer: 64 << 20 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed`);
  return result.stdout;
}

/** The variable names lib/config/env.ts and next.config.ts read. */
function appVariables(app) {
  const names = new Set();
  for (const file of ["lib/config/env.ts", "next.config.ts"]) {
    const source = readFileSync(path.join(app, file), "utf8");
    for (const match of source.matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(match[1]);
  }
  return names;
}

/** Whether a file (relative to the app) can reach `next build`. */
export function isBuildInput(file) {
  return !TEST_ONLY.some((pattern) => pattern.test(file));
}

/** Files that count, relative to the app, sorted. */
export function buildInputs(app) {
  return git(app, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."])
    .toString("utf8")
    .split("\0")
    .filter((file) => file && isBuildInput(file))
    .sort();
}

/**
 * The fingerprint of a build of `app` with the environment `env` (the whole environment the build
 * process gets), and `extra` (the build's mode). Equal fingerprints mean equal inputs.
 */
export function buildFingerprint(app, env, extra = {}) {
  const hash = createHash("sha256");
  const add = (label, value) => hash.update(`${label}\0${value}\0`);
  for (const file of buildInputs(app)) {
    const full = path.join(app, file);
    // A file git lists but the working tree no longer has (deleted, not yet staged).
    add(
      `file:${file}`,
      existsSync(full) ? createHash("sha256").update(readFileSync(full)).digest("hex") : "-",
    );
  }
  const names = appVariables(app);
  for (const name of Object.keys(env).sort()) {
    if (names.has(name) || PLATFORM_VARIABLE.test(name)) add(`env:${name}`, env[name] ?? "");
  }
  for (const file of ENV_FILES) {
    const full = path.join(app, file);
    if (existsSync(full)) add(`envfile:${file}`, readFileSync(full, "utf8"));
  }
  for (const file of INSTALLED) {
    const full = path.join(app, file);
    add(`installed:${file}`, existsSync(full) ? readFileSync(full, "utf8") : "-");
  }
  add("node", process.version);
  add("platform", `${process.platform}-${process.arch}`);
  for (const key of Object.keys(extra).sort()) add(`extra:${key}`, String(extra[key]));
  return hash.digest("hex");
}

/** HEAD's short commit and whether the working tree differs from it, for messages. */
export function describeHead(app) {
  const commit = git(app, ["rev-parse", "--short", "HEAD"]).toString().trim();
  const dirty = git(app, ["status", "--porcelain", "--", "."]).toString().trim() !== "";
  return dirty ? `${commit} with uncommitted changes` : commit;
}
