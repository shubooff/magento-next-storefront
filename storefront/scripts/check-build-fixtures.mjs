#!/usr/bin/env node
// pnpm test:build-fixtures
//
// Proves the rules that only `next build` enforces (spec 00 section 4, "build"). Each fixture in
// tests/fixtures/build/<fixture>/ has an expect.json:
//
//   { "files": { "<file in the fixture>": "<path in the app>" }, "route": "<route>", "error": "<text>" }
//
// For each fixture the files are copied into the app under a (build-fixture) route group, which
// .gitignore excludes, `next build` runs into its own output folder (DIST_DIR, so the app's .next
// is left alone), and afterwards, also on Ctrl+C, the copies and that folder are removed and
// tsconfig.json and next-env.d.ts, which `next build` rewrites to point at DIST_DIR's types, are
// restored. A fixture passes when
// the build fails and its output contains both the expected error text and the fixture's route,
// so a build that fails for another reason (Magento unreachable, a type error) does not pass.
// Needs what `next build` needs: the build-time variables and a reachable Magento.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { keepBuildRewrites } from "./next-build-rewrites.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = path.join(APP, "tests/fixtures/build");
const GROUP = "(build-fixture)";
const NEXT = path.join(APP, "node_modules/.bin/next");
// Read by next.config.ts; a dot folder, so tsc's **/*.ts does not pick up its generated types.
const DIST_DIR = ".next-build-fixtures";

const restoreRewrites = keepBuildRewrites(APP);
const copied = new Set();

function removeCopies() {
  for (const group of copied) rmSync(group, { recursive: true, force: true });
  copied.clear();
  rmSync(path.join(APP, DIST_DIR), { recursive: true, force: true });
  restoreRewrites();
}

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => {
    removeCopies();
    process.exit(130);
  });
}

function fixtureTargets(expect) {
  return Object.entries(expect.files).map(([from, to]) => {
    if (!to.split("/").includes(GROUP)) {
      throw new Error(`${to}: a fixture file must be copied under a ${GROUP} route group`);
    }
    return { from, to: path.join(APP, to) };
  });
}

function groupDirs(targets) {
  return [...new Set(targets.map(({ to }) => to.slice(0, to.indexOf(GROUP) + GROUP.length)))];
}

function check(name) {
  const dir = path.join(FIXTURES, name);
  const expect = JSON.parse(readFileSync(path.join(dir, "expect.json"), "utf8"));
  const targets = fixtureTargets(expect);
  const groups = groupDirs(targets);
  for (const group of groups) {
    if (existsSync(group))
      throw new Error(
        `${path.relative(APP, group)} exists (left by an interrupted run?); remove it first`,
      );
  }
  for (const group of groups) copied.add(group);
  try {
    for (const { from, to } of targets) {
      mkdirSync(path.dirname(to), { recursive: true });
      cpSync(path.join(dir, from), to);
    }
    const build = spawnSync(NEXT, ["build"], {
      cwd: APP,
      encoding: "utf8",
      env: { ...process.env, NEXT_DIST_DIR: DIST_DIR },
    });
    const output = `${build.stdout ?? ""}\n${build.stderr ?? ""}`;
    const failed = build.status !== 0;
    const hasError = output.includes(expect.error);
    const hasRoute = output.includes(expect.route);
    if (failed && hasError && hasRoute) {
      console.log(`ok    ${name}: the build failed with "${expect.error}" for ${expect.route}`);
      return true;
    }
    console.log(`FAIL  ${name}: exit ${build.status}, error text ${hasError}, route ${hasRoute}`);
    console.log(output.split("\n").slice(-40).join("\n"));
    return false;
  } finally {
    removeCopies();
  }
}

const names = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const results = names.map(check);
const passed = results.filter(Boolean).length;
console.log(`\n${passed} of ${names.length} build fixtures behave as expected`);
process.exit(passed === names.length ? 0 : 1);
