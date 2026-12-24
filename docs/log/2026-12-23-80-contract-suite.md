### 2026-12-23 — #80 The contract suite's gaps and the schema diff (P7-6, the part without staging)

**Done** (spec 10 section 3).
- The table on #80: which of the eight points a test already holds. Only the gaps are built, in `tests/e2e/magento/contract.spec.ts`, with the storefront's own documents: each GET document from Varnish on the second request, the real listing purged by a price change, an unknown URL's `null`, `placeOrder`'s refusals and codes, a change to a cart whose order is placed, and the tags that reach the webhook after a product save and a CMS publish. A unit test holds the list of GET documents against the code.
- `pnpm schema:diff`: the committed schema against a running Magento's, only what affects our documents. No new dependency.
- `save-to-page.spec.ts` and `cms-live-content.spec.ts` share their helpers with it (`support/cache-bridge.ts`, `support/category-block.ts`); what they test is unchanged.

**Found.** Magento 2.4.9 gives each `placeOrder` refusal twice: its code in the answer (`CART_NOT_FOUND`, `GUEST_EMAIL_MISSING`, `UNABLE_TO_PLACE_ORDER`, `CART_NOT_ACTIVE`) and a `graphql-input` error beside it. The checkout reads the code first.

**Verified.** Unit tests for the schema diff (each kind of change, and the changes that must not be reported) and `check:local --commit`. One read-only `schema:diff` against staging: 85 operations, no change affects one. The new specs need Magento: the Magento checks linked in pull request #695.

**Not built, and why.** The nightly run against staging: it needs staging's origin secret in GitHub and a workflow, both the owner's (on #80). A config save's tags: no control route saves a setting. Magento's maintenance mode: it would stop the Magento the other specs use.
