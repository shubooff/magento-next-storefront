#!/usr/bin/env node
// pnpm test:design [--board <file>[@<scheme>]] [--page <id>] [--performance <name>] [--bytes-only] [--reuse-build] [playwright arguments]
//
// The design tests (spec 11, section 5): the Playwright project `design` (tests/design/), built
// and served like `pnpm test:e2e --origin=fixtures` (scripts/e2e.mjs: a dedicated `next build` with
// the test pages, `next start`, the fixture origin), with the browser in the pinned Docker image
// (scripts/design/browser.mjs). `--board` and `--page` narrow the run to those boards (the
// performance checks run only on the whole run, with `--page performance` (all of them), or with
// `--performance <name>` (that one, from the manifest's PERFORMANCE); the fonts check runs in every
// run). `--board <file>@light` runs that board in one scheme only (check:local's smoke set for a
// shared foundation, D-109). `--bytes-only` runs only the performance checks' bundle budgets
// (jsBytes, cssBytes) from one cold load without throttling: the bytes are the same under the lab's
// conditions, and the timing budgets belong to the release check (D-109).
// check:local passes the pages, boards and checks a diff can change (scripts/design/targets.mjs). Afterwards it writes
// test-results/design/summary.md from the tests' result files: per board, pass or fail per region
// and check, the failing elements and properties, and the diff images. `--reuse-build` passes through
// to e2e.mjs: it uses the build a `test:e2e --origin=fixtures --reuse-build` kept when the inputs
// are the same (#280), so the two suites build once.
//
// One heavy job: check `pgrep -fl "next build|next start|playwright|design-export"` first.
//
// Stopping (#372): e2e.mjs runs in a process group of its own (scripts/process-group.mjs); a
// SIGINT, SIGTERM or SIGHUP is passed to it as SIGINT, e2e.mjs stops its build, Playwright and
// server, and the browser container is removed after.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expectedChromiumVersion, startDockerBrowser } from "./design/browser.mjs";
import { runInGroup } from "./process-group.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(APP, "test-results/design");
const RESULTS = path.join(OUT, "results");

function take(argv, name) {
  const values = [];
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === name && argv[i + 1]) values.push(argv[++i]);
    else if (argv[i].startsWith(`${name}=`)) values.push(argv[i].slice(name.length + 1));
    else rest.push(argv[i]);
  }
  return { values, rest };
}

const icon = (result) =>
  result.pass
    ? "pass"
    : result.expectedFail
      ? `fail (expected, #${result.expectedFail})`
      : "**FAIL**";

/**
 * summary.md from the result files the tests wrote. `status` is the run's exit code: a failed run
 * with no failing result (a hook or setup that failed before a check could record one) says so, so
 * the summary never reads "0 fail" for a run that failed.
 */
