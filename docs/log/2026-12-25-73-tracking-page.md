### 2026-12-25 — #73 (P6-11) Shipment tracking, part 2: the page, the e-mail's button, the boards

Done: "Track your parcel" at `/shipping/tracking/popup`, which the shipment e-mail's button now opens; the guest's and the customer's order page show the same carrier and number, and one press selects a number. The boards `Account-order`, `Account-order-mobile` and `Email-shipment` are compared whole, and three new boards draw the tracking page (canvas `1798233966-4c3f`). D-245 has the choices.

**Check 4 of spec 06 section 9** (a webhook through the staging domain) was shown on staging before: order 000000007 (#64) and order 000000008 (#74) became paid by Stripe's event with no page of the shop open. No shipping adapter declares a webhook, so nothing is left of it.

**Verified:** VERIFIED

**Not verified:** staging.
