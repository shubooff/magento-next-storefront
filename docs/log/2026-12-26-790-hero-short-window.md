### 2026-12-26 — #790 The Hero in a short window (D-253)

**Done.** Below `md` the Hero's picture, in both layouts, is at most the window's height less 204 px (212 px in the split layout, found in the review of #801) and at least 128 px, and covers its box. At 720 × 450 (a 1440 × 900 screen at 200 % zoom) the home page's picture was 900 px high and the headline ended at 1102 px; now the picture is 246 px and the headline ends inside the window. The button is still below it. At 390 × 844 and 1440 × 900 nothing changes, so no board does.

**Verified:** the new `tests/e2e/fixture-origin/hero-window.spec.ts`, on a fixture-origin build in a cloud session's Chromium: its tests of both layouts at 720 × 450 failed before the change and pass with it; the third, that the phone's and the desktop's pictures keep their proportions, passes before and after. `cms-options.spec.ts` and `cms-bleed.spec.ts` pass. The window was a small one, not a zoomed one. Not run on a real phone, against local Magento or on staging.

**Changed checks:** the snapshot `cms-unchanged.html` has the new class on its six Hero pictures.

Two expectations of `cms-options.test.tsx` no longer end at `bg-muted`, since the new class follows it.
