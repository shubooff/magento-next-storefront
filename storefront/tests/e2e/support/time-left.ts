import { test } from "@playwright/test";

/**
 * The time a wait may take: what is left of the test's timeout since `started` (the test's start,
 * from its file's `beforeEach`), less a margin, so a wait that runs out fails with its own message
 * rather than the test's timeout (#355).
 */
export function timeLeft(started: number, margin = 1_000): number {
  return Math.max(test.info().timeout - (Date.now() - started) - margin, 1_000);
}
