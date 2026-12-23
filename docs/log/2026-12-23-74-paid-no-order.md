### 2026-12-23 — #74 A payment without an order: the shop and the shopper are told (D-225)

**Done** (spec 06 sections 5.2 and 5.4).
- `Shubo_StripeCompanion` finds carts that were charged and have no order, and e-mails the shop, then the shopper. It moves no money.
- `orderPaymentByCartId` says of such a cart that the money is taken or held, and whether the shop was told.
- The checkout says it in place of "try again" and of "We are confirming your order", and never offers to pay again for that cart.
- Boards `Checkout-charged-states`, `Email-charged` and `Email-charged-shop` (canvas `1798034161-47ab`; the coordinator, D-217).

**Verified.** Unit tests of the storefront; the module's unit tests in the cloud session, against stand-ins for Magento's classes; the checkout's states in a browser against the fixture origin.

**Not verified yet.** The module on a real Magento (its integration tests and the e-mails' browser test run in the Magento check), and with Stripe's module and test cards (the provider check).

**Later.** The two e-mails cannot be chosen or edited per store in the admin's settings, as Magento's own can; a theme can replace them.
