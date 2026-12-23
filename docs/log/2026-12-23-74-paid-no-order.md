### 2026-12-23 — #74 A payment without an order: the shop and the shopper are told (D-225)

**Done** (spec 06 sections 5.2 and 5.4).
- `Shubo_StripeCompanion` finds carts that were charged and have no order, and e-mails the shop, then the shopper. It moves no money.
- `orderPaymentByCartId` says of such a cart that the money is taken or held, and whether the shop was told.
- The checkout says it in place of "try again" and of "We are confirming your order", and never offers to pay again for that cart.
- Boards `Checkout-charged-states`, `Email-charged` and `Email-charged-shop` (canvas `1798044962-fdef`, on which the e-mail boards are not hyphenated; the coordinator, D-217).

**Verified.** Unit tests of the storefront; the module's unit tests in the cloud session, against stand-ins for Magento's classes; the checkout's states in a browser against the fixture origin.

With Stripe's module and test cards on a runner's Magento (run 51354190220, throwaway #686): refused and crashed after the charge, one e-mail each to the shop and the shopper, none before 15 minutes and none on a second run; an order saved, or a refund made first, nobody told; "Authorize only", both say "reserved"; the money never moved; the checkout says it after the answer and after a reload. The cart's age was set in the database, not waited for.

A second run (51363845595, throwaway #688), at `af01cacb`: PHP's process killed right after the charge. The cart stays open, with its order number, and the module keeps its row of the payment. One e-mail each; the checkout says it after about two minutes and after a reload. What changed after that commit (nobody told of a payment younger than 15 minutes, the 7 days, a payment of other keys passed over, the newest payment) has unit tests alone.

**Found.** On a cart left open, a second `placeOrder` made the order with the payment already taken: no second charge. It was tried once, with the same card and total; the storefront never sends it.

**Found.** Stripe's module sends an e-mail of its own, "A payment was collected, but the order could not be saved". It does not go to the shopper; its recipient and exact time were not printed. It is left on.

In the Magento check (run 51369764869, at `536fc83f`) a real Magento sent the two e-mails of the board's cart, with working links and pictures; they had a "Tax $0.00" line, which now follows Magento's setting for carts and is not shown by default.

**Not verified yet.** The shopper's e-mails where the order was saved were not counted in that run; a unit test and the store's integration test cover that nobody is told of a cart with an order. The module's integration tests and the e-mails' browser test (the Magento check).

**The second review of #687** found, by reading: a cart left open by a process that died was not looked at, "checking" ended after half an hour as "try again", the e-mails left out shipping, discount and tax, and stock Magento's `sales@example.com` counted as an address. Fixed, with tests.

**Later.** A charged cart left open could be offered "place the order with the payment you made", since the module reuses the payment; another card, method or total has to be tried first. Or our job could close such a cart: a change of a stock Magento cart, so the owner's approval first. An account whose Stripe search always fails, where such a cart is never settled. A line in the log when a payment of a changed account is passed over. The two e-mails cannot be chosen or edited per store in the admin's settings, as Magento's own can; a theme can replace them.
