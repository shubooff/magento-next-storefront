### 2026-12-24 — #78 The Content Security Policy enforced (P7-4, the last part)

Done: the policy of D-212 is enforced on every route, with `X-Content-Type-Options: nosniff` and a `Permissions-Policy` beside it. A build with `CSP_REPORT_ONLY=1` puts it back to report-only (`docs/RUNBOOK.md`, section 4), and the launch checks look for that switch left on. D-227 has the reasons.

Verified:
- **Staging, report-only:** the console check of 2026-12-23 and the owner's of 2026-12-24 (both on #78) named only `vercel.live`, Vercel's own toolbar.
- **Real Stripe, enforced** (run 51587177330: a runner's Magento, Stripe's real script, test cards, Chromium): an ordinary card, a bank's check passed, and one failed followed by another card. Each order has one payment at Stripe, paid once; our policy refused nothing; every checkout document and "Finish your payment" carried the enforced policy.
- **The recordings, enforced** (cloud session, Chromium 1243's headless shell): the whole suite once, 608 passed and 2 failed, both the tests' own faults. One read the old header's name; one was the new coupon test. Fixed, the files concerned passed 80 of 80.
- **An applied coupon,** which no console had seen, is a test of `cart.spec.ts`, which fails on a violation.
- **Each way into the checkout is a document of its own** (`checkout-card.spec.ts`), since a document keeps the policy it was loaded with: the cart's button after a client navigation, the drawer's, sign-in with `next`, "Finish your payment", and Back and Forward for the first and the last. 5 of 5 runs each. With the checkout's links made client navigations, the three that use a link fail.

Not verified: the enforced policy on a Vercel deployment, where the toolbar no longer loads; Firefox and Safari; a bank that takes over the whole page.

Later: one run of the whole suite had an `AccountOrders` read with no recording. Its cause is not known, and it did not come back in the smaller runs.
