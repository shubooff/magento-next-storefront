# Session log

One file per entry, so two pull requests never edit the same file (D-124). Entries up to 2026-11-27 are in [`../STATUS-LOG.md`](../STATUS-LOG.md).

- **Name:** `YYYY-MM-DD-<slug>.md`: the date the work ended, then a short slug naming the task or issue (`2026-11-27-348-form-primitives.md`). Newest first is `ls -r`.
- **Content:** a `###` heading like `### 2026-11-27 — #348 Shop forms on the form primitives`, then what was done and **how it was verified** (unit test, browser test against local Magento, the fixture origin, a deployed preview, or not verified), as the entries in `STATUS-LOG.md` do.
- **Rules:** add your own file in the task's pull request; never edit another entry's file. Cite an entry by its heading or file name ("session log, 2026-11-27, …").
