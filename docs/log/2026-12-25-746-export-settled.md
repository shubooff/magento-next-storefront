### 2026-12-25 — #746 The design export draws every board the same each time

- **The cause:** Chromium repaints only the changed part of a tile it has drawn already. `ProductType-virtual-mobile`'s quantity stepper has a rounded, bordered corner on a half pixel (y 924.5), and patched that way it differs by one shade, in 3 pixels, from the same corner drawn at once. Whether a late change comes before or after the first drawing varies from run to run.
- **Found here:** the common picture was the patched one, 38 of 40 renders alone and 94 of 100 with eight at once. With `--disable-partial-raster`, 100 of 100 were the other.
- **The fix:** every browser whose pictures are compared runs with that flag (`STEADY_ARGS` in `scripts/design/common.mjs`): the export's and the one of `tests/design/boards.spec.ts`. The performance and motion checks keep a browser without it, as a shopper's is. No tolerance was added.
- **More than one board:** every board and scheme rendered four times with and without the flag, 2034 files: without it, 8 files of four boards differed between runs or from the flag's (`ProductType-virtual-mobile`, `Register-mobile`'s card, `CheckoutStates-payment` with its region `delivery-loading`, `AuthForm`); with it none, and no settled file changed.

**Verified** in a cloud session with its x64 Chromium 1243, not the pinned image; the flag reaches a `run-server` browser through the connect options (read from its command line). `tests/unit/design-harness.test.ts` holds who gets it. In the pinned image on GitHub's ARM runner (design export 51851012884), `design:export` and `--check` passed for every page: all 133 boards came out the same twice.

**References changed:** only `CheckoutStates-payment` (`board.png` and `delivery-loading.png`, light and dark), by 2 to 4 pixels of one shade.

**Found on the way, not changed here:** that export also redrew the whole-board picture and layout of five boards whose references on `main` are older than their drawings: `Confirmation`, `Confirmation-mobile`, `AccountPages`, `ProductTypes` and `Email`. Their region pictures, which the tests compare, are current. The next export of the pages `checkout` and `templates` brings them in. No check says that a reference is older than its board.
