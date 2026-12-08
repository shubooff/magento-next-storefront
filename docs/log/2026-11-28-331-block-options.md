### 2026-11-28 — #331 Block options: heading, background, image focal point and frame, button style

Built #331's four options as choices from the design system, each stored as a default that is the look before it (D-137; spec 04 sections 4.4, 4.5 and 6; spec 07 section 3's note on the inverse surface):

- **Heading level and alignment** (`headingLevel` `h2`/`h3`, `headingAlign` `start`/`center`) on the Hero, MediaText, Banner, ProductCarousel, ProductGrid, CategoryTiles, SpecTable and Faq; the BrandStrip takes the level only. A Hero that heads the page stays its `h1`.
- **Background** (`default`, `muted`, `inverse`) on RichText, MediaText, Faq, SpecTable, ProductCarousel, ProductGrid, CategoryTiles and the "On this page" LinkList. Inverse is the other scheme's tokens on the block (`[data-surface="inverse"]` in `app/styles/tokens.css`). There is no signal background, and none on a slot's list.
- **Image focal point** (`focus` on the image reference, drawn as `object-position`) on the Hero, MediaText, Promo (the mega menu's too) and the Video's poster. The uncropped Image block refuses one. **Frame** (`aspect`): the Hero 16:9 and 21:9, MediaText 4:5, 1:1 and 4:3. A chosen frame scales `sizes` where the image overflows it (`coverSizes`). The image field picks the point by a click or two sliders and offers the frames.
- **Button style** (`primary`, `secondary`, `link`) on the Hero's two buttons, MediaText's and the Banner's. The Banner's signal band offers no signal button. A Notice's link and a carousel's "View all" stay links.

No schema version change, no recordings, no Magento change. Follow-up: #414 (image `sizes` under a crop in the default frame, and the Hero stretched by its words).

**How it was verified:**

- **Unit tests (Vitest):**
  - `tests/unit/cms-unchanged.test.tsx` (new) renders every block type stored before #331 on the home page, a CMS page and off a full-width page: the acceptance examples, plus wide images under a crop, the Banner's three bands, a poster, a promotion, an image, a notice and the box. It compares the markup byte for byte with `__snapshots__/cms-unchanged.html`. That file was written by the same test on `main` (837add36) in a separate worktree before the change, and matches on this branch.
  - `tests/unit/cms-options.test.tsx` (new, 16 tests) covers the schemas (only the design system's values, and only where a block draws them), the renders, `coverSizes`, and the editor's defaults, field order and resolved fields.
  - `cms-tree` and `cms-blocks` tests are updated for the new defaults. `check:local --commit` passed.
- **Fixture-origin browser tests:**
  - `tests/e2e/cms-options.spec.ts` (new) pins the defaults' computed styles on `cms-bleed.test`: headings at the start, no background, the buttons' colours and heights, the Hero's 4:3 and MediaText's 3:2 frames on a phone, and the centred focal point. It also checks the choices on the new test page `cms-options.test`: levels and alignment, muted and inverse backgrounds (contained and full width, padding, both schemes), the focal point and frame, the one preload carrying the img's srcset and sizes, and each button style.
  - `tests/e2e/fixture-origin/editor-options.spec.ts` (new) sets each kind of option in the editor and checks the canvas and the save.
  - Those 9 passed. `editor-placement.spec.ts` and `cms-bleed.spec.ts` passed with them.
- **Design boards** (Docker browser): `test:design --page home --page content` ran 431 checks, all passed (Main, Home, Home-mobile and the dark boards; CmsPage, CmsPage-mobile, Contact).
- **Shop CSS** (fixture-origin builds of `main` 837add36 and this branch; the stylesheet all 160 shop pages load; `gzip -9`): 126,792 B → 128,457 B raw, 21,070 B → 21,236 B gzip (+166 B), within the 25 KB budget. The editor's stylesheet is unchanged (14,492 B gzip). `check:bundles` passed on the branch's build.
- **Review round 1** (#415, six threads): a coloured carousel under the BrandStrip keeps its space above (new test page `cms-bleed-surface.test`), the scaled `sizes` no longer rounds a float's last digit up, the sliders and the focus image carry `primitive-exception` comments, spec 04's cut sentence is repaired, `buttonStyleOf` is gone, and the Hero's loop takes the poster's focal point. `check:local --commit` passed (1581 unit tests). `cms-options`, `editor-options`, `cms-bleed` and `cms-motion` passed on the fixture origin (22 tests), with `check:bundles`.
- **Not verified:** against local Magento, and on a deployed preview. The full pull request check runs when the coordinator says it is this PR's turn.
