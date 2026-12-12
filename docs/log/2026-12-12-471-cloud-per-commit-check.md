### 2026-12-12 — #471 A cloud session passes the per-commit check

- **`tools/cloud-setup.sh`** (new; cloud sessions only, it refuses elsewhere): installs the Node line `engines.node` names from nodejs.org (checksum checked) under `~/.local` and links it first on `PATH`, fetches the history and `origin/main`, starts the kv on port 6380, writes `storefront/.env.local` with CI's four variables from `ci.yml` and `CI=true` when there is none, and installs the dependencies. Re-runnable; about 4 s with the dependencies already there.
- **`scripts/process-group.mjs`:** `groupAlive` counts a group that holds only zombies as empty (Linux, from `/proc`). Cause of the failing test, seen in the container: `sh -c "sleep 1 & exit 0"` leaves `sleep` an orphan; 2 s later it is `Z` under pid 1, the group still answers `process.kill(-pgid, 0)`, and init collects it only later. Outside the test, a stop waited out its grace period for such a group.
- **`scripts/secret-scan.mjs`:** refuses a shallow clone and says how to fetch the history. On a one-commit clone it reported five findings that `.gitleaksignore` names under their own commits, and it could not hold what it promises (every commit reachable from HEAD).
- **`CLAUDE.md`, "Environment notes":** one bullet for cloud sessions.

**How it was verified** (all in a cloud session's container, Linux x64; nothing on the Mac)

- Before: `check:local --commit` failed 3 of 12 steps (`check:secrets`, `typecheck`, `pnpm test`), the process-group test three times out of three.
- After `tools/cloud-setup.sh`, in a plain shell: `node -v` is v24.24.0, and `corepack pnpm check:local --commit` passes all 12 steps in 42 s (1674 tests).
- From nothing: a one-commit clone of this branch from GitHub, with the kv stopped. `check:secrets` there refuses with its message (exit 2). `tools/cloud-setup.sh` takes 3 s (Node and pnpm's store were already on the machine), and `check:local --commit` then passes in 45 s. The first such run failed on `git merge-base origin/main HEAD`: a clone of one branch has no `origin/main`, so the script fetches it too.
- `tests/unit/process-group.test.ts`: 9 of 9 with the change. With the old `groupAlive` put back, the pruning test and the new zombie test both fail. The new test makes its own zombie (a child that exits after its parent has become `sleep`), so it does not depend on init; it runs on Linux only, which is CI.
- `git fetch --unshallow origin` in a one-commit clone: 1 commit to 110 in under a second.
- **Not verified:** macOS (the zombie check is Linux only and returns what it did before elsewhere; CI's `test` job runs the suite on Linux, the Mac's next `check:local --commit` on macOS), and Linux arm64 (the script's Node download for it was not run).
