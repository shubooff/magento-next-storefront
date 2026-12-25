### 2026-12-25 — #332 (part 2) Columns' space and alignment, products per row

Three block options (D-241), each defaulting to today's look:
- Columns: "Space between" (32, 16 or 48 px from md) and "Align" (top or middle).
- Product grid and carousel: "Products per row on wide screens" (4, 3 or 5). The grid changes from xl; the carousel shows three from md, five from xl.

**A fault fixed with it:** the product grid's pictures asked for the listing's size, 240 px, so at 1440 px the browser took the 320 px file for a picture 343 px wide. Their `sizes` now follow the number per row (`blocks/shared/per-row.ts`).

**Verified** on the fixture-origin build with the cloud container's Chromium: `cms-options.spec.ts` measures the spaces, the alignment and the cards at 1440, 1024 and 390 px on a new test page (`cms-rows.test`), and compares each card's picture with the file the browser chose; that check fails with the old size (320 for 342.75). `editor-options.spec.ts` sets the number per row in the editor. `cms-unchanged.html` did not change. `check:local --commit`. Not run: local Magento, staging. The Columns' two lists were not driven in the editor's browser test; the schema and the shop's drawing are tested.
