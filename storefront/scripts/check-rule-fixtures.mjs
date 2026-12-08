#!/usr/bin/env node
// pnpm test:rules
//
// Proves that each rule of spec 00 section 4 enforced by lint or script catches its deliberately
// failing fixture under tests/fixtures/rules/<fixture>/. Each fixture has an expect.json:
//
//   { "tool": "lint" | "script", "rule": <number>, "files": [<every file that must be caught>] }
//   { "tool": "both", "files": [] }   a control: lint and script must both report nothing
//
// Lint findings name their rule in their message, or by their code (LINT_CODES below).
// A fixture passes when every listed file is reported for its rule, and nothing else is reported
// (no other rule, no unlisted file), so a fixture cannot pass by tripping an unrelated check.

import path from "node:path";
import { fileURLToPath } from "node:url";

import { expectationProblems, fixtureDirs, readExpect, runCheck } from "./fixture-expectations.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = path.join(APP, "tests/fixtures/rules");
const OXLINT = path.join(APP, "node_modules/.bin/oxlint");
const LINT_CONFIG = path.join(APP, "scripts/fixtures.oxlintrc.json");
const CHECK_RULES = path.join(APP, "scripts/check-rules.mjs");

// Lint rules whose messages are oxlint's own, not ours ("Rule N (spec 00)"), by diagnostic code.
const LINT_CODES = new Map([
  ["react-hooks(rules-of-hooks)", 25],
  ["react(hooks)", 25],
]);

function lintFindings(dir) {
  const out = JSON.parse(runCheck(OXLINT, ["-c", LINT_CONFIG, "-f", "json", dir], APP));
  return out.diagnostics.map((d) => {
    const m = /^Rule (\d+) \(spec 00\)/.exec(d.help ?? "");
    return {
      rule: m ? Number(m[1]) : (LINT_CODES.get(d.code) ?? null),
      file: path.relative(dir, path.join(APP, d.filename)).split(path.sep).join("/"),
      message: `${d.code}: ${d.help ?? d.message}`,
    };
  });
}

function scriptFindings(dir) {
  const out = JSON.parse(
    runCheck(process.execPath, [CHECK_RULES, dir, "--partial", "--json"], APP),
  );
  return out.violations.map((v) => ({ rule: v.rule, file: v.file, message: v.message }));
}

let failed = 0;
const fixtures = fixtureDirs(FIXTURES);

for (const { name, dir } of fixtures) {
  const expect = readExpect(dir);
  const findings = [
    ...(expect.tool === "lint" || expect.tool === "both"
      ? lintFindings(dir).map((f) => ({ ...f, tool: "lint" }))
      : []),
    ...(expect.tool === "script" || expect.tool === "both"
      ? scriptFindings(dir).map((f) => ({ ...f, tool: "script" }))
      : []),
  ];
  const problems = expectationProblems(
    expect,
    findings,
    (f) => `unexpected (${f.tool}): ${f.file} rule ${f.rule}: ${f.message}`,
  );
  const label =
    expect.tool === "both" ? "control, no findings" : `rule ${expect.rule} by ${expect.tool}`;
  if (problems.length === 0) {
    console.log(
      `ok    ${name.padEnd(16)} ${label}: ${findings.length} finding(s) in ${expect.files.length} file(s)`,
    );
  } else {
    failed++;
    console.log(`FAIL  ${name.padEnd(16)} ${label}`);
    for (const p of problems) console.log(`      ${p}`);
  }
}

console.log(`\n${fixtures.length - failed} of ${fixtures.length} fixtures behave as expected`);
process.exitCode = failed > 0 ? 1 : 0;
