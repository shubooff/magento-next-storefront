### 2026-12-25 — #73 (P6-11) Shipment tracking, part 1: the Magento query

Done: `shipmentTrackingByHash(hash)` in `Shubo_HeadlessGraphQl` (spec 08 section 5), which answers the carrier and number behind the tracking links Magento writes: an order's, one shipment's, or one track's. An addition beside core: no plugin, no preference, stock's behaviour unchanged. Nothing in the storefront asks it yet; the page, the e-mail's button and the boards are part 2.

**How the link is proved:** it carries the order's 32-character protect code, compared in constant time. Every hash that is not a valid link of the website gets the same refusal, so an answer does not tell which orders exist. Magento gives these links no expiry.

**The committed schema** (`storefront/schema.graphql`) was written by hand: a cloud session has no Magento to pull it from.

**Verified:** the Magento check on GitHub (`magento-pr-check.yml`, run 51853447464, before `main` was last merged in): PHPUnit, 443 unit and 251 integration tests, among them `ShipmentTracksTest` and `ShipmentTrackingByHashTest`, which asks the query through the GraphQL controller with the links core's own helper builds; and 243 browser tests against a real Magento. 46 specs were over its time budget, `emails` and `guest-order` among them. `check:local --commit` in a cloud session. **Not verified:** a link from a real shipment's e-mail, which part 2 tests; staging.

**Later:** nothing.
