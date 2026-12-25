### 2026-12-25 — #356, #420 One Image, Notice, LinkList and Promo in the acceptance tree

**Done** (spec 04 section 4.4).
- Both copies of the acceptance tree hold one of each of the four blocks: `tests/fixtures/cms/acceptance-tree.ts` and `Shubo_E2eFixtures`' `Model/CmsBlocksPage.php`. With them the tree has every block type of the registry. Their links cover the four kinds: a category, a product, a CMS page and an address, one of them an anchor to a heading of the page.
- The editor canvas, the CMS route and the test page check them. The test pages `cms-bleed.test` and `cms-placement.test` take their Notice and LinkList from the tree and no longer bring their own.
- The canvas drew a Promo on a page 320 px wide, where the shop draws it as wide as the column. It now has the shop's box; the menu's block keeps the narrow one.

**Verified.** `check:local --commit`. In the cloud session, against the fixture origin with the container's older Chromium: the acceptance, editor, bleed, options and motion specs; all passed but the CMS route's, which needed the new recording. CI, the recording run and the Magento check are linked in the pull request.

**Found, not fixed here.** A Promo on a page asks for an image a third of the window wide and is drawn across the column: a 640 px file in a 992 px box on the test page. That is #721.
