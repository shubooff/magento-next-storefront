### 2026-12-26 — #786 A listing filtered by one colour shows its products in that colour

A finding of the QA agent (D-246), decided by the coordinator. D-255 has the decision and the numbers.

- **Measured first,** as the coordinator asked: a temporary local-Magento spec timed the listing with and without core's `variants` (run 51928683662, red on purpose to print its numbers; the spec is gone). A page of 24 takes 79 ms more; the limit was 150.
- **Built:** `lib/catalog/chosen-colour.ts`, two documents that only a listing with one chosen colour sends (category and search), and the colour in the card's link.
- **Not changed:** Magento, the listing without a colour, and with two colours.

- **Found by the review:** from such a listing the card's picture no longer moved into the product page's gallery, because the gallery of a chosen colour did not carry the transition's name. Fixed, with a case in `listing-morph.spec.ts` that fails without it.

**Recorded** with #796, #801 and #802 in one run (51940412311, every test passed against a runner's Magento). A first run (51936493645) failed on #779's test of the drawer's opening, which added a dress of which two are in stock for the third time; it now puts its cart back before each add while recording.

**Verified:** unit tests for the choice of the facet and of the picture. Browser tests on the new recordings with `next start`, in this session's container: `category-refine` (every card of `/women/clothing?color=4` shows a black product and opens it in Black), `search-refine`, `listing-canvas`, `late-slots`, `reveal`, `metadata`, `cart` and `listing-morph`. Not on staging.
