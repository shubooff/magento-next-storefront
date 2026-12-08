# Georgia integration pack (backlog)

**Backlog, not scheduled (D-036).** This pack connects the storefront to a shop in Georgia: Flitt (TBC Bank) for payment, Quickshipper for courier delivery, and the address form of `Shubo_GeorgianCheckout`. It is written as adapters that plug into the payment adapter interface and the shipping adapter interface of spec 06 (sections 4 and 5), plus a Georgian address profile for the form of spec 06, section 3. Nothing in the core storefront depends on it. When it is scheduled, its tasks are the `GE-*` tasks of the roadmap backlog.

Owner prerequisites before any task of this pack starts:

- A Flitt test merchant (Flitt publishes one; see the module README), and later the shop's own merchant account.
- Quickshipper sandbox access.
- Activation of the storefront domain by Flitt for Google Pay and Apple Pay.
- A staging storefront domain reachable from the internet (spec 09, section 5): Flitt's callback and Quickshipper's webhook cannot reach a laptop.

Decisions: D-036 (this pack is backlog), D-012 (reuse the `Shubo_*` modules unchanged; superseded by D-036 as the core checkout, kept as the design of this pack), D-025. Sources: the modules' own documentation in `<reference store>/app/code/Shubo/{Flitt,Qshpr,GeorgianCheckout}/` (README and `.claude/skills/*/reference/`, especially `flows.md` and `architecture.md`), read on 2026-11-19. `<reference store>` is a read-only reference: read its source and docs, never modify it, never run it. Research: `research/06-cart-checkout-auth.md`, `research/10-integration-gaps.md` (G7, G8, G16), `research/14-magento-headless-modules.md`.

Shop context: Georgia only, GEL, no postcode, no region list.

**None of these modules has run without the Luma checkout.** The pack starts with two checks (section 6) before any of its UI is built. Every statement below about what a module does (method codes, the city list, cash on delivery hiding itself, rates arriving through core GraphQL) comes from the modules' documentation and from reading core code; it is unverified in a headless setup until those checks pass.

## 1. What carries over, and what the pack adds

Unchanged, because it does not depend on the theme: Flitt's signed status verification, hold-then-capture, the payment ledger, the server callback, the 15-minute reconciler, refunds and voids from the admin; Quickshipper's rate quoting, geocoding, courier booking, status webhook and polling, cancel and re-book.

Not carried over: everything the modules do through RequireJS components, Knockout templates and PHP-session controllers. None of the three modules ships a GraphQL schema. Each gets a small companion module that calls the existing services; the base modules are shared repositories and stay untouched:

| Companion module | Adds |
|---|---|
| `Shubo_FlittGraphQl` | Checkout token mutation, payment state query, configuration query, saved-card payment input; registers the module's foreign-token plugin for the GraphQL area |
| `Shubo_QshprGraphQl` | Courier logo field on `AvailableShippingMethod`, tracking link and delivery status on shipments, `shipmentTrackingByHash(hash)` |
| `Shubo_GeorgianCheckoutGraphQl` | Cached query for the city list over the module's `PlaceOptions` |

Each query and mutation gets a Magento integration test, and checkout data for these modules is added to `Shubo_E2eFixtures`.

Magento store configuration the pack expects: Georgia is the only allowed country, Georgia is in "postcode optional for", the base and display currency is GEL.

## 2. Georgian address profile (replaces `Shubo_GeorgianCheckout`'s Luma form)

The profile replaces the country-driven field rules of spec 06, section 3 for country `GE`. The form, the Server Action and the strict Zod schema stay those of spec 06.

- **City** from the official list (55 cities and 36 towns, grouped by region, Tbilisi first and preselected), with a typed-in village as fallback. The list is served by a cached query from `Shubo_GeorgianCheckoutGraphQl` over the module's `PlaceOptions`, so there is one source. It lives in `lib/settings/server.ts`, tagged with `tagConfig`.
- **No country and no postcode fields.** Every address is sent with country `GE`.
- **Phone:** `+995` shown before the field; a 9-digit Georgian number is required, with or without the prefix. In Luma this check runs only in the browser, so here the **Server Action validates it**.
- **Street:** labelled "Address" with a "street and house number" hint. Street line 2 is the optional note for the courier, which Quickshipper passes on.
- Names shown and saved in Georgian.
- The account address book uses the same profile.

## 3. Shipping adapter: Quickshipper

