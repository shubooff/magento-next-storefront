### 2026-12-25 — #713 Lost payments: a search that never answers, and changed keys (D-237)

**Done** (`Shubo_StripeCompanion`; spec 06 section 5.4).
- `orderPaymentByCartId` answers `NO_PAYMENT` for an open cart when Stripe's search keeps failing and every payment the module has a row of was read and is unpaid. It answered `UNKNOWN` for ever.
- The cron job counts the failed searches of each cart since it was last touched (new columns `failed_searches` and `counted_at`), and keeps since when a payment is gone (`gone_key`, `gone_at`, `gone_said`) and says it to the shop once. It says once that a payment of changed keys is gone; before, the cart was closed in silence, as `returned` when the payment had been found earlier.
- Both are a line in Magento's log and a message in the admin's inbox. Neither reaches Sentry.
- A cart that was ordered from after all is closed as `ordered`; its row used to end as an error after 30 days.

**Two more reviews of #718,** asked about double payment, found that a payment of changed keys still freed its cart when the search answered, and that a charge older than 7 days hid a newer payment. Both were older than this change, and both are fixed with tests. So are a settled cart that never got its three looks, a message said again in one outage, and a found payment closed without a word once its cart was ordered from.

**Verified.** The module's unit tests in the cloud session, against stand-ins for Magento's classes, with a test for each case that keeps a cart shut. The integration test of the store against Magento's tables runs in the Magento check, which the pull request links.

**Not verified.** Against Stripe: an account whose search fails cannot be made on demand, and keys were not changed on a real shop. The message in the admin's inbox was not looked at in a browser.

**Later.** The cancellation job's order whose payment is of changed keys is tried once an hour for ever, each time with a warning.
