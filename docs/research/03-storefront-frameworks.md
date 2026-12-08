# 03 — Existing headless storefront solutions for Magento 2: build vs adopt

Research date: 2026-11-19. Version numbers and dates below were read on that day from npm, the GitHub API, raw repository files and vendor docs. Each row is marked **[V]** (verified on a primary source, URL in Sources) or **[U]** (could not be confirmed; treat as unverified). Anything under "Inference" or "Recommendation" is my own judgement.

Baseline for comparison: the latest stable Next.js is **16.4.6** (published 2026-11-09), with 16.5 in canary **[V]**. Any candidate should be judged against App Router + React Server Components + `cacheComponents: true` (the Next.js 16 successor to `experimental.ppr`).

---

## 1. Verdict in one paragraph

**Build custom on plain Next.js 16 (App Router, Cache Components), and borrow patterns rather than code from four reference projects.** No maintained product today combines "Magento 2 GraphQL" with "App Router / RSC / PPR":

- The only serious open Next.js + Magento framework, GraphCommerce, is still on the **Pages Router** with MUI/Emotion and Apollo Client, and is under the **Elastic License 2.0** with a licence-key clause.
- Alokai's Magento integration and its Next.js storefront are **enterprise-only** since September 2024.
- Adobe's drop-ins are **licensed only to Adobe Commerce as a Cloud Service / Commerce Optimizer customers** and are Preact client components.
- Vercel's Next.js Commerce template was **archived on 2026-10-20** and never had a Magento provider in its current form.
- Every App Router + Magento starter on GitHub has fewer than 20 stars.

The best-in-class reference architectures (Vercel Shop, BigCommerce Catalyst, Shopify Hydrogen) are MIT-licensed and target other backends, so their patterns can be transplanted onto Magento's GraphQL API.

---

## 2. Comparison table

| Solution | Current version / last release | Licence | Framework + rendering | Health signal | Magento coverage |
|---|---|---|---|---|---|
| **GraphCommerce** (Reach Digital) | Stable `10.0.3` (2026-01-07); `11.0.0-canary.56` (2026-11-06) **[V]** | Elastic License 2.0; "Pro" €1,000/yr (Open Source) or €2,500/yr (Adobe Commerce) per its README **[V]** | Next 16.2.6, React 19.2, **Pages Router**, MUI 7 + Emotion, Apollo Client 4, GraphQL Mesh **[V]** | 364 stars, 91 forks, pushed 2026-11-18, active canary **[V]** | Broadest of any open project |
| **Alokai** (ex Vue Storefront) | Alokai `2.5.6`; `@vsf-enterprise/magento-api 12.0.3`; storefront on `next 16.4.5` **[V]** | Magento integration "only available as part of our Enterprise offering" **[V]** | Next.js or Nuxt + Node middleware + Unified Data Layer. App Router use **[U]** | Public `vuestorefront/magento2`: 171 stars, last public npm release `6.3.0` on 2024-12-12 **[V]** | Products, cart, auth, users, wishlist, checkout |
| **Adobe PWA Studio / Venia** | `v14.5.2` (2026-11-03) **[V]** | OSL-3.0 / AFL-3.0 **[V]** | React **17** (`@magento/venia-ui` peer `~17.0.1`), webpack, client-rendered SPA + UPWARD **[V]** | 1,082 stars; releases are compatibility/bug fixes only **[V]** | Good B2C coverage, dated stack |
| **Adobe EDS storefront + drop-ins** | `@dropins/tools 3.0.0` (2026-11-03), `@dropins/storefront-cart 3.4.1` (2026-11-04) **[V]** | Proprietary Drop-in License Agreement; boilerplate is Apache-2.0 **[V]** | Vanilla JS blocks on Edge Delivery; drop-ins render through a Preact-based `render` helper **[V]** | Monthly release suites through 2026 **[V]** | Requires ACCS or Commerce Optimizer licence + compatibility package **[V]** |
| **Vercel Next.js Commerce** | Archived 2026-10-20, "template is deprecated", moved to `vercel/shop` **[V]** | MIT | App Router, Shopify only | 14.3k stars, read-only **[V]** | None |
| **Front-Commerce** | `3.21` (2026-06-04) **[V]** | Proprietary; price not published (Capterra lists "from €20,000") **[U]** | Remix / React Router lineage, React 19 since 3.18 **[V]** | Roughly six-weekly releases to mid-2026 **[V]** | Magento 2 connector exists |
| **ScandiPWA** | `6.4.0` (2024-07-31) is the last tagged release **[V]** | OSL-3.0 | React 18.2 client-rendered SPA installed as a Magento theme **[V]** | 547 stars, **536 open issues**, no release in 16 months **[V]** | Wide but stale |
| **Daffodil** | `v0.94.1` (2026-08-24), still 0.x **[V]** | MIT | **Angular 21** **[V]** | 466 stars, active **[V]** | Driver-based Magento support |
| **Deity Falcon** | Repo `deity-io/falcon` returns 404; Packagist package frozen since 2020 **[V]** | — | — | Dead | — |
| **Hyva** (not headless) | Theme free and open source since 2025-11-10 **[V]** | OSL-3.0 + AFL-3.0 for the theme; add-ons proprietary **[V]** | Magento PHP templates + Tailwind + Alpine.js | Very active ecosystem | 100% (it is Magento) |

