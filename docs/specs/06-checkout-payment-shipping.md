# 06 — Checkout: address form, shipping, payment

Decisions: D-036 (market-neutral checkout: Magento's built-in methods behind payment and shipping adapters, plus one global payment service provider), D-012 (the checkout is built last; its choice of Flitt and Quickshipper is superseded by D-036), D-025, D-037 (analytics in a unscheduled pack), D-042 (Vercel Hobby: no Skew Protection; live payments are a unscheduled pack), D-206 (the order confirmation and guest orders), D-221 (Stripe's module: order first, and what we add to it). Research: `research/06-cart-checkout-auth.md`, `research/10-integration-gaps.md` (G7, G8, G16), `research/14-magento-headless-modules.md`, `research/22-stripe-magento-module.md` (the check of Stripe's module).

Shop context: any country, currency and language that Magento's store configuration sets. Nothing in this spec is specific to one shop: a shop's countries, payment methods and carriers come from Magento and from the adapters registered in the build. English only at launch (D-036).

**The global payment service provider (PSP) is Stripe,** through its official Magento module, which is **order first** (D-221; P6-14 checked it on Magento 2.4.9 in test mode, `research/22-stripe-magento-module.md`). Flitt belongs to the Georgia pack. The demo shop's built-in methods are bank transfer and cash on delivery, and its shipping methods flat rate and free shipping above an order total. What the check did not cover is listed in section 9 of that document; the card half itself is not built yet (#64, #69).

Shop-specific integrations plug into the adapter interfaces of sections 4 and 5. The first such pack, for Georgia (Flitt, Quickshipper, a Georgian address profile), is backlog: `backlog/georgia-integration-pack.md`.

## 1. What Magento provides, and what the storefront adds

Magento's standard GraphQL checkout provides, with no custom module: guest and customer carts, the address, shipping-method and payment-method mutations, `available_shipping_methods` and `available_payment_methods` on the cart, `placeOrder`, checkout agreements, the directory data (countries and regions), the offline payment methods (`checkmo`, `banktransfer`, `cashondelivery`, `purchaseorder`, and `free` for a zero total), the built-in carriers (`flatrate`, `tablerate`, `freeshipping`), shipment tracks on orders, and the stored-card list of the vault (`customerPaymentTokens`, `deletePaymentToken`).

The storefront adds:

- one checkout page and its Server Actions (section 2);
- an address form driven by Magento's directory data (section 3);
- a **shipping adapter interface**, with a built-in adapter for Magento's own carriers (section 4);
- a **payment adapter interface**, with an offline adapter and the global PSP adapter (section 5);
- one order-placement state machine with a lock, shared by every payment adapter (section 5.2);
- `orderByCartId` from `Shubo_HeadlessGraphQl` (spec 08, section 5), so an order whose placement timed out can be found.

A PSP module that lacks something the storefront needs through GraphQL gets a small companion module that calls the module's existing services; the PSP module itself stays untouched. Stripe's needs one (section 5.4).

## 2. Checkout flow

Route `/checkout`: one page, three steps that open in order. All state lives on the Magento quote, none in React beyond form drafts, so a reload or a deploy mid-checkout loses nothing. On Hobby nothing pins an open checkout to its deployment (D-042): when a step's Server Action fails because a new deployment does not know it, the page reloads and continues from the quote; only an unsubmitted form draft is lost. A placement action that failed this way never ran, so the state machine (section 5.2) is unchanged and the shopper presses Place order again; with an order-first adapter no order exists yet and no card was charged (section 8, case 10). Like every route it has a static shell; the steps render inside a Suspense hole (spec 02, section 2). The page has the reduced header (the shop's name and "Back to cart") and no footer. The proxy sends a visitor without a cart cookie to `/cart`; a cart that turns out empty or dead sends the visitor to `/cart` from the hole, where the Cart boards' empty cart shows and the cart provider repairs the cookie (spec 05 section 4.3). Until an empty state for the checkout is drawn, the checkout draws none of its own.

| Step | Magento calls |
|---|---|
| 1. Contact and address | `setGuestEmailOnCart` (guests), `setShippingAddressesOnCart` (its response selects `available_shipping_methods`), `setBillingAddressOnCart` (same as shipping by default) |
| 2. Delivery | `setShippingMethodsOnCart` |
| 3. Payment | read `available_payment_methods`; the payment adapter's session step, if it has one; `setPaymentMethodOnCart`; `placeOrder` |

- Guest checkout is the default; signing in is offered, never required: the offer opens the sign-in card in step 1, in place of the guest's form, and a sign-in merges the guest cart and loads the checkout again.
- A cart with only virtual or downloadable items has no shipping address and no delivery step: the flow goes from contact and billing address straight to payment.
- Totals always come from Magento (`cart { prices }`), in the cart's currency. The storefront computes no totals.
- **Terms:** `checkoutAgreements` are listed before the pay or place-order button with a required checkbox (section 5.3).
- **Analytics context** (backlog Analytics pack, D-037)**:** at checkout start the storefront calls the tracking module's mutation so Magento stores the visitor's analytics identifiers on the quote (spec 08, section 6). Without it, an order completed on the Magento side after the browser closed (by a PSP webhook or reconciler) reports no purchase. The call is added in backlog task P6-10.
- Cached reference data the checkout needs (countries and regions, checkout agreements, payment adapter configuration from Magento) lives in a `server.ts`, tagged with `tagConfig`: the address form's in `lib/store/server.ts` (section 3), the rest in `lib/settings/server.ts`. `lib/checkout/` itself never caches (rule 3 of spec 00).

