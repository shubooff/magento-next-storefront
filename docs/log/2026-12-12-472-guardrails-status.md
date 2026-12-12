### 2026-12-12 — #472 Guardrails: the status after the owner's steps

Part of #472. Docs only: `STATUS.md` and `WORKFLOW.md` said what held before the owner's steps of today.

- **`STATUS.md`:**
  - "How work runs": a pull request merges on five required checks (`static`, `test`, `browser`, `design`, `review`), with nobody on the ruleset's bypass list, and a guarded path needs the owner's OK.
  - "Next": the Claude review reviews again (#431 is closed).
  - "Decided by the owner": the one-account choice and the Approve check (D-161).
  - "Waiting on the owner": the three steps left in #472 (`approve-check`, the first guarded pull request, the delegation text), #478 and #476. The row about the review's token and the Claude GitHub App is gone: the review ran on #473, #474 and #477.
- **`WORKFLOW.md`, section 4:** condition 4 says the ruleset requires `review` and what a red one means; the merge command as a cloud session calls it (REST); #479 is listed as a flaky test, as that section asks of a test that failed outside a diff and passed on the next run.
- **Not changed:** the "Waiting on the owner" rows of #454 and #464. Both issues are closed, but what is left of their set-up is in environments and secrets, which a cloud session cannot read.

**How it was verified:** read from GitHub's REST API in a cloud session, not from memory. The ruleset `main` on 2026-12-12 at 12:00 UTC: no bypass actors, required checks `static`, `test`, `browser`, `design`, `review` (last changed 11:56 UTC, the owner's `review-check`). The states of #431, #454, #464, #472, #476, #478 and #479. The REST merge command is the one that merged #474, #469, #473 and #477 today. `corepack pnpm check:local --commit` passes in the cloud container.
