### 2026-12-26 — #776 The design export draws the loading bars the same each time

- **What failed:** two exports of every page for #775 (runs 51917641522 and 51918441205) committed nothing, because `design:export --check` drew `CheckoutStates-payment` differently from the export minutes before, once in dark and once in light.
- **The cause:** the loading bars pulse, and under reduced motion the design system does not stop that animation but shortens it to 0.01 ms, after its delay of 300 ms. When Chromium draws a frame in that moment, the bars get a layer of their own, and their edges, on fractions of a pixel, have other shades: 766 pixels, by at most 4 of 255. #746 found the same board and settled another cause, the partly repainted tiles.
- **The fix:** `openBoard` turns animations off before a board draws (`withoutAnimations`, `scripts/design/canvas.mjs`). The shop turns its own pulse off under reduced motion as well. No mask and no tolerance.

**Verified** in a cloud session with its x64 Chromium 1243, not the pinned image, two renders at a time: the panel gave two pictures before (8 of 100 were the other one) and one after, in 60 of 60 light and 60 of 60 dark. Every board and scheme, 2074 files: with and without the change only that board's `board.png` and `delivery-loading.png` differ, and two whole renders with it are identical. A unit test holds that animations are off before the board is loaded. In the pinned image on GitHub's runner: the export and its `--check` for this pull request (linked there).

**References changed:** only `CheckoutStates-payment`'s `board.png` and `delivery-loading.png`, by those shades.
