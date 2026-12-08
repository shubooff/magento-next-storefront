// What `test:rules` and `test:graphql` share: each fixture folder has an expect.json naming its
// rule and every file that must be caught, and a fixture passes when the check reports exactly those
// files for that rule and nothing else, so it cannot pass by tripping an unrelated check.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Runs a check that exits 1 when it finds problems; returns its stdout either way. */
export function runCheck(command, args, cwd) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (error.status === 1 && error.stdout) return error.stdout;
    throw error;
  }
}

/** Every fixture folder under `root` ({ name, dir }), sorted by name. */
export function fixtureDirs(root) {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({ name, dir: path.join(root, name) }));
}

/** A fixture's expect.json, read when its turn comes. */
export function readExpect(dir) {
  return JSON.parse(readFileSync(path.join(dir, "expect.json"), "utf8"));
}

/**
 * The ways `findings` ({ rule, file }) differ from `expect` ({ rule, files }): a listed file not
 * reported for the rule, then each finding of another rule or an unlisted file, as `unexpected`
 * words it.
 */
export function expectationProblems(expect, findings, unexpected) {
  const problems = [];
  for (const file of expect.files) {
    if (!findings.some((f) => f.file === file && f.rule === expect.rule)) {
      problems.push(`not caught: ${file}`);
    }
  }
  for (const f of findings) {
    if (f.rule !== expect.rule || !expect.files.includes(f.file)) problems.push(unexpected(f));
  }
  return problems;
}
