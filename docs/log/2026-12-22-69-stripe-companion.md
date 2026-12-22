### 2026-12-22 — #69 The companion module beside Stripe's (card half, part 1)

**Done.** `Shubo_StripeCompanion` (D-223; spec 06 section 5.4): a cron job that cancels at Stripe the open payment of an order Magento has canceled, tried again when Stripe fails, and `orderPaymentByCartId`, which answers where a card order's payment stands (received at Stripe is told apart from paid in Magento) and, only while it is unpaid, its client secret to the shopper who placed it. No plugin, observer or preference; without Stripe's module it does nothing. `schema.graphql` has the query by hand, since a cloud session has no Magento to pull from. Nothing in the storefront calls it yet.

**Verified.** The 39 unit tests on PHP 8.3 in the cloud session, against stand-ins for Magento's two order interfaces. `check:graphql`. What the pull request's Magento check ran is in its description.

**Not verified:** anything against Stripe. The cancellation, the query on a real unpaid order and the two on a payment made in the same moment are the payment provider's check's, which runs with the test keys once the coordinator has read what receives them.
