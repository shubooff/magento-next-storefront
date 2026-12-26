### 2026-12-26 — #762 The QA agent: how its findings reach GitHub

- **Done:** the milestone "QA agent findings" (16) on GitHub; how a run is started, how its findings are confirmed and where each goes (`docs/WORKFLOW.md`, section 11; D-246); the milestone in every list of the current stage's milestones (root and `storefront/` `CLAUDE.md`, the `/coordinate` skill, `docs/WORKFLOW.md` sections 8 and 9, `docs/STATUS.md`, `docs/COMMANDS.md`), and in `WORKED`, so its issues get Todo.
- **The agent's first run** was on 2026-12-25, against staging: home page to cart, desktop and phone size, 15 findings. None is filed yet.
- **The daily run** (the owner, the same day) is built on the Claude Platform with its schedule off. It has not run yet. Its hold, the label `qa-hold` on #491, was tried from the Mac: with the label "hold", without it "free", with no answer "unknown", which means no run. GitHub's page can be about 30 seconds old, so the check asks for a fresh one.
- **A mistake on the way:** trying the findings again on staging fell into the quiet night #706 needed; said there the same morning. Section 11 now asks for a time first.
- **Verified:** the tools' unit tests, locally. Neither tool was run against GitHub.
