### 2026-12-08 — How work runs: the workflow doc, the coordinator skill, CI per pull request, the batch check

The owner asked for the way of working with sessions to live in the project, and for the checks to move to GitHub Actions once the repository is public, with local Magento once per batch (D-140, D-141).

**Done:**

- **`docs/WORKFLOW.md`**: roles, lanes and file areas, a batch from plan to report, the merge conditions, the local check levels, the brief template, the batch workflow and the issue numbers. These rules lived only in one machine's memory notes and one coordinator brief.
  - `CLAUDE.md`, spec 00 section 6, `STATUS.md` "How work runs" and the README point to it.
  - "Only the owner merges" becomes "the coordinator merges, one at a time" (D-140 supersedes D-031's line).
- **`.claude/skills/coordinate/SKILL.md`**: the `/coordinate` skill, how a session takes the coordinator role.
- **`.claude/workflows/batch.js`**: a light-lane batch as one Workflow. It plans areas and the merge order, builds each group in a worktree agent that opens its pull request, reviews each with a fresh `/code-review high --comment`, and fixes the threads. It returns the merge table, and the coordinator still merges. It runs only on the owner's opt-in.
- **CI** (`.github/workflows/ci.yml`):
  - `browser` runs on every push.
  - A new `design` job runs on `ubuntu-24.04-arm`: the boards and bundle budgets the diff selects, every board nightly.
  - Job summaries, and the results as an artifact on a failure (`actions/upload-artifact` pinned to v7.0.2's commit, looked up on GitHub).
  - The nightly gate checks both jobs.
- **`check:local`**:
  - The no-flag level runs only what CI cannot: the local-Magento specs and PHPUnit the diff selects.
  - `--batch --since <ref>` (D-141) runs every local-Magento spec and PHPUnit a batch selects. It re-runs failures, traces them to their merge, and files "Batch check: …" with the table on "Batch checks" (`local-checks/release.mjs`, `KINDS`).
  - `--ci-fallback` keeps D-109's pull request check.
  - `--design-args` prints CI's design selection.
- Specs 10 and 11 and `CLAUDE.md` "Commands" and "CI" describe the new levels and jobs.

- **The review's findings (#429):**
  - The batch workflow marks a pull request whose review did not run "not reviewed", not merge-ready.
  - Its fix agent no longer gets the "start a branch" rule.
  - Its build agents bind their pull requests where the app's tools reach them.
  - The release and batch checks file in the repository `origin` points at (`originRepository()`), not a name in the code.
  - STATUS and `CLAUDE.md` name `--ci-fallback` as the merge check until the public repository's CI runs.
  - Spec 10's "From then on" sentence reads on its own again.

**Verified:**

- Unit tests (`tests/unit/check-local.test.ts`, `check-local-release.test.ts`):
  - the new levels' parsing;
  - the local level runs only Magento suites;
  - the batch level takes every selected local-Magento spec with no budget;
  - CI's design selection gives a token change every board whole, and a docs change none;
  - the batch kind's issue titles, body and tracking issue;
  - the summary's heading per level.
- By hand:
  - `check:local --design-args --changes storefront/components/category/category-header.tsx` prints the category's four boards and its bundle budget; `docs/STATUS.md` prints `null`.
  - `check:local --dry-run --changes storefront/lib/cms/operations.ts` runs the static checks, the unit tests and 57 local-Magento specs, and names the `browser` and `design` jobs for the rest.
  - `check:local --batch --since 74374fb2 --dry-run` plans 65 local-Magento specs and PHPUnit for the last batch's 93 changed files.
- The workflow file parses.
- **Not verified:** the `design` and `browser` jobs per push, and the batch workflow, have not run. They run first in the public repository (D-140), where the plan's proof step checks them on a real pull request.
- `check:local --commit` green.
