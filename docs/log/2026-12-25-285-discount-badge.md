### 2026-12-25 — #285 The product card's discount badge, and #378's sold-out board

**Done** (spec 03 section 3.1).
- A reduced card shows Magento's own discount after the struck price, as the Category and Wishlist boards draw it ("−40 %"): every listing, search, the rails, the CMS product blocks and the wishlist. Magento's `percent_off`, shown as a whole number. A "From" price has none, as it strikes nothing through.
- Design tests: the Category board compares the reduced card (its seventh, the Cargo Trousers); the wishlist's four cards are enforced whole, with no crop, no waiver and no expected-fail.
- The board "Product · desktop · sold out" is active, on the demo's Mohair-blend Cardigan. Its price, table and colour buttons are not compared: the manifest says why, and which boards compare them. The note under the button is compared: the coordinator kept the shop's "Every option of this product is sold out." (#378; D-105 had left it open), and the canvas was corrected to it (pinned at 1798223556-4df5).

**Verified.** Unit tests, `check:local --commit`. The recordings, the references and the runs are in the pull request.
