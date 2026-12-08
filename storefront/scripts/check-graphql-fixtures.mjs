#!/usr/bin/env node
// pnpm test:graphql
//
// Proves that each check of `pnpm check:graphql` catches its deliberately failing fixture under
// tests/fixtures/graphql/<fixture>/, checked against the committed schema.graphql. Each fixture has
// an expect.json:
//
//   { "rule": "<check>", "files": [<every file that must be caught>] }
//   { "rule": null, "files": [] }   a control (allowed/): nothing may be reported
//
// A fixture passes when every listed file is reported for its check and nothing else is reported.

import path from "node:path";
import { fileURLToPath } from "node:url";

import { expectationProblems, fixtureDirs, readExpect, runCheck } from "./fixture-expectations.mjs";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURES = path.join(APP, "tests/fixtures/graphql");
const CHECK = path.join(APP, "scripts/check-graphql.mjs");

function findings(dir) {
  return JSON.parse(runCheck(process.execPath, [CHECK, dir, "--partial", "--json"], APP))
    .violations;
}

let failed = 0;
const fixtures = fixtureDirs(FIXTURES);

for (const { name, dir } of fixtures) {
  const expect = readExpect(dir);
  const found = findings(dir);
  const problems = expectationProblems(
    expect,
    found,
    (f) => `unexpected: ${f.file}:${f.line} [${f.rule}] ${f.message}`,
  );
  if (problems.length > 0) {
    failed += 1;
    console.error(`FAIL ${name}`);
    for (const p of problems) console.error(`  ${p}`);
  } else {
    const caught = found.map((f) => `${f.file}:${f.line} [${f.rule}]`).join(", ");
    console.log(`ok   ${name}${caught ? `: ${caught}` : ""}`);
  }
}

console.log(`test:graphql: ${fixtures.length - failed} of ${fixtures.length} fixtures pass`);
process.exit(failed > 0 ? 1 : 0);