---

## 3. Notes per solution

### 3.1 GraphCommerce — closest thing to "adopt", but the wrong architecture for this brief

Verified facts:

- The example apps (`examples/magento-graphcms`, `examples/magento-open-source`, `examples/magento-storyblok`) contain a `pages/` directory and no `app/` directory. The canary.48 release notes explicitly say the examples use `next@16.2.6` on the Pages Router.
- The roadmap lists "Upgrade to React 19 + Next.js app router support" under **Researching / Considering**. React 19 shipped in v10; App Router has not.
- GraphCommerce 10 (2025-12-29) brought Next 16, React 19, MUI 7, Turbopack compatibility and Apollo Client 4. GraphCommerce 11 canary requires Node >= 22.
- CMS: Hygraph is the default (`@graphcommerce/hygraph-ui`, `hygraph-dynamic-rows`); a Storyblok example now exists on canary; a "no CMS" example uses Magento CMS pages. Magento Page Builder rendering is a **Pro** (paid) feature, as are "Cache Notify" revalidation, private pricing and multi-cart.
- Licence: `LICENSE.md` is Elastic License 2.0, including "You may not move, change, disable, or circumvent the license key functionality". I could not confirm the date of any licence change; only the current text is verified.
- Pricing is inconsistent across primary sources: the README says the Open Source licence is €1,000/yr and Adobe Commerce €2,500/yr for Pro; the pricing page says Magento Open Source use is free and Adobe Commerce requires a paid per-instance Enterprise licence.

Inference: adopting it means no RSC, no PPR, no `use cache`, a runtime CSS-in-JS stack (Emotion) that is poorly suited to Server Components, and a client-side Apollo cache. Its strength is breadth: `@graphcommerce/magento-cart-*`, `magento-customer`, `magento-product-configurable|bundle|downloadable|grouped`, `magento-wishlist`, `magento-review`, `magento-compare`, `magento-payment-braintree|paypal|adyen`, `mollie-magento-payment`, `magento-cart-pickup`, `algolia-products`. Use those packages and their changelogs as a **coverage checklist and bug catalogue**, not as a dependency. Because of ELv2, read for behaviour; do not copy source.

### 3.2 Alokai

Verified: on 2024-09-02 Alokai announced that "there will be no Open Source storefront available for the new Magento projects", made the Next.js and Nuxt boilerplates private, and moved middleware/SDK from MIT to BSD-3. The docs state the Magento integration is enterprise-only. The public `vuestorefront/magento2` repository (MIT per the GitHub API) has had no public npm release since December 2024.

Inference: Alokai is a middleware-plus-unified-data-model product priced for enterprise. The extra Node middleware hop duplicates what RSC already gives us (server-side GraphQL calls with secrets kept on the server). Not recommended. The old MIT `packages/api-client/src/api/*` query files remain a legitimately reusable source of Magento GraphQL documents.

### 3.3 Adobe PWA Studio and Edge Delivery drop-ins

