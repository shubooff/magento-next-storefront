### 2026-11-28 — Cleanup: category and search share their listing results (from the cleanup survey, draft #377)

The first of two behaviour-preserving cleanups from the survey in draft #377 (`docs/log/2026-11-27-cleanup.md` on `claude/cleanup-survey`), each point checked against `main` at `837add36` first.

- `components/listing/listing-results.tsx` (new): `ListingResults`, what a listing's URL selects (the chips in their own hole, the grid or the empty state with its clear-filters link, the page links, and the state published to the frame's listing store). `CategoryProducts` and `SearchListing` render it; they differ only in what they pass: the path, the kept `q`, the section's `data-view` and class, the no-match hint and whether the first card preloads. `CategoryChips` and `SearchChips` were the same component but for `path` and `query`, now `ListingChips` in that file. A category passes no `query`, which every link builder already defaulted to `{}`.
- `lib/search/metadata.ts` (new): `searchMetadata()`, the two search pages' identical `generateMetadata` (`noindex`, no canonical; spec 03 section 5).
- Removed, with no user on `main`: `NO_HTML` (`lib/html/sanitize.ts`) and `graphqlPost` (`tests/e2e/support/magento.ts`).
- Not done here: the survey's behaviour or spec proposals, the 14 unused strings (#331 is editing `blocks.fields`), and the blocks and editor duplication (#331 owns `blocks/` and `components/editor/`).

Verified: `check:local --commit` (lint, format, rules, typecheck, GraphQL checks, 1563 unit tests) passed with no test changed. The browser specs and boards run in the pull request check on its final head; see the pull request.
