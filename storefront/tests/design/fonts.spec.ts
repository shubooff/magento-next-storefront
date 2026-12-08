import path from "node:path";

import { fontProblems } from "@/scripts/design/fonts.mjs";

import { APP, expect, record, test } from "./support/design";

// The boards are rendered with the storefront's own font files (spec 11, section 3.2): the copy in
// design/fonts/ must be this build's, or the references were drawn with other fonts than the page.
test("design/fonts/ holds this build's font files", () => {
  let problems: string[];
  try {
    problems = fontProblems(path.join(APP, "design/fonts"), path.join(APP, ".next-e2e"));
  } catch (error) {
    problems = [`the check failed: ${(error as Error).message}`];
  }
  record({
    board: "fonts",
    title: "design/fonts/ against this build",
    check: "fonts",
    status: "enforced",
    pass: problems.length === 0,
    details: problems,
  });
  expect(problems).toEqual([]);
});