- PWA Studio is alive but frozen in time: React 17, webpack, client-side rendering. Releases in 2025-2026 are PHP 8.4/8.5 compatibility, Node bumps and fixes. Every release from 14.0.1 to 14.5.2 repeats the same known issue: a logged-out customer's cart ID persists in local storage and is handed to the next guest. Adobe has published no end-of-life notice that I could find; "maintenance mode" is an inference from the release content.
- **Can drop-ins be used inside Next.js?** Technically partly, practically no. Adobe's licensing page says drop-ins are "available exclusively to customers with active Adobe Commerce as a Cloud Service or Adobe Commerce Optimizer licenses" and "are not available for other Adobe Commerce deployment types or standalone usage". They also require the Storefront Compatibility Package on the backend, and the PDP drop-in needs Catalog Service. They mount into a DOM node through a Preact-based `render` helper, so inside Next.js they would be client-only islands with no SSR, no RSC and no PPR. For Magento Open Source or Mage-OS they are not licensed at all.

### 3.4 Vercel Commerce, Vercel Shop and open-source starters

- `vercel/commerce` was archived on 2026-10-20. Its README lists community providers (BigCommerce, Medusa, Saleor, Shopware, Swell, Wix and others) but not Magento or Adobe Commerce. The only Magento adapter I found for the old provider architecture is `fibonacid/nextjs-commerce-magento` (15 stars, last push 2021-01).
- Its successor `vercel/shop` (MIT, version `2026.11.2`, Shopify-only) is the most current reference for Next.js 16: `next 16.4.6`, `react 19.3.1`, Tailwind 4, and `next.config.ts` with `cacheComponents: true`, `partialPrefetching: true`, `reactCompiler: true`.
- GitHub searches (several queries, 2026-11-19) for Next.js + Magento starters:

| Repo | Stars | Last push | Stack | Comment |
|---|---|---|---|---|
| `o0mohd0o/magento-headless` | 14 | 2026-08-28 | Next 16.2.7, React 19.2.4, Tailwind 4, Magento OS 2.4.9 | No licence file. Renders Magezon Page Builder JSON through a GraphQL bridge |
| `ocodecommerce/headora` | 3 | 2026-11-06 | Next 15.1.2, React 19 | Hybrid checkout via `/api/handoff`; README inconsistent (mentions `pages/`); licence unclear |
| `michaelkuhlman/headless.michael-kuhlman.com` | 0 | 2026-10-22 | Next ^16.4, `cacheComponents: true`, `partialPrefetching: true`, Mage-OS | No licence; a personal demo, but proves the combination works behind nginx + Cloudflare |
| `storefront-foundation/react-storefront` | 842 | 2023-03-06 | Pages Router era | Abandoned |
| `thehorse2000/magento2-nextjs`, `faiz9102/nextjs-store` | 0-1 | 2026-03 | — | Hobby projects |

Inference: there is nothing to fork. The top two are useful to skim for ideas (Page Builder JSON-to-React, checkout handoff), nothing more.

### 3.5 Hyva — the "why not headless at all" baseline

Verified (Hyva announcement, 2025-11-06): the Hyva Theme was relicensed to OSL-3.0 + AFL-3.0 and became free from 2025-11-10. Still paid: Hyva UI €250 per store, Hyva Checkout €1,000, Hyva Commerce €3,000/yr, Hyva Enterprise €7,500 first year then €5,000/yr.

Inference — what you gain with Hyva: every Magento feature and third-party module works through layout XML and compatibility modules; one deployment; native Page Builder; a large agency ecosystem; a fraction of the engineering cost. What you lose: React and the Next.js rendering model (static shell + streamed dynamic holes, instant client navigations), fine-grained edge caching beyond Varnish full-page cache, freedom to compose non-Magento content sources, and most of the scope for a distinctive, animation-rich front end. The request explicitly asks for Next.js at full potential, so Hyva is ruled out by brief rather than by merit. It remains the honest fallback, and **Hyva Checkout is a credible phase-1 checkout** if the headless checkout slips (see section 6).

---

## 4. Reference architectures worth copying

### 4.1 Vercel Shop (MIT) — the Next.js 16 caching model

Verified from its docs and config:

