### 2026-12-25 — #354 A category's or product's block drawn in its place in the editor, part 1

**Done** (spec 04 section 6; the coordinator's choice on #354).
- The editor's document answer says which pages show a block: `used_on`, the session's store's categories, then products (`Shubo_Content`'s `BlockPlaces`). Not a disabled one, nor a category in the "Products only" mode; the admin's "Used on" column still lists every one that selects it.
- The canvas and the full-page preview draw the block on the first category page that shows it, else the first product page, in that page's own column. Around it are still outlines: the page's name, and for a category its breadcrumb and four empty cards. A line above names the other places.
- One part, `SetInMagento`, draws every outline, the page's heading included. A screen reader now gets its label, which was out of reach before.
- The category and product pages take their column's class from a small file each, so the editor draws the same one. What the shop draws is the same.

**Not yet:** the global slots' blocks (part 2) keep the dashed frame.

**Verified.** `check:local --commit`; browser tests on the fixture origin for both kinds, on the canvas and in the preview. Against Magento, in the Magento check linked in the pull request: `cms-live-content.spec.ts` compares each block's box with the live page's at three widths, and `DocumentServiceTest` covers the field.
