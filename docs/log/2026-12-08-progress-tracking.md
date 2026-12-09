### 2026-12-08 — #438 Progress on GitHub after publishing: milestones, the project, the roadmap sync

**The problem:**
- **Milestones counted nothing done.** The finished work's issues stayed in the private archive. The 175 placeholders for archive issues here were titled "Archive #N", with no milestone, so the milestones of finished phases looked empty.
- **The project showed both repositories.** "M2 Storefront" was linked only to the archive. It held all 246 archive items beside this repository's 75, so each open task appeared twice, and 7 archive items were stuck at In review.
- **The roadmap sync would have duplicated work.** `tools/sync_roadmap_issues.py --dry` planned to create 70 issues: every finished roadmap task, because no issue here bore its title.

**Done:**
- **The 175 placeholders for archive issues:** each got its archive issue's title, milestone (154 had one) and `bug` label, and a body naming the archive issue. Each was added to the project as Done, with the archive item's Kind and Area.
- **The 183 placeholders for archive pull requests** are unchanged.
- **The project:**
  - it is linked to this repository;
  - the archive's 246 items are archived in it, which is restorable;
  - it now holds this repository's 250 issues: 176 Done, 53 Backlog, 16 Todo, 4 In progress, 1 In review.
- **`tools/sync_roadmap_issues.py`:**
  - it never rewrites a closed issue;
  - for an open one it ignores, and keeps, the "Recreated from the private archive's #N" note;
  - `--dry` now plans nothing.
- **WORKFLOW section 8** describes the placeholders and the project, and says where progress is seen.
- **The review:** the sync reads every issue (and stops if it reaches its limit), takes the oldest issue when several titles start with one task ID ("P0-3 follow-up: …" beside "P0-3 Toolchain proof"), and finds the archive note with `\r\n` line ends too.

**Verified:**
- `gh issue list --milestone "Phase 1 — Platform core" --state closed` lists 28 issues.
- The project's items, read back through GraphQL, show the counts above, and none lacks a Kind or an Area.
- `sync_roadmap_issues.py --dry` prints "would create 0, would update 0".
- The milestones' own counters (`closed_issues`, the progress bar) stayed at 0 after the edits, while GraphQL counted the issues. Removing and setting again one closed issue's milestone made GitHub recount each milestone. They now read: Phase 0 12 closed, Phase 1 28, Phase 2 25, Phase 3 34 of 35, Phase 4 40 of 48, Phase 5 13 of 21, Phase 7 2 of 20.
