### 2026-12-25 — #365 The editor canvas shows a page's meta description

**Done** (spec 04 section 6, D-118).
- Magento's editor document carries `meta_description` beside `content_heading`: trimmed, and left out when the page has none or is a block (`Shubo_Content`).
- The canvas and the full-page preview draw it as the line under the content heading, as the shop does, in the "Set in Magento" part. Before, every block on such a page sat higher on the canvas than on the shop.
- `Shubo_E2eFixtures`' `editor-page` route takes a `description`; the fixture origin's editor document can carry a heading and a description.

**Verified.** Unit test for the document; `check:local --commit`; browser tests on the fixture origin for the canvas and the preview, also without a heading. Against Magento: `editor-preview.spec.ts` publishes a page with both and compares its block's box with the live page's at three widths, and `DocumentServiceTest` and `EditorAccessTest`; they run in the Magento check linked in the pull request.
