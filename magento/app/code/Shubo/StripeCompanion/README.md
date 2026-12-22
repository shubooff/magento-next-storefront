# Shubo_StripeCompanion

What the headless storefront needs beside Stripe's own Magento module (`stripe/stripe-payments`), which stays untouched (spec 06 section 5.4, D-221). It adds no plugin, observer or preference to Magento, and calls Stripe only through the module's own client, so the keys, the mode and the API version are the module's. **Without Stripe's module it does nothing:** its classes are named by strings, so this module compiles and runs alone.

## Payments of canceled orders

An order placed with a card that needs a bank check waits in `pending_payment`. When Magento cancels it (core's cron after the pending payment lifetime, a merchant, a customer), its payment stays open at Stripe: the shopper could still pay, and Stripe's webhook would reopen an order whose stock is free again.

- The cron job `shubo_stripe_cancel_payments` (every minute, in its own cron group and process) reads the canceled `stripe_payments` orders that it has not finished with, however old, 50 at a time, and cancels their open payments at Stripe.
- It runs after the cancellation, in another process: nothing at Stripe can stop or slow a cancellation in Magento. Between the two there is up to about a minute in which a payment can still go through; the webhook then reopens the order.
- A paid payment is left alone, and so is a held one (authorised, not captured), which is Stripe's module's to release.
- When Stripe does not answer or refuses, the order is tried again after 1, 2, 4 … minutes, at most an hour apart, and a warning with the order's number is logged (never a payment ID, an account ID or Stripe's message).
- An order stays in the list until Stripe has said that its payment is closed. One Stripe's module keeps no payment for is looked at once a day after five tries, each time with an error in the log: the merchant looks at Stripe.
- `shubo_stripe_cancellation` keeps one row per order: its `outcome` (`canceled`, `paid`, `held`; null while it is to be tried again), the failed attempts and the next one's time.

## `orderPaymentByCartId(cart_id)`

Where the card payment of the order placed from a cart stands. Who may ask is `orderByCartId`'s rule (`Shubo_HeadlessGraphQl`): the signed-in customer for their own cart, or the holder of a guest cart's masked ID while the order is younger than a day.

Beside the status it answers the order's number, its total and the billing address's country, which the page that finishes a payment shows and gives to the card form.

| `status` | When |
|---|---|
| `NO_PAYMENT` | The cart has no order, or its order was not paid through Stripe |
| `UNPAID` | The order is `pending_payment` and its payment is open; the only answer with a `client_secret` |
| `RECEIVED` | The order is `pending_payment` or `canceled`, and Stripe has the payment paid, held or in work: the webhook will bring it. Nobody is asked to pay again |
| `PAID` | Magento has the order paid |
| `CANCELED` | The order, or its payment, is canceled, and Stripe took nothing |
| `UNKNOWN` | Stripe did not answer, or Magento has the order on hold or in review and Stripe has no money for it |

Stripe is asked about every order Magento does not call paid. The client secret lets its holder finish that one payment: it is never logged, cached or put into a URL.

## Tests

`cli/test unit` and `cli/test integration`. Neither calls Stripe; real test cards run in the payment provider's check (`.github/workflows/magento-provider-check.yml`).
