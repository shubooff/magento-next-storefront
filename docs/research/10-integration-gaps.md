# 10 - Cross-report conflicts and integration gaps

Date: 2026-11-19. Input: reports 01-08 in this folder, read in full. Baseline assumed: Next.js 16.4.6 (`cacheComponents` + `partialPrefetching`), Mage-OS 4.0.x / Magento Open Source 2.4.9, self-hosted Node 24.

Legend: **[V]** verified today on a primary source (URL given). **[R]** taken from reports 01-08 (already sourced there). **[I]** my own design or inference; nothing was built or tested. **[T]** must be confirmed by a test or spike before it is relied on.

Part 1 lists contradictions between the reports and the resolution. Part 2 lists seams nobody covered well enough. Part 3 is the list of spikes and the additions to the in-house Magento module.

---

## Part 1 - Conflicts and resolutions

### C1. Where URLs are resolved: page-level catch-all (04, 05) vs proxy with typed routes (07, 03)

- 04 routes with `app/[store]/[...slug]/page.tsx` calling `route()` and then `permanentRedirect()` / `notFound()`. 05 also draws the PDP as `/[...slug]`.
- 07 shows this cannot work: with Cache Components the shell is flushed first, so a request-time `notFound()`/`redirect()` gives HTTP 200 + `noindex` or a client redirect [R, 07 §1.3].
- **Resolution: 07 wins.** Resolve in `proxy.ts`, emit real 301/302/404, rewrite to typed internal routes. 04's "CMS path map first, then Magento `route`" order is kept, but it moves into the proxy resolver (see G6).

### C2. 07's internal route names `_p`, `_c`, `_cms` are not routable

- **[V]** Next.js: a folder prefixed with an underscore is a private folder, "opting the folder and all its subfolders out of routing". A URL segment that starts with an underscore needs the folder name `%5Fname`. https://nextjs.org/docs/app/getting-started/project-structure
- 03 uses `/product/[uid]`, 07 uses `/_p/[urlKey]`; they also disagree on the key.
- **Resolution [I]:** folders `app/[store]/(catalog)/x-product/[urlKey]`, `x-category/[uid]`, `x-category/[uid]/filtered`, `x-cms/[...path]`. Key products by `url_key` (store-scoped, enumerable for `generateStaticParams`, what `route` returns); key categories by `uid`. The proxy must return 404 for any *incoming* path that starts with an internal prefix, otherwise every page has a second public URL.

### C3. Cache tag names: four different schemes

- 05: Magento-native `cat_p_<id>`, `cat_c_<id>`, `cms_p_<id>`. 03: `product:<sku>`, `category:<uid>`, `cms:<id>`. 04: `product:<sku>`, `cms:page:<store>:<path>`. 07: `product:<sku>`, `cat:<uid>`.
- **Resolution [I]:** two namespaces, no translation table.
  - Magento entities use Magento's own tags (05). They come free from `clean_cache_by_tags`, and the dev-time check "derived tags are a superset of `X-Magento-Tags`" only works with identical names.
  - External CMS content uses `cms:page:<store>:<path>`, `cms:global:<slug>`, `cms:paths:<store>`, `cms:placement:<type>:<key>`.
  - One addition: `sku:<sku>` on any entry that *requested* a SKU, so a product that was missing when the entry was filled can still be invalidated (see G9).

### C4. Cart mutations: route handler `POST /api/cart` (03) vs Server Actions (05, 06, 08)

- **Resolution [I]: Server Actions**, each returning the full cart. Reasons: sequential dispatch per client removes most parallel-add races (06), `useOptimistic` and progressive enhancement come for free.
- Constraints that follow from the other reports:
  - Do **not** call `updateTag` for cart changes. The cart is never in a shared cache, and `updateTag` clears the whole client prefetch cache [R, 01], which would kill the PLP-to-PDP morph that 08 makes the signature interaction. Drop 05's `cart:<id>` / `customer:<id>` tags.
  - Route Handlers are used only for callers that are not our own UI: revalidation webhooks, payment return URLs, draft-mode entry, health checks.

### C5. `'use cache: private'`: avoid (01) vs use for cart (06)

- **Resolution: do not use it.** Cart and customer data are uncached reads in Suspense holes. Open issue #85672 and the autumn 2026 advisories are reason enough [R, 01, 06].

### C6. Session storage: Auth.js with anonymous session (03) vs `jose`/iron-session cookies (06)

