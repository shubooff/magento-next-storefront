### 2026-11-28 — P5-5 Remaining e-mail link routes (#57)

What was done (D-136):

- **`Shubo_HeadlessGraphQl`:** `confirmNewsletterSubscription(input: { id, code })` and `unsubscribeNewsletterByCode(input: { id, code })`, answering `{ status }`. One `graphql-input` refusal for an unknown subscriber, a wrong code (`hash_equals`), a code over 64 characters or another website's subscriber. Confirm acts only on a waiting subscription (`NOT_ACTIVE`), answers `SUBSCRIBED` unchanged for a confirmed one, and refuses an unsubscribed or `UNCONFIRMED` one, so an old link never subscribes anyone again (core's Luma controller would). Unsubscribe is core's `unsubscribe()`.
- **Storefront:** two GET route handlers, `/newsletter/subscriber/confirm/[[...link]]` and `/newsletter/subscriber/unsubscribe/[[...link]]` (one function in `lib/customer/newsletter-link.ts`). A strict Zod tuple reads the path Magento builds, `id/<id>/code/<code>`, and the code is the link's signature; no session is read. Each answers a 303 (`no-store`, `no-referrer`) to one of four static pages: `/newsletter/confirmed`, `/newsletter/unsubscribed`, `/newsletter/link-invalid`, `/newsletter/link-failed`. Rule 4 (root `CLAUDE.md`, `storefront/CLAUDE.md` rule 13, spec 00 rule 13) now names these two GET routes beside `/customer/account/confirm`.
- **`/customer/account` and below** already redirected to `/account` (P5-2), and spec 02 check 9 already had its test (`routing.spec.ts`): nothing changed there.
- **`Shubo_E2eFixtures`:** `POST …/newsletter/confirmation-request` (a guest subscription that has to confirm, with Magento's own confirmation e-mail, and no configuration written) and `POST …/newsletter/issue` (one newsletter with core's default text and its unsubscribe link, without a queue). `--remove` deletes the guest subscribers of test addresses.
- **Spec 05 check 10:** `tests/e2e/magento/email-links.spec.ts` makes every account and newsletter e-mail the storefront can cause and opens every storefront link in each. That is the welcome, the password reset, the changed password, the changed address, the confirmation request and the welcome after confirming, the newsletter confirmation request, its success e-mail, a newsletter and the unsubscription e-mail. Each link must be on the storefront's host and open with a 200 and a page. The test also checks that a second unsubscribe still lands on "unsubscribed", and that the old confirmation link after unsubscribing, or a link with another code, lands on "link-invalid".

How it was verified, against local Magento with the two modules copied into the main checkout's stack (then put back on `main`'s code):

- `magento/cli/test unit`: every module passes. That includes `NewsletterLinkTest` (8 tests) and `NewsletterByCodeTest` (3).
- `magento/cli/test integration --filter 'NewsletterLinksTest|InstallerTest'`: 16 tests pass. `NewsletterLinksTest` goes through Magento's GraphQL controller and covers confirm once then unchanged, a wrong code or ID changing nothing, unsubscribe then the old confirmation refused, and the link path Magento builds. `InstallerTest` covers `--remove` with the new subscriber cleanup.
- `test:e2e` (local Magento): `email-links.spec.ts` passes (3 tests), and so do `routing.spec.ts` (spec 02 check 9 included) and `mailpit.spec.ts`, which ran beside it. The first run failed the newsletter test on the fixture's issue e-mail (below); after the fix, `email-links.spec.ts` alone passed.
- `test:e2e --origin=fixtures`: the four outcome pages' static-shell tests pass. The pages are fully static (`x-nextjs-postponed` absent), and no recording changed.
- Vitest `tests/unit/newsletter-link-route.test.ts` (5 tests): the mutation's variables, each outcome, and no Magento call for a link the schema refuses. `check:local --commit` passes.

Found on the way: Magento's default newsletter text (`Template::getTemplateText()`) is a translated `Phrase`, which the newsletter filter refuses ("Argument 'value' must be type of string"). The fixture casts it to a string. Core's own queue only reads saved templates, so core never meets this.

Review round 1 (the coordinator's independent review, four threads):

- A HEAD request ran the GET handler (Next.js's auto-implemented HEAD), so a link checker's HEAD would have confirmed or unsubscribed. The two newsletter routes and `/customer/account/confirm` now export a `HEAD` that answers the 303 without asking Magento. Unit tests cover all three, and `email-links.spec.ts` sends a HEAD to the real confirmation link against local Magento: 303 to `/newsletter/confirmed`, no success e-mail, and the GET after it confirms.
- The outcome pages' `/account/newsletter` link prefetches on hover, as D-136 says.
- Two confirmations at once now confirm once, through a conditional update before core's `confirm()` (unit test of the race; the integration tests still pass).
- `newsletter/confirmation-request` refuses (404) an address with a customer account or a customer's subscription. Checked with curl against local Magento: 404 for `e2e-customer-1@example.com`, 200 for a new guest address. The first try of that check, before the customer-account part, made a guest row with `e2e-customer-1`'s address on local Magento; that row was deleted by hand.
- Verified on local Magento with the modules copied in, then put back on `main`: `cli/test unit` for `Shubo_HeadlessGraphQl` (67 tests), `cli/test integration --filter NewsletterLinksTest` (4), and `test:e2e` `email-links.spec.ts` (3).

