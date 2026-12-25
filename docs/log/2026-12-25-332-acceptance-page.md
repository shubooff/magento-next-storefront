### 2026-12-25 — #332 The block options on the acceptance page

The last part of #332, agreed with #356's session: both copies of the acceptance tree (`tests/fixtures/cms/acceptance-tree.ts` and `Shubo_E2eFixtures`' `Model/CmsBlocksPage.php`) hold an example of each option.

| Block | Option |
|---|---|
| Hero | its words at the end |
| ProductCarousel, the category's ProductGrid | 5 and 3 products per row |
| Columns | a large space, its columns centred |
| Video, and the first column's RichText | an anchor (`linen-film`, `left-column`) |

**Tests**
- `cms-acceptance.spec.ts` measures them on the CMS route and on the test page; the test page's tree is no page's own, so it has no anchors (D-242). `CmsBlocksPageTest` names each example.
- `cms-unchanged.test.tsx` leaves the new options out of the acceptance blocks, since it renders trees stored before them; its snapshot is the same.
- Three tests took the Hero's words to be at the start: `cms-placement.test` now says so, and the image's column is measured inside a hairline on either side.

- The editor tests of these options picked the very values the example now has, so they would have passed without a change (found in review). Each now checks the example's value first and picks another.

**Recordings** ([run 51849675749](https://github.com/shubooff/magento-next-storefront/actions/runs/51849675749)): the CMS page's answer gained the seven option values and nothing else. The run also wrote a new guest cart's ID into four cart recordings; those are as `main` has them.

**Verified** in the cloud session on the fixture-origin build with the container's Chromium: the CMS and editor specs on the new recording, and `check:local --commit`. The Magento check is linked in the pull request. Not run: staging.
