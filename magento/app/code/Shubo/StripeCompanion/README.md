# Shubo_StripeCompanion

What the headless storefront needs beside Stripe's own Magento module (`stripe/stripe-payments`), which stays untouched (spec 06 section 5.4, D-221, D-225). It adds no plugin, observer or preference to Magento, and calls Stripe only through the module's own client, so the keys, the mode and the API version are the module's. **Without Stripe's module it does nothing:** its classes are named by strings, so this module compiles and runs alone.

## Payments of canceled orders

An order placed with a card that needs a bank check waits in `pending_payment`. When Magento cancels it (core's cron after the pending payment lifetime, a merchant, a customer), its payment stays open at Stripe: the shopper could still pay, and Stripe's webhook would reopen an order whose stock is free again.

- The cron job `shubo_stripe_cancel_payments` (every minute, in its own cron group and process) reads the canceled `stripe_payments` orders that it has not finished with, however old, 50 at a time, and cancels their open payments at Stripe.
- It runs after the cancellation, in another process: nothing at Stripe can stop or slow a cancellation in Magento. Between the two there is up to about a minute in which a payment can still go through; the webhook then reopens the order.
- A paid payment is left alone, and so is a held one (authorised, not captured), which is Stripe's module's to release.
- When Stripe does not answer or refuses, the order is tried again after 1, 2, 4 … minutes, at most an hour apart, and a warning with the order's number is logged (never a payment ID, an account ID or Stripe's message).
- An order stays in the list until Stripe has said that its payment is closed. One Stripe's module keeps no payment for is looked at once a day after five tries, each time with an error in the log: the merchant looks at Stripe.
- `shubo_stripe_cancellation` keeps one row per order: its `outcome` (`canceled`, `paid`, `held`; null while it is to be tried again), the failed attempts and the next one's time.

## Payments without an order

When Magento fails between the charge and the order's save, Stripe's module closes the cart and keeps the money (D-225). A process that dies before that leaves the cart open.

- The cron job `shubo_stripe_tell_lost_payments` (every minute, in the same group) reads the carts with Stripe's method and an order number, closed or left open, untouched for 15 minutes and at most 30 days old, that have no order by cart or by number. A cart that is touched again is looked at again. It asks Stripe for a payment that is taken or held and not refunded whole, reads the orders again, and sends the shop's e-mail (`trans_email/ident_sales/email`), then the shopper's.
- It moves no money. The shop refunds or cancels the payment in Stripe's dashboard, which its e-mail links to.
- What fails is tried again after 1, 2, 4 … minutes, at most an hour apart. The log names the error's class alone: `ShopNotReachable` means that the sales contact has no address or stock Magento's `sales@example.com`, or that Magento's e-mails are turned off.
- `shubo_stripe_lost_payment` keeps one row per cart: the payment found, when the shop was told, and the `outcome` (`told`, `ordered`, `returned`, `none`, `gone`, `given_up`; null while it is to be looked at again). After 30 days a cart never settled is given up, with one error in the log.
- **A payment of changed keys** (D-237): a known payment that no longer exists under the shop's Stripe keys is one warning in the log and one message in the admin's inbox, with the order's number. The cart is closed as `gone`.
- **A search that keeps failing** (D-237): three looks in a row are one error in the log and one message in the admin's inbox, for the shop and not for each cart, until the search has answered again. The looking goes on. With `Magento_AdminNotification` turned off there is no inbox, and only the log line is written.
- Each e-mail is sent at least once: a process that dies between sending and recording sends it once more.
- The templates are `view/frontend/email/lost_payment_shop.html` and `lost_payment_shopper.html`; a theme can replace them.

## `orderPaymentByCartId(cart_id)`

Where the card payment of the order placed from a cart stands. Who may ask is `orderByCartId`'s rule (`Shubo_HeadlessGraphQl`): the signed-in customer for their own cart, or the holder of a guest cart's masked ID while the order is younger than a day. A cart without an order has no such limit; its answer names no order, total or address.

Beside the status it answers the order's number, its total and the billing address's country, which the page that finishes a payment shows and gives to the card form.

| `status` | When |
|---|---|
| `NO_PAYMENT` | No card order was tried from the cart, Stripe has no money of an open one (when its search keeps failing: every payment the module has a row of was read and is unpaid, or was charged more than 7 days ago), or its order was not paid through Stripe |
| `NOTHING_TAKEN` | Magento closed the cart and has no order, and 15 minutes later Stripe still has no money for it |
| `TAKEN_WITHOUT_ORDER`, `HELD_WITHOUT_ORDER` | Magento has no order of the cart, and Stripe has the money or holds it; `shop_told` says whether the shop's e-mail is out |
| `UNPAID` | The order is `pending_payment` and its payment is open; the only answer with a `client_secret` |
| `RECEIVED` | The order is `pending_payment` or `canceled`, and Stripe has the payment paid, held or in work: the webhook will bring it. Nobody is asked to pay again |
| `PAID` | Magento has the order paid |
| `CANCELED` | The order, or its payment, is canceled, and Stripe took nothing |
| `UNKNOWN` | Stripe, or its search, did not answer, or a payment of the last 7 days is gone after a change of keys, or Magento has the order on hold or in review and Stripe has no money for it, or the cart was closed without an order less than 15 minutes ago and no payment is found yet, or an open cart was charged less than two minutes ago |

Money taken more than 7 days ago no longer counts for a cart without an order, so a cart left open can be ordered from again. The job goes on looking for 30 days, and its errors stay in the log.

Stripe is asked about every order Magento does not call paid. The client secret lets its holder finish that one payment: it is never logged, cached or put into a URL.

## Tests

`cli/test unit` and `cli/test integration`. Neither calls Stripe; real test cards run in the payment provider's check (`.github/workflows/magento-provider-check.yml`).
