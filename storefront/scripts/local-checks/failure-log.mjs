// What check:local prints of a failing step (#714). A cloud session reads only the job's log, not the
// artifact with the step logs, so the error itself has to be in what is printed: a failed test's own
// error from Playwright's report, else the lines of the step's log that report an error, wherever they
// are in it, and in both cases the log's last lines.

import { stripVTControlCharacters } from "node:util";

const TAIL_LINES = 30;
const MAX_LINES = 240;
const TEST_LINES = 40;

/**
 * What marks an error in a step's log, the most telling first: [pattern, lines before, lines after].
 * The next group is read only for the room the ones before it left; the last only when no other matched.
 */
const MARKS = [
  [
    /^\s*FAIL\s|^\s*\d+\) \S|^There (?:was|were) \d+ (?:failure|error)|\berror TS\d+|Failed to compile|^\s*(?:Uncaught |PHP )?(?:Fatal error|[\w\\]*(?:Error|Exception))\b.*:/,
    3,
    25,
  ],
  [/^\s*[×✗✘✖]\s/, 1, 4],
];
const ANY_ERROR = [/\b(?:error|failed|failure|fatal)\b/i, 2, 6];

/** Sessions, tokens and keys, as the artifact's step_logs.py removes them: the job's log is public. */
const TOKENS = [
  /\bgh[a-z]_[\w.-]{16,}|\bgithub_pat_\w{16,}|\bwhsec_[\w+/=]{8,}|\b[a-z]k_(?:test|live)_\w{8,}/g,
  /\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g,
  /(?<=Bearer )[^\s"',]+/g,
  /(?<![A-Za-z0-9])(?=[A-Za-z]*[0-9])(?=[0-9]*[A-Za-z])[A-Za-z0-9]{32}(?![A-Za-z0-9])/g,
];

export function withoutTokens(text) {
  return TOKENS.reduce((out, pattern) => out.replace(pattern, "***"), text);
}

/**
 * The lines of `log` that report an error, with those around them, and its last `tail` lines, in the
 * log's order; what lies between is counted, not printed. At most `max` lines besides the tail.
 */
export function errorExcerpt(log, { max = MAX_LINES, tail = TAIL_LINES } = {}) {
  const lines = withoutTokens(stripVTControlCharacters(log)).trimEnd().split("\n");
  const kept = new Set();
  const take = ([pattern, before, after]) => {
    lines.forEach((line, index) => {
      if (!pattern.test(line)) return;
      // The marked line first, so the limit never keeps its surroundings without it.
      const around = [index];
      for (let i = index + 1; i <= Math.min(lines.length - 1, index + after); i++) around.push(i);
      for (let i = index - 1; i >= Math.max(0, index - before); i--) around.push(i);
      for (const i of around) if (kept.size < max) kept.add(i);
    });
  };
  for (const mark of MARKS) take(mark);
  if (!kept.size) take(ANY_ERROR);
  for (let i = Math.max(0, lines.length - tail); i < lines.length; i++) kept.add(i);
  const out = [];
  let next = 0;
  for (const index of [...kept].sort((a, b) => a - b)) {
    if (index > next) out.push(`… ${index - next} lines not shown`);
    out.push(lines[index]);
    next = index + 1;
  }
  return out;
}

/** The lines printed for a failed step: `failures` is failuresOf()'s result for it. */
export function failureReport(failures, log, { max = MAX_LINES } = {}) {
  const tests = failures.filter((failure) => failure.test);
  if (!tests.some((failure) => failure.error)) return errorExcerpt(log, { max });
  const out = [];
  for (const { test, error } of tests) {
    out.push(`${test.file}:${test.line} [${test.project}] ${test.titles.join(" › ")}`);
    if (!error || out.length >= max) continue;
    const text = withoutTokens(stripVTControlCharacters(error)).trimEnd().split("\n");
    out.push(...text.slice(0, TEST_LINES).map((line) => `  ${line}`));
    if (text.length > TEST_LINES) out.push(`  … ${text.length - TEST_LINES} more lines`);
  }
  // A failure outside the tests (the bundle or shell-tag check, an unrecorded request).
  for (const { error } of failures.filter((failure) => !failure.test))
    out.push(...withoutTokens(error).split("\n").slice(0, TEST_LINES));
  const tail = withoutTokens(stripVTControlCharacters(log)).trimEnd().split("\n");
  return [...out, "The log's last lines:", ...tail.slice(-TAIL_LINES)];
}
