import { describe, expect, it } from "vitest";

import { failuresOf } from "../../scripts/check-local.mjs";
import { errorExcerpt, failureReport } from "../../scripts/local-checks/failure-log.mjs";
import { failureIssue } from "../../scripts/local-checks/release.mjs";

// What check:local prints of a failing step (#714): the error itself, wherever it is in the log.

const noise = (count: number, word = "ok") =>
  Array.from({ length: count }, (_, index) => `${word} ${index}`);
const step = { id: "unit", label: "`pnpm test`" };

describe("the printed part of a failing step", () => {
  it("holds an error far above the last lines, for each kind of step", () => {
    for (const error of [
      "There was 1 failure:",
      "1) Shubo\\Content\\Test\\Unit\\TreeTest::testRejects",
      " FAIL  tests/unit/money.test.ts > formats a price",
      "lib/cart/types.ts(12,3): error TS2322: Type 'string' is not assignable to type 'number'.",
      "Failed to compile.",
      "TypeError: Cannot read properties of undefined (reading 'id')",
      "PHP Fatal error:  Uncaught Error: Class not found",
      "  × formats a price 5ms",
    ]) {
      const log = [...noise(500), error, "the reason", ...noise(500)].join("\n");
      const printed = errorExcerpt(log);
      expect(printed, error).toContain(error);
      expect(printed, error).toContain("the reason");
      expect(printed.at(-1)).toBe("ok 499");
      expect(printed.length).toBeLessThan(100);
      // The issue the batch check files starts from the same lines.
      expect(failuresOf(step, [], 1, log)[0].error, error).toContain(error);
    }
  });

  it("falls back to any line that names an error, and says how much it leaves out", () => {
    const log = [...noise(200), "the upload failed (403)", ...noise(200)].join("\n");
    const printed = errorExcerpt(log);
    expect(printed).toContain("the upload failed (403)");
    expect(printed[0]).toBe("… 198 lines not shown");
    expect(errorExcerpt("one\ntwo\n")).toEqual(["one", "two"]);
  });

  it("stays within its limit, and keeps the telling lines before the mere marks", () => {
    const log = [...noise(600, "  × a test"), "There was 1 failure:", "why", ...noise(200)];
    const printed = errorExcerpt(log.join("\n"));
    expect(printed).toContain("There was 1 failure:");
    expect(printed).toContain("why");
    expect(printed.filter((line: string) => !line.startsWith("…")).length).toBeLessThanOrEqual(270);
  });

  it("prints each failed browser test with its own error, then the failures outside the tests", () => {
    const tests = Array.from({ length: 3 }, (_, index) => ({
      project: "magento",
      file: "tests/e2e/magento/x.spec.ts",
      line: 10 + index,
      titles: [`case ${index}`],
      status: "failed",
      ms: 1,
      error: `Error: expected ${index}`,
    }));
    const log = [...noise(300), "shell tags: /x has 130 tags", ...noise(300)].join("\n");
    const browser = { ...step, id: "e2e-magento", report: true };
    const printed = failureReport(failuresOf(browser, tests, 1, log), log);
    for (const index of [0, 1, 2]) {
      expect(printed).toContain(
        `tests/e2e/magento/x.spec.ts:${10 + index} [magento] case ${index}`,
      );
      expect(printed).toContain(`  Error: expected ${index}`);
    }
    expect(printed).toContain("shell tags: /x has 130 tags");
    // One without an error text is named beside the others.
    const silent = [tests[0]!, { ...tests[1]!, error: "" }];
    expect(failureReport(failuresOf(browser, silent, 1, log), log)).toContain(
      "tests/e2e/magento/x.spec.ts:11 [magento] case 1",
    );
    expect(printed.at(-1)).toBe("ok 299");
  });

  it("prints and files no session, token or key, since the job's log and the issue are public", () => {
    const id = "a1b2c3d4".repeat(4);
    const secrets = [`eyJhbGci.${"x1".repeat(9)}.sig`, id, "Bearer abc.def", `sk_test_${id}`];
    for (const secret of secrets) {
      const test = { file: "x.spec.ts", line: 1, project: "magento", titles: ["x"] };
      const failure = { ...step, step: "e2e-magento", test, error: `Error: got ${secret}` };
      const { body } = failureIssue(failure, { head: "h", since: "s", cause: undefined });
      expect(body).toContain("Error: got ");
      expect(body).not.toContain(secret);
    }
    const printed = errorExcerpt(secrets.map((s) => `Error: got ${s}`).join("\n")).join("\n");
    expect(printed).toBe("Error: got ***\nError: got ***\nError: got Bearer ***\nError: got ***");
  });
});
