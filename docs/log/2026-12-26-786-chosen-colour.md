### 2026-12-26 — #786 A listing filtered by one colour shows its products in that colour

A finding of the QA agent (D-246), decided by the coordinator. D-255 has the decision and the numbers.

- **Measured first,** as the coordinator asked: a temporary local-Magento spec timed the listing with and without core's `variants` (run 51928683662, red on purpose to print its numbers; the spec is gone). A page of 24 takes 79 ms more; the limit was 150.
- **Built:** `lib/catalog/chosen-colour.ts`, two documents that only a listing with one chosen colour sends (category and search), and the colour in the card's link.
- **Not changed:** Magento, the listing without a colour, and with two colours.

**Verified:** unit tests for the choice of the facet and of the picture. The browser tests (`category-refine.spec.ts`: every card of `/women/clothing?color=4` shows a black product and opens it in Black) need the new documents' recordings.
