### 2026-12-23 — #74 A payment without an order: the shop and the shopper are told (D-225)

**Done** (spec 06 sections 5.2 and 5.4).
- `Shubo_StripeCompanion` finds carts that were charged and have no order, and e-mails the shop, then the shopper. It moves no money.
- `orderPaymentByCartId` says of such a cart that the money is taken or held, and whether the shop was told.
- The checkout says it in place of "try again" and of "We are confirming your order", and never offers to pay again for that cart.
- Boards `Checkout-charged-states`, `Email-charged` and `Email-charged-shop` (canvas `1798034161-47ab`; the coordinator, D-217).

**Verified.** Unit tests of the storefront; the module's unit tests in the cloud session, against stand-ins for Magento's classes; the checkout's states in a browser against the fixture origin.

With Stripe's module and test cards on a runner's Magento (run 51354190220, throwaway #686): refused and crashed after the charge, one e-mail each to the shop and the shopper, none before 15 minutes and none on a second run; an order saved, or a refund made first, nobody told; "Authorize only", both say "reserved"; the money never moved; the checkout says it after the answer and after a reload. The cart's age was set in the database, not waited for.

**Found.** Stripe's module sends an e-mail of its own, "A payment was collected, but the order could not be saved". It does not go to the shopper; its recipient and exact time were not printed. It is left on.

**Not verified yet.** The shopper's e-mails where the order was saved were not counted in that run; a unit test and the store's integration test cover that nobody is told of a cart with an order. The module's integration tests and the e-mails' browser test (the Magento check).

**The second review of #687** found, by reading: a cart left open by a process that died was not looked at, "checking" ended after half an hour as "try again", the e-mails left out shipping, discount and tax, and stock Magento's `sales@example.com` counted as an address. Fixed, with tests.

**Later.** The two e-mails cannot be chosen or edited per store in the admin's settings, as Magento's own can; a theme can replace them.
