# 2026-11-27 — Issue housekeeping and re-plan

Overnight pass over the open issues and the Project "M2 Storefront". Stopped once by the coordinator (account usage) and finished after the limit reset. No code written, no heavy job run.

**How it was verified:** each issue was read against `main` at `fdab7c7f` (grep and file reads, cited by `file:line` in each issue's "Refined 2026-11-27" section), the merged pull requests and their local-check comments. The Project fields were read back through the GraphQL API after the interrupted batch, and the missing ones re-applied. `tools/sync_roadmap_issues.py --dry`, then the real run (updated #339, #54, #78; created none). `corepack pnpm check:local --commit` on the pull request's head (result in its comment).

## Issues closed

| Issue | Reason |
|---|---|
| #314 | Fixed: both failures came from the kept Turbopack compile cache, removed by #318 (D-109); local-Magento runs on cold builds passed in #336, #363, #364. The later `networkidle` timeout moved to #355 |
| #367 | Duplicate of #360: its only cause is `tests/e2e/support/magento-cli.ts`, which #360 removes |
| #327 | Merged into #360 (same module, one Magento check run); work not done yet |

## Issues merged

| Into | From |
|---|---|
| #360 (retitled, label `bug`) | #367 (worktree failure), #327 (install command help text) |
| #355 (retitled: tests that failed once) | the leftover flake of #314 |

## Issues edited (a "Refined 2026-11-27" section appended, original kept)

#128 (retitled: P7-9 and P7-3 after D-093), #161, #175, #205, #257, #261, #273, #300, #308, #313, #317, #330, #331, #344, #345, #350, #354, #355, #360, #365, #372, #375, #376.

## New issues

| Issue | What | Fields |
|---|---|---|
| #378 | Product boards DS-8 left pending (sold out, long name, not available online); no open issue owned them | Phase 4, Task, Todo |
| #379 | First release check (Phase 4's exit run) and the staging release: 32 merges since `656365cc`, none with the whole suite | Phase 4, Task, Todo, `needs-owner` |

## Fields changed

Done: #378 and #379 as above; #360 label `bug`.

Milestones and Project fields (the first batch was interrupted at #262; read back and the rest re-applied): #257 milestone removed; #313, #375, #376 → Phase 5; #317 → Phase 7; #344 → Phase 4; Status Todo for #55, #56, #57, #58, #59, #60, #224, #205, #262, #313, #317, #344; #55 Area Storefront, Magento; #344 Area Storefront, CI; #360 Kind Bug, Area Magento, Storefront, CI.

**ROADMAP (`docs/ROADMAP.md`):** the overview's Status column (Phase 3: P3-1 to P3-13 merged, exit met 2026-11-24; Phase 4: DS-1 to DS-12 merged, exit run #379; Phase 5: P5-1 and P5-2 merged, P5-3 next); Phase 4's goal and DS-12's line on D-123 (content-shaped placeholders everywhere, the `sf_cart_lines` count, no hole on `LoadingRegion`) instead of D-113's general loader; the "Working order" pointers (line 21, P7-4) now name `STATUS.md`, "Now", "Next"; the "Also in this milestone" lists of Phases 3, 4, 5 and 7 match the open issues. The roadmap sync then updated #339, #54 and #78.

**Not done:** the Project's item order (the order is below); one-sentence owner questions as comments on the `needs-owner` roadmap issues (left to the morning report, the coordinator's call).

## Proposed order of the next 10 tasks

| # | Task | Lane |
|---|---|---|
| 1 | P5-3 (#55), with #360 in its pull request | Magento |
| 2 | #375 cart route over its JS budget | light |
| 3 | #376 cart drawer interaction check | light |
| 4 | #372 `check:local` leaves a `next-server` behind | light |
| 5 | #257 CI trim, before the Actions reset (about 2026-12-01) | light |
| 6 | #379 the first release check, on the owner's go-ahead | alone |
| 7 | P5-4 (#56), with #262 | Magento |
| 8 | #317 the cache-miss message: find what is lost | light |
| 9 | P5-5 (#57), then P5-9 (#224) | Magento |
| 10 | #344 the primitives check (unblocked by #347 to #349) | light |

Then #313 before P5-8 (with #205), P5-7, P5-6; #356 before #330, then #331.

## Questions for the owner

1. #379: may the release check run (1–1.5 h, alone), now or overnight? Proposed: do not wait for P5-4.
2. #300: one buy-column header for every product type (recommended), or the ProductTypes boards' version?
3. #350: which translator before a second locale (not needed now)?
4. Six closed issues still show "In review" in the Project (#11, #27, #116, #143, #149, #241). May a session set Done on an already closed issue?
5. Milestones Phase 0, 1 and 2 have no open issue: close them?

## Found, not fixed

- `tools/sync_roadmap_issues.py` classes any task whose title starts with "Check" as a Proof, so "Checkout shell…" (P6-13) would be one if created anew.
- `DECISIONS.md` on `fdab7c7f` has no D-123 (D-122, then D-124).
