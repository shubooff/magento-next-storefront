### 2026-12-08 — #434 The every-board design run fits the design job's time limit

**The problem:**
- The `design` job had `timeout-minutes: 60`.
- A run of every board, which the nightly on `main` and a requested run both do, is 3191 tests on one worker.
- The first such run on the public repository (run 48123822258) was cancelled at 60 minutes. About 2320 tests had passed and none had failed.
- So as configured, the nightly run was cancelled every night, and no run checked every board.

**Done:**
- The limit is 150 minutes, so the run, about 90 minutes with the build, fits.
- The job keeps its name, `design`, the check `main`'s ruleset requires. Splitting it across several jobs would have renamed the required check.
- A comment in `ci.yml` and WORKFLOW section 4 give the measured time.

**Verified:** a requested run of every board on this branch (`gh workflow run ci.yml --ref claude/design-timeout`); its time is in the pull request.