- **Rates need no new code.** `setShippingAddressesOnCart` runs the carrier, and its response selects `available_shipping_methods`. Carrier code `shuboqshpr`; one method per courier and speed, method code `<providerId>_<priceKey>` (for example `2_asap`), title "Courier – speed".
- **`estimateShippingMethods` cannot be used.** Its address input has only country, region and postcode; Quickshipper prices the exact building, so the cart needs street and city first. The adapter therefore declares street and city as the fields it needs before rates are asked.
- **Behaviour:** the storefront sets the shipping address when street and city are complete (on blur or an explicit "Continue"), then shows the couriers. The first lookup for an address geocodes inside Magento and can be slow: the adapter declares a 25 s timeout for this call, and the delivery step shows its pending state. Rates are cached by the module for 10 minutes per identical query.
- **Address not found to the building:** the module then offers no Quickshipper courier. The checkout says so plainly ("We could not find this address. Check the street and house number.") and keeps the form editable. Whether a fallback shipping method (for example a flat-rate "we will call you") should exist is an owner decision of this pack.
- **Courier logos:** the module sets the logo URL as an extension attribute on the shipping method. `Shubo_QshprGraphQl` exposes it as a field on `AvailableShippingMethod`; the GraphQL resolver already runs the same converter, so this is expected to be a schema declaration plus a small resolver. The adapter's method label component shows it.
- **Cash on delivery** is hidden automatically when a Quickshipper courier is chosen (the module's observer is global). The storefront already re-reads `available_payment_methods` after the shipping method changes (spec 06, section 4).
- **Tracking:** core GraphQL returns only title, carrier and number per shipment. `Shubo_QshprGraphQl` adds the tracking link and current delivery status from the module's delivery table, and `shipmentTrackingByHash(hash)` for the tracking link in the shipment e-mail.
- Booking, automatic dispatch, cancel, re-book and the admin balance are admin and cron features and need nothing from the storefront.
- Webhook prefix declared by the adapter: `/qshpr/webhook` (section 5).

## 4. Payment adapter: Flitt

A **pay-first** adapter (spec 06, section 5): the customer pays in Flitt's embedded card form, and only then is the order placed. An order exists only once money is held.

| Step | Luma today | Headless |
|---|---|---|
| Token for the cart (the adapter's session step) | `POST flitt/checkout/token` reads the cart from the PHP session | Mutation `shuboFlittCheckoutToken(cart_id)` calling the module's `TokenManager`, authorised like core cart mutations. Returns the token and the amount it was minted for, or the payment state when a session of this cart is already paid (the controller's 409 case). |
| Card form (the adapter's client component) | Knockout renderer mounts Flitt's widget | A client component mounts the same widget. Widget options live in storefront code. |
| Pay | Widget, with a 3-D Secure overlay when needed | Same |
| Place the order (the adapter's Magento payment input) | Core `placeOrder`; gateway commands verify Flitt's signed status and capture | `setPaymentMethodOnCart(code: shubo_flitt)` + core `placeOrder`. The gateway commands are registered globally, so this is expected to work as is. |
| Resume after reload or failed placement (the adapter's payment state) | `flitt/checkout/state` | Query `shuboFlittPaymentState(cart_id)` calling `PaymentStateResolver`: `none`, `unpaid`, `paid`, `blocked`, `unknown`, plus the method the session was paid through |
| Browser closed after paying | Reconciler places the order or releases the hold | Unchanged |

### 4.1 Token rules

These fill in the session rules of spec 06, section 5.1.

1. **Never mint a new token while the Flitt state is `paid`.** Show "Payment confirmed" and go to order placement.
2. The token must match the cart's final totals. Request it when the payment step opens and whenever totals change in this tab (shipping method, coupon). Changes made elsewhere (another tab) are caught twice: the client re-requests the token when the tab regains focus and just before enabling the pay button, and the placement action compares the cart's grand total with the amount the token was minted for before calling `placeOrder`.
3. A declined payment keeps the same form retryable. A reload after a decline gets a new session.

In the placement state machine (spec 06, section 5.2), the `unknown` → `failed` transition uses `shuboFlittPaymentState`: when the session is no longer `paid` (the hold was released) and `orderByCartId` answers `NOT_PLACED`. The reconciler places the order or releases the hold within its 15-minute cycle.

### 4.2 Further requirements

- **Configuration query** from `Shubo_FlittGraphQl`: enabled, checkout type, title and subtitle, enabled wallets, test-mode banner, saved cards enabled. Replaces the Luma config provider. Cached in `lib/settings/server.ts`, tagged with `tagConfig`.
- **Terms:** Flitt's merchant terms require the shop's own terms before purchase. Because payment happens before the order, acceptance is required before the card form or wallet button is enabled, and is re-checked in the token action.
- **Google Pay and Apple Pay** are separate payment method codes (`shubo_flitt_googlepay`, `shubo_flitt_applepay`) sharing the card's Flitt session; each shows only its wallet button and that button is the payment trigger. Both need HTTPS and activation of the storefront domain by Flitt. Apple's domain-association file is served by the storefront at `/.well-known/apple-developer-merchantid-domain-association`.
- **Saved cards:** list and delete through core GraphQL (`customerPaymentTokens`, `deletePaymentToken`). Paying with one needs a payment input carrying the token's `public_hash`; saving one needs a consent flag (unticked by default). The module's plugin that hides another merchant's tokens is registered for the frontend area only and must also be registered for the GraphQL area.
- **Required branding:** the storefront shows the "Processed by Flitt" note with Flitt's logo while a Flitt method is selected, and Visa and Mastercard logos on the card method.
- **Content Security Policy hosts** declared by the adapter, from the module's own list: `pay.flitt.com`, `pay.google.com`, `www.gstatic.com`, `applepay.cdn-apple.com`. Card fields live in Flitt's own frame, so card data never touches storefront scripts.
- **Local development:** Flitt's embedded form refuses `localhost` and IP addresses. The storefront runs on a real hostname locally (`shop.test` in `/etc/hosts`).
- **Redirect mode** (order first, then Flitt's hosted page) is the fallback, not the plan. It would need a mutation returning the hosted-page URL and a storefront return handler that accepts Flitt's cross-site POST without cookies and passes the signed fields to Magento for verification.

## 5. Callback and webhook prefixes

Flitt's server callback URL, Flitt's return URL and Quickshipper's webhook URL are all built from the store's link base URL, which is the storefront domain. The adapters declare these prefixes (spec 06, section 6):

- Flitt: `/flitt/callback`. Flitt's exact callback path is recorded in the pass-through check of this pack.
- Quickshipper: `/qshpr/webhook`. Quickshipper registers `<link URL>qshpr/webhook/status?key=…`.

Notes specific to these callers:

- Quickshipper cannot delete a webhook, only re-point it: press "Connect status updates" in Magento admin again whenever the storefront domain changes.
- Flitt's signature check and Quickshipper's webhook key remain the real authentication of those calls.

## 6. Checks before building the pack

1. **Flitt without Luma.** With a throwaway resolver: mint a token for a cart by ID, mount the widget in a client component on a real hostname, pay with a test card, place the order through GraphQL. Run it on staging, so the next check can reuse the same throwaway code for a real callback. Each step gets a written pass or fail.
2. **Quickshipper through GraphQL.** Rates after setting street and city, the courier logo attribute (throwaway schema extension), cash on delivery disappearing. Each gets a written pass or fail.
3. **Callback pass-through.** A real Flitt callback on staging passes spec 09 check 3 and spec 02 check 7; record Flitt's exact callback path.

## 7. Edge cases specific to the pack

In addition to spec 06, section 8:

1. Item goes out of stock between a Flitt payment and placement → state `failed`, the Flitt state reports `paid`, the shopper sees "Your payment is safe; it will be released if the order cannot be completed", and the module's reconciler reverses the hold.
2. Address that cannot be geocoded → the message from section 3, no dead end.
3. Switching between card and a wallet mints no new Flitt session.
4. Paid through Google Pay, then the card option is opened → it shows "You have already paid with Google Pay", no form.
5. Browser closed after paying → Flitt's reconciler places the order within 15 minutes; the customer gets the confirmation e-mail; the storefront later shows the order.
6. A Quickshipper courier is chosen → cash on delivery is no longer offered.
7. An invalid Georgian phone number, and an address whose country is not `GE`, are rejected by the Server Action with client validation bypassed.

## 8. Acceptance checks for the pack

With Flitt's test merchant and Quickshipper's sandbox, on a real hostname:

1. A guest places an order with a courier and a test card, including a 3-D Secure challenge; the order is invoiced in Magento and a Quickshipper delivery row is recorded.
2. Each edge case in section 7 has a passing browser test or a written manual test result.
3. The order page shows the Quickshipper tracking link and delivery status once the shipment exists.
4. Flitt's server callback and Quickshipper's `/qshpr/webhook/status` reach Magento through the staging storefront domain and are accepted.
