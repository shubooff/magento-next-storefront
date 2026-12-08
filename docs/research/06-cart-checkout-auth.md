# 06 — Customer auth, cart, checkout, payments and account flows

> **Partly outdated (2026-11-27):** its version baseline ("no 2.4.9 security patch") is superseded by [17, section 5](17-best-practices-2026.md#5-headless-magento-249) (Adobe's patches since May), and its PCI note by [section 9](17-best-practices-2026.md#9-security-for-headless-commerce) (SAQ A under PCI DSS 4.0.1).

Research date: 2026-11-19. Scope: headless Magento 2 (Open Source / Mage-OS / Adobe Commerce) GraphQL behind a Next.js App Router storefront.

Legend: **[V]** = verified on a primary source this session (URL in Sources). **[S]** = secondary source only. **[I]** = my inference or recommendation. Anything not marked [V] must be re-checked by schema introspection on the real Magento instance before it is relied on.

## 1. Version baseline

- **[V]** Next.js `latest` on npm is **16.4.6**; `backport` is 15.5.29; canary is 16.5.0 (npm registry, checked 2026-11-19). React is 19.3.1.
- **[V/S]** The 3 Nov 2026 Next.js security release (16.4.5 / 15.5.29) fixed cache-leak advisories in `use cache` (cross-root-param leaks, shared fallback-shell poisoning) and an HttpOnly cookie exposure on Edge-runtime routes. Advisory details came from third-party write-ups; the official post exists but I did not read its body. Pin `>=16.4.6`.
- **[V]** Adobe Commerce / Magento Open Source **2.4.9** went GA on 2026-05-12 (support to 2029-05-31). 2.4.10-alpha1 shipped 2026-10-13. No 2.4.9 security patch was listed as of 2026-10-14.
- **[V]** Mage-OS latest is **4.0.0** (2026-10-30); its upstream base version is not stated on the release page.
- **[V]** Adobe's Storefront Compatibility Package (the GraphQL add-on used by Adobe drop-ins) is **Adobe Commerce only**; the page states Open Source is not supported. Many of its operations were nevertheless merged into core: `estimateTotals` fixes appear in the Open Source 2.4.8 notes, and `exchangeExternalCustomerToken`, `clearCart`, `clearWishlist`, `updateCustomerAddressV2`, `deleteCustomerAddressV2` appear in the Open Source 2.4.9 notes.
- **[I]** Target Magento Open Source 2.4.9 (or Mage-OS 4.x). Most checkout error-handling fixes cited below landed in 2.4.8/2.4.9; anything older needs Quality Patches.

## 2. Authentication

### Token mechanics [V]
- `generateCustomerToken(email, password) { token }`. Messages: "The account sign-in was incorrect or your account is disabled temporarily…", "This account isn't confirmed. Verify and try again."
- Tokens are **stateless JWTs**. Default lifetime: **customer 1 hour**, admin 4 hours. Config: Stores > Configuration > Services > OAuth > Access Token Expiration > Customer Token Lifetime.
- There is **no refresh token**. `revokeCustomerToken { result }` is the logout call; Adobe recommends calling it on logout and password change.
- Send `Authorization: Bearer <token>`. Since 2.4.5, PHP session cookies for GraphQL can be disabled: `bin/magento config:set graphql/session/disable 1`. Adobe recommends tokens only and warns that mixing cookies and Authorization headers causes problems; disabling also avoids session file locks.
- The current docs say the `password` argument also accepts a reset-password token or an admin-generated one-time code (30 s lifetime), checked in that order. Confirm on the target version.
- `exchangeExternalCustomerToken(input: {customer: {email, firstname, lastname}})` (2.4.9) returns a customer token and creates the customer if missing. It must be called with **integration OAuth 1.0 credentials**, so it is strictly server-side.

### Recommended session design [I]
1. Login is a Server Action. It calls Magento from the server, then stores the Magento token in an **httpOnly, Secure, SameSite=Lax, Path=/** cookie, wrapped with `iron-session` or a `jose` JWE so the raw token never appears in DevTools or logs. The Next.js auth guide recommends exactly these cookie options and a `server-only` Data Access Layer with `verifySession()` [V].
2. Set Customer Token Lifetime deliberately (for example 24 h to 7 days) and give the cookie the same `maxAge`. One hour is too short for a shop; there is nothing to refresh with.
3. Expiry handling: cookies can only be written in Server Actions, Route Handlers or `proxy.ts`, never during render [V]. So decode the JWT `exp` in `proxy.ts` (optimistic check, no network), and clear the cookie plus redirect protected routes there. In the DAL, map Magento's "The current customer isn't authorized." to a typed `SessionExpired` error and let the client call a `logout` action.
4. After password change or reset, call `revokeCustomerToken` and re-login.

### Server Action / CSRF facts [V]
- Server Actions are POST-only and Next.js compares `Origin` with `Host`/`X-Forwarded-Host`; extra hosts go in `experimental.serverActions.allowedOrigins`. Requests with no Origin header are allowed with a warning.
- CVE-2026-27978 (`Origin: null` bypass) affected 16.0.1 to 16.1.6, fixed in 16.1.7.
- Every exported action is a public endpoint: re-check auth inside each action, validate input (zod), return minimal DTOs. Self-hosting on several instances requires a shared `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`.
- **[I]** Behind a CDN or reverse proxy, make sure `X-Forwarded-Host` is set correctly or all actions will fail the origin check.

### reCAPTCHA and rate limits [V]
- When reCAPTCHA is enabled for a form, the mutation must carry an `X-ReCaptcha` header with a Google token. Protected: `generateCustomerToken`, `createCustomer(V2)`, `updateCustomer(V2)`, `changeCustomerPassword`, `resendConfirmationEmail`, `createProductReview`, `subscribeEmailToNewsletter`, `sendEmailToFriend`, `applyCouponToCart`, `setPaymentMethodOnCart`, `createPayflowProToken`. Only integration tokens are exempt; customer Bearer tokens are not.
- 2.4.9 adds reCAPTCHA to `updateCustomer(V2)` and `contactUs` (LYNX-941) and enforces CAPTCHA for account creation over REST and GraphQL (AC-16245). 2.4.9 also adds GraphQL alias-count and query-length validation as a backward-incompatible change [S for exact limits].
- Order-placement rate limiting (2.4.7+, off by default): `sales/backpressure/enabled`, `guest_limit` (per IP), `limit` (per customer), `period` (60/3600/86400). Requires a Redis backpressure connection. GraphQL returns **HTTP 200** with error category `graphql-too-many-requests`. Bug: ACSD-68206 (500 instead of the limit message with the GraphQL application server and phpredis).
- **[I]** With a BFF, Magento sees the Next.js server IP for every guest, so `guest_limit` per IP is meaningless or harmful. Forward the real client IP through a trusted header that Magento is configured to honour, or rate-limit in the BFF/CDN (per IP and per cart) and leave backpressure for the customer limit. The reCAPTCHA widget renders in the browser, the token is passed to the Server Action, and the action forwards it as `X-ReCaptcha`.

### Social login, passkeys, 2FA
- **[V]** No stock customer passkey or social login in core. Options found: `exchangeExternalCustomerToken` (bring your own IdP), `magenxcommerce/module-social-login-graph-ql` (verifies Google/Apple OIDC ID tokens against JWKS, returns a customer token), Mirasvit Social Login (GraphQL headless login), `mage-os/module-passkey-auth` and `dmlab/module-customer-passkey` (WebAuthn, no GraphQL evidence in listings). Core 2FA is admin-only.
- **[I]** Cleanest design: run OIDC/passkeys in Next.js (Auth.js or Better Auth), then call `exchangeExternalCustomerToken` server-side with the integration credentials. Email must be verified by the IdP before exchange, otherwise this is an account-takeover vector.

### Confirmation and reset links
- **[V]** `requestPasswordResetEmail(email)` then `resetPassword(email, resetPasswordToken, newPassword)`; the core email link is `<base>/customer/account/createPassword/?token=…`. `resendConfirmationEmail(email)` and `confirmEmail` (email + confirmation key) exist; 2.4.9 adds account activation via Web API (GitHub #39255). ACP2E-3992/ACP2E-4507: reset via GraphQL ignored password policy before 2.4.9.
- **[V]** I found **no core setting** that points email links at a headless domain. Front-Commerce ships a "Rewrite URLs in all emails" option in its own module; `storefront-x/magento-module-email-url-extended` is a comparable community module. See section 7.

## 3. Cart

### Operations [V]
- Guest: `createGuestCart(input: {cart_uid})` (optional client-supplied 32-char ID; errors: already exists, wrong length, "Use `Query.customerCart` for logged in customer"). Customer: `customerCart { id }`.
- `addProductsToCart(cartId, cartItems: [{sku, quantity, selected_options, entered_options, parent_sku}]) { cart, user_errors { code message } }`, `updateCartItems`, `removeItemFromCart`, `clearCart` (Open Source from 2.4.9), `applyCouponToCart`/`removeCouponFromCart`, `estimateShippingMethods`, `estimateTotals`.
- `mergeCarts(source_cart_id, destination_cart_id?)` requires a customer token; quantities are summed; the guest cart is deactivated. 2.4.9 adds Stores > Configuration > Sales > Checkout > **Cart Merge Preference** (Guest Priority / Customer Priority / Merge Quantities).
- Gift cards, store credit and reward points on cart are Adobe Commerce only.

### Known bugs [V]
- Parallel adds of the same SKU created duplicate lines: MDVA-37234, ACSD-53148 (configurables), ACSD-56447 (REST); merged-line fix in 2.4.8 (ACP2E-2664, ACP2E-3211). Concurrent reorder duplicates fixed in 2.4.9 (ACP2E-3774).
- Concurrent `mergeCarts` fails on a `quote_coupons` duplicate key (ACP2E-4522). Merge ignored stock config (ACP2E-4184) and broke with backorders (GitHub #40064), both fixed in 2.4.9. Same bundle in both carts threw (ACP2E-2607, 2.4.8).
- 2.4.6 and 2.4.7-beta: cart errors lost their `category` extension, breaking "cart not found / isn't active" detection; out-of-stock lines blocked all adds (#37908); custom options not saved (#37599/#37928) (GraphCommerce known-issues page).
- 2.4.8 fixed a cluster of `is_available`, `not_available_message`, `only_x_left_in_stock` and case-sensitive SKU (`PRODUCT_NOT_FOUND`) defects (LYNX-380/382/420/486/469). 2.4.9: `updateCartItems` returns a proper error and keeps the old quantity (ACP2E-4283); MSI availability with default stock 0 (LYNX-918).
- Quote lifetime defaults to 30 days (Sales > Checkout > Shopping Cart) [S].

### Design [I]
- Store the cart ID in its own httpOnly cookie (`cart_id`, ~30 days, matching quote lifetime). Create the cart **lazily on first add**, never during render.
- All cart mutations are Server Actions. Next.js dispatches Server Actions **sequentially per client** [V], which removes most parallel-add races for a single tab; add a short per-cart mutex in the BFF for multi-tab safety and to avoid two concurrent "create cart" calls.
- Central recovery: on "Could not find a cart with ID" / "The cart isn't active" / `CART_NOT_FOUND` / `CART_NOT_ACTIVE`, drop the cookie, create a new cart, retry once, and tell the user if lines were lost.
- Login: `generateCustomerToken` → if a guest cart cookie exists, `mergeCarts(source: guest)` → `customerCart` → overwrite the cookie. Never run merge twice (ACP2E-4522); treat "Current user does not have an active cart" as already merged. Logout: revoke, delete both cookies.
- Optimistic UI: `useOptimistic` in a client cart provider; reconcile with the server cart returned from the action; surface `user_errors` (stock, max qty) by rolling back.
- Mini-cart with Cache Components: the header stays in the static shell; the cart badge is a `<Suspense>` hole whose server component reads the cookie and fetches the cart uncached. With `cacheComponents: true`, `cookies()` outside Suspense is a build error [V]. Do not use plain `use cache` for cart data; if a lifetime is wanted use `use cache: private`, whose results live only in the browser [V]. Note open issue vercel/next.js #85672 (`use cache: private` re-running on client navigation) [V, fix status unknown].
- Tax and price display: read `storeConfig` tax-display fields and request both `prices.subtotal_including_tax` and `subtotal_excluding_tax`; never compute totals in the frontend.

## 4. Checkout

### Mutation sequence [V unless noted]
1. `setGuestEmailOnCart(cart_id, email)` (guests only).
2. `setShippingAddressesOnCart` (new address or saved customer address). Skip for virtual carts.
3. Read `shipping_addresses.available_shipping_methods`; `setShippingMethodsOnCart(carrier_code, method_code)`.
4. `setBillingAddressOnCart` (`same_as_shipping: true` or address).
5. Read `available_payment_methods`; `setPaymentMethodOnCart` with the gateway payload (reCAPTCHA-protected when enabled).
6. `placeOrder(input: {cart_id}) { errors { code message } orderV2 { number token … } }`.

Before step 2, use `estimateShippingMethods` / `estimateTotals` for the cart page. `countries`/`country` supply region data; `checkoutAgreements` supplies terms [from prior knowledge, not re-fetched]. `setPaymentMethodAndPlaceOrder` is deprecated.

### placeOrder error format [V]
- Codes: `CART_NOT_FOUND`, `CART_NOT_ACTIVE`, `GUEST_EMAIL_MISSING`, `UNABLE_TO_PLACE_ORDER`, `UNDEFINED`.
- History: 2.4.6-p8 changed failures to a "successful" response with `order: null` (Adobe KB, updated 2026-08-18); 2.4.7 added `orderV2` and `orderV2.token`; 2.4.9 exposes errors again at the top of the response for backward compatibility (ACP2E-3399/4031/4115). Known `UNDEFINED` bugs: ACSD-66139, ACSD-67659; root cause (codes mapped from translated messages) fixed by ACP2E-4033; consistent `CART_NOT_ACTIVE`/`CART_NOT_FOUND` by ACP2E-3942; localized errors ACP2E-3506; missing message ACSD-62965.
- **[I]** The client must treat **all three** shapes as failure: top-level `errors[]`, `data.placeOrder.errors[]`, and `orderV2 == null`.
- 2.4.9 also returns 4xx HTTP status for unparseable/unauthorized GraphQL requests (ACSD-68925). **[I]** Do not assume HTTP 200 for every GraphQL response.
- 2.4.9 rejects orders without billing address (#39651) and with disabled shipping methods (AC-10472).

### Double-order prevention
- **[V]** `placeOrder` has no idempotency key. GitHub #36274: two parallel `placeOrder` calls created two orders (fix PR #36313, merge status not confirmed).
- **[I]** In the place-order Server Action: take a Redis lock `SET NX` on `cart_id` (60 s); store the result (`number`, `token`) under the same key; a retry returns the stored result. If Magento answers `CART_NOT_ACTIVE` and a result is stored, redirect to success rather than showing an error. Disable the button with `useActionState` pending state as a courtesy only.

### Guest confirmation [V]
`orderV2.token` → `guestOrderByToken(input: {token})`. Fallback `guestOrder(input: GuestOrderInformationInput)` (type renamed in 2.4.9, LYNX-872). **[I]** Put the token in a short-lived httpOnly cookie; do not put it in the URL.

### UX [I]
One page, accordion steps (contact → delivery → payment), each step saved by a Server Action that returns the full cart so totals and methods are always server-truth. Re-fetch shipping methods after every address change and payment methods after every shipping change. Express wallets above the fold.

## 5. Payments

| Gateway | Headless GraphQL support | Notes |
|---|---|---|
| **Adyen** `adyen/module-payment` 11.4.0 (2026-11-17) [V] | First class. Queries `adyenPaymentMethods(cart_id, shopper_locale, country, channel)`, `adyenPaymentStatus(orderNumber, cartId)`; mutation `adyenPaymentDetails(payload, cart_id)`; payment input `adyen_additional_data_cc` / `adyen_additional_data` with `stateData` and `returnUrl`; `Order.adyen_payment_status` | Adyen Web Components; `createFromAction` for 3DS; maintained headless docs incl. express checkout. |
| **Mollie** `mollie/magento2` 3.3.0 (2026-11-03) [V] | First class (HEADLESS.md). `placeOrder(input: {cart_id, mollie_return_url}) { order { mollie_redirect_url mollie_payment_token } }`, then `mollieProcessTransaction(payment_token)` → `redirect_to_success_page`, `redirect_to_cart`, `awaiting_confirmation` | Restores cart automatically on failure; `mollieApplePayValidation`; Components via `mollie_card_token`. |
| **Stripe** official module [V] | Documented. `getStripeConfiguration`; code `stripe_payments` with `payment_method`, `save_payment_method`, `cvc_token`; `placeOrder { order { client_secret } }` then `stripe.handleNextAction` | Order is created in Pending Payment **before** 3DS; `charge.succeeded` webhook moves it to processing. |
| **Braintree** (core) [V] | `createBraintreeClientToken`; code `braintree` with `payment_method_nonce`, `is_active_payment_token_enabler`, `device_data` | 2.4.9 adds Apple Pay on Chrome/Firefox, BLIK, vaulted Google Pay. Wallet codes not verified. |
| **Adobe Payment Services** 2.13.0 [V] | `getPaymentConfig` → `setPaymentMethodOnCart` → `createPaymentOrder` → `placeOrder`; listed as compatible with Open Source 2.4 | PayPal-backed; hosted fields, smart buttons, Apple Pay, Google Pay. |
| **Klarna** [V] | Bundled module removed in 2.4.4; Klarna's own extension documents `createKlarnaPaymentsSession` and needs public `/checkout/klarna/authorize` | Or use Klarna through Adyen/Mollie/Stripe. |

**[I]** Recommendation: Adyen or Mollie (EU) as primary; both own the 3DS return leg in GraphQL. Whatever the gateway: the browser loads the PSP's hosted fields/iframe directly (card data never touches Next.js, keeping the storefront at SAQ A level; PCI DSS 4 script-integrity requirements for payment pages still apply, not re-verified this session), webhooks go **to Magento**, not to Next.js, and the return URL is a Next.js route handler that calls the gateway's status operation before showing success.

**Fallback to native checkout [I, no primary source found]:** Magento has no documented way to turn a customer token plus cart ID into a PHP session. It needs a small custom module (signed one-time URL → load quote into checkout session, log customer in → redirect to `/checkout`) on a subdomain, with a separately themed Luma/Hyvä checkout. Treat it as a contingency, not the plan.

## 6. Account and post-purchase

- **[V/prior knowledge]** Open Source GraphQL covers: `customer { orders { items { invoices shipments { tracking } credit_memos } } }`, `reorderItems`, address book (V2 mutations by `uid` in 2.4.9), `subscribeEmailToNewsletter`, single wishlist (`addProductsToWishlist`, `clearWishlist` 2.4.9), reviews, compare lists, `customerDownloadableProducts`, `OrderTotal.grand_total_excl_tax` (2.4.9), order comments on guest/customer orders (2.4.8).
- **[V]** Adobe Commerce only: gift cards, store credit, reward points, multiple wishlists; returns/RMA, gift registry and B2B are also Commerce features [S for RMA].
- **[V]** Known order-query bugs fixed in 2.4.9: deleted product broke `customerOrders` (ACSD-65935, LYNX-937), inflated prices with tax-inclusive catalog (ACP2E-4762), wrong date filters (ACP2E-4090).
- **[I]** PDF invoices and returns on Open Source need a custom resolver or an extension.

## 7. Backend-generated links

**[I]** Strategy, in order of preference:
1. Set the store-view **Base URL to the Next.js domain** and keep Magento on `api.`/`admin.` hosts (admin uses its own custom admin URL). Emails, sitemap and canonical then point at the storefront without extra modules. Mirror Magento's well-known paths in Next.js (`/customer/account/createPassword`, `/customer/account/confirm`, `/sales/order/view/order_id/…`, `/newsletter/subscriber/confirm/…`) as redirects or real pages.
2. If Magento must keep its own frontend URL, add a small module (or `storefront-x/magento-module-email-url-extended`, or the Front-Commerce approach) that rewrites URLs in email templates only.
3. Generate sitemap and canonicals in Next.js regardless; do not expose Magento's.

## 8. Security architecture [I]

- **BFF only.** The browser never calls Magento; the GraphQL endpoint is firewalled to the Next.js egress IPs and the PSP webhook IPs. No CORS configuration is needed, tokens never reach JavaScript, and bot protection lives in one place (CDN WAF + Turnstile/reCAPTCHA on login, register, coupon, place order).
- One `server-only` Magento client: injects `Authorization`, `Store`, `Content-Currency`, `X-ReCaptcha`, real client IP; normalises errors into typed results; never caches requests that carry a token.
- Ownership checks are Magento's job (masked cart IDs, customer token), but never accept a cart ID or order token from client input when a cookie holds it.

## 9. Edge-case checklist

1. Cart cookie points to a deleted, expired or already-ordered quote.
2. Guest cart exists, user logs in from checkout: merge, then **re-set** shipping method and payment (merge can drop them).
3. Token expires mid-checkout: the customer cart survives server-side; re-login must land back on the same step.
4. Double click / retry / browser back on place order.
5. Payment redirect return in a **different browser or tab**, or never returning (webhook-only completion); cart restoration after cancel.
6. Stripe-style flows where the order exists before payment succeeds: cancelled 3DS leaves a pending order.
7. Stock or price changes between cart and place order; `only_x_left_in_stock`, min/max sale quantity, backorders.
8. Virtual/downloadable-only carts (no shipping step), mixed carts.
9. Address change after shipping method chosen; region required per country; postcode-optional countries; VAT ID and customer-group price changes.
10. Coupon applied then cart changes make it invalid; reCAPTCHA on `applyCouponToCart`.
11. Unconfirmed account trying to log in or check out.
12. Multi-store/currency: `Store` header missing on one call corrupts totals; customer shared per website vs global.
13. `placeOrder` returns `null` order with no top-level error (2.4.6-p8 to 2.4.8 shapes).
14. Rate-limit response arrives as HTTP 200.
15. Bundle/configurable option UIDs change after reindex or product edit while in cart.
16. Order confirmation refresh/bookmark for guests (token lifetime).
17. Emails linking to paths the storefront does not implement.
18. Multiple Next.js instances without shared Server Action encryption key or shared lock store.

## Sources

- npm registry, `next` dist-tags, queried 2026-11-19 — https://www.npmjs.com/package/next
- Next.js Data Security guide (updated 2026-11-18) — https://nextjs.org/docs/app/guides/data-security
- Next.js Authentication guide (updated 2026-09-16) — https://nextjs.org/docs/app/guides/authentication
- Next.js Caching / Cache Components (updated 2026-11-18) — https://nextjs.org/docs/app/getting-started/cache-components
- Next.js Server Actions guide — https://nextjs.org/docs/app/guides/server-actions
- Next.js `use cache: private` — https://nextjs.org/docs/app/api-reference/directives/use-cache-private ; issue https://github.com/vercel/next.js/issues/85672
- Next.js Nov 2026 security release — https://nextjs.org/blog/november-2026-security-release ; Netlify note 2026-11-03 https://www.netlify.com/changelog/2026-11-03-nextjs-security-vulnerabilities/
- CVE-2026-27978 — https://nvd.nist.gov/vuln/detail/CVE-2026-27978
- Adobe released versions (updated 2026-10-14) — https://experienceleague.adobe.com/en/docs/commerce-operations/release/versions
- Magento Open Source 2.4.9 release notes (updated 2026-05-22) — https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-9
- Magento Open Source 2.4.8 release notes — https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-8
- Mage-OS releases — https://mage-os.org/product/releases
- Storefront Compatibility Package — https://experienceleague.adobe.com/developer/commerce/storefront/setup/configuration/storefront-compatibility/
- Authorization tokens — https://developer.adobe.com/commerce/webapi/graphql/usage/authorization-tokens
- generateCustomerToken — https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/generate-token
- exchangeExternalCustomerToken — https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/exchange-external-customer-token
- reCAPTCHA protected mutations — https://developer.adobe.com/commerce/webapi/graphql/usage/protected-mutations
- Rate limiting — https://developer.adobe.com/commerce/webapi/get-started/rate-limiting ; ACSD-68206 https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-73/acsd-68206
- createGuestCart — https://developer.adobe.com/commerce/webapi/graphql/schema/cart/mutations/create-guest-cart
- mergeCarts — https://developer.adobe.com/commerce/webapi/graphql/schema/cart/mutations/merge
- placeOrder — https://developer.adobe.com/commerce/webapi/graphql/schema/cart/mutations/place-order
- placeOrder 2.4.6-p8 KB (updated 2026-08-18) — https://experienceleague.adobe.com/en/docs/commerce-knowledge-base/kb/troubleshooting/known-issues-patches-attached/backwards-incompatible-changes-for-graphql-placeorder-api-in-adobe-commerce-2-4-6-p8
- ACSD-66139 — https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-67/acsd-66139-graphql-order-fails-with-undefined-error-for-inactive-cart ; ACSD-67659 — https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-70/acsd-67659 ; ACSD-68925 — https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-75/acsd-68925
- guestOrderByToken — https://developer.adobe.com/commerce/webapi/graphql/schema/orders/queries/guest-order-by-token
- Parallel add-to-cart patches — https://experienceleague.adobe.com/en/docs/commerce-knowledge-base/kb/support-tools/patches/v1-1-37/acsd-53148-two-requests-in-graphql-for-adding-the-same-configurable-product ; ACP2E-4522 https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-78/acp2e-4522
- Duplicate orders — https://github.com/magento/magento2/issues/36274
- GraphCommerce known issues — https://www.graphcommerce.org/docs/magento/known-issues
- Stripe custom storefront — https://docs.stripe.com/connectors/adobe-commerce/payments/custom-storefront
- Adyen headless — https://docs.adyen.com/plugins/adobe-commerce/headless-integration ; schema https://github.com/Adyen/adyen-magento2/blob/main/etc/schema.graphqls ; Packagist https://packagist.org/packages/adyen/module-payment
- Mollie headless — https://github.com/mollie/magento2/blob/master/docs/en/HEADLESS.md ; Packagist https://packagist.org/packages/mollie/magento2
- Braintree GraphQL — https://developer.adobe.com/commerce/webapi/graphql/payment-methods/braintree
- Payment Services checkout — https://developer.adobe.com/commerce/webapi/graphql/payment-services-extension/workflows/checkout ; Marketplace https://commercemarketplace.adobe.com/magento-payment-services.html
- Klarna — https://developer.adobe.com/commerce/webapi/graphql/schema/checkout/mutations/create-klarna-payments-session ; https://docs.klarna.com/platform-solutions/adobe-commerce/adobe-commerce-244-and-above/kp-overview/graphql/
- Social/passkey modules — https://packagist.org/packages/magenxcommerce/module-social-login-graph-ql ; https://mirasvit.com/manual/magento-2-social-login/configuration/graphql-headless-login ; https://packagist.org/packages/mage-os/module-passkey-auth ; https://packagist.org/packages/dmlab/module-customer-passkey
- Email URL rewriting — https://developers.front-commerce.com/docs/3.x/extensions/e-commerce/magento2/how-to/rewrite-email-url ; https://packagist.org/packages/storefront-x/magento-module-email-url-extended
