### 2026-12-22 — #69 The confirmation of a card order, and no cancellation of one

**Done.**
- The confirmation says where a card payment stands (spec 06 section 7; the board Confirmation-payment-states): received and being confirmed, not finished, or canceled. It asks Magento's `orderPaymentByCartId` with what the new sealed cookie `sf_payment` holds: the order's number, its cart, whose it is, and whether Stripe reported success in this browser, never the client secret. Without an answer that last note only chooses the words.
- A card order's cancellation is never offered, on the account's order and on a guest's, and the two actions that cancel refuse one: Magento lists `CANCEL` for it and then fails (D-221). For unpaid ones too, since GraphQL does not say for certain that nothing was paid.

Nothing writes `sf_payment` yet, and no card method is offered, so no shopper sees these states before the card form is merged.

**Verified.** Unit tests of the reads, the cookie and the cancellation rule, with Magento's answers made up. CI's browser and design jobs: see the pull request.

**Not verified:** against a real card order; the "Finish payment" link's page comes with the card form.