- **Resolution: 06.** No Auth.js (`next-auth` 5 is still beta in Catalyst's own lockfile [R, 03]). One sealed (JWE) cookie for the customer session, one for the cart. No anonymous session cookie: setting a cookie on every first visit adds `Set-Cookie` to cacheable responses and buys nothing.

### C7. Token lifetime: "raise it or silently re-authenticate" (02) vs "there is nothing to refresh with" (06)

- **Resolution: 06.** Silent re-authentication is impossible without storing the password. Raise Customer Token Lifetime (global setting) and give the cookie the same `maxAge`.

### C8. Price: in the static shell (05) vs behind Suspense (07, 08) vs customer group as a cached-function argument (03)

- 05 puts the guest price in the shell, but its own `<Price>` component reads a cookie to pick guest vs group price. A component that reads `cookies()` must be under Suspense, so the price cannot be both.
- **Resolution [I]:** one build-time flag per store, `pricing.variesByCustomer`.
  - `false` (no group prices, no group-specific catalog rules, one tax display): `<Price>` is a pure cached component, in the shell, no cookie read.
  - `true`: `<Suspense fallback={<GuestPrice/>}>` around a hole that reads the sealed session. The fallback is the cached guest price, so guests and crawlers see a price in the shell and logged-in group customers get it replaced. If the store shows prices excluding tax to some groups, use a skeleton as fallback instead (showing a wrong tax basis first is worse than a skeleton).
  - 03's "customer group as argument" applies only to the price function, never to page-level or product-content functions (05 is right on this).
  - JSON-LD `Offer.price` always comes from the same cached guest-price entry as the visible guest price.

### C9. Varnish TTL defeats the short `cacheLife` for price and stock (05 against itself, and against 02)

- 05 sends all catalog queries by GET through Varnish and sets a 5-minute `price` profile and a 30-60 s stock hole because time-based price changes and MSI stock flips are not reliably tag-purged. But Varnish keeps the GET response until Magento purges it or the TTL ends. The Next.js lifetime only decides when Next asks again; the answer is still the old Varnish object.
- **Resolution [I]:** split by volatility, not only by public/private.
  - Content queries (product content, categories, CMS, config, `route`): GET through Varnish.
  - Volatile queries (`ProductPrices`, `ProductStock`): separate documents with only price/stock fields, sent by POST straight to PHP. The Next.js remote cache is their only cache. Protect PHP with the global semaphore from 05.

### C10. Cross-deploy persistence: `unstable_cache` / fetch cache (01) vs Varnish (02, 05)

- 01 suggests `unstable_cache` to survive deploys. One of the November 2026 advisories (GHSA-mfr8-8qww-v76h) is specifically about mixing `unstable_cache` with `use cache` [R, 01].
- **Resolution: Varnish is the only cross-deploy layer.** No `unstable_cache`, no `fetch` `force-cache`.

### C11. `revalidateTag` profile for config and full flushes

- 05 uses `{ expire: 0 }` for `config:<store>` and lists "cache flush" as a trigger. Every Magento deploy runs a cache flush. Hard-expiring every entry that depends on `storeConfig` makes every page block at the moment Magento itself is cold.
- **Resolution [I]:** `{ expire: 0 }` only for a single CMS document publish and for an explicit "config saved in admin" event. A Magento full flush maps to `revalidateTag('magento:all', 'max')`, at most once per 5 minutes.

### C12. GraphQL typing: gql.tada (03) vs Codegen client preset (05); TypeScript 7 (01)

- **Resolution: `@graphql-codegen/client-preset` with `documentMode: 'string'`** (05). gql.tada's type inference over Magento's schema is the known risk. Codegen runs in CI before `tsc`; if a codegen plugin needs the TypeScript compiler API, pin `typescript@6` for that script only [T].

### C13. Who owns navigation: Snowdog menu module (02) vs CMS (04) vs Magento category tree tag `nav:<store>` (05)

- **Resolution [I]:** the CMS owns the menu structure; menu items that point at categories store the category `uid` and are resolved against a cached Magento category query. A deleted or disabled category drops out of the menu instead of producing a dead link. No Snowdog module.

### C14. Who owns sitemap, canonical, hreflang, JSON-LD: Mage-OS `module-seo` (02) vs Next.js (06, 07); proxying Magento's sitemap (07 option b)

- **Resolution: Next.js owns all of it.** Disable Magento's sitemap cron. See G15.

### C15. Search and PLP features promised by design (08) that Magento Open Source does not have (02, 07)

| 08 asks for | Magento Open Source | Decision [I] |
|---|---|---|
| Guest wishlist | none | Local storage list, merged with `addProductsToWishlist` on login |
| Filter and sort by rating, sort by best-selling | not in core sort fields | Out of v1 unless a search engine (Meilisearch/Algolia) backs the PLP |
| Delivery **date** next to Add to Cart | no API | Config-driven estimate per shipping method in v1; carrier API later |
| 3+ images per PLP card, merged variants | `media_gallery` on list items is an N+1 hotspot (02) | Request 3 images only; measure with k6 before committing |
| Typo-tolerant autocomplete | OpenSearch is weak here | Via Next.js route handler in v1 (see G19), engine in phase 2 |

### C16. Bot protection: forward `X-ReCaptcha` to Magento (06) vs BFF-only access (06 §8)

- With `/graphql` firewalled to the Next.js servers, Magento's reCAPTCHA protects nothing the BFF does not already gate, and it forces a Google script onto login, coupon and payment steps.
- **Resolution [I]:** turn Magento reCAPTCHA off for storefront forms; verify Turnstile (or reCAPTCHA) in the Server Action before calling Magento. Keep Magento's per-customer order backpressure. [T] 2.4.9 "enforces CAPTCHA for account creation via API" only when CAPTCHA is enabled; confirm.

### C17. View-transition morph (08) vs default prefetch behaviour (01) vs proxy cost (07)

- The morph only pairs if the PDP content is prefetched. Default `<Link>` prefetches only the App Shell; URL-specific content needs `prefetch={true}` [R, 01]. Doing that for 48 cards means 48 proxy resolutions and 48 RSC payloads per PLP view.
- **Resolution [I]:** a `<ProductLink>` wrapper that prefetches on pointer-enter / touch-start, plus `prefetch={true}` for the first row only. When no pair forms, the page falls back to the enter animation; never block navigation waiting for the prefetch.

### C18. Smaller version disagreements

| Topic | Reports | Use |
|---|---|---|
| Minimum Next.js | 05: 16.4.5; 01, 06: 16.4.6 | 16.4.6 |
| Mage-OS | 05: 3.6.0; 02: 4.0.0 (3.6 is end-of-life) | 4.0.x |
| Minimum Magento | 07: 2.4.7; others: 2.4.9 | 2.4.9 only |
| VCL | 02: Varnish 8 required but only `varnish7.vcl` ships; 05 read `varnish6.vcl` | `elgentos/magento2-varnish-extended` (bundled in Mage-OS), tested |
| Turborepo | 01: only with more than one app; 04: adds a CMS app | Use it (two apps + shared packages) |
| Hosting | unresolved in 01, 03, 05, 06, 07 | Plan of record: self-hosted containers next to Magento, shared Valkey for both cache handlers, locks, route cache and rate limits. The BFF firewall rule (06) needs stable egress addresses, and Varnish is needed as origin shield. Keep the code free of host-specific APIs so Vercel stays possible. |

---

## Part 2 - Integration gaps

Each gap has: why it bites, the proposed solution, and prior art (URL) or "own design".

### A. Rendering and private data

#### G1. Static shell + private data on every page type

**Why it bites.** The header is in every layout. One `cookies()` read outside Suspense (cart badge, "Hi, name", wishlist count, consent state, store switcher) makes every route dynamic, and in dev that is only an overlay hint [R, 01]. A second failure: a cached parent swallows a volatile child. If `<Price>` is rendered *inside* a `'use cache'` product component, its output is stored for the parent's lifetime (7 days in 05's `catalog` profile), not its own 5 minutes.

**Solution [I].**

| Page | In the shell (cached) | Holes (request time) |
|---|---|---|
| All (header/footer) | nav, footer, search box, cart icon without count | cart count, account link state |
| Home, CMS | all blocks; product rails with guest prices | group price override (only if `variesByCustomer`), recently viewed |
| PLP clean URL | header, description, facets, page-1 grid | group prices, wishlist hearts |
| PLP filtered, search | header, facet skeleton | grid, counts (remote-cached) |
| PDP | gallery, title, description, options structure, guest price, JSON-LD | stock per variant, delivery estimate, group price, reviews page 2+ |
| Cart, checkout, account, order success | chrome only | everything; `robots: noindex` |

Rules, enforced by tooling rather than review:

