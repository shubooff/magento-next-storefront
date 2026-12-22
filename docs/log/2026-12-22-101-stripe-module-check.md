### 2026-12-22 — #101 Stripe's Magento module checked headless (P6-14)

**Result.** Stripe's module works through GraphQL on Magento 2.4.9, order first, with limits. `docs/research/22-stripe-magento-module.md` has each step's pass or fail with its run, what was not verified, and the tasks left for #64, #69 and #74. Spec 06 is rewritten for it (section 5.4, cases 2 to 4, 7 and 14), D-221 records the decisions, and the runbook has a section for a paid order whose webhook was lost.

**How it was verified.** In test mode against Magento on a GitHub runner, with throwaway code (#671, closed unmerged) run by `magento-provider-check.yml` (#670). The form was in a plain page, not in the storefront; Stripe's events were read from its API and posted to Magento, signed.

**What went wrong on the way.** One run's public log showed the Stripe test account's name and ID, printed by the module's own log; no key. The coordinator deleted that log, and the check then hid such names. One run hung on a queue command for 45 minutes. Two results were withdrawn and measured again: a resumed payment (the test's click) and the tax module off (it had stayed on).

**Not done here:** no storefront or Magento code. The workflow stays for #64 and #69.

**Later:** the provider check prints a second, wrong error line ("One is missing") after a refused key; the run is red either way.
