### 2026-12-22 — #69 The companion module beside Stripe's (card half, part 1)

**Done.** `Shubo_StripeCompanion` (D-223; spec 06 section 5.4): a cron job that cancels at Stripe the open payment of an order Magento has canceled, tried again when Stripe fails, and `orderPaymentByCartId`, which answers where a card order's payment stands (received at Stripe is told apart from paid in Magento) and, only while it is unpaid, its client secret to the shopper who placed it. No plugin, observer or preference; without Stripe's module it does nothing. `schema.graphql` has the query by hand, since a cloud session has no Magento to pull from. Nothing in the storefront calls it yet.

**Verified.**
- The 39 unit tests on PHP 8.3 in the cloud session, against stand-ins for Magento's two order interfaces. `check:graphql`.
- On a real Magento without Stripe's module (run 51111678117): the unit tests (331) and the integration tests (235) passed, and 42 local-Magento browser specs. The run itself was red for one reason: the module's line stood in another place in `config.php` than Magento writes it, which is corrected since.
- With Stripe's module and its test keys (run 51113462216 of the throwaway #675): a lost answer, and a failed bank check followed by another card, each ended with one order and one payment; the query answered `NO_PAYMENT`, `UNPAID` with the secret `placeOrder` had given, `RECEIVED` and `PAID`, and gave the secret with `UNPAID` alone. After core's cron canceled an order, the job canceled its payment at Stripe. An order canceled in the moment it was paid stayed `RECEIVED`, then `PAID`. Magento's own cron ran the job.

**Not verified against Stripe yet:** the answers `CANCELED` and `UNKNOWN`, a late attempt to pay a canceled order, and the job's second try after a failed one. Two cases of that run had a wrong set-up; the unit tests cover them.