- Public-data reads use Cache Components and cache tags; cart, session and customer data are request-scoped and never enter a public cache; mutations are not cached.
- Results that vary by filter, search or pagination may be shared only if **every varying input is part of the cache key**; locale context (`{ country, language }`) is passed as an explicit argument of the cached function.
- **Cart mutations go to a route handler (`POST /api/cart`) through the proxy, not Server Actions**, and return the updated cart; they do not invalidate the catalogue cache.
- Webhooks (`POST /api/webhooks/shopify`) invalidate tagged caches; a manual `/api/revalidate` covers content with no webhook.
- A read wrapper (`assertStorefrontOk`) throws on missing data, throttling or server errors, and logs partial-data GraphQL errors; missing resources return `null`/`undefined` rather than throwing.
- Ships an "answer engine" surface: Markdown representations, `/llms.txt`, Schema.org data, sitemap, plus agent skills in `.agents/skills/`.

### 4.2 BigCommerce Catalyst (MIT) — the most transferable commerce architecture

Verified from `core/package.json`, `core/proxy.ts`, `core/client/*` and docs (version `1.15.0`, 2026-11-13):

- `next ~16.4.3`, `react 19.1.7`, `next-auth 5.0.0-beta.30`, `next-intl ^4.6.1`, `gql.tada ^1.8.10`, `@conform-to/react` + `zod`, Tailwind 3.4, Node 24.
- **Composed proxy pipeline**: `composeProxies(withUcpProxy, withAuth, withAnalyticsCookies, withIntl, withChannelId, withGraphqlProxy, withRoutes)`. `withRoutes` resolves arbitrary URLs to entity routes with a KV-backed route cache and strips tracking parameters from the cache key.
- **Guest vs customer fetch policy**: cacheable data is cached for guests (`next: { revalidate }`, default 3600 s via `DEFAULT_REVALIDATE_TARGET`) and fetched `no-store` when a customer access token is present; cart data is always `no-store`. Inventory is fetched in a separate uncached query.
- Cart ID and customer access token live in the Auth.js session (including an **anonymous session**); the login mutation takes the guest cart ID so the server merges carts.
- Server actions rethrow Next.js redirects from `catch` blocks (a real bug they fixed in 1.14).
- Catalyst does **not** set `cacheComponents` in `next.config.ts` as of 1.15.0. It is a reference for structure, not for PPR.
- **Makeswift** lives on a separate `integrations/makeswift` branch (`@bigcommerce/catalyst-makeswift 1.15.0`, `@makeswift/runtime 0.29.3`). Pattern: each editable component is a thin wrapper registered with the Makeswift runtime in a `*.makeswift.tsx` file, all imported from one `makeswift/components.ts`. Note that `@makeswift/runtime 0.29.3` declares a peer of `next ^15.0.0` while Catalyst runs it on 16.4 — check before adopting.

### 4.3 Shopify Hydrogen (MIT, `@shopify/hydrogen 2026.10.3`, React Router 7)

- Named cache strategies: `CacheShort()` (max-age 1, SWR 9), `CacheLong()` (max-age 3600, SWR 82800), `CacheNone()`, `CacheCustom()`. Customer Account API data is never cached.
- Cart abstraction: `cartGetIdDefault` / `cartSetIdDefault` read and write a `cart` cookie, and a server-side cart object is injected into every request. The cart is progressive-enhancement first (plain forms), with optimistic UI layered on top.

---

## 5. Recommendation: what to borrow, precisely

Build one Next.js 16.4 App Router app. Borrow:

