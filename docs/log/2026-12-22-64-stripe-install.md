### 2026-12-22 — #64 Stripe's module in every install, its keys and its webhook (P6-3, Magento side)

`stripe/stripe-payments` 4.8.0 is in `magento/composer.json` and the lock. `cli/stripe-keys` saves the shop's two keys in `magento/.env`. `cli/setup` gives them to Magento, moves the module's webhook at Stripe to `<STOREFRONT_URL>stripe/webhooks/` and keeps the module's own set-up off (D-222; `magento/README.md`, "Card payments (Stripe)"). The storefront's half of #64 (the prefix, its rewrite, the manifest) is the next pull request.

The review of the pull request changed three things: the keys no longer stand among a process's arguments (`cli/lib/config-set.php`), a failed set-up never leaves the module's own webhook set-up on, and `StripeIntegration_Tax`, which nothing uses, is off in `config.php`. The integration tests' Magento leaves out the same modules: with Tax on there, an e-mail test failed in Stripe's plugin on the invoice's tax total.

**Verified** (before those three changes; the later runs are in #679) on a GitHub runner with Stripe's test keys (provider check, run 51115950817): `cli/setup` twice, exit 0 both times, one endpoint at the storefront's address, unchanged by the second run and by the module's two hourly jobs. The path answers with and without its last slash (400, the module's answer to a wrong signature); another `/stripe/` path answers 404. With a key Stripe refuses, `cli/setup` ends with an error after three tries, and Magento is up: GraphQL 200, maintenance off, cron running. Without keys nothing happens. No key in the output or the log. `cli/stripe-keys` by hand with made-up values: test, live, mixed, empty, a linked `.env`, a production stack.

**Not verified:** a live pair of keys on a production server; staging, where the account of the Composer keys must have the module or the deploy stops; a real event from Stripe through the storefront's domain.

**Later:** the `cron` container does not stop on SIGTERM (`init: true` in `compose.yaml` would do it); an optional Stripe install per shop, with a second shop.