export function summarise(results, status = 0) {
  const byBoard = new Map();
  for (const result of results) {
    const list = byBoard.get(result.board) ?? [];
    list.push(result);
    byBoard.set(result.board, list);
  }
  const lines = ["# Design tests", ""];
  const unexpected = results.filter((result) => !result.pass && !result.expectedFail);
  lines.push(
    `${results.length} checks: ${results.filter((r) => r.pass).length} pass, ` +
      `${results.filter((r) => !r.pass && r.expectedFail).length} fail as expected, ${unexpected.length} fail.`,
    "",
  );
  if (status !== 0 && unexpected.length === 0) {
    lines.push(
      `**The run failed (exit ${status}) though no check recorded a failure:** a setup step or hook failed before a check could run. See the Playwright output.`,
      "",
    );
  }
  for (const [board, list] of [...byBoard].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(
      `## ${board} — ${list[0].title}`,
      "",
      "| Scheme | Region | Check | Result |",
      "|---|---|---|---|",
    );
    for (const result of list) {
      lines.push(
        `| ${result.scheme ?? ""} | ${result.region ?? ""} | ${result.check} | ${icon(result)} |`,
      );
    }
    lines.push("");
    for (const result of list) {
      if (!result.details.length) continue;
      const where = [result.scheme, result.region, result.check].filter(Boolean).join(" › ");
      lines.push(`- **${where}** (${icon(result)})`);
      for (const detail of result.details.slice(0, 40)) lines.push(`  - ${detail}`);
      if (result.details.length > 40) lines.push(`  - … ${result.details.length - 40} more`);
      for (const [label, file] of Object.entries(result.images ?? {}))
        lines.push(`  - ${label}: \`${file}\``);
    }
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

/**
 * The boards a run tests whose manifest `origin` is `magento` (spec 11, section 4; #410). The run
 * serves every board from the fixture origin (`e2e.mjs --origin=fixtures`), so such a board is
 * refused rather than silently tested against the recordings. The selection is the tests' own
 * (tests/design/support/design.ts): `--board` values split on commas, by file name with or without
 * `.dc.html` and with any `@<scheme>` dropped, and by page; none given selects every board. A run
 * tests an active board's regions and any board's interactions; a pending or template board
 * without interactions is not loaded, so its origin does not matter.
 *
 * @template {{ board: string; page: string; status?: string; origin?: string; interactions?: unknown[] }} B
 * @param {B[]} boards
 * @param {{ names?: string[]; pages?: string[] }} [selection]
 * @returns {B[]}
 */
export function magentoBoards(boards, { names = [], pages = [] } = {}) {
  const wanted = names
    .flatMap((value) => value.split(","))
    .filter(Boolean)
    .map((name) => name.split("@")[0]);
  return boards.filter(
    (entry) =>
      entry.origin === "magento" &&
      (entry.status === "active" || (entry.interactions?.length ?? 0) > 0) &&
      (!wanted.length ||
        wanted.some((name) => entry.board === name || entry.board === `${name}.dc.html`)) &&
      (!pages.length || pages.includes(entry.page)),
  );
}

async function main(argv) {
  const boards = take(argv, "--board");
  const pages = take(boards.rest, "--page");
  const performance = take(pages.rest, "--performance");
  const bytesOnly = performance.rest.includes("--bytes-only");
  const playwrightArgs = performance.rest.filter((arg) => arg !== "--bytes-only");
  const schemes = boards.values.map((value) => value.split("@")[1]).filter(Boolean);
  if (schemes.some((scheme) => scheme !== "light" && scheme !== "dark")) {
    console.error(`test:design: --board <file>@<scheme> takes light or dark`);
    return 2;
  }
  if (!playwrightArgs.some((arg) => arg.startsWith("--workers") || arg === "-j")) {
    playwrightArgs.push("--workers=1");
  }
  const manifest = await import("../design/manifest.ts");
  const known = manifest.PERFORMANCE.map((check) => check.name);
  const unknown = performance.values.filter((name) => !known.includes(name));
  if (unknown.length) {
    console.error(
      `test:design: no performance check named ${unknown.join(", ")} (design/manifest.ts has ${known.join(", ")})`,
    );
    return 2;
  }
  const narrowedToPerformance =
    pages.values.includes("performance") || performance.values.length > 0;
  const canvasPages = pages.values.filter((page) => page !== "performance");
  const onMagento = magentoBoards(manifest.BOARDS, { names: boards.values, pages: canvasPages });
  // A run narrowed to the performance checks alone tests no board.
  if (
    onMagento.length &&
    !(narrowedToPerformance && !boards.values.length && !canvasPages.length)
  ) {
    console.error(
      `test:design: ${onMagento.map((entry) => entry.board).join(", ")} ${onMagento.length === 1 ? "has" : "have"} origin "magento" in design/manifest.ts, ` +
        'but the design tests run only against the fixture origin; record what the board needs (pnpm fixtures:record) and set origin "fixtures", or narrow the run with --board / --page',
    );
    return 2;
  }
  const files = [];
  if (boards.values.length || canvasPages.length)
    files.push("tests/design/boards.spec.ts", "tests/design/interactions.spec.ts");
  if (narrowedToPerformance) files.push("tests/design/performance.spec.ts");
  // A narrowed run still checks the fonts: references drawn with stale fonts compare wrongly.
  if (files.length) files.push("tests/design/fonts.spec.ts");

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(RESULTS, { recursive: true });
  const docker = await startDockerBrowser();
  let status = 1;
  try {
    status = await runInGroup(
      process.execPath,
      [
        path.join(APP, "scripts/e2e.mjs"),
        "--origin=fixtures",
        "--project=design",
        ...files,
        ...playwrightArgs,
      ],
      {
        cwd: APP,
        env: {
          ...process.env,
          DESIGN_WS_ENDPOINT: docker.wsEndpoint,
          DESIGN_CHROMIUM: expectedChromiumVersion(),
          DESIGN_BOARDS: boards.values.join(","),
          DESIGN_PAGES: canvasPages.join(","),
          DESIGN_LAB: bytesOnly ? "bytes" : "",
          DESIGN_PERFORMANCE: pages.values.includes("performance")
            ? ""
            : performance.values.join(","),
        },
      },
    );
  } finally {
    docker.stop();
  }
  const results = existsSync(RESULTS)
    ? readdirSync(RESULTS)
        .filter((file) => file.endsWith(".json"))
        .sort()
        .map((file) => JSON.parse(readFileSync(path.join(RESULTS, file), "utf8")))
    : [];
  writeFileSync(path.join(OUT, "summary.md"), summarise(results, status));
  console.log(
    `test:design: ${path.relative(APP, path.join(OUT, "summary.md"))} (${results.length} checks)`,
  );
  return status;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exit(await main(process.argv.slice(2)));
