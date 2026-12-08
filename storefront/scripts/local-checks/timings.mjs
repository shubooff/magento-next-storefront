// The measured averages the pull request check plans its time budget from (#315, D-109), and the
// reading of Playwright's results that feeds them and the release check.
//
// Where: <main checkout>/storefront/.local-checks/timings.json (git-ignored), one file for every
// worktree of this repository, so a run in any worktree learns from the others. Each key keeps the
// last SAMPLES measurements; its estimate is their mean. A key never measured falls back to
// DEFAULTS, by kind (measured once by hand on 2026-11-24, on #311's full run).
//
// Keys:
// - `step:<id>`: a whole step that is not a test suite (lint, unit tests, Magento's PHPUnit, …);
// - `overhead:<id>`: a test step's time outside its tests (build or reuse, servers, the browser);
// - `e2e:<project>:<spec>`: one spec file's tests in that Playwright project;
// - `design:<board>:<scheme>`: one board's checks in one scheme (every region and check);
//   `design:<board>:interactions`: its manifest interactions (motion and reduced motion);
// - `bytes:<check>` and `lab:<check>`: a performance check, bundle bytes only or the whole lab.
//   Their work is in a beforeAll hook, which Playwright does not time per test, so they stay at
//   their defaults and the step's overhead absorbs the rest.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

export const SAMPLES = 5;

/** Estimates (ms) for keys never measured, by the key's kind. */
export const DEFAULTS = {
  step: 3_000,
  "step:unit": 10_000,
  "step:typecheck": 15_000,
  "step:build-fixtures": 25_000,
  "step:magento-unit": 10_000,
  "step:magento-integration": 120_000,
  "overhead:e2e-fixtures": 45_000,
  "overhead:design": 60_000,
  "overhead:e2e-magento": 75_000,
  "e2e:fixture-origin": 6_000,
  "e2e:magento": 8_000,
  design: 30_000,
  "design:interactions": 5_000,
  bytes: 8_000,
  lab: 60_000,
};

export function defaultFor(key) {
  if (key in DEFAULTS) return DEFAULTS[key];
  const [kind, a] = key.split(":");
  if (kind === "e2e") return DEFAULTS[`e2e:${a}`] ?? DEFAULTS["e2e:fixture-origin"];
  if (kind === "design")
    return key.endsWith(":interactions") ? DEFAULTS["design:interactions"] : DEFAULTS.design;
  if (kind === "overhead") return DEFAULTS["overhead:e2e-fixtures"];
  return DEFAULTS[kind] ?? DEFAULTS.step;
}

export function loadTimings(file) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return data && typeof data.items === "object" ? data : { version: 1, items: {} };
  } catch {
    return { version: 1, items: {} };
  }
}

/** The estimate for `key` (ms): the mean of its samples, or its default. */
export function estimate(timings, key) {
  const samples = timings.items[key];
  if (!samples?.length) return defaultFor(key);
  return Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length);
}

/** Whether `key` has been measured at least once. */
export function measured(timings, key) {
  return Boolean(timings.items[key]?.length);
}

/** Adds measurements ({ key: ms }) to `timings` in place, keeping the last SAMPLES of each. */
export function addSamples(timings, durations) {
  for (const [key, ms] of Object.entries(durations)) {
    if (!(ms > 0)) continue;
    const list = [...(timings.items[key] ?? []), Math.round(ms)].slice(-SAMPLES);
    timings.items[key] = list;
  }
  return timings;
}

