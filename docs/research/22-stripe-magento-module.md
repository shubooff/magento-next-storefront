# Stripe's Magento module, headless on Magento 2.4.9

P6-14 (#101): does Stripe's official module work through GraphQL alone, before any checkout code is built on it? Checked on 2026-12-22 in Stripe's test mode. Flitt was not checked: it belongs to the Georgia pack.

Read with: D-221 (what was decided from this), spec 06 sections 5 to 9.

## 1. Short answer

**It works, with limits. The module is order first:** Magento places the order, then the shopper finishes the payment.

- An ordinary card is paid and invoiced inside `placeOrder`. With 3-D Secure the order waits in `pending_payment` until Stripe's webhook arrives.
- In no case was a shopper charged twice, and no cart became two orders.
- Refunds from the admin's code work, full and partial.
- Four things need our own work: the client secret has to be kept, a canceled order's payment stays open at Stripe, the webhook's address has to be moved to the storefront's domain, and the terms have to be enforced by us.
- One thing is broken in Magento itself: a customer's cancellation of a paid card order fails (section 5).

## 2. What was run

`stripe/stripe-payments` 4.8.0, a metapackage that installs `stripe/module-payments` 4.8.3, `stripe/module-tax` 1.2.5 and `stripe/stripe-php` 20.3.2. Magento Open Source 2.4.9 on PHP 8.5, in developer mode, on a GitHub runner (`.github/workflows/magento-provider-check.yml`). The checks were throwaway code (#671, closed unmerged).

The form was in a plain page on `http://shop.test:3000`, in Chromium, **not in a Next.js component**. Stripe cannot reach a runner, so the check read Stripe's events from its API and posted them to the module's webhook URL, signed with the module's own secret. Orders, invoices and stock were read from Magento's database, payments and refunds from Stripe's API.

| Run | What it answered |
|---|---|
| [51074327112](https://github.com/shubooff/magento-next-storefront/actions/runs/51074327112) | Install, and that both test keys are there |
| 51075875749 (log deleted: it showed the test account's name) | What the modules add |
| [51077836266](https://github.com/shubooff/magento-next-storefront/actions/runs/51077836266) | Cards, 3-D Secure, declines, two calls at once |
| [51079778464](https://github.com/shubooff/magento-next-storefront/actions/runs/51079778464) | Resume, a changed cart, an unpaid order |
| [51081363178](https://github.com/shubooff/magento-next-storefront/actions/runs/51081363178) | The modules installed without keys |
| [51084204810](https://github.com/shubooff/magento-next-storefront/actions/runs/51084204810) | The webhook command, core's refund error |
| [51095983350](https://github.com/shubooff/magento-next-storefront/actions/runs/51095983350) | Lost webhooks, cancellation, stock after a late payment |
| [51098328064](https://github.com/shubooff/magento-next-storefront/actions/runs/51098328064) | Refunds, the module's repair commands |
| [51104922503](https://github.com/shubooff/magento-next-storefront/actions/runs/51104922503) | The payment canceled with its order, the tax module off |

Most cases ran once. A timing-dependent result (two calls at once) is one observation, not a proof.

## 3. The steps of #101

| Step | Result |
|---|---|
| Install on 2.4.9 with the project's Composer keys | **Pass.** From `repo.magento.com`; `setup:upgrade` and `setup:di:compile` pass |
| Configuration through GraphQL | **Pass**, but not with the documented query: `appInfo` needs subfields and `options` has no `apiVersion`. `getStripeConfiguration { apiKey locale appInfo { name version } options { betas } elementsOptions }` works |
| Set the method on a cart | **Pass.** `stripe_payments { payment_method }` with a `pm_…` from Stripe.js |
| Ordinary card | **Pass.** One order, `processing`, one invoice, before any webhook |
| 3-D Secure passed | **Pass.** `pending_payment` until the webhook, then `processing` with one invoice |
| 3-D Secure failed, then another card | **Pass.** Paid on the same order with the same client secret |
| 3-D Secure left, page closed, resumed | **Pass**, with the client secret |
| Declined card | **Pass.** No order, the cart stays open, a second card works on the same payment intent. Magento's error is `UNDEFINED: Your card was declined.` |
| Two `placeOrder` calls at once | **Pass** for the money: one order, one payment. The loser gets `No such entity with cartId = …`, which does not lead to the order |
| Cart changed after the method was set | **Pass.** The order's total was charged (60.00), not the amount the form was made for (30.00) |
| Core enforces the checkout agreements | **No.** An order went through with an active agreement in mode `MANUAL` that nobody accepted |
| Webhook signature | **Pass.** A wrong signature gets 400, a repeated event 202 with nothing changed |

## 4. When something goes wrong

**The shopper paid, the webhook is late or lost.** The order says "Pending Payment". Core's cron did not cancel it, though the order was aged by 48 hours and the same cron cancels an unpaid one. A webhook that arrived late completed it.

**The module's own repair commands do not repair it.** After `stripe:webhooks:process-event` or `…:process-events-date-range` the order was still `pending_payment` ("cannot be updated by this event"), and the same events sent the ordinary way afterwards were answered 202 and changed nothing. The module's 15-minute retry job did not help either. So: resend the event from Stripe's dashboard and do not run the commands. Stripe retries by itself for up to three days in live mode, and three times over a few hours in a sandbox; "Resend" works for 15 days (Stripe's documentation). A resend from the dashboard was not tried.

**The shopper does not pay.** Core's cron cancels the order after the pending payment lifetime (480 minutes by default) and gives the stock back. The coupon's use was not given back; whether core does that for any canceled order was not checked. The module's `stripe:cron:cancel-abandoned-payments` did nothing to an order aged three hours.

**The shopper pays after the cancellation.** The payment intent stays open at Stripe, so the payment succeeds and the webhook reopens the order. **Its stock is not reserved again**, so the shop can oversell. With the intent canceled through the module's Stripe client, a late payment is refused and the order stays canceled.

**Paid in the same second as the cancellation.** Stripe refuses to cancel a paid intent. The webhook reopens the order, whose stock is not reserved again, and writes on it: "The order was unexpectedly in a canceled state when a payment was collected. Attempting to re-open the order."

**The answer to `placeOrder` is lost.** The client secret came only from that answer. `restoreQuote` did nothing and `getRequiresAction` answered an error, for a guest and for a customer with a token. So a shopper whose answer was lost, and whose card needs 3-D Secure, cannot finish that order.

## 5. Refunds and cancellation

| Case | Result |
|---|---|
| Full refund, the admin's code | **Pass.** One refund, one credit memo; a second is refused |
| Partial: 10, then 20 of 30 | **Pass** on both sides; 5 more is refused |
| Refund made at Stripe | **Pass.** The webhook makes the credit memo and closes the order |
| Two full refunds at the same moment | Stripe refunded **once**, Magento wrote **two** credit memos (one try). On a bank transfer order the second was refused (two tries) |
| Offline refund (`RefundOrder`) of a card order | Magento closes the order as refunded, **Stripe pays nothing back** |
| A customer cancels a paid card order (`confirmCancelOrder`) | **Fail:** "Internal server error". Nothing is refunded, the order stays |

The last one is Magento's: `QuantityValidator.php` line 107 in `Magento_Sales` wants a float and gets a string, reached through `RefundInvoice`. That refund call, run by itself, fails on an invoiced bank transfer order too. Magento's cancellation of such an order does not use it and **worked**: an invoiced bank transfer order was canceled and closed. So the failure is limited to paid orders that are refunded online. It is [magento/magento2 #40302](https://github.com/magento/magento2/issues/40302), with a proposed fix in #40303; a web search says the 2.4.10-alpha1 release notes list it as fixed (the pages were not read). GraphQL does not warn: a paid card order lists `CANCEL` in `available_actions`, with `payment_methods { type }` `stripe_payments`.

## 6. What the module does to a shop

- **It is not passive.** Payments registers 58 plugins, nearly all on core classes (quote, order, invoice, credit memo, e-mails, GraphQL's `placeOrder`), 62 observers, 5 cron jobs and 24 REST routes; Tax 12 plugins and 4 observers. Together they add 22 tables of their own and columns on the quote, order, invoice, credit memo and tax class tables.
- **Installed with nothing set, the shop works as before:** the storefront's checkout, placement, guest order and cart specs passed (24 of 24), and `stripe_payments` is not offered. Totals were not compared with a Magento that never had the modules.
- **The tax module** has no value set for "Enabled". With it disabled (`module:disable`), four carts, one of them taxed, gave the same totals; a card payment and a refund worked too.
- **Leaving Stripe:** with the payments module disabled Magento answers, its GraphQL has no trace of the module, and an old card order opens. `module:disable` failed at times because `generated/` was being written; its status has to be checked.
- **Licence:** Stripe's own terms, <https://stripe.com/legal/magento>. They could not be opened from the session. Search summaries of regional pages say the module may be installed, copied and used with Magento and Stripe; they do not settle changing it or passing it on. We do neither.

## 7. The webhook

- **Path:** `/stripe/webhooks`, no trailing slash. **Signature:** `Stripe-Signature`, HMAC-SHA256, checked by the module.
- Saving the keys registers the endpoint at Stripe by itself, 25 events, at Magento's **base URL**, the API host. The module's interactive command offers no other address.
- That address cannot work here: `edge` refuses a request without `X-Origin-Secret`, and Stripe cannot send it (read in the configuration, not tried).
- **Moving it works:** the endpoint's `url` changed through Stripe's API to the storefront's host keeps its signing secret. With `automatic_webhooks_configuration` at 0, events were accepted and the module's two hourly webhook jobs left the address alone. Whether `setup:upgrade` or saving the keys again moves it back was not tried.

## 8. The form

- **Stripe.js:** `https://js.stripe.com/v3/`, 319 kB over the network on our own page. Stripe's frames load more, hCaptcha among it; that was not measured.
- **Content Security Policy**, from Stripe's documentation: `script-src https://js.stripe.com`, `frame-src https://js.stripe.com https://hooks.stripe.com`, `connect-src https://api.stripe.com`. Stripe also names `https://*.js.stripe.com`, as an improvement in speed; our manifests refuse wildcards. No policy was applied in the check.
- **The country** in the form follows the browser's network address: on a runner elsewhere the form refused a US postcode. The adapter has to give the form the billing country.
- `handleNextAction` throws when the payment needs nothing more, so it is called only for an order that is `pending_payment`.

## 9. Not verified

- Stripe delivering a webhook itself, and any request through the storefront's domain and Vercel's rewrite.
- The form in a Next.js component, under our Content Security Policy, in Safari or Firefox, on a phone.
- An item that sells out, or Magento failing, after the card was charged inside `placeOrder`.
- The admin's screens (its code was run), and Magento's production mode.
- Saved cards (one try with `save_payment_method` stored none), wallets, Link.
- Live mode, other currencies than USD, amounts Stripe counts without decimals.
- The licence's text.

## 10. What is left, by task

**#64 (P6-3), the module and its webhook on staging**
1. `stripe/stripe-payments` in `magento/composer.json` and the lock (names only; the package stays at `repo.magento.com`).
2. `cli/setup` reads the two keys from `magento/.env`, refuses live keys outside production, saves them, moves the endpoint to `STOREFRONT_URL` and turns `automatic_webhooks_configuration` off. It does nothing without keys. It checks that a second run leaves one endpoint at the right address.
3. The adapter's `manifest.ts`: `order-first`, `stripe_payments`, the hosts of section 8, the callback prefix. A prefix ends in a slash and the module's path does not: register the endpoint as `/stripe/webhooks/`. Never `/stripe/`, which would open all of the module's controllers.
4. The rewrite, the proxy matcher and the bypass list; then a real event from Stripe through staging's domain.

**#69 (P6-7), the card half**
1. The companion module (spec 06 section 5.4): cancels the open payment with its order, and answers an order's payment state and client secret to its own shopper.
2. The form, the terms before it, the country from the billing address, declines on the same form.
3. The payment after placement: `handleNextAction`, the sealed cookie, resume after a reload, another card on the same order.
4. The confirmation of a payment that is still being confirmed.
5. No cancellation offered on a paid card order.

**#74 (P6-12), the edge cases:** spec 06 section 8, cases 1 to 5, 11 and 14 with cards, and a product that sells out during the payment.

**The owner, for staging**
1. The two test keys into the server's `magento/.env`: one command on the Mac, which #64 writes. The server's Composer keys must be those of the account that has the module.
2. The callback prefix in Vercel's firewall bypass rule.