1. Volatile components are **siblings** of cached content or are passed as `children`, never rendered inside a cached component.
2. Never render the customer name on the server in the header. Show a neutral account icon; the name appears only on account pages.
3. `export const ensureStatic = 'shell'` on the catalog and CMS layouts, plus one `@next/playwright` `instant()` test per page type in CI.
4. An ESLint `no-restricted-imports` rule forbids `next/headers` outside `lib/session/**` and `components/holes/**`.

Prior art: https://nextjs.org/docs/app/guides/migrating-to-cache-components

#### G2. Login, logout and the client router cache / `<Activity>`

**Why it bites.** With Cache Components, recently visited routes stay mounted but hidden, and the client router keeps hole content for at least 30 s [R, 01]. After logout, Back can show the previous customer's account page or cart from memory. After login, a hidden PDP still shows guest prices. PWA Studio carries exactly this class of bug in every release (cart ID survives logout) [R, 02, 03].

**Solution [I].** Login, logout, store switch and currency switch end with a **hard navigation** (`window.location.assign`), not `router.push`. The logout action deletes session and cart cookies in one response and sends `Clear-Site-Data: "cache"`. Playwright test: log in, open account, log out, press Back, assert no customer data in the DOM.

Prior art: own design.

#### G3. Content-Security-Policy nonces are incompatible with the static shell

**Why it bites.** **[V]** Next.js docs: with nonces "all pages must be dynamically rendered" and "Partial Prerendering (PPR) is incompatible with nonce-based CSP". 04 and 06 both talk about CSP headers; nobody noticed that the usual nonce recipe turns the whole storefront dynamic. PCI DSS 4 script controls on payment pages push teams towards nonces.

**Solution [I].**
- Catalog, CMS, cart: static CSP header from `next.config.ts` with `experimental.sri` (hash-based, keeps static generation) [V, experimental]. `frame-ancestors` lists the CMS origin for live preview.
- `/checkout/**` only: nonce CSP set in `proxy.ts`. These routes are fully dynamic anyway, and this is where the PSP scripts load.
- Third-party scripts are loaded only through GTM or the PSP SDK, never inline, so no nonce is needed on static pages.

Prior art: https://nextjs.org/docs/app/guides/content-security-policy

#### G4. Time in the shell

**Why it bites.** `Date.now()` in a prerendered component is a build error [R, 01]; inside a cached function it is frozen. Affected: "new" badges, special-price end dates, countdowns, CMS placements with a date window (04 §7.2), delivery cut-off ("order within 2 h").

**Solution [I].** No clock reads in cached code. The CMS publishes/unpublishes on schedule and fires the webhook (04). Countdowns and cut-offs are client components that take an ISO timestamp from the shell. Placement date windows are evaluated by the CMS scheduler, not at render.

Prior art: own design.

### B. Cart, session, checkout

#### G5. Cart cookie lifecycle

**Why it bites.** Cookies can only be written in Server Actions, Route Handlers and proxy [R, 06]. The mini-cart hole discovers a dead cart during render, where it cannot fix the cookie. Seven states nobody mapped end to end:

| Event | Failure if unhandled | Handling [I] |
|---|---|---|
| Cookie points to deleted / expired / ordered quote | Mini-cart throws on every page | Hole renders an empty cart and a tiny client effect that calls `repairCart()` once (drops the cookie). All mutations use the central "not found / not active" recovery from 06 |
| Login with guest cart | Double merge error (ACP2E-4522) | Merge once inside the login action under a Valkey lock on the customer ID; then store the customer cart ID |
| Token expires (JWT `exp`) | Cookie holds a *customer* cart ID that a guest may not use; every add fails | Cart cookie payload is sealed and carries `owner: guest or customer`. `proxy.ts` sees an expired session and deletes session **and** cart cookie together. The customer cart returns on next login |
| Logout | Next guest inherits the cart (the PWA Studio bug) | Same atomic delete; test for it |
| `placeOrder` success | Cookie points to an inactive cart | Clear in the same action. For redirect payments move the ID to a short-lived `pending_cart` cookie, because Mollie-style flows reactivate the same cart on failure [R, 06] |
| Store view switch | Cart belongs to another store; totals or currency wrong | One cart cookie per Magento **website** (`cart_<websiteCode>`). [T] Check whether 2.4.9 accepts a cart from a sibling store view |
| Two tabs / double click on "create cart" | Two carts, lines split | Per-session mutex in Valkey around cart creation |

Sliding expiry: rewrite the cookie with a fresh 30-day `maxAge` on every mutation, matching quote lifetime.

Prior art (cookie abstraction): https://shopify.dev/docs/storefronts/headless/hydrogen/cart

#### G6. 404 and redirect status codes: the cases 07 did not close

**Why it bites.** 07 moves resolution to the proxy. Remaining holes:

