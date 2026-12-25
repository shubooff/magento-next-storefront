### 2026-12-25 — #73 (P6-11) Shipment tracking, part 1: the Magento query

Done: `shipmentTrackingByHash(hash)` in `Shubo_HeadlessGraphQl` (spec 08 section 5), which answers the carrier and number behind the tracking links Magento writes: an order's, one shipment's, or one track's. An addition beside core: no plugin, no preference, stock's behaviour unchanged. Nothing in the storefront asks it yet; the page, the e-mail's button and the boards are part 2.

**How the link is proved:** it carries the order's 32-character protect code, compared in constant time. Every hash that is not a valid link of the website gets the same refusal, so an answer does not tell which orders exist. Magento gives these links no expiry.

**The committed schema** (`storefront/schema.graphql`) was written by hand: a cloud session has no Magento to pull it from.

**Verified:** `check:local --commit` in a cloud session, which has no Magento: PHP's syntax check, the storefront's static checks and unit tests. **Not verified when this was written:** `ShipmentTracksTest` and `ShipmentTrackingByHashTest` (PHPUnit), which only the Magento check on GitHub can run; #753 has its result.

**Later:** nothing.
