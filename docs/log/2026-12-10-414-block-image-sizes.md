### 2026-12-10 — #414 Block images under a crop: the Hero's box kept to its column, both `sizes` cases measured and left

**Found first:** on `main` the Hero's image box was wider than its column whenever its words were taller than its frame. Its width came from its stretched height and its frame's ratio (`aspect-[…] h-full`, automatic width). The home page scrolled sideways from 768 px up to about 1020 px: the document was 850 px wide at 768 px, a 528 px box in a 415 px column. A 21:9 Hero beside long words did the same at 1440 px. The Home boards are 1440 and 390 px, where the box fits, so no design test saw it.

**Done** (D-155):
- The Hero's image box is `w-full` (`blocks/Hero/view.tsx`). It still stretches to its words' height from md, and its frame's ratio is now only its least height. Where the words are shorter than the frame (the boards, phones), nothing moves. Elsewhere an image at least as wide as its frame (the home Hero) is drawn at the same size, only cropped narrower; one narrower than its frame is drawn smaller (the 2:1 image in 21:9 beside long words at 768 px: 924 → 792 px wide). The file the browser picks is the same at every width either way, since it follows `sizes`.
- Both cases of #414 were measured and left as they are, with the cost of covering them recorded (D-155): the block's own frame with a wider image (the home Hero, 2:1 in 4:3), and the Hero stretched by its words.
- Scaling `sizes` for the own frame would make the home page's LCP file heavier at every width but 390 px at 1× and 1440 px and up at 2×. At 1440 px that is 960 → 1280 px, 11,868 → 19,230 B with the demo image. That waits for the owner.
- Spec 04 section 4.4 says so. `cms-unchanged`'s byte-for-byte snapshot changed by the one class on the Hero's six image boxes, on purpose; its header says why.

**Measured** on the fixture origin (`test:e2e --origin=fixtures --reuse-build`, one worker), with a throwaway spec and test page that are not committed:
- The pages: the home page, and six Heroes with the home page's 2400 × 1200 image in 4:3, 16:9 and 21:9, beside the home page's words and beside long ones.
- At 390, 768, 1024, 1440 and 1920 px, 1× and 2×, each row records `currentSrc`'s width, the drawn width, the column, the box and the document's width.
- The runs: `main`'s Hero, this branch, and this branch with the own frame scaled (temporary).
- In all 196 rows the browser picked the smallest ladder step at or above `sizes` times the pixel ratio.
- The table is in the pull request. The file sizes are local Magento's resizer output for the demo image, read with plain GETs of its public `/img/` URLs.

**Tests:**
- `tests/e2e/cms-options.spec.ts`, "the Hero's image beside taller words, at md": at 768 px, on the home layout's test page (4:3) and the options page (21:9), the words are taller than the frame, the box is its column's inner width and the words' height, and the document is 768 px wide.
- Passes on this branch. With `main`'s class it fails on both pages: a 528 and a 924 px box in a 414 px column.
- `cms-options.spec.ts`, `cms-bleed.spec.ts` and `fixture-origin/editor-options.spec.ts` pass on the fixture origin.
- `tests/unit/cms-options.test.tsx` pins the new class.
