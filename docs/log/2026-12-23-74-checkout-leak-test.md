### 2026-12-23 — #74 The leak test visits the checkout and the confirmation

**Done** (spec 10 section 4 item 1; tests and text only).
- `magento/leak.spec.ts`: a customer and a guest at the payment step, a guest who has just placed an order, and a visitor with no cookie load `/checkout` and two orders' confirmations in turn, then press Back. No response holds another's name, e-mail, street, order number, cart ID or sealed cookie; an order's lines show only to the visitor who placed it.
- Until now the leak test did not open these pages, although a comment in `support/leak.ts` said that it did.
- The number-only confirmation's comments and spec 06 section 7 name the e-mail line, and where the guest order lookup ends for an address with an account (#691's review).

**Verified.** On a real Magento: the Magento check linked in the pull request.

**Not covered.** `/checkout?payment=<number>`, the page that finishes a card payment, needs Stripe's module, which the browser tests' Magento does not have; its access by the sealed cookie alone is tested on the recordings (`checkout-card.spec.ts`).