1. `route` returns a product that the PDP query cannot load (issue #40533, hidden out-of-stock products). For a param that was not prerendered, the App Shell is already sent: HTTP 200 + `noindex` (a soft 404).
2. `?p=999` on a category: Magento returns an error [R, 07]; the page reads `searchParams` at request time, so again 200.
3. External CMS pages are not in Magento's `route` at all; the proxy cannot use `'use cache'`.
4. Three redirect sources (Magento `url_rewrite`, CMS `redirects` collection, legacy map) can chain or loop.

**Solution [I].** One `resolveRoute(store, path)` used by the proxy, with this order and one Valkey record per `(store, path)`:

1. Normalise (lower-case, slash, strip tracking params from the *key*, keep the query string on the redirect).
2. Code-owned prefixes pass through.
3. CMS redirect table, then CMS path set (`cms:paths:<store>`, pushed to Valkey by the CMS publish webhook).
4. Magento `route` (GET via Varnish). For `PRODUCT`, the record also stores `exists` from a one-field `products(filter:{url_key})` check, so a stale rewrite becomes a real 404.
5. Not found: rewrite to the not-found page with status 404; negative-cache 60 s.

Extras: follow at most 3 redirect hops inside the resolver and emit a single redirect to the final target; a hop that returns to a visited path is logged and served as 404. For clean `?p=N`, store `lastPage` in the category record when page 1 is fetched and answer 404 in the proxy when `N > lastPage`; filtered out-of-range pages are accepted as 200 + `noindex`. Playwright asserts status codes with `maxRedirects: 0`.

Prior art: https://nextjs.org/docs/app/guides/redirecting

#### G7. Double submit and replay on `placeOrder`

**Why it bites.** 06 adds a 60 s Valkey lock. Not covered:

- `magentoFetch` aborts after its timeout while Magento is still creating the order. The lock expires, the customer retries, Magento says `CART_NOT_ACTIVE`, and there is no stored result. Core GraphQL has no "order for this cart" query, so a guest gets an error for an order that exists.
- Without JavaScript (or on reload of the POST), the browser re-submits the form.
- A deploy during checkout: the old tab posts a Server Action ID the new build does not know. **[V]** With `deploymentId` set, Next.js detects the mismatch and does a hard reload; component state is lost.

**Solution [I].**
1. Idempotency key = masked cart ID (a cart can be ordered once). State machine in Valkey: `placing` → `placed {number, token}` or `failed {code}` or `unknown`. TTL 24 h, not 60 s.
2. `placeOrder` gets its own timeout (60 s) and **no** retry. On timeout write `unknown`.
3. On `unknown` or `CART_NOT_ACTIVE` without a stored result, call a new field from the in-house module, `orderByCartId(cart_id): { number, token }`, which reads `sales_order.quote_id`. Possession of the masked cart ID is the authorisation, the same trust level as the cart itself.
4. The action always ends in `redirect()` to the success route (post/redirect/get).
5. Checkout keeps no state in React: every step is already saved in the Magento quote, so a hard reload lands on the right step.

Prior art (the underlying Magento bug): https://github.com/magento/magento2/issues/36274 . The recovery field is own design.

#### G8. Payment redirect return and guest order success

**Why it bites.**
- `SameSite=Lax` cookies are not sent on a cross-site **POST**. Some 3-D Secure and bank flows return by POST. The return handler then sees no session and no cart cookie and treats a paying customer as a stranger.
- Banking apps often reopen the return URL in the default browser: no cookies at all.
- The customer may never return; the PSP webhook completes the order in Magento.
- Refreshing the success page after the token cookie expired; firing the `purchase` analytics event twice.

**Solution [I].**
1. Before redirecting to the PSP, store `{cartId, store, orderNumber?, guestToken?}` in Valkey under a random `ref` (30 min). The return URL is built server-side as `/checkout/return/<psp>?ref=...`; never accept a return URL from the client.
2. The return Route Handler accepts GET and POST, needs no cookies, calls the gateway status operation once (result cached under `ref`), then answers **303** to `/checkout/success`. The follow-up GET is same-site, so Lax cookies are sent again.
3. No cookies on the success GET (other browser): show order number and "we sent a confirmation email" only, no address or items.
4. Success page: uncached, `noindex`; guest token in an httpOnly cookie for 30 minutes; after that, the guest order lookup form.
5. `purchase` event carries `transaction_id` and is sent once per order number (flag in `sessionStorage`); the server-side event (G17) uses the same ID so the tag server de-duplicates.
6. Never set the session cookie to `SameSite=None`.

Prior art: https://web.dev/articles/samesite-cookies-explained and https://github.com/mollie/magento2/blob/master/docs/en/HEADLESS.md

### C. Catalog data vs caches

#### G9. Customer-group and catalog-rule pricing vs cached pages

**Why it bites.**
- Catalog price rules and special-price date windows change the price with no entity save; whether a tag is emitted is unverified [R, 05]. C9 shows Varnish would hide the change anyway.
- 05 stores `X-Magento-Cache-Id` in a cookie and uses it as a cache key. If that cookie is a plain value, a customer can paste another group's ID and read that group's cached prices.
- A group change made in admin (or by VAT validation at checkout) leaves the stored ID stale.
- Displayed price and JSON-LD price can diverge, which Google Merchant flags.

**Solution [I].**
1. Price query by POST, bypassing Varnish (C9). `price` profile: revalidate 5 min, expire 1 h.
2. The cache ID lives **inside the sealed session cookie**, never as its own cookie. Refresh it from the response header of every `customer` and `cart` query.
3. Remote-cached `getPrices(skus, store, currency, cacheId)`; the fill request carries the current customer's token, so the entry is correct for that group by construction.
4. After the nightly catalog-rule cron, the in-house module emits the generic `cat_p` tag once (`'max'` profile).
5. The cart is the authority. If the cart line price differs from the price shown on the PDP, the add-to-cart response shows "price updated".
6. JSON-LD always uses the guest price entry (C8).

[T] Log which tags a catalog-rule reindex and a special-price boundary emit on 2.4.9.

Prior art: https://developer.adobe.com/commerce/webapi/graphql/usage/caching

#### G10. Stock goes to zero on a cached PDP or PLP

**Why it bites.**
- The buy button lives in the shell; stock lives in a hole. If the button's enabled state comes from the shell, customers add unavailable products.
- Configurables: the shell holds the variant map (07). A child that sold out is still selectable.
- With "display out of stock products = No", a sold-out product disappears from Magento's listings, but cached PLP entries still list it and `route` still resolves it.
- MSI cache cleaning both over- and under-fires [R, 05].

**Solution [I].**
1. The stock hole returns `{ sku: { status, onlyXLeft } }` for the product **and all its variants** (one POST, remote-cached 60 s, keyed by parent ID and store). The buy button and swatch disabled states read only from it; until it resolves the button is enabled and the server decides.
2. `addProductsToCart` `user_errors` are shown inline and trigger `refresh()` so the hole re-reads.
3. PLP badges accept up to one catalog revalidation period of staleness; a stale card leads to a PDP that says "sold out" (or to a real 404 through G6 when the product is hidden).
4. JSON-LD `availability` is rendered from the shell's product entry and refreshed by `cat_p_<id>` or the 1 h revalidation.

Prior art: BigCommerce Catalyst fetches inventory in a separate uncached query: https://docs.bigcommerce.com/developer/docs/storefront/catalyst/development/caching

#### G11. Invalidation storms on reindex, import and Magento deploy

**Why it bites.** 05 covers batching and collapse to `cat_p`. Not covered:

- A full flush (`cache:flush`, `setup:upgrade`) purges Varnish with a catch-all pattern. If the bridge forwards that as a hard expiry, Next.js and Magento are both cold at the same moment.
- Ordering: the Next.js refill can run before the indexer has written new prices. The deferred cleaner fires a second purge after the indexer run; a de-duplicator that remembers tags across windows would drop it.
- `refreshTags()` runs before every request; a slow Valkey adds latency to every page.
- `cacheTag` accepts 128 tags per call; a 48-item PLP entry with product, category and SKU tags fits, a "shop the look" page with many references may not.
- After a Next.js deploy all `use cache` entries are gone (keyed by build ID); a storm during warm-up multiplies origin load.

**Solution [I].**
1. Full flush → `revalidateTag('magento:all', 'max')`, at most once per 5 minutes; never `{ expire: 0 }`.
2. De-duplicate only inside one 2-5 s window.
3. Everything from Magento uses `'max'` (stale-while-revalidate) except single CMS document publishes.
4. Global semaphore of 8 concurrent cache-fill requests to Magento; a queue wait above 2 s serves stale.
5. `refreshTags()` reads one Valkey hash with a 200 ms timeout and falls back to the last known state.
6. Above 100 tags on one entry, tag the entry with the generic tag instead.
7. Imports run with indexers "on schedule"; the pipeline sets a Valkey flag `import:running` that makes the consumer collapse to one generic purge when the flag clears.
8. Alert on revalidation lag, dead letters and generic purges (05 §8).

Prior art: https://nextjs.org/docs/app/guides/how-revalidation-works

#### G12. Multi-store headers leaking between cached entries

**Why it bites.** Three caches key on store and currency: Varnish (headers `Store`, `Content-Currency`), Next.js (function arguments) and the proxy route cache (our own key). A call without a `Store` header returns the default store's data and is cached under whatever key the caller built. `next/root-params` is not available in Server Actions and Route Handlers [R, 07], so cart code needs another source for the store. 01 lists real cross-tenant leaks from root params mixed with `unstable_cache`.

**Solution [I].**
1. `magentoFetch(ctx, document, variables, policy)` where `ctx` is a branded `StoreContext { store, currency, website }`. There is no default and no ambient lookup. The wrapper throws if either header would be empty.
2. Pages obtain `ctx` from `next/root-params`. Actions and handlers obtain it from a request header `x-store` that **the proxy sets** from the host/prefix manifest; the proxy deletes any inbound `x-store` so it cannot be forged. The cart cookie also records its website, and a mismatch is an error.
3. Route-cache keys start with the store code.
4. No `unstable_cache` (C10).
5. Tests: a Vitest property test calls every exported reader with two stores and asserts different cache keys; a Playwright test alternates requests between two store views and asserts language and currency never cross.

Prior art: https://nextjs.org/docs/app/api-reference/functions/next-root-params

### D. Content across two systems

#### G13. CMS or Page Builder content that references deleted, disabled or renamed products

**Why it bites.** 04 drops missing products silently and runs a nightly report. Missing pieces:

- A product that was missing when the entry was filled has no entity ID, so no `cat_p_<id>` tag. When it is re-enabled, nothing invalidates the entry.
- SKUs are editable in Magento. A renamed SKU silently empties every block that references it.
- Category-keyed placements (04 §7.2) become orphans when the category is deleted.
- A campaign page goes live at 09:00 and its products are enabled at 09:05: the page launches with empty carousels and nobody is told.
- Legacy Page Builder HTML contains absolute links to the old domain, `{{widget}}` output with Luma markup, and links to products that no longer exist.

**Solution [I].**
1. References store `{ sku, id, nameSnapshot }`. Resolve by SKU; on a miss retry by ID and log a "SKU changed" warning.
2. Entries get `cat_p_<id>` for found products **and** `sku:<sku>` for every requested SKU. The in-house module emits `sku:<sku>` on product save, enable/disable and SKU change.
3. A block whose product list resolves to empty renders nothing, including its heading.
4. CMS `beforePublish` hook: resolve all SKUs and category UIDs against Magento and show the editor a warning list (missing, disabled, out of stock). Warn, do not block.
5. Nightly job: stale references and orphan placements written back to the CMS as a review list; a link check over legacy HTML.
6. Legacy renderer rewrites `href`s on the Magento host or old domain to relative storefront paths, and drops `data-content-type="products"` blocks.

Prior art: own design (extends 04 §5).

#### G14. Preview and draft across two systems

**Why it bites.**
- **[V]** Draft Mode makes every `'use cache'` function re-execute, so each autosave refresh in live preview also re-runs every Magento read, uncached.
- The docs' example uses a static shared secret in the URL, which ends up in logs and referrers.
- Live preview is a cross-origin iframe. If the CMS is on a different registrable domain, the draft cookie is a third-party cookie and browsers block it.
- Magento has no draft concept on Open Source: a disabled product cannot be fetched by GraphQL, so "preview the campaign page with tomorrow's products" is impossible.

**Solution [I].**
1. Host the CMS on a subdomain of the storefront's registrable domain (`cms.shop.example`), so the iframe is same-site. [T] Confirm the `__prerender_bypass` cookie attributes in the spike; run local preview over HTTPS.
2. The CMS mints a one-time preview token: HMAC over `path + store + exp` (5 minutes). `/api/draft` verifies it, checks that the document exists, redirects to the document's own path (not the query value) [V, same advice in the docs].
3. In draft mode, Magento reads go through a 30 s per-process memo so autosave does not hammer PHP. Debounce `RefreshRouteOnSave` to 1 s.
4. All draft-mode responses get `X-Robots-Tag: noindex`.
5. Magento-side preview is the staging environment. Product launches are prepared as enabled-but-not-visible-individually or in a hidden category; the CMS preflight (G13) reports what is not yet live. State this limit to editors up front.

Prior art: https://nextjs.org/docs/app/guides/draft-mode and https://payloadcms.com/docs/live-preview/server

#### G15. Sitemap, canonical, hreflang and robots ownership

**Why it bites.** Two systems own URLs. Magento can emit absolute canonical URLs, its own sitemap and robots text; the CMS has its own pages; `products` paging stops at 10,000 [R, 07]; staging sites get indexed.

**Solution [I].**
1. Next.js is the only emitter. Canonical = origin from the store manifest + path. Never print an absolute URL that came from Magento.
2. The in-house module adds `storefrontUrls(type, afterId, limit)` reading `url_rewrite` (07 option a). One enumeration feeds three consumers: sitemap, `generateStaticParams`, and the proxy's known-path set (G19).
3. Sitemap = Magento entities + CMS `listPaths()`, de-duplicated, minus anything `noindex`. A hand-written sitemap index route.
4. hreflang for Magento entities from one cached lookup per store; for CMS pages from CMS locales.
5. Disable Magento's sitemap cron and ignore its robots setting.
6. Non-production: `X-Robots-Tag: noindex` on every response, set in the proxy from an env variable, plus disallow-all in `robots.ts`.

Prior art: https://nextjs.org/docs/app/api-reference/functions/generate-sitemaps

### E. Links that Magento generates

#### G16. Base URL on the Next.js domain: PSP webhooks, transactional emails, admin links

**Why it bites.** 06 recommends setting the store base URL to the Next.js domain and mirroring Magento paths. Consequences nobody followed through:

1. **PSP modules build webhook and return URLs from the base URL.** Mollie and Adyen notifications would arrive at Next.js, not Magento, and orders would stay in "pending payment".
2. **Email links carry internal IDs.** The order link uses the entity ID (`sales/order/view/order_id/123`), while GraphQL filters orders by number. The confirmation link carries customer ID and key, while `confirmEmail` wants email and key.
3. **Newsletter confirm and unsubscribe links have no GraphQL equivalent** (02: no guest unsubscribe mutation).
4. **Admin links**: CMS "View page", the "Customer view" link and "Login as Customer" open storefront URLs that assume a PHP session.
5. **[T]** Whether Magento redirects requests on the API host to the base URL; I found no source on `web/url/redirect_to_base` for the `graphql` area.

A search also surfaced a claim that Adobe has "Email Path Settings" for headless sites; the Adobe store-URLs page I opened does not mention them **[V]**, so treat that as not available on Open Source.

**Solution [I].**
1. Keep 06's base-URL strategy, and add an explicit pass-through list in the ingress (before Next.js) that forwards PSP controller paths to Magento: for example `/mollie/checkout/webhook`, `/adyen/webhook`, and whatever the chosen module registers. Prefer configuring the absolute webhook URL on the `api.` host in the PSP dashboard when the module allows it. Contract test: a sandbox payment moves the order to "processing".
2. The in-house module overrides the dozen core email templates so links use storefront-shaped URLs: `/account/orders/<increment_id>`, `/account/confirm?email=...&key=...`, `/account/reset-password?token=...`. Mirror the legacy Magento paths as redirects for emails already sent.
3. The module adds two mutations, `confirmNewsletterSubscription(id, code)` and `unsubscribeNewsletter(id, code)`, wrapping the existing subscriber model. Next.js pages at the email paths call them.
4. "Login as Customer": core has `generateCustomerTokenAsAdmin(customer_email)`, which requires the customer's "Allow remote shopping assistance" flag **[V]**. Add an admin button that opens `/api/impersonate?t=<JWT signed with a shared secret, 60 s>`; the handler verifies it, calls the mutation with an integration token, and sets a session flagged `impersonated` (visible banner; password change and saved-payment actions blocked).
5. Remove or re-point the other admin "view" links in the same module.
6. E2E test: trigger every transactional email against a mail catcher (DDEV ships Mailpit), extract every link, request it, assert no 404.

Prior art: https://developers.front-commerce.com/docs/3.x/extensions/e-commerce/magento2/how-to/rewrite-email-url and https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/generate-token-as-admin/

### F. Compliance and analytics

#### G17. GDPR consent, GTM, server-side tagging

**Why it bites.**
- The common App Router advice is to read the consent cookie in a Server Component to avoid a banner flash. In the root layout that is a `cookies()` read on every page (G1).
- Consent Mode v2 needs the "default denied" call to run before the tag loads; an inline script plus a nonce CSP conflicts with G3.
- **[V]** `@next/third-parties` is still marked experimental. It has `gtmScriptUrl` for a server-side tagging host.
- Server-side purchase events sent from Magento ignore consent unless consent is stored with the order.
- `view_item` fired from the shell reports the guest price to analytics for group customers.

**Solution [I].**
1. Consent banner is a client component that reads `document.cookie` after hydration. The static shell contains one small external script file (hashable, no nonce) that sets Consent Mode defaults to denied; GTM loads after it. No tags fire before a choice.
2. Wrap `@next/third-parties` `GoogleTagManager` in one local component so it can be swapped; point `gtmScriptUrl` at a first-party tagging subdomain.
3. One typed `track()` module is the only writer to `dataLayer`. Commerce events fire from client islands with data from the holes (final price, cart from the action result), not from the shell.
4. At `placeOrder`, the action stores the consent state on the quote (custom attribute via the in-house module). Any server-side forwarding from Magento reads it.
5. Client and server `purchase` events share `transaction_id` (G8).
6. Bot protection widget (Turnstile) is treated as strictly necessary and loads only on forms (C16).

Prior art: https://developers.google.com/tag-platform/security/guides/consent and https://nextjs.org/docs/app/guides/third-party-libraries

### G. Operations

#### G18. Magento down, slow or in maintenance mode

**Why it bites.**
- Maintenance mode returns 503 with an HTML body to storefront traffic; whether `/graphql` behaves the same was not found in any source **[T]**. A wrapper that calls `response.json()` first will throw a parse error and hide the real cause.
- 2.4.9 also returns 4xx for some GraphQL errors [R, 06].
- A hole that fails after the shell is flushed cannot change the status code.
- Crawlers that skip the shell get a blocking render [R, 01]; with Magento down that is a 500, which Google treats worse than a 503.
- `next build` prerenders against Magento; if Magento is in maintenance, the storefront cannot be deployed.
- Whether `use cache` keeps the last good entry when a background refresh throws is only documented for ISR [R, 05] **[T]**.

**Solution [I].**
1. `magentoFetch` reads status and content type before parsing and maps to typed errors: `Maintenance` (503), `Upstream` (5xx, timeout, non-JSON), `GraphQL` (by `extensions.category`), `NotFound`.
2. Circuit state `magento:status = ok | degraded | down` in Valkey, written by the breaker and by a 15 s health probe.
3. Behaviour by state:
   - Catalog and CMS keep serving from the Next.js cache and Varnish grace. Never return 503 for a cached catalog page.
   - Every hole is wrapped in a `catchError` boundary [V] with a designed fallback: price "unavailable", stock unknown, cart badge empty.
   - `down`: add-to-cart and checkout entry are disabled with a banner; the proxy answers `/checkout/**` with a 503 page and `Retry-After`.
   - `down` and the request is from a crawler and the path has no cached shell: proxy returns 503 + `Retry-After: 300`.
4. Planned Magento maintenance: the deploy pipeline sets `magento:status=down` first, so the storefront degrades on purpose.
5. Keep `generateStaticParams` small (one sentinel entry per route in CI builds, top-N only in production builds) so a build depends on few Magento calls; retry the build step.

Prior art: https://developers.google.com/search/docs/crawling-indexing/http-network-errors and https://nextjs.org/docs/app/getting-started/error-handling

#### G19. Rate limiting and bots reaching uncached GraphQL

**Why it bites.** Every uncacheable path is one PHP bootstrap (150-300 ms at best [R, 02]). Vectors nobody closed:

- Random URLs: each unknown path is one `route` call. Negative caching does not help against unique URLs.
- Filter permutations and deep pages on PLPs; free-text search; autocomplete on built-in OpenSearch (one uncached query per keystroke).
- Cart creation by bots (quote table growth), coupon guessing, review and newsletter spam.
- All Magento-side limits see one client IP, the BFF [R, 06].

**Solution [I].** Four layers:

1. Edge/WAF: block known bad bots; robots rules for facets (07).
2. Reverse proxy: per-IP request limits on `/search`, `/api/*` and POSTs.
3. `proxy.ts` + Valkey token buckets by route class (unknown-URL lookups, filtered listings, search, cart creation, login, coupon). Use `rate-limiter-flexible`; it supports Redis-compatible stores.
4. Known-path set: load the `storefrontUrls` enumeration (G15) into a Valkey set per store, updated by the `url_rewrite` webhook. A path not in the set and not a CMS path is answered 404 **without** calling Magento. If the set is older than its freshness limit, fall back to `route` under the layer-3 limit.

Also: autocomplete goes through a Route Handler with 250 ms client debounce, minimum 3 characters, and a 60 s remote cache on the normalised query; carts are created only on first add and only after the bot check on suspicious sessions; a global concurrency cap towards Magento (G11).

Prior art: https://github.com/animir/node-rate-limiter-flexible and https://github.com/yireo/Yireo_GraphQlRateLimiting

#### G20. Magento upgrades that change the GraphQL schema or its behaviour

**Why it bites.** Mage-OS patches only the latest branch [R, 02], so upgrades are forced and frequent. The schema diff proposed in 02 and 05 catches removed fields but not behaviour changes: the `placeOrder` error shape changed three times, HTTP status codes changed in 2.4.9, error `category` values disappeared in 2.4.6 [R, 06]. PSP modules change their schema on `composer update` too.

**Solution [I].**
1. Committed `schema.graphql` from our own instance. CI: `graphql-inspector validate` (our documents against the schema) and `diff` with usage awareness, so only changes that touch our operations fail the build. [T] Check flag names against the installed version.
2. A **behaviour contract suite** (Vitest, real seeded Magento, see G21) that asserts the things types cannot: error categories and codes for cart-not-found, inactive cart, out of stock, wrong password; `placeOrder` failure shapes; `route` redirect codes; presence of `X-Magento-Cache-Id`; cache tags on GET responses.
3. Zod parsing at the boundary for cart, checkout and order responses only; tolerant reading elsewhere.
4. A weekly scheduled job runs both against a branch with the newest Mage-OS and module versions, so an upgrade is a known quantity before it is urgent.
5. Use only non-deprecated fields (02).

Prior art: https://the-guild.dev/blog/ci-ci-graphql-inspector

#### G21. Testing strategy

**Why it bites.** The reports name tools (Vitest, MSW, Playwright) but not what each layer proves. Two specific traps: `next dev` does not prerender, so static-shell bugs appear only in `next build`; and `next build` needs a GraphQL backend, so CI needs one on every pull request.

**Solution [I].**

| Layer | Runs | Proves | Backend |
|---|---|---|---|
| Static | every PR | types, lint, documents valid against committed schema | none |
| Unit (Vitest) | every PR | filter canonicalisation, tag derivation, error mapping, cart reducer, route resolver order | none |
| Wrapper integration (Vitest + MSW `graphql` handlers) | every PR | `magentoFetch` branches: HTML 503, 200 with `errors`, partial data, timeout, 4xx | MSW |
| Build + shell tests (`next build`, `@next/playwright` `instant()`) | every PR | static shell exists for each page type; no stray `cookies()` | **fixture server** |
| Behaviour contract (G20) | nightly, and on any Magento change | Magento still behaves as the storefront assumes | seeded Magento |
| E2E (Playwright vs `next start`) | nightly, and before release | browse, filter, add, guest and customer checkout with an offline payment method, login/logout leak (G2), status codes (G6), store leak (G12), email links (G16), edit-product-then-see-change (webhook path end to end), axe checks | seeded Magento |
| PSP sandbox E2E | nightly | redirect return, cancel, different-browser return (G8) | seeded Magento + PSP test mode |
| Load (k6) | before launch, then monthly | uncached PLP, PDP price/stock, cart under the semaphore | staging |

Details:
- **Fixture server**: a small Node HTTP server that replays recorded GraphQL responses keyed by operation hash + variables + `Store` header. Recorded from the seeded Magento with one command. MSW inside the Next.js server process is avoided for build and E2E because it has to be wired through `instrumentation.ts` and does not cover the build.
- **Seeded Magento**: Mage-OS sample data plus a module `Vendor_E2eFixtures` (data patches) that creates fixed entities: a customer per group, one coupon, one out-of-stock simple, one configurable with a sold-out child, a 301 and a 302 rewrite, a disabled product, a group price. Tests refer to these by fixed SKU.
- `elgentos/magento2-playwright` targets Hyvä storefronts and cannot be reused, but its scenario list is a good checklist.

Prior art: https://mswjs.io/docs/api/graphql and https://github.com/elgentos/magento2-playwright

#### G22. CI/CD and environment parity

**Why it bites.**
- Prerendered shells are baked from whichever Magento and CMS the build talked to. "Build once, promote the image" ships staging content to production for one revalidation period. **[V]** Next.js supports one image across environments only for values read at request time.
- `NEXT_PUBLIC_*` values are inlined at build.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` and `deploymentId` are build-time inputs [V].
- Every deploy starts with an empty `use cache` store [R, 01, 05].
- `X-Magento-Cache-Id` and the GET/POST split only behave correctly with Varnish in front [R, 02], so an environment without Varnish tests different code paths.
- Deploy order between Magento, the in-house module, the CMS and the storefront is undefined.

**Solution [I].**
1. One build **per environment**, run in that environment's network against its Varnish. PR builds use the fixture server (G21).
2. No environment-specific `NEXT_PUBLIC_*`. Public config (GTM ID, PSP client key, media host) is read on the server and passed down from the root layout.
3. Pipeline sets `deploymentId` = git SHA and injects the encryption key from the secret store at build.
4. Blue/green: start new containers, warm the top-N URLs at concurrency 4-8, switch traffic, drain the old ones for 30 s so `after()` callbacks finish [V].
5. Order of change: expand/contract. Magento schema additions deploy first; the storefront starts using them next; removals last. The behaviour contract suite gates Magento deploys.
6. Varnish, Valkey, RabbitMQ and the queue consumer exist in every environment, including local.
7. The revalidation bridge supports several target URLs with one HMAC secret each, so staging Magento can feed staging and preview storefronts.
8. Preview deployments per PR share the staging Magento and CMS, read-only, with `noindex` (G15).

Prior art: https://nextjs.org/docs/app/guides/self-hosting

#### G23. Local development on Apple Silicon with Rancher Desktop

**Why it bites.** **[V]** DDEV's docs for Rancher Desktop say only: choose the Docker engine, turn Kubernetes off; it "has automated testing with DDEV". They say nothing about ports, mounts or memory. The seams below are from experience with this stack **[I/T]**:

| Seam | Symptom | Fix |
|---|---|---|
| Project folder name contains a space and a dot | DDEV derives the project name (and hostname) from the folder; invalid hostname | Put Magento in a subfolder such as `backend/` and run `ddev config --project-name=m2next`; quote paths in scripts |
| Ports 80/443 | DDEV router cannot bind unless Rancher Desktop has administrative access enabled | Enable it, or set DDEV's global router ports to 8080/8443 |
| Custom Docker socket | Tools that assume the Docker Desktop socket fail | DDEV honours `DOCKER_HOST`; keep it exported in the shell that runs `ddev` |
| TLS trust | Next.js on the host rejects DDEV's mkcert certificate ("unable to verify the first certificate") | `NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem"` in `.env.development.local` |
| `next/image` and local addresses | Images from `*.ddev.site` (resolves to 127.0.0.1) are refused; Next 16 blocks local IPs by default [R, 07] | `images.dangerouslyAllowLocalIP: true` only when `NODE_ENV=development` |
| Magento → Next.js webhook | Container cannot reach the host dev server | Target `http://host.docker.internal:3000/api/revalidate` |
| Queue consumer | Revalidation never fires locally | Run the `next.revalidate` consumer as a DDEV `web_extra_daemons` entry; run cron |
| Varnish | Local differs from production | Add the DDEV Varnish add-on; point `MAGENTO_GRAPHQL_URL` at the Varnish hostname |
| Images for amd64 only | Slow emulation | Use multi-arch images only (OpenSearch, Valkey, Varnish, RabbitMQ, MariaDB all publish arm64) |
| Memory | OpenSearch or PHP killed | Rancher Desktop VM: 10 GB RAM, 4+ CPUs, VZ + virtiofs |
| Node version | Mismatch between repos on the same machine | `.nvmrc` with 24; `corepack` for pnpm 12 |

Run Next.js and the CMS app on the host, not in containers (Turbopack's disk cache is much faster on the native file system). Postgres for the CMS can be a second DDEV project or a small compose file.

Prior art: https://docs.ddev.com/en/stable/users/install/docker-installation/

### H. Smaller seams that still cause bugs

| # | Seam | Why it bites | Fix [I] |
|---|---|---|---|
| G24 | Internal typed routes reachable directly | Duplicate content, and a way around redirects | Proxy 404s any inbound path with an internal prefix (C2) |
| G25 | PII in traces | GET GraphQL URLs contain variables (search terms, email in `isEmailAvailable`) | Disable the default fetch span (05); custom span records operation name and hash only |
| G26 | Media links in legacy HTML | `{{media url=}}` and absolute Magento media URLs bypass the image pipeline and the `remotePatterns` allow-list | Legacy renderer rewrites all `img` sources through the image loader; media host is the only allowed remote pattern |
| G27 | Tax display across borders | Cache ID includes the customer tax rate; guests see the default-country rate | State "incl. VAT, final price at checkout" for guests; never compute totals in the frontend (06) |
| G28 | Draft and impersonation cookies on a shared device | Editor or support agent leaves a session open | Banner with exit button on every page; 1 h maximum lifetime |
| G29 | Quote growth from abandoned guest carts | `quote` table bloat slows cart queries | Lazy cart creation (06) + Magento's quote cleanup cron enabled with the 30-day lifetime |

---

## Part 3 - What this adds to the plan

### Additions to the in-house Magento module (beyond the revalidation bridge in 02 and 05)

1. `storefrontUrls(type, afterId, limit)` enumeration (G15, G19).
2. `orderByCartId(cart_id)` (G7).
3. `confirmNewsletterSubscription`, `unsubscribeNewsletter` (G16).
4. Email template overrides with storefront-shaped links (G16).
5. Admin "Login as Customer" button that opens the signed storefront URL (G16).
6. Consent attribute on quote and order (G17).
7. Extra tags from the bridge: `sku:<sku>` on product events, `magento:all` on full flush, generic `cat_p` after the catalog-rule cron, `url_rewrite` change events for the route cache (G9, G11, G13).
8. A separate `Vendor_E2eFixtures` module, never installed in production (G21).

### Spikes to run before committing (each is a [T] above)

1. `/graphql` response in Magento maintenance mode: status, content type, body (G18).
2. Does a `use cache` entry stay served when its background refresh throws? (G18)
3. Tags emitted by a catalog-rule reindex, a special-price date boundary and an MSI stock flip on Mage-OS 4.0 (G9, G10).
4. Cart reuse across store views of one website on 2.4.9 (G5).
5. Draft-mode cookie in a same-site, cross-origin iframe with `cacheComponents` on (G14).
6. PSP webhook and return URL construction with the base URL on the storefront domain, for the chosen PSP (G16).
7. `experimental.sri` with Turbopack and Cache Components on 16.4.6 (G3).
8. Whether Magento redirects API-host requests to the base URL (G16).

## Sources opened for this document (2026-11-19)

- Next.js project structure, private folders - https://nextjs.org/docs/app/getting-started/project-structure
- Next.js self-hosting (version skew, encryption key, `after`, environment variables) - https://nextjs.org/docs/app/guides/self-hosting
- Next.js Draft Mode - https://nextjs.org/docs/app/guides/draft-mode
- Next.js Content Security Policy - https://nextjs.org/docs/app/guides/content-security-policy
- Next.js third-party libraries - https://nextjs.org/docs/app/guides/third-party-libraries
- Next.js error handling (`catchError`) - https://nextjs.org/docs/app/getting-started/error-handling
- DDEV Docker providers - https://docs.ddev.com/en/stable/users/install/docker-installation/
- Adobe store URLs - https://experienceleague.adobe.com/en/docs/commerce-admin/stores-sales/site-store/store-urls
- Adobe `generateCustomerTokenAsAdmin` - https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/generate-token-as-admin/
- The Guild, GraphQL Inspector in CI (search result, not opened) - https://the-guild.dev/blog/ci-ci-graphql-inspector
- elgentos Playwright suite (search result, not opened) - https://github.com/elgentos/magento2-playwright

Cited from memory, not opened today: web.dev SameSite article, Google Search Central HTTP status guidance, Google consent mode guide, MSW GraphQL API page, `rate-limiter-flexible` repository. Check them before quoting.
