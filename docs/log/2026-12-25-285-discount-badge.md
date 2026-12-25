### 2026-12-25 — #285 The product card's discount badge, and #378's sold-out board

**Done** (spec 03 section 3.1).
- A reduced card shows Magento's own discount after the struck price, as the Category and Wishlist boards draw it ("−40 %"): every listing, search, the rails, the CMS product blocks and the wishlist. Magento's `percent_off`, shown as a whole number. A "From" price has none, as it strikes nothing through.
- Design tests: the Category board compares the reduced card (its seventh, the Cargo Trousers); the wishlist's four cards are enforced whole, with no crop, no waiver and no expected-fail.
- The board "Product · desktop · sold out" is active, on the demo's Mohair-blend Cardigan. Its price, table and colour buttons are not compared: the manifest says why, and which boards compare them. The note under the button is compared: the coordinator kept the shop's "Every option of this product is sold out." (#378; D-105 had left it open), and the canvas was corrected to it (pinned at 1798223556-4df5).

- A tile price's placeholder is as wide as the price in the store's own format (the locale and the currency, which the page knows before the store's settings are read), not seven characters for every price: on a phone the wider bar sent the badge to a second line that the price then took back (22 px, found by `placeholders.spec.ts` on the runner).

**Later:** at 400 px the account overview's placeholder is 4 px shorter than its content (its order row); `placeholders.spec.ts` measures 390 and 1440 px, where both match.

**Verified.** Unit tests, `check:local --commit`. The recordings, the references and the runs are in the pull request.