1. **Config and caching (Vercel Shop)**: `cacheComponents: true`, `reactCompiler: true`, `partialPrefetching: true`; `'use cache'` + `cacheTag` + `cacheLife` on every public read; store view / currency / customer-group passed as explicit function arguments so they are part of the cache key.
2. **Data layer (Catalyst + Vercel Shop)**: a single `magentoFetch()` wrapper with a mandatory cache policy per call, typed documents via `gql.tada` (or GraphQL Codegen client preset) against the store's own introspected schema, React `cache()` for per-request memoisation, an `assertOk` helper that separates "not found" from transport/GraphQL errors.
3. **Routing (Catalyst)**: a composed `proxy.ts` pipeline; a `withRoutes` equivalent that calls Magento's `route(url:)` query, caches the result in KV/Redis, strips tracking parameters, and rewrites to `/product/[uid]`, `/category/[uid]`, `/cms/[id]` or issues Magento URL-rewrite redirects.
4. **Cart (Vercel Shop + Hydrogen)**: masked cart ID in an httpOnly cookie; mutations through a `POST /api/cart` route handler that returns the full cart; optimistic UI with `useOptimistic`; cart never in a shared cache; `mergeCarts` on login.
5. **Auth (Catalyst)**: customer token held server-side in an encrypted session (Auth.js credentials provider or a small `jose`-based session), anonymous session for guests, redirect to sign-out on `graphql-authorization` errors.
6. **Invalidation**: a small Magento module that posts entity-change webhooks to `/api/revalidate` mapping to `revalidateTag('product:<sku>')`, `category:<uid>`, `cms:<id>` (GraphCommerce sells this as "Cache Notify"; Vercel Shop does it with Shopify webhooks).
7. **Hydrogen-style named cache profiles** as `cacheLife` profiles (`catalog`, `content`, `nav`, `price`).
8. **GraphQL documents**: start from Magento's own schema docs; consult `vuestorefront/magento2` (MIT) query files and the GraphCommerce package list as a coverage checklist. Do not copy GraphCommerce (ELv2) or PWA Studio (OSL-3.0) source into the codebase.
9. **CMS editing pattern (Catalyst + Makeswift)**: the "thin registered wrapper" pattern applies to whichever visual CMS is chosen in report 04.
10. **Quality scaffolding**: Catalyst's Playwright E2E suite layout, `next-intl`, `conform` + `zod` forms, and agent skills / `AGENTS.md` conventions from both repos.

---

## 6. Honest drawbacks of going custom

- **You own all Magento coverage.** Six product types, configurable-option edge cases, tier/customer-group pricing, MSI stock, coupons and cart rules, gift cards/store credit (Adobe Commerce), reviews, wishlist, compare, newsletter, returns, B2B. GraphCommerce needed years and dozens of packages for this.
- **Checkout and payments are the highest risk.** Each payment module (Adyen, Mollie, Braintree, PayPal, Stripe) needs its own front-end integration and 3-D Secure flow; Magento modules that only ship Luma/Hyva templates do nothing headless. Mitigation: phase 1 can hand the cart to a Magento-rendered checkout (Hyva Checkout, €1,000) and replace it later.
- **No vendor upgrade path.** Magento GraphQL schema changes per release (2.4.7 to 2.4.9 added and deprecated fields) and Next.js caching semantics have changed in each of the last three majors. You carry both.
- **Third-party Magento extensions rarely expose GraphQL.** Budget for writing resolvers.
- **No community, no ready-made components**, and a larger QA surface (the PWA Studio guest-cart leak is the kind of bug you must find yourself).
- **Time to first revenue is longer** than Hyva by a wide margin.

Why it is still the right call: the alternatives either cannot deliver the stated goals (RSC/PPR), are not licensed for Magento Open Source/Mage-OS, or cost enterprise money for an extra middleware tier.

---

## 7. Open questions

- Magento edition: Open Source/Mage-OS or Adobe Commerce? This decides whether GraphCommerce's paid tier or Adobe drop-ins are even options and which features (gift cards, store credit, B2B) are in scope.
- Is a hybrid phase-1 checkout acceptable?
- Hosting target (Vercel vs self-hosted Node behind nginx/Cloudflare) — affects cache handlers and KV choice.
- Does Alokai's Next.js storefront use the App Router? Not confirmed from public docs.
- When exactly did GraphCommerce adopt ELv2, and which of its price statements is current?

---

## Sources

All accessed 2026-11-19.