## 3. Address form

- **Fields follow Magento's directory data and address configuration** for the store: the allowed countries, each country's regions, whether a region is required, whether the postcode is optional, the number of street lines, and which optional fields (company, VAT number) are shown. The country select lists only the allowed countries and preselects the store's default country; a country with only one allowed value shows no select.
- **Where the settings come from** (checked in P6-5 against local and staging Magento 2.4.9). Core GraphQL gives `countries` (each country's `available_regions`), `storeConfig.countries_with_required_region` (`general/region/state_required`), `storeConfig.optional_zip_countries` (`general/country/optional_zip_countries`), and `customAttributeMetadataV2` for the address attributes `street` (`multiline_count`, `customer/address/street_lines`) and `telephone` (`is_required`, `customer/address/telephone_show`). Core GraphQL doesn't expose whether the company and the VAT number are shown or required: `attributesForm` lists both whatever the setting. `Shubo_HeadlessGraphQl` adds `storeConfig.storefront_address_fields { company vat_id }` (`HIDDEN`, `OPTIONAL`, `REQUIRED`), read from `customer/address/company_show` and `customer/create_account/vat_frontend_visibility` (the VAT number is never required); it is read-only and changes nothing Magento does. It reads the configuration value: a value set without the configuration's backend model (in `env.php`, for example) can differ from the attribute's own `is_visible` and `is_required`, which Magento's backend model keeps in step with the setting. The data is read in one cached document, `getAddressForm(store)` in `lib/store/server.ts` (tagged `tagConfig`).
- **Company and VAT number:** shown and required wherever Magento requires them; an optional one shows in the address book and not in the checkout, as the Checkout boards draw it (the owner, 2026-12-19, #67).
- **Region:** a select when Magento has regions for the country (sent as `region_id`), a free-text field otherwise. Required only where Magento's configuration requires it. Where it is optional the form does not ask for it, and keeps one an address already has: the account's address form board's note, "Germany has no region field" (`Account-addressform-mobile`).
- **Postcode:** required unless the country is in Magento's "postcode optional for" list, whose field then reads "Postcode (optional)".
- **Phone:** required or optional as Magento's address configuration says. The core form checks only length and allowed characters; country-specific formats belong to an address profile in a market pack.
- **Street lines:** as many as Magento takes, in every form (and any more an address already has); line 2 reads "Apartment, suite, etc. (optional)", as the Checkout boards draw it.
- **Layout:** the locality reads city, state, ZIP code for the United States (the Checkout boards) and postcode, city, region for every other country (the account's board): `lib/address/layout.ts`. A market pack's address profile may replace a country's.
- **Validation runs in the Server Action** with a strict Zod schema (rule 13 of spec 00; `lib/address/input.ts`). The schema's shape is fixed; the country-dependent rules (region required and of the country, postcode required, phone required, the country allowed) are checked against the cached directory data after the parse (`lib/address/rules.ts`), by `setCheckoutAddress` and the address book's `createAddress` and `updateAddress`. The form runs the same rules in the browser, a convenience only.
- **Address profiles:** a market pack may supply a profile for one country that replaces that country's field rules (labels, hints, a city list, a phone format). The form, the action and the schema stay the same.
- The same form component is used for the account address book.

## 4. Shipping

- **Rates come from Magento.** `setShippingAddressesOnCart` runs the carriers, and its response selects `available_shipping_methods`. The storefront sets the shipping address when the shopper presses "Continue" with a valid address, then shows the methods. It never computes a rate.
- **The delivery step** (P6-5's Continue opens it; P6-6, D-204): only the methods Magento marks `available`, each with Magento's amount; when the address is set and the quote has no method Magento still offers, Magento's first (its carriers' sort order) is set on the quote, as the Checkout boards draw the step with its first method chosen. A choice is set on the quote at once (`setCheckoutShippingMethod`, which reads the quote and refuses a method Magento does not offer for it), so the summary's shipping and total are always Magento's; with the arrow keys, once the keys rest; "Continue to payment" closes the step, and asks for a choice inline when none is made. While the page reads the methods after step 1, the step shows "Finding delivery options for this address…"; with no method, "No delivery to this address." with step 1's Change above it (section 8, case 6). A cart with only virtual or downloadable items has no delivery step: step 1 is "Contact and billing address" and payment is step 2 (the owner, #67).
- **Built-in carriers first.** The built-in adapter covers `flatrate`, `tablerate` and `freeshipping`: title, carrier title and price from Magento, no extra UI.
- **Payment methods can depend on shipping** (for example cash on delivery limited to some methods). The storefront re-reads `available_payment_methods` after the shipping method changes.
- **Tracking** uses Magento's shipment tracks: core GraphQL returns title, carrier and number per track on `customer { orders { shipments } }` and on the guest order. The order page shows them. The tracking link in Magento's shipment e-mail opens `/shipping/tracking/popup` (spec 05, section 3); core GraphQL has no query for that hash, so `Shubo_HeadlessGraphQl` adds `shipmentTrackingByHash(hash)` returning the same track fields.

### 4.1 Shipping adapter interface

A shipping adapter adds carrier-specific behaviour on top of what Magento returns. Each lives in `lib/checkout/shipping/<adapter id>/` (the interface in `lib/checkout/shipping/types.ts`) and is registered in `lib/checkout/shipping/registry.ts`:

| Part | What it is |
|---|---|
| `manifest.ts` | Plain data with no imports, exported as `manifest`: `id`, the Magento carrier codes it handles (`carrierCodes`), the image hosts it adds to the Content Security Policy (`imageHosts`, for example carrier logos), and the webhook paths it declares (`webhookPaths`, section 6). |
| Extra method fields | An optional GraphQL fragment on `AvailableShippingMethod` for fields its companion module adds (for example a logo URL). |
| Method label | An optional server component that renders one method (logo, delivery estimate). Default: Magento's carrier and method titles. |
| Rate timeout | An optional timeout for `setShippingAddressesOnCart` when the carrier prices slowly (for example by geocoding the address). The delivery step shows a pending state while it runs; the checkout routes allow 60 s (spec 09, section 6). |
| Tracking link | An optional function from a track (carrier code and number) to a tracking URL and a delivery status. Without it the order page shows the number only. |

The optional parts are fields of the adapter's object in its `adapter.ts` (`methodFields`, `MethodLabel`, `rateTimeoutMs`, `trackingLink`). A carrier code Magento returns with no registered adapter falls back to the built-in adapter's plain rendering (`shippingAdapterFor`). The built-in adapter (`builtin`) has none of the optional parts and declares no host and no prefix.

## 5. Payment

Every payment method the shopper sees is a method Magento returns in `available_payment_methods`, rendered by the adapter registered for its code. A method Magento returns with no registered adapter is not shown, and an error is logged. Adapters are registered in code in `lib/checkout/payment/`; Magento's configuration decides which of their methods are active for a store.

Payment adapters are of three kinds, by when money moves:

- **No payment step** (offline methods): `setPaymentMethodOnCart` with the code, then `placeOrder`.
- **Pay first:** the shopper pays (an authorisation is held) in the PSP's form, then the order is placed. An order exists only once money is held.
- **Order first:** the order is placed, then the shopper completes the payment (for example a 3-D Secure challenge), and the PSP module updates the order. The order exists before it is paid.

Stripe's module is order first (section 5.4). The pay-first rules below stay for an adapter of that kind; none is registered.

### 5.1 Payment adapter interface and session rules

Each adapter lives in `lib/checkout/payment/<adapter id>/` (the interface in `lib/checkout/payment/types.ts`) and is registered in `lib/checkout/payment/registry.ts`; `paymentAdapterFor(code)` answers null for a code no adapter handles:

| Part | Runs | What it is |
|---|---|---|
| `manifest.ts` | build and server | Plain data with no imports, exported as `manifest`: `id`; the Magento payment method codes it handles (`methodCodes`); its `kind` (`none`, `pay-first`, `order-first`); the hosts it adds to the Content Security Policy on `/checkout`, per directive (`cspHosts`: `script-src`, `frame-src`, `connect-src`, `img-src`); the callback paths it declares (`callbackPaths`, section 6). |
| Session step | server, `operations.ts` | Create or refresh the PSP session or token for a cart. Returns the data the client form needs (never a secret) and the amount and currency it was made for; or the payment state when a session of this cart is already paid. The storefront holds no PSP secret key: sessions are created by Magento, through the PSP module's GraphQL or a companion module. |
| Payment state | server, `operations.ts`, optional | Ask Magento for the PSP's state of the cart's payment: `none`, `unpaid`, `paid`, `blocked`, `unknown`. Used to resume after a reload and by the state machine (section 5.2). |
| Result schema and mapping | server, `adapter.ts` | A strict Zod schema for what the client form reports (rule 13 of spec 00), exported by name so the checkout's placement action (`lib/checkout/action.ts`, P6-7) builds its own schema from the adapters' and `check:rules` can follow it, and a function that maps the parsed result to Magento's `PaymentMethodInput` for `setPaymentMethodOnCart`. Not in an `action.ts`: every export of a `'use server'` file is a Server Action. The registry parses a result with the adapter's schema again before mapping it. |
| Payment form | client, `'use client'` | A component that mounts the PSP's form in the PSP's own frame. Props: the form's data (publishable key, language, amount, the billing address's country and postcode) and `onReady`, which gives the page a handle with two actions once the form can be used: `tokenise()` for the result "Place order" sends, and `pay(clientSecret, returnUrl)` for an order-first adapter, which pays an order that is already placed. An outcome is `reported`, `failed` or `incomplete`, never proof of a payment. It never imports Magento code (rule 12 of spec 00). Card data never touches storefront scripts. |
| Test fixtures | tests | The names of the test-mode credentials in `.env.example` or Magento's test configuration, and the test cards: a success, a 3-D Secure challenge, a decline. Used by the browser tests of sections 8 and 9. |

The first adapters:

1. **Offline** (`offline`: `checkmo`, `banktransfer`, `cashondelivery`, `purchaseorder`, `free`): no session step, no payment state, no callback, no hosts; the only client form is `purchaseorder`'s PO number input, sent as `purchase_order_number` in the payment input (the result schema takes it, at most 32 characters after trimming; the input itself is drawn by the payment step, P6-7, after the Checkout boards). Instructions, as P6-15 read them in the committed `schema.graphql`: core GraphQL exposes the check / money order's "make payable to" and "send check to" on `storeConfig` (`check_money_order_make_check_payable_to`, `check_money_order_send_check_to`), and no bank transfer or cash on delivery instructions anywhere (`AvailablePaymentMethod` has only `code`, `title` and `is_deferred`). So the payment step (P6-7) shows the check / money order's two fields from `storeConfig`; bank transfer and cash on delivery instructions would need a field of our own in `Shubo_HeadlessGraphQl`, and are not shown until one is asked for. The step (P6-7, `components/checkout/payment-step.tsx`) draws each method as the Checkout boards do: Magento's title, the boards' line under bank transfer ("Pay after ordering; we ship once the payment arrives") and cash on delivery ("Pay the courier") from the message catalogue, and the check / money order's two fields in its card under its title; it opens on the quote's method, else Magento's first. The demo's offline methods and its agreement are `Shubo_DemoContent`'s (D-205).
2. **Stripe** (`stripe`: `stripe_payments`): order first, section 5.4.

Session rules, for adapters that have a session step:

1. **Never create a new session while the payment state is `paid`.** Show "Payment confirmed" and go to order placement.
2. The session must match the cart's final totals. Request it when the payment step opens and whenever totals change in this tab (shipping method, coupon). Changes made elsewhere (another tab) are caught twice: the client re-requests the session when the tab regains focus and just before enabling the pay button, and the placement action compares the cart's grand total with the amount the session was made for before calling `placeOrder`.
3. A declined payment keeps the same form retryable. A reload after a decline gets a new session.
4. Switching between methods of the same adapter (card, wallet, saved card) reuses the session when the PSP allows it.

### 5.2 Order placement: one state machine

The placement Server Action is the only code that calls `placeOrder`, for every payment adapter. It records a state per cart in Redis (24 h): `placing`, `placed`, `failed`, `unknown`.

| From | Event | To | What the shopper sees |
|---|---|---|---|
| (none) or `failed` | Shopper presses "Place order" (or a pay-first form reports success); the action takes the Redis lock for this cart (expires after 90 s) | `placing` | Progress indicator |
| `placing` | Magento returns the order | `placed` | Redirect to the confirmation page; for an order-first adapter, its after-placement step first |
| `placing` | Magento returns a definite error (for example an item went out of stock) | `failed` | The error; if the payment state is `paid`, "Your payment is safe; it will be released if the order cannot be completed", and "Place order" is available again |
| `placing` | Timeout (40 s, inside a function allowed 60 s) or transport error | `unknown` | "We are confirming your order" |
| `unknown` | `orderByCartId` answers `PLACED` (polled every few seconds while the page is open, and on every later visit) | `placed` | Redirect to the confirmation page |
| `unknown` | The adapter's payment state reports the session is no longer `paid` (the hold was released) and `orderByCartId` answers `NOT_PLACED` | `failed` | "The order was not completed and your payment was released" |
| `placed` | any | `placed` | Confirmation page |

Rules:

- **`placeOrder` is never retried automatically and is never sent while the outcome of an earlier call is unknown** (rule 16 of spec 00). A new call happens only from `(none)` or `failed`, only on the shopper's action, and only under the lock.
- A second caller that finds the lock held (double click, second tab) does not call Magento; it reads the state and waits for it to settle.
- **A tab whose cart another tab has ordered** shows the same confirmation (the owner, #71 point 6; D-207). The order clears `sf_cart`, so the page keeps the cart it was drawn from as a sealed value (`lib/checkout/tab.ts`, 24 h) and hands it to the two placement actions. When it is no longer the cookie's cart, they send nothing to place and only settle that cart's placement: placed, the page goes to its confirmation; in progress or unknown, it waits; otherwise it reads the visitor's cart again. A customer's cart counts only with that customer's session. `sf_cart` is left alone, and a guest's `sf_guest_order` is written only by the call that finds the order of a lost answer.
- **The cart's cookie is kept while it leads to an order.** Magento closes the cart of an order whose answer was lost, and `sf_cart` is then the browser's only way to it. So the badge's repair (spec 05 section 4.3) does not clear the cookie of a cart whose placement is in progress, unknown or placed: the checkout leads to the order, and clears it. An add to such a cart first keeps the order in `sf_payment` and `sf_guest_order`, then starts a new cart; while the outcome is open it is refused as unavailable (`lib/checkout/keep-order.ts`). A guest who signs in while it is open keeps the guest's cookie until it is known (#74). The placement's record keeps whether the attempt paid with a card, so an order found later is not shown as plainly placed.
- While the state is `unknown`, nothing in the storefront calls `placeOrder`. Either the storefront finds the order, or the Magento side settles it: for a pay-first PSP, its module places the order or releases the hold (through its webhook or a reconciler). Stripe's module does neither: it is order first, and a lost answer is settled by `orderByCartId` (section 5.4).
- The `unknown` → `failed` row needs the adapter's payment state. For an adapter without one (offline methods, or a PSP without such a query), `unknown` resolves only through `orderByCartId`: it becomes `failed` after 30 minutes of `NOT_PLACED` answers while the cart is still active.
- **If Redis is unreachable, order placement is refused** with a "try again in a moment" message, and an alert is raised. Without the lock and the state record the single-placement guarantee cannot be kept.
- Placement, and only placement, ends in a redirect (post/redirect/get): to `/checkout/confirmation/[number]` on success.
- **As built** (P6-7, D-205): `lib/checkout/placement.ts` holds the state machine, `lib/checkout/placement-store.ts` its Redis store; the action `placeCheckoutOrder` is the one caller of `placeOrder`, and `checkoutPlacementStatus` (its only input the page's sealed cart, D-207) is what the page asks every 3 s while an attempt is in progress or unknown, and on a later visit: it settles `unknown` through `orderByCartId` and never sends `placeOrder`. A refusal from `placeOrder` is recorded `failed` only once `orderByCartId` finds no order for the cart (Magento can answer an error after it saved the order). A guest cart whose placement is placing, unknown or placed is not merged at sign-in. A placed order leaves the page with a full load to the confirmation. The checkout page reads the cart's placement before its quote, so a reload during placement, or after a lost answer, shows the placement's note and waits for the order instead of the steps.
- **Order first, payment fails after placement:** Magento has deactivated the cart. With Stripe the shopper pays again on the existing order (section 5.4). The storefront never places a second order for the same cart to work around it.

### 5.3 Further requirements

- **Agreements before paying:** for a pay-first adapter, acceptance is required before the payment form or wallet button is enabled, and is re-checked in the session action; for the others, before the order is sent: "Place order" stays enabled, as the Checkout boards draw it, and pressing it with an agreement unticked shows "Accept the terms to place the order." under the box and sends nothing (the owner, 2026-12-20, #69 point 1); the placement action refuses it too. Each agreement's checkbox shows Magento's checkbox text, with the agreement's name in it a link to the shop's page of that name, in the same tab: the CMS page whose URL key is the name in lower case with its words joined by hyphens ("Terms and conditions" → `/terms-and-conditions`; the owner, #69 point 2). Core GraphQL does not enforce agreements: an order went through with an active one that nobody had accepted (P6-14). So the placement action's check is the only one.
- **Bot check:** the placement action runs the bot check before anything else (spec 05, section 3).
- **Content Security Policy:** the site-wide static policy (spec 10, section 4) additionally allows, on `/checkout`, the union of the hosts declared by the registered payment and shipping adapters. It is built from the manifests at build time (`checkoutCspHosts(directive)` in `lib/checkout/adapters.ts`, which imports only the manifests, through `lib/checkout/manifests.ts`, so a build-time reader loads no adapter code: the payment adapters' hosts for the directive, and the shipping adapters' `imageHosts` for `img-src`; `callbackPaths()` beside it is the union of section 6). Each host is an `https://host` origin in lower case (a port allowed; a TLD of letters or in punycode), with no wildcard, scheme alone, path, keyword or separator; `check:rules` (rule 28) refuses any other in a manifest. There is no nonce (D-025). A document keeps the policy it was loaded with, so every way into `/checkout` is a full page load, and so are its links out (the shop's name, "Back to cart", the terms, the contact page; `Link`'s `fullLoad`), so that Stripe's script and hosts end with it: `Link` renders a plain anchor for that path (`isFullLoad` in `components/ui/link.tsx`; D-212, D-223), and unit tests hold both.
  Stripe's hosts, from its documentation: `script-src https://js.stripe.com`; `frame-src https://js.stripe.com https://hooks.stripe.com`; `connect-src https://api.stripe.com`. It also names `https://*.js.stripe.com`, for speed; a manifest holds no wildcard, so it is left out.
- **Wallets and saved cards** come through the PSP, as methods of the PSP adapter, if its module supports them through GraphQL (P6-8, #70; not checked by P6-14). Saved cards are listed and deleted through core GraphQL (`customerPaymentTokens`, `deletePaymentToken`) when the PSP module stores them in Magento's vault; saving one needs a consent checkbox, unticked by default. A wallet may need the storefront domain registered with the PSP or the wallet provider, and a domain-association file served by the storefront under `/.well-known/`; what exactly is P6-8's.
- **Branding:** whatever the PSP's terms require while its method is selected (a "processed by" note, card scheme logos) is part of the adapter's payment form.
- **Local development:** the storefront runs on a real hostname locally (`shop.test` in `/etc/hosts`), because some PSP forms and wallets refuse `localhost` and IP addresses. PSP test mode is used everywhere, including the demo's production deployment on Vercel Hobby; live mode only for a paying shop (backlog task P7-12, D-042).
- **Hosted payment page** (the shopper leaves for the PSP's page and comes back) is a fallback for an adapter, not the plan. It would need a mutation returning the hosted-page URL and a storefront return handler that accepts the PSP's cross-site return without cookies and passes the signed fields to Magento for verification (research G8).

### 5.4 The Stripe adapter (D-221, D-222, D-223)

What the module does was measured by P6-14. Stripe's script is loaded only when a card is chosen in step 3, or on the page that finishes a payment.

**The flow**

1. The form: Stripe's Payment Element in "manual" mode, made from Magento's `getStripeConfiguration` (its publishable key; no secret), the cart's total and currency, and the billing address's country, which the form otherwise takes from the browser's network address. The amount only draws the form: Magento charges the order's total, also when the cart changed meanwhile. So the adapter's session step is the reading of the cart's total and currency on the server: the page gets them for the form, and sealed for the placement action, which refuses a cart whose total is no longer the sealed one (section 5.1, session rule 2): before the method is set, and again on the total `setPaymentMethodOnCart` answers, because rates and cart rules can depend on the method. The refusal carries the new total. There is no session at Stripe.
2. "Place order": the terms are checked, Stripe.js turns the card into a `pm_…` ID, and the placement action parses it, sets it on the cart (`stripe_payments { payment_method }`) and calls `placeOrder`. The client secret `placeOrder` could answer is not selected: the companion gives it when it is needed.
3. **Refused** (a declined card): no order, the cart stays open, state `failed`. The form takes another card.
4. **Placed and `processing`:** paid. To the confirmation.
5. **Placed and `pending_payment`:** the page leaves, with a full load, for the page that finishes the payment, which opens the bank's check at once.

**Finishing a payment** (the Checkout-finish boards): `/checkout?payment=<order number>`, on the checkout's own address so that its security policy holds; the proxy hands it to the route `checkout/finish`, which has no address of its own. The number only names the order: it must be the one in the sealed `sf_payment` cookie, and a customer's order needs that customer's session. Any other number, an older order's or one that does not exist gets the same answer, the cart. The proxy takes everything else off the address: after a bank page that took over the whole window, Stripe adds the client secret to it.

- **Magento is asked before each attempt and after it** (the action `finishCardPayment`), whatever Stripe.js said, and only its answer decides what is shown. So a second press, a second tab, a reload and Back never pay twice: a payment that arrived meanwhile leads to the confirmation, and all attempts are the one payment intent of the one order.
- **The bank's check** is opened with `stripe.handleNextAction` when the intent waits for one (it throws in any other state, so the intent is read first). It opens by itself only once, straight after the placement; after a reload or Back the shopper presses "Finish payment".
- **After a failed check** the page shows Stripe's form, and the same order takes that card (its ID, through `stripe.confirmCardPayment`; Stripe refuses the form itself for a payment that was made with other settings, and those are Magento's module's). It asks for a card only when the payment waits for one: a fault of Stripe's or of the connection blames no bank, and the page says that the form could not be loaded. No other method is offered: the order is placed.
- **"Nothing was charged." is said only when Magento has answered `UNPAID` in this request.** `RECEIVED` says "Your payment was received and is being confirmed. You do not need to pay again." with no button and no form. With no answer (`UNKNOWN`) it says "We are checking your payment. Your order is placed. Do not pay again while we check.", asks again by itself three times, 3 s apart, and then offers "Check again"; "Finish payment" comes only with a fresh `UNPAID` (the coordinator, D-217; the Checkout-finish-checking board).
- **Two unfinished orders in one browser:** the cookie holds the last one. The older one's tab leads to the cart, and Magento cancels that order after its lifetime. The same when an older tab, or an older cart whose order was found late, notes its order after a newer one: the last note wins, whichever order it is. A known limit (the coordinator, #74): nothing is charged for an order left unpaid.

**The client secret** lets its holder finish that one payment. The storefront keeps it nowhere (D-223, which changes D-221): `finishCardPayment` asks the companion for it each time and gives it to the browser in that action's answer alone, only while the payment is `UNPAID`, and only to the visitor whose order it is. Never in a cookie, a URL, a cached function, a log or HTML. The sealed httpOnly cookie `sf_payment` (path `/checkout`, a day, as long as a guest's order answers by its cart) holds the order's number, its cart, whose it is, and whether Stripe.js reported success, which only chooses words. It is written when the order is placed, or found after a lost answer.

**The companion module,** `Shubo_StripeCompanion` (ours, beside Stripe's, which stays untouched; D-223):

- When Magento has canceled a `stripe_payments` order, a cron job of its own cancels the order's open payment through the module's own Stripe client, within about a minute, and tries again until Stripe has said that the payment is closed. Nothing runs inside Magento's cancellation. Without it a late payment reopens the order and its stock is not reserved again. A paid payment is left: the webhook reopens the order.
- `orderPaymentByCartId(cart_id)` answers where the payment stands to the shopper who placed the order, as `orderByCartId` does: `UNPAID` with the client secret, `RECEIVED` (Stripe has the money or works on it, and Magento has not confirmed it yet, also for an order canceled in the same moment or on hold), `PAID`, `CANCELED`, `UNKNOWN` or `NO_PAYMENT`, with the order's total and billing country for the page that finishes the payment. So a shopper whose `placeOrder` answer was lost can finish a 3-D Secure payment.

**Known limits**

- **Paid in the second in which Magento cancels the order:** the companion cannot prevent it. The order comes back paid, and its stock is not reserved again, so the shop can oversell that item. The merchant sees the module's note on the order.
- **A customer cannot cancel a paid card order** on Magento 2.4.9: `cancelOrder` and `confirmCancelOrder` answer "Internal server error" and nothing is refunded (magento/magento2 #40302, a core bug on the way to an online refund). Magento is not patched, and customers' cancellation stays off in the demo and on staging, as it is by default (the owner, 2026-12-22, #101). A shop that turns it on must know this. The storefront offers no cancellation on any `stripe_payments` order, although Magento lists `CANCEL` for it: GraphQL does not say for certain whether it is paid. The merchant refunds in the admin.
- **An offline refund of a card order pays nothing back:** Magento closes the order and Stripe is not asked. The merchant refunds online, from the invoice.
- **A lost webhook** leaves a paid order in `pending_payment`. Magento does not cancel it. Stripe retries by itself; after that the merchant resends the event in Stripe's dashboard and does not run the module's `stripe:webhooks:process-*` commands, after which the order could no longer be completed (`RUNBOOK.md`, section 6).

## 6. Callback and webhook addresses

Payment and carrier callbacks are built by their Magento modules from the store's link base URL, which is the storefront domain. So:

- Each adapter declares the exact paths its callbacks use, in its `manifest.ts`. No path is hard-coded anywhere else. A path is one or more segments, each followed by a slash (`/psp/notify/`; no segment of dots alone), and is written in the manifest as a string literal. It means that path, with or without its last slash, and nothing below it. No two manifests declare the same path, and no declared path lies inside another (`/psp/` and `/psp/notify/`). A path's first segment is never one the storefront serves itself: `check:rules` derives those from the route folders under `app/`, the proxy's `CODE_OWNED`, `INTERNAL_PREFIXES`, `EMAIL_LINK_PREFIXES` and `DESIGN_PREVIEW_PATH`, the matcher's own exclusions and the store codes in `lib/store/request.ts`.
- **A callback is a list of exact paths, never a prefix** (D-224, for every provider and carrier). The platform route adds the origin secret, so whatever it passes on is trusted by Magento's `edge`. With a captured rest, `/psp/notify/%2e%2e/%2e%2e/graphql` could reach any of Magento behind our secret, and every other action beside the callback would be open. The route therefore goes to one fixed address and takes only POST. A provider whose path has a part that varies needs a change of rule 28 first: that part is matched by a strict pattern with no dot, percent sign or double slash.
- The proxy matcher's exclusion is written as **literals** in `proxy.ts` (a Next.js `config.matcher` is read statically, and `proxy.ts` may not import the adapters: spec 00, section 3). `check:rules` (rule 28 of spec 00) compares those literals, the platform routes in `vercel.ts` and the firewall bypass list in spec 09 section 6 with the union of the paths in the adapters' manifests, and fails on any difference in either direction (task P6-15). How it reads each:
  - **The matcher's callback exclusions** are the alternatives of each matcher entry's `(?!…)` group other than the proxy's own exclusions of spec 02 section 5 step 1 (listed in the script as `MATCHER_OWN_EXCLUSIONS`), each a path without its leading slash and with `?$` after its last (`psp/notify/?$`). Only a group that starts the entry, `/((?!…)…)`, excludes from the root; an object entry is read by its `source`; any other entry must be an exact path or have a literal head no callback path lies under, such as `/checkout` or `/checkout/:path*`.
  - **The platform routes** are the entries of `routes` in `vercel.ts`, each an object with the literal `src` `^<path>?$`, `methods: ["POST"]` and the literal `dest` `$MAGENTO_ORIGIN<path>`, and exactly the `env` and `transforms` of a pass-through (the origin secret in, no cookie either way, no caching; `passThrough` in the script). Any other field or transform is refused: a `request.path` transform would lead elsewhere in Magento, and a response header could show the secret. A route holds only literals, no call and no template: with `deploymentEnv()` in it, Vercel refused a deployment from Git before its build. `rewrites` is refused.
  - **The bypass list** is the lines `` - `<path>` ``, each once, between the markers `callback-paths:begin` and `callback-paths:end`.

  The fixture `tests/fixtures/rules/rule-28-script/` shows each difference caught. Spec 09, section 4; spec 02, section 5. The firewall bypass rule cannot be expressed in the config file (spec 09, section 4): it is set from the same list, and updated whenever the list changes.
- A pass-through check records each provider's exact path.
- These callers cannot add a header, so the environment they call must be publicly reachable: production, and the staging environment, which is a deployment-protection exception for this reason (spec 09, section 5).
- The provider's signature or key check, inside its Magento module, remains the real authentication of those calls.
- **Stripe's webhook** is `/stripe/webhooks` on Magento, signed (`Stripe-Signature`, checked by the module). The module registers it by itself at Magento's API host, where `edge` refuses it for want of the origin secret. `cli/setup` therefore moves the endpoint to the storefront's domain through Stripe's API, which keeps its signing secret, and keeps the module's `automatic_webhooks_configuration` off (P6-3; D-221, D-222; `magento/README.md`, "Card payments (Stripe)"). The edge is not opened for it. The path has no trailing slash and a declared path ends in one: P6-3 registers `/stripe/webhooks/`, which Magento accepts (D-222). It never declares `/stripe/`: that would open every controller of the module to the internet, and only the webhook checks a signature.
- Offline methods and the built-in carriers declare no path.

## 7. Order confirmation

- Route: `/checkout/confirmation/[number]` (P6-9, D-206; the Confirmation boards).
- Both success paths (`placeOrder` returning the order, and recovery through `orderByCartId`) clear `sf_cart` and, for guests, write the short-lived `sf_guest_order` cookie (30 minutes) holding the order number and Magento's order token (the encrypted number, e-mail and billing last name).
- The URL's number only says which order: the order is read at request time inside the page's hole, never cached (spec 00 rule 1), with what the visitor's cookies hold. A guest whose `sf_guest_order` holds that number sees the order (`guestOrderByToken` with the cookie's token). Otherwise a signed-in customer's order is loaded by number through `customer { orders }`. Without either (the cookie expired, another device, another visitor's number) the page shows only the number, "Thank you.", and the way to "Find a guest order" (spec 05 section 3).
- The order: "Thank you, <billing first name>.", the number and the address Magento sent its e-mail to; a payment panel with the method's name as the shop calls it and, under it, the instructions Magento stored on the order (`CustomerOrder.payment_instructions` of `Shubo_HeadlessGraphQl`: bank transfer's and cash on delivery's "Instructions" setting at placement), or, without any, the payment step's line for that method; Delivery (the method's title and the shipping address), Billing ("Same as delivery", or the billing address) and "What happens next"; the lines with their option values, quantities and Magento's row totals; Magento's totals (subtotal, discounts, shipping, tax when not zero, grand total); "Continue shopping". An order with nothing to ship (`is_virtual`) has no Delivery column, and "What happens next" says the shop e-mails when the order is ready.
- The boards' "Save your details for next time" (an account offered to a guest) is #226's.
- For an order-first adapter, the page never tells a shopper who has just paid that the order is unpaid. Magento says "Pending Payment" until the webhook arrives, seconds or, when it is lost, days later. When Stripe.js has reported success in this browser (the sealed cookie of section 5.4 notes it), the page says that the payment was received and is being confirmed; that note is for the shopper's eyes only and is never proof for Magento. Without it, an order known to be unpaid (`UNPAID`) says that the payment is not finished and offers to finish it. With no answer (`UNKNOWN`: Stripe or Magento did not say, or the order is on hold or in review, which a paid one can be) the page shows the order and says nothing of its payment. The words (the coordinator, D-217): "Your payment was received and is being confirmed. You do not need to pay again."; and "Your payment is not finished yet." with the button "Finish payment".
- With the Analytics pack (D-037), the purchase analytics event is de-duplicated by order number, and matches the ID the Meta module uses server-side (`purchase-<order number>`). The GA4 purchase is never sent from the browser; Magento sends it.

## 8. Edge cases to cover with tests

The full list is in `research/06-cart-checkout-auth.md`, section 9. The ones specific to this stack:

1. Totals change after the payment form was made (coupon applied in another tab) → the form is made anew for the new total; if it slips through, the placement action refuses on the amount mismatch.
2. The card is declined, or placement fails for another reason (for example an item went out of stock; forced in the test) → no order, the cart stays open, state `failed`, Magento's message, and the same form takes another card. If the card had been charged before the failure, the money goes back (not checked by P6-14: to be shown by the test).
3. Reload after placement, before the payment is finished (3-D Secure open or failed) → the payment resumes on the page that finishes it, with the client secret asked for again; one order, one charge. Reload after paying → the confirmation, no second charge.
4. Browser closed after 3-D Secure was passed → Stripe's webhook completes the order (`processing`, one invoice); the customer gets the confirmation e-mail; the storefront later shows the order. The webhook late → the order stays `pending_payment`, is not canceled, and completes when it arrives.
5. Double click on pay or place order / two tabs → one order.
6. No shipping method is available for the address → a clear message, the address form stays editable, no dead end.
7. Wallet payment through the PSP (for example Google Pay or Apple Pay in test mode) → one order, paid; switching between card and wallet before placement makes no order and no charge.
8. Saved-card payment through the PSP (signed-in customer) → one order, paid; a card saved only with consent; a deleted card is no longer offered.
9. Guest checkout with an e-mail that belongs to an existing account → allowed, no forced login.
10. Deploy during checkout → the next step's action reaches the new deployment; if it is rejected, the page reloads and continues from the quote, and the order is placed once (on Pro with Skew Protection, backlog task VP-2, the open checkout stays on the old deployment instead).
11. `placeOrder` times out but Magento placed the order → state `unknown`, then `placed` through `orderByCartId`; no second `placeOrder` is sent.
12. Redis unreachable at placement → placement is refused with the message; nothing is sent to Magento.
13. Offline method on a cart whose total changed in another tab → the order is placed with Magento's current total; the confirmation shows it.
14. Challenge failed or abandoned after placement, also with two tabs or two unfinished orders → no second order for the cart; the shopper tries again or takes another card on the same order. Never paid → Magento's cron cancels the order after its lifetime, the companion cancels the payment at Stripe, the stock is back, and a late payment is refused. Paid in that same second → Stripe refuses the cancellation, and the webhook reopens the order with a note for the merchant; its stock is not reserved again (section 5.4).

Cases 2–4, 7 and 14 are worded for an order-first PSP since D-221; before it they assumed a pay-first one.

## 9. Acceptance checks for the phase

With the PSP's test mode, on staging (callbacks cannot reach a laptop):

1. A guest places an order paid with a test card in the PSP's test mode, including a 3-D Secure challenge; the order is invoiced in Magento, and a shipment is created for it.
2. A guest places an order with an offline method (`checkmo` or `cashondelivery`) and a built-in carrier; the order appears in Magento with the chosen method and rate, and on the confirmation page.
3. A tracking number added to the shipment in Magento appears on the order page and on the tracking-link page from the shipment e-mail.
4. A PSP webhook (and a carrier webhook, if a registered shipping adapter declares one) reaches Magento through the staging storefront domain unchanged, and is accepted.
5. Each edge case in section 8 has a passing browser test or a written manual test result.
