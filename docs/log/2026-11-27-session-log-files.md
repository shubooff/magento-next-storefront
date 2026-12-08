### 2026-11-27 — The session log as one file per entry (D-124)

The owner's call (2026-11-27). Every pull request added its entry at the top of `docs/STATUS-LOG.md` and edited `docs/STATUS.md` "Now", so each merge made every other open pull request conflict with `main`. With five pull requests in the queue on 2026-11-26, each one merged `main` again and re-ran its 10–30 minute check over a docs-only conflict.

- **What changed:** new entries are files in `docs/log/` (`README.md` there gives the format). `STATUS-LOG.md` keeps the history up to 2026-11-27 and takes no more entries. `STATUS.md` changes only when the plan does. The root `CLAUDE.md` (start and end of every session, the layout), spec 00 section 6 step 8, `PLAN.md`'s table and `STATUS.md` say so; D-124 records it.
- **Verified:** `check:local` on the pull request (docs only); the texts read side by side. No code changed.
