### 2026-12-08 — The public repository's first pull request: STATUS, no Claude attribution, two editor tests on CI

The repository is now public, with a fresh history (D-140). This is its first pull request, and the first to go through CI's four jobs and the review workflow.

**Done:**

- **`docs/STATUS.md`:**
  - "How work runs" now describes the public repository: CI merges, and local Magento runs once per batch.
  - The "At the Actions reset" bullet and the "No merge since #207" risk are gone.
  - "Waiting on the owner" names the public repository's review and hosting links: the Claude GitHub App, the Vercel project's repository, and the staging server's `origin`.
- **No Claude attribution (owner's rule):**
  - `.claude/settings.json` sets `attribution` to empty strings and `sessionUrl` to false. Commits and pull requests from every session carry no `Co-Authored-By` trailer and no "Generated with Claude Code" line.
  - `.claude/workflows/batch.js` tells its build agents the same.
  - The repository's local git `user.email` (not committed) is the owner's GitHub noreply address.
- **`tests/e2e/fixture-origin/editor-options.spec.ts`:**
  - The problem: the focal-point check predicted the picked point from the field's box, and on CI's first run on the public repository (Linux runner) it was 1% off ("89% 10%" for "90% 10%"). The box started between two pixels, and Playwright clicks at whole pixels.
  - The fix: the test now reads the point from where the click landed. It still checks that the point is within 2% of the one aimed at, and that the image follows it, before and after a reload.

- **`tests/e2e/fixture-origin/editor-actions.spec.ts`:**
  - The problem: on this pull request's first CI run, "a revision's preview shows it read-only and keeps the draft" waited 30 s for the "Lose your unsaved changes?" dialog. The edit it means to drop is autosaved 2 s after it is made (`AUTOSAVE_DELAY_MS`). On the runner that happened during the preview round trip, so nothing was unsaved and the restore ran without asking.
  - The fix: the test now confirms the dialog when it shows and goes on when it does not. The dialog's own behaviour stays covered by the discard tests above it.
- **The Claude review workflow** passes without reviewing: 0 turns and $0 (#431). This pull request got a local `/code-review high --comment` instead.
- **The review's findings, fixed:**
  - STATUS cited a log entry that does not exist.
  - STATUS dropped the risk that `browser` has not yet passed on `main`.
  - STATUS pointed to a git-ignored file.
  - The no-attribution rule was missing from WORKFLOW section 6's brief rules.

**Verified:** CI on this pull request (`static`, `test`, `browser`, `design`). On the Mac, `test:e2e --origin=fixtures` ran the changed spec in three separate runs, and both tests passed each time. `--repeat-each` is no use here: the repeats save the same fixture page, so they fail with "Not saved" whatever the change.
