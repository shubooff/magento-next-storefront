### 2026-12-25 — #378 The product boards "long name" and "not available online"

**Done** (spec 11).
- Both boards are active. No Magento product has their words, so each has a test page (`tests/e2e/pages/product-longname-board.test`, `product-unavailable-board.test`) that gives them to a fixture product in the shop's own `ProductView`. No fixture, recording or client code is added.
- Comparing the "Not available online" box showed two differences, corrected to the board: its icon sat 2 px too low, and its link was as wide as its words instead of the box.
- The "not available online" board's heading is compared, since #719 corrected the drawings (#300), but for the letters of its SKU line: the board prints "[SKU]". Its price is a placeholder and is not compared.

The third board of the issue, "sold out", is in #285's pull request, with its recording.

**Verified.** `check:local --commit`, and a preview of both boards in the cloud session with a local browser. The references and CI's design run are in the pull request.