/** Writes `timings` atomically (two worktrees may finish a step at about the same time). */
export function saveTimings(file, timings) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(timings, null, 1)}\n`);
  renameSync(temporary, file);
}

/** Records `durations` into the file, merging with what another run wrote meanwhile. */
export function recordTimings(file, durations) {
  saveTimings(file, addSamples(loadTimings(file), durations));
}

/**
 * The tests of a Playwright JSON report, flat: { project, file, line, titles (the describe titles
 * and the test's), status ("passed" | "failed" | "skipped" | "flaky"), ms, error }. The report
 * names files relative to the configuration's rootDir; `file` is relative to `app` instead
 * ("tests/e2e/x.spec.ts", "tests/design/boards.spec.ts").
 */
export function testsOfReport(report, app = process.cwd()) {
  const root = report.config?.rootDir;
  const relative = (file) =>
    root && file ? path.relative(app, path.resolve(root, file)).split(path.sep).join("/") : file;
  const out = [];
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const results = test.results ?? [];
        const last = results.at(-1);
        const status =
          test.status === "skipped"
            ? "skipped"
            : test.status === "expected"
              ? "passed"
              : test.status === "flaky"
                ? "flaky"
                : "failed";
        const error = results
          .flatMap((result) => result.errors ?? (result.error ? [result.error] : []))
          .map((e) => stripVTControlCharacters(e.message ?? e.value ?? ""))
          .filter(Boolean)
          .join("\n");
        out.push({
          project: test.projectName ?? "",
          file: relative(spec.file ?? suite.file ?? ""),
          line: spec.line ?? 0,
          titles: [...titles, spec.title],
          status,
          ms: results.reduce((sum, result) => sum + (result.duration ?? 0), 0),
          error: last ? error : "",
        });
      }
    }
    for (const child of suite.suites ?? []) {
      // A file's suite has the file's path as its title: not a describe title.
      const isFile = child.title === child.file || /\.spec\.[mc]?[jt]sx?$/.test(child.title);
      visit(child, isFile ? titles : [...titles, child.title]);
    }
  };
  for (const suite of report.suites ?? []) visit(suite, []);
  return out;
}

const DURATION = /\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;
const LIST_LINE =
  /^\s*([✓✘-])\s+\d+\s+\[([^\]]+)\] › ([^:]+):(\d+):\d+ › (.*?)(?:\s+\((\d+(?:\.\d+)?(?:ms|s|m))\))?\s*$/;

/** The tests of a list reporter's log, as testsOfReport() gives them (no error text). */
export function testsOfListLog(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const match = line.match(LIST_LINE);
    if (!match) continue;
    const [, mark, project, file, lineNo, title] = match;
    const duration = line.match(DURATION);
    const ms = duration
      ? Number(duration[1]) * (duration[2] === "ms" ? 1 : duration[2] === "s" ? 1000 : 60_000)
      : 0;
    out.push({
      project,
      file,
      line: Number(lineNo),
      titles: title.split(" › "),
      status: mark === "✓" ? "passed" : mark === "✘" ? "failed" : "skipped",
      ms,
      error: "",
    });
  }
  return out;
}

/** "Main.dc.html (Home · desktop)" → "Main.dc.html". */
const boardOf = (title) => title.split(" (")[0];

/**
 * Per-item durations ({ key: ms }) from a step's tests: specs per project, design boards per
 * scheme and their interactions.
 */
export function itemDurations(tests) {
  const out = {};
  const add = (key, ms) => {
    out[key] = (out[key] ?? 0) + ms;
  };
  for (const test of tests) {
    if (test.status === "skipped") continue;
    const file = test.file.replace(/^.*?(tests\/)/, "$1");
    if (test.project === "design") {
      if (file.endsWith("boards.spec.ts") && test.titles.length >= 2) {
        // titles: [board describe, "light › region › check"] or the scheme as its own title.
        const scheme = test.titles[1].split(" › ")[0];
        if (scheme === "light" || scheme === "dark")
          add(`design:${boardOf(test.titles[0])}:${scheme}`, test.ms);
      } else if (file.endsWith("interactions.spec.ts") && test.titles.length >= 1) {
        add(`design:${boardOf(test.titles[0])}:interactions`, test.ms);
      }
      continue;
    }
    add(`e2e:${test.project}:${file}`, test.ms);
  }
  return out;
}

/** The sum of the tests' durations (ms). */
export function testTime(tests) {
  return tests.reduce((sum, test) => sum + test.ms, 0);
}

/** A step's tests: from its JSON report, or from its list log when there is none. */
export function stepTests({ reportFile, logFile, app = process.cwd() }) {
  if (reportFile && existsSync(reportFile)) {
    try {
      return testsOfReport(JSON.parse(readFileSync(reportFile, "utf8")), app);
    } catch {
      // A run that died while writing: read the log instead.
    }
  }
  return logFile && existsSync(logFile) ? testsOfListLog(readFileSync(logFile, "utf8")) : [];
}