- Next.js versions — https://registry.npmjs.org/next (16.4.6 published 2026-11-09)
- GraphCommerce repo, licence, README — https://github.com/graphcommerce-org/graphcommerce ; https://raw.githubusercontent.com/graphcommerce-org/graphcommerce/canary/LICENSE.md ; https://raw.githubusercontent.com/graphcommerce-org/graphcommerce/canary/examples/magento-graphcms/README.md
- GraphCommerce releases (canary.45-56, Aug-Nov 2026) — https://github.com/graphcommerce-org/graphcommerce/releases
- GraphCommerce 10 release notes — https://github.com/graphcommerce-org/graphcommerce/blob/canary/RELEASE-10.0.0.md ; npm dates https://registry.npmjs.org/@graphcommerce/next-ui (10.0.0 2025-12-29, 10.0.3 2026-01-07)
- GraphCommerce roadmap and pricing — https://www.graphcommerce.org/docs/roadmap ; https://www.graphcommerce.org/pricing
- Alokai licensing change (2024-09-02) — https://alokai.com/news/alokai-licensing-and-open-source-changes
- Alokai Magento integration and versions — https://docs.alokai.com/integrations/magento ; https://docs.alokai.com/alokai-versions ; https://docs.alokai.com/storefront
- vuestorefront/magento2 — https://github.com/vuestorefront/magento2 ; https://registry.npmjs.org/@vue-storefront/magento-api
- PWA Studio releases (v14.5.2, 2026-11-03) — https://github.com/magento/pwa-studio/releases ; https://registry.npmjs.org/@magento/venia-ui
- Adobe drop-in licensing — https://experienceleague.adobe.com/en/tools/commerce-storefront/licensing/
- Adobe drop-ins introduction, SDK render, services — https://experienceleague.adobe.com/developer/commerce/storefront/dropins/all/introduction/ ; https://experienceleague.adobe.com/developer/commerce/storefront/sdk/reference/render/ ; https://experienceleague.adobe.com/developer/commerce/storefront/get-started/architecture/commerce-services-and-backends/
- Adobe storefront release suites 2026 — https://experienceleague.adobe.com/developer/commerce/storefront/releases/ ; npm https://registry.npmjs.org/@dropins/tools
- EDS commerce boilerplate — https://github.com/hlxsites/aem-boilerplate-commerce
- Vercel Commerce (archived 2026-10-20) — https://github.com/vercel/commerce
- Vercel Shop — https://github.com/vercel/shop ; https://raw.githubusercontent.com/vercel/shop/main/next.config.ts ; https://vercel.shop/docs ; https://vercel.shop/docs/reference/storefront-api ; https://vercel.shop/docs/anatomy/cart ; https://vercel.shop/llms.txt
- BigCommerce Catalyst — https://github.com/bigcommerce/catalyst ; https://raw.githubusercontent.com/bigcommerce/catalyst/canary/core/package.json ; https://raw.githubusercontent.com/bigcommerce/catalyst/canary/core/proxy.ts ; https://raw.githubusercontent.com/bigcommerce/catalyst/canary/core/CHANGELOG.md
- Catalyst caching docs and 1.5.0 notes — https://docs.bigcommerce.com/developer/docs/storefront/catalyst/development/caching ; https://docs.bigcommerce.com/developer/docs/storefront/catalyst/release-notes/1-5-0
- Catalyst + Makeswift — https://raw.githubusercontent.com/bigcommerce/catalyst/integrations/makeswift/core/package.json ; https://docs.bigcommerce.com/developer/docs/storefront/catalyst/getting-started/guides/custom-components ; https://registry.npmjs.org/@makeswift/runtime
- Shopify Hydrogen — https://github.com/Shopify/hydrogen ; https://shopify.dev/docs/storefronts/headless/hydrogen/caching ; https://shopify.dev/docs/storefronts/headless/hydrogen/cart ; https://shopify.dev/docs/storefronts/headless/legacy/hydrogen/cart/setup
- Hyva open-source announcement (2025-11-06) — https://www.hyva.io/blog/news/hyva-is-free-open-source.html ; https://www.hyva.io/hyva-themes-license.html
- Front-Commerce changelog (3.21, 2026-06-04) — https://developers.front-commerce.com/changelog
- ScandiPWA — https://github.com/scandipwa/scandipwa ; https://registry.npmjs.org/@scandipwa/scandipwa
- Daffodil — https://github.com/graycoreio/daffodil ; https://registry.npmjs.org/@daffodil/core
- Deity Falcon — https://packagist.org/packages/deity/falcon-magento (frozen); https://github.com/deity-io/falcon (404)
- Starters — https://github.com/o0mohd0o/magento-headless ; https://github.com/ocodecommerce/headora ; https://github.com/michaelkuhlman/headless.michael-kuhlman.com ; https://github.com/storefront-foundation/react-storefront ; https://github.com/fibonacid/nextjs-commerce-magento
- Other Next.js starters checked for versions — https://github.com/saleor/storefront (next 16.4.5) ; https://github.com/vendure-ecommerce/nextjs-starter-vendure (next ^16.3.0) ; https://github.com/medusajs/nextjs-starter-medusa (next 15.3.9)
