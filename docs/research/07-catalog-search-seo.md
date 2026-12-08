# 07 — Catalog, Search, URL Routing, SEO, Multi-store and i18n

Research date: 2026-11-19. Scope: headless Magento 2 (Open Source 2.4.9 / Mage-OS 4.0 / Adobe Commerce 2.4.9) behind Next.js 16.4 App Router with Cache Components.

Legend: **[V]** = verified on a primary source this session (URL in Sources). **[I]** = my inference / recommendation. **[U]** = from prior knowledge, not re-verified this session; check by schema introspection before relying on it.

---

## 0. Version baseline

| Item | Value | Status |
|---|---|---|
| Next.js latest stable | **16.4.6** (9 Nov 2026 on GitHub releases); 16.4 announced 6 Oct 2026 | [V] |
| Cache Components | Top-level `cacheComponents: true` since 16.0; from 16.4 `create-next-app` enables `cacheComponents` + `partialPrefetching` by default; will be the default model in Next.js 17 | [V] |
| `next/root-params` | Introduced 16.3.0; usable inside `'use cache'`; not in Server Actions / Route Handlers / Client Components | [V] |
| `proxy.ts` | `middleware` deprecated and renamed to `proxy` in 16.0; Node.js runtime only | [V] |
| Magento Open Source / Adobe Commerce | 2.4.9 GA 12 May 2026; 2.4.10-alpha1 13 Oct 2026. Security fixes for 2.4.9 since then ship as isolated patches (bulletins APSB26-73, APSB26-138) rather than confirmed `-pN` tags — I could not confirm a `2.4.9-p1` | [V] / unconfirmed -p1 |
| Mage-OS | 4.0.0 (30 Oct 2026), upstream Magento Open Source 2.4.9 | [V] |
| Algolia Magento 2 extension | 3.19.2 (28 Sep 2026); 3.19.0 requires Magento 2.4.8+ and PHP 8.3+, supports 2.4.8–2.4.9 / PHP 8.3–8.5 | [V] |

---

## 1. URL resolution

### 1.1 `route` vs `urlResolver`

- [V] `route(url: String!): RoutableInterface` returns `relative_url`, `redirect_code`, `type` and can be spread into the concrete type (`... on SimpleProduct { sku }`, `... on CategoryTree { uid }`, `... on CmsPage { identifier }`). Adobe's caching page lists `urlResolver` as **deprecated**; use `route`.
- [V] Product and category URLs must be sent **with the URL suffix** (`joust-duffle-bag.html`); CMS pages with the key only.
- [V] For a rewritten URL the response carries the *target* in `relative_url` plus `redirect_code` 301/302 (0 = no redirect).
- [V] `route` is in the list of cacheable GraphQL queries, but only when sent as **GET** with the query in the URL; cache key context comes from the `Store` and `Content-Currency` headers; `X-Magento-Tags` drives invalidation in Varnish/Fastly.

Recommended resolver query:

```graphql
query Route($url: String!) {
  route(url: $url) {
    __typename
    type            # PRODUCT | CATEGORY | CMS_PAGE
    relative_url
    redirect_code   # 0 | 301 | 302
    ... on ProductInterface { uid sku url_key }
    ... on CategoryInterface { uid url_path }
    ... on CmsPage { identifier }
  }
}
```

### 1.2 Known `route` bugs and gotchas

- [V] **Absolute-URL rewrite targets** returned `null` before 2.4.7 (fixed in 2.4.7 release notes). Minimum backend: 2.4.7+.
- [V] **magento/magento2#40604** — orphaned `url_rewrite` rows make `route` throw `GraphQlNoSuchEntityException` instead of returning `null` (reported on 2.4.7-p9; closed "not planned" 30 Sep 2026, could not be reproduced on 2.4-develop). Treat that error category as "not found".
- [V] **#40533** — setting a product to "Not visible individually" via import leaves its rewrite, so `route` still returns the product. The PDP data query must independently 404 on an empty result.
- [V] **#41585** (open, 18 Oct 2026, reproduced on 2.4-develop) — the `cmsPage` query returns `null` for the whole page if you select `redirect_code` on it. Select `redirect_code` only on `route`, never on `cmsPage`.
- [V] **ACP2E-5143** (Quality Patches Tool 1.1.84) — `route` renders full CMS/Page Builder content even when only URL fields are requested. Apply the patch if Page Builder is installed; it directly affects resolver latency.
- [V] **#34908** — historic missing cache headers for `route` on products/CMS (2.4.3-p1). Verify `X-Magento-Cache-Debug: HIT` on your version.
- [U] "Use Categories Path for Product URLs" generates one rewrite per category/product pair. **[I]** Turn it off for a new headless build: one canonical product URL, a much smaller `url_rewrite` table, no duplicate-content canonicals to manage.

### 1.3 Status codes with streaming / Cache Components — the decisive constraint

- [V] "Streaming page responses begin with a `200` status code." With Cache Components, Next.js sends the prerendered shell first; "a request-time check inside the page runs after the shell is sent, even when the shell is empty and the route sets `instant = false`, so the status remains `200`." `notFound()` then renders the not-found UI plus `<meta name="robots" content="noindex">`; `redirect()` mid-stream becomes a client-side (meta) redirect.
- [V] `notFound()` keeps a real 404 only when it runs **during prerendering** (before a response exists).
- [V] The documented fix: "To return a request-time `404`, use Proxy before the page renders." Proxy's `NextResponse.redirect` supports **any** status code (so real 301/302 rather than 307/308), and `next.config` `redirects` (307/308 only, 1,024-entry limit on Vercel) run before Proxy.
- [V] HTML-limited bots (e.g. `facebookexternalhit`, Twitterbot; configurable via `htmlLimitedBots`) skip the static shell and get a blocking dynamic render so metadata lands in `<head>`. Googlebot receives streamed metadata.

**[I] Consequence:** a single polymorphic `app/[...slug]/page.tsx` that calls `route` inside the page can never emit a correct 301/302/404 for a URL that was not prerendered. Legacy Magento URL semantics therefore belong in `proxy.ts`.

### 1.4 Recommended design: resolve in Proxy, rewrite to typed internal routes

```
request /de/women/tops.html?color=red
  └─ proxy.ts
       1. normalise: lower-case path, strip trailing slash, collapse // → 301 if changed
       2. host/prefix → store code (static map generated from availableStores)
       3. static allow-list (/cart, /checkout, /customer/*, /search, /api, assets) → next()
       4. resolveRoute(store, path)  ← LRU (30–120 s) → Redis/KV → Magento GET route
       5. redirect_code 301|302 → NextResponse.redirect(target, code)
          null / no-such-entity → rewrite to /[store]/not-found-page with status 404
          PRODUCT   → rewrite /[store]/_p/[urlKey]
          CATEGORY  → rewrite /[store]/_c/[uid]            (no query string)
                      rewrite /[store]/_c/[uid]/filtered   (any filter/sort/page param)
          CMS_PAGE  → rewrite /[store]/_cms/[identifier]
```

Why typed routes instead of one catch-all page: each type gets its own static shell, skeleton, `generateStaticParams` (top N products, all categories, all CMS pages), `ensureStatic` guard (16.4) and cache tags. `NextResponse.rewrite` propagates RSC headers, so client navigations and prefetches follow the same path [V].

Rules for the resolver:

- [V] Docs: "Keep Proxy checks fast, and avoid fetching full content there." Fetch only the `route` fields above.
- [I] Proxy cannot use `'use cache'`; cache explicitly. Layering: in-process LRU → shared KV → Varnish/Fastly-cached GET to Magento. Invalidate KV from a Magento observer/webhook on `url_rewrite` save, product/category delete or disable.
- [I] Negative-cache 404s briefly (30–60 s) to blunt crawler floods.
- [I] The matcher must **not** use the common "exclude anything with a dot" pattern — it would skip `.html` product URLs. Exclude explicit prefixes (`_next/static`, `_next/image`, `media`, `favicon.ico`, `robots.txt`, `sitemap`).
- [I] Trailing slash: keep Next's default (`trailingSlash: false`, which 308s `/x/` → `/x`); Magento emits no trailing slash for catalog URLs. Use `skipTrailingSlashRedirect` [V exists] only if a legacy store had mixed forms.
- [I] Case: Magento url keys are lower-case, but MySQL `_ci` collation matches `/Tops.HTML`. Lower-case the path in Proxy with a 301 to avoid duplicate URLs. Never alter query-string case.
- [I] For Luma migrations, also load a static redirect map (old → new, exported from `url_rewrite` plus any Apache/Nginx rules) behind a Bloom filter, exactly as in the Next.js "managing redirects at scale" guide [V pattern exists].

---

## 2. PLP (category and search listing)

### 2.1 Data

- [V] `products(search, filter, pageSize = 20, currentPage, sort)` returns `items`, `total_count`, `page_info`, `aggregations { attribute_code label count options { label value count } }`. Top-level filters include `category_uid`, `price`, `sku`, `url_key`, `name`. Custom attributes need "Use in Layered Navigation = Filterable"; custom sort needs "Used for Sorting in Product Listing". `aggregations(filter: {category: {includeDirectChildrenOnly: true}})` trims the category bucket.
- [V] Requesting a `currentPage` beyond the last page returns an **error**, not an empty list — map it to not-found.
- [V] Deep pagination: OpenSearch `max_result_window` caps results at 10,000; Adobe shipped patches ACSD-50260 / ACSD-55100 for "GraphQL doesn't return products beyond 10k". Do not build sitemaps or feeds by paging `products`.
- [V] Adobe Commerce as a Cloud Service (SaaS) does **not** support this `products` query (Catalog Service instead) — irrelevant for Open Source/Mage-OS but a portability flag.
- [U] `sort_fields`, `suggestions`, `price_range { minimum_price { final_price regular_price discount } maximum_price {…} }` (configurable "from" prices), swatches via `configurable_options.values.swatch_data` [V for swatch types: `ColorSwatchData`, `ImageSwatchData`, `TextSwatchData`].

### 2.2 `searchParams` with Cache Components

- [V] `searchParams` is a runtime API: components reading it must sit under `<Suspense>`; it cannot be read inside `'use cache'`, but extracted values can be **passed as arguments** to a cached function and become part of the cache key. Runtime-gated cached results are in-memory by default; use `'use cache: remote'` for a durable shared cache. With Partial Prefetching, `<Link prefetch>` pre-renders the cached result for that link's query string.

**[I] Pattern (recommended):**

1. Proxy splits category traffic: no listing params → `/_c/[uid]` — a page that never reads `searchParams`, so header, description, CMS block, subcategory tiles **and the first page of products** are fully prerendered/ISR. This is the URL Google indexes.
2. Any `?color=…&p=2&sort=…` → `/_c/[uid]/filtered`: same static shell (title, breadcrumbs, facet skeleton), product grid and facet counts in `<Suspense>`, calling `getListing(store, uid, canonicalKey)` marked `'use cache: remote'` + `cacheTag('cat:'+uid)` + `cacheLife('minutes')`.
3. Canonicalise before caching: whitelist known attribute codes from the aggregation list, sort keys and values, drop unknown params, clamp `p`. Otherwise the cache key space is attacker-controlled.
4. URL state on the client: `nuqs` (or plain `<Link>`s) producing real `<a href>` for every facet value and page so the page works without JS.

### 2.3 Pagination and facet SEO

- [V] Google: give each page a unique URL (`?page=n`), **self-canonical** each page (do not canonicalise to page 1), use crawlable `<a href>`; `rel=next/prev` is no longer used; Googlebot does not click "load more".
- [V] Google faceted-navigation guidance: use `&` separators, a consistent filter order, return **404** for empty/nonsense combinations, and block crawl of unwanted filter URLs via robots.txt (canonical/nofollow are weaker signals).
- **[I]** Policy: "Load more" is a real link to `?p=n+1` progressively enhanced into append-in-place. Filtered/sorted URLs get `robots: noindex, follow` and a canonical to the clean category. `robots.ts` disallows `*?*sort=`, `*?*price=` and multi-value combinations. SEO-worthy facets (e.g. "red dresses") become curated landing pages — real Magento categories or CMS-driven collection pages with clean paths — not auto-indexed query strings.

---

## 3. PDP

- [V] `configurable_product_options_selection(configurableOptionValueUids: [ID!])` returns `options_available_for_selection`, `media_gallery`, and `variant` (non-null once fully selected). `variants` returns the whole child matrix. Adobe notes that returning full media for every option is a performance problem with dozens of options.
- **[I]** Strategy: cache the PDP (`'use cache'`, `cacheTag('product:'+sku)`) with `configurable_options` plus a *thin* `variants { attributes { uid code } product { uid sku } }` map so selection is resolved client-side with zero round trips; fetch per-variant gallery/price lazily via a cached GET route handler wrapping `configurable_product_options_selection`. For matrices above a few hundred variants, drop `variants` entirely and use the selection query only.
- **[I]** Variant in URL: `?color=…&size=…` handled client-side via `history.replaceState`; canonical stays the parent URL. Do not read `searchParams` on the server for this — it would move the buy box out of the static shell.
- **[I]** Volatile data (`stock_status`, `only_x_left_in_stock`, customer-group or tier prices) goes in a small `<Suspense>` hole or a short `cacheLife`; everything else is static. Keep the LCP image **outside** Suspense [V: Next streaming guide].
- [U] Other types: `BundleProduct.items/options`, `GroupedProduct.items`, `DownloadableProduct.downloadable_product_links/samples`, `GiftCardProduct` (Adobe Commerce only), `CustomizableProductInterface.options`, `price_tiers`, `related_products` / `upsell_products` / `crosssell_products`, `reviews`, `rating_summary`, `review_count`, `productReviewRatingsMetadata`, `createProductReview`. Build one fragment per `__typename` and a typed renderer switch; generate types with GraphQL Codegen against the live schema so drift is a compile error.
- Structured data: [V] Google requires `name` + one of `offers`/`review`/`aggregateRating`; `Offer.price` required, `priceCurrency`/`availability` recommended; use `Offer` (not `AggregateOffer`, which is for multiple sellers) to stay eligible for price-drop; variants have a separate doc and need distinct URLs. **[I]** Emit `Product` + `Offer` + `AggregateRating` + `BreadcrumbList` on PDP, `Organization` + `WebSite` in the root layout, as `<script type="application/ld+json">` rendered in the server component with `<` escaped. For configurables, use `ProductGroup`/`hasVariant` only if you give variants addressable URLs; otherwise a single `Offer` at the minimum price.

---

## 4. Search

| Option | Licence / cost | Magento sync | Verdict |
|---|---|---|---|
| Built-in OpenSearch via `products(search:)` | Free | Native indexer | Baseline. Synonyms/stopwords in admin; weak typo tolerance and merchandising; 10k window [V] |
| Adobe Live Search | Adobe Commerce only (2.4.4+, cloud or on-prem); `magento/live-search`; OpenSearch modules must be disabled [V] | SaaS data export | Not available to Open Source / Mage-OS |
| Algolia | Free: 10k searches + 50k records/month. Grow: $0.50 per extra 1k searches, $0.40 per extra 1k records. Grow Plus: $1.75/1k. Elevate: contract [V] | Official `algolia/algoliasearch-magento-2` 3.19.2; indexers for products, categories, pages, suggestions, additional sections; per-store-view indices; replicas for sorts [V] | Best paid option |
| Typesense | Open source (GPL-3 [U]); self-host or Cloud (node-hour pricing via calculator) | No official module. Community: `dmlab/*` 0.2.1 (30 Oct 2026, OSL-3.0, 43 installs), `monogo/*`, `magedevgroup/*`, old `develodesign` (2023) [V] | Good engine, immature Magento sync |
| Meilisearch | Open source; Cloud from roughly $20–30/month (secondary sources) | `walkwizus/magento2-module-meilisearch` (Magento ≥ 2.4.4, Meilisearch ≥ 1.9) [V via Packagist/docs] | Best budget upgrade |
| Klevu (Athos Commerce) | Quote-based (unverified) | Vendor module | Only if the merchant already has it |
| Doofinder | Usage-based, published tiers (unverified) | Vendor module | Autocomplete layer, not a PLP engine |

Notes:

- [V] `react-instantsearch-nextjs` (`InstantSearchNext`) is the App Router integration; npm still carries an "experimental" warning (0.4.x) and I found no statement of Cache Components compatibility. **[I]** Do not make it the backbone of SSR'd category pages. Use the Algolia/Meilisearch JS client **on the server** inside a `'use cache'` function for PLP/search-results rendering, and a small client-side autocomplete (direct to the engine with a search-only key) for the overlay.
- **[I] Should PLPs query the search engine directly?** Only when you pay for a merchandising-grade engine (Algolia) *and* accept its trade-offs: prices and stock in the index are eventually consistent; customer-group prices, catalog permissions, B2B shared catalogs and tax display need explicit handling; and Magento category positions/visual merchandiser must be replicated. Default: category PLPs from Magento GraphQL (source of truth, already cached), search results + autocomplete from the engine. Hide both behind one `ListingProvider` interface so the PLP source can be switched per store.

---

## 5. SEO

- [V] Under Cache Components `generateMetadata` follows component rules; cache it (`'use cache'`) or it defers to request time. Return `metadataBase` as a **string** inside cached metadata (URL instances are not serialisable).
- [V] `alternates.canonical` and `alternates.languages` emit canonical and hreflang; `pagination.previous/next` exists; sitemap entries support `alternates.languages` and `images`.
- [V] `generateSitemaps` → `/…/sitemap/[id].xml`, `id` is `Promise<string>` since 16.0; 50,000 URLs per file. The docs do not describe an automatic sitemap **index** — **[I]** add a `app/sitemap-index.xml/route.ts` handler and reference it from `robots.ts`.
- **[I]** Sitemap data source: not `products` paging (10k window). Either (a) a small Magento module exposing a paged, id-keyed `sitemapUrls(type, afterId, limit)` GraphQL field reading `url_rewrite`, or (b) keep Magento's native sitemap generator (store base URL = storefront domain) and proxy the files through Next. (a) is cleaner and gives `lastmod` + hreflang.
- hreflang: [U] `url_key` is store-view scoped, so alternates require the entity's URL in every store view. **[I]** Resolve by `sku`/`uid` once per store (N cached calls with different `Store` headers) or add a custom `hreflang_urls` field; include `x-default`.
- Open Graph: **[I]** use the product image through the image CDN at 1200×630 rather than `ImageResponse` per product (cheaper, cacheable); reserve `opengraph-image.tsx` for categories/CMS.
- [V] Core Web Vitals "good": LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 at p75. **[I]** Project budget: LCP ≤ 1.8 s, INP ≤ 150 ms, CLS ≤ 0.05 on mid-range mobile; skeletons must match final dimensions.

---

## 6. Images

- [V] Next.js 16 `next/image`: `qualities` defaults to `[75]` and other values are coerced; `priority` is deprecated in favour of `preload`; `minimumCacheTTL` default 14,400 s; `maximumRedirects` default 3; `dangerouslyAllowLocalIP` false; `remotePatterns` should pin protocol, hostname, `pathname` and `search`; `loaderFile` swaps in an external optimiser; AVIF is opt-in via `formats: ['image/avif','image/webp']`.
- Magento URLs: GraphQL returns pre-resized cache URLs of the form `/media/catalog/product/cache/<hash>/a/b/abc.jpg` (secondary source: Alokai docs; the hash depends on theme image params). [V] Adobe Commerce on cloud + Fastly IO uses original paths with `?width=&height=&quality=&fit=&bg-color=` and "deep image optimization" disables Magento's own resizing; auto-WebP defaults to on (AVIF not mentioned).
- **[I]** Strip `/cache/<hash>` to get the original and let one image service do all resizing through a custom `loaderFile`:
  - Budget / self-hosted: **imgproxy** (or the built-in Next optimiser with a persistent disk cache) behind the CDN.
  - Paid: **Cloudflare Images** transformations, **Fastly IO** (if already on Adobe cloud) or **Cloudinary**.
- **[I]** `remotePatterns`: only `https://<media-host>/media/catalog/**` and `/media/wysiwyg/**`. Placeholders: remote images get no automatic `blurDataURL`; store a ThumbHash/dominant colour per image (computed at import, exposed as a product attribute) or use a neutral aspect-ratio box. PDP hero and first PLP row: `preload` + `fetchPriority="high"` + accurate `sizes`.

---

## 7. Multi-website / store view / currency / language

- [V] Headers: `Store: <store_view_code>` selects scope; `Content-Currency: <ISO>` only when different from the store default; `X-Magento-Cache-Id` lets logged-in customers share cached responses (store, currency, customer group, tax rate).
- [V] `availableStores(useCurrentGroup: Boolean)` returns `store_code`, `store_name`, `store_group_code`, `is_default_store`, `locale`, `base_currency_code`, `default_display_currency_code`, `secure_base_url`, `secure_base_media_url`, etc. Scope depends on the `Store` header.
- **[I] Mapping:** generate a build-time/revalidated manifest `{host, pathPrefix} → {storeCode, locale, currency, website}` from `availableStores` (one call per website). Put the store in the root segment — `app/[store]/layout.tsx` — and read it anywhere with `import { store } from 'next/root-params'`: it works inside `'use cache'` and only that param joins the cache key [V]. `generateStaticParams` at the root layout must return every store (required with Cache Components) [V]. Proxy rewrites `shop.de/…` or `/de/…` to `/[store]/…`; visitors never see the internal segment.
- **[I] Currency:** one display currency per store view/URL. A cookie-selected currency makes every price request-time data and fragments the cache; if unavoidable, isolate prices in a `<Suspense>` hole keyed by currency.
- next-intl: [V] issue #1493 (Cache Components support) was closed 4 Aug 2026 with the `next/root-params` approach — `getRequestConfig` reads `rootParams.locale()`, `setRequestLocale` is no longer needed, `generateStaticParams` still is. Remaining limit: in Server Actions and Route Handlers pass the locale explicitly. Earlier explicit-prop workarounds had bugs (#2229).
- **[I] Two translation sources:** frontend chrome in next-intl message files; everything Magento returns (attribute/option labels, CMS, validation and error messages, country names) is already localised by the `Store` header — never re-translate it, never key logic on those strings (use codes/uids).
- **[I] Price/tax display and country catalogs:** tax-inclusive/exclusive display and per-website catalogs are website-scoped Magento config; read them from `storeConfig` once per store (cached, tagged) and render accordingly. Exact field names differ by version — introspect.

---

## 8. Recommendations

**Routing architecture**

1. `app/[store]/…` root param + `next/root-params`; host/prefix mapping in `proxy.ts`.
2. Proxy-level URL resolution with the `route` query (GET, cached in LRU → KV → Varnish), emitting true 301/302/404 and rewriting to typed internal routes `_p`, `_c`, `_c/filtered`, `_cms`.
3. `generateStaticParams` for all categories, CMS pages and top-N products; ISR App Shell for the rest; `ensureStatic = 'shell'` on catalog layouts.
4. Clean category URL fully static; filter/sort/page variants streamed with canonicalised, remotely cached listing data; `noindex, follow` + robots rules for facets.
5. Webhook-driven `revalidateTag` from Magento (product, category, CMS, url_rewrite, config).

**Search**

- *Open Source on a budget:* ship on built-in OpenSearch (`products(search:)`) with tuned attribute weights and synonyms; add **Meilisearch** (self-hosted, `walkwizus` module) for typo-tolerant autocomplete and the search-results page when relevance becomes the bottleneck. Typesense is technically equal, but its Magento modules are younger.
- *Teams that can pay:* **Algolia** with the official extension for indexing; server-side Algolia client in cached components for search results (optionally PLPs), client-side autocomplete; Recommend/merchandising as needed. On Adobe Commerce, evaluate Live Search first since it is included in the licence.

---

## Sources

Next.js (nextjs.org docs; "lastUpdated" as shown in page front-matter)
- Caching / Cache Components — https://nextjs.org/docs/app/getting-started/cache-components (2026-11-18)
- Next.js 16.4 blog — https://nextjs.org/blog/next-16-4 (2026-10-06)
- Releases — https://github.com/vercel/next.js/releases (v16.4.6, 9 Nov 2026)
- loading.js, Status codes — https://nextjs.org/docs/app/api-reference/file-conventions/loading (2026-11-06)
- Streaming guide — https://nextjs.org/docs/app/guides/streaming (2026-11-18)
- notFound — https://nextjs.org/docs/app/api-reference/functions/not-found (2026-11-06)
- redirect — https://nextjs.org/docs/app/api-reference/functions/redirect (2026-07-28)
- Redirecting guide — https://nextjs.org/docs/app/guides/redirecting (2026-08-19)
- proxy.js — https://nextjs.org/docs/app/api-reference/file-conventions/proxy (2026-11-18)
- next/root-params — https://nextjs.org/docs/app/api-reference/functions/next-root-params (2026-06-24)
- generateMetadata — https://nextjs.org/docs/app/api-reference/functions/generate-metadata (2026-11-18)
- generateSitemaps — https://nextjs.org/docs/app/api-reference/functions/generate-sitemaps (2026-09-28)
- sitemap.xml — https://nextjs.org/docs/app/api-reference/file-conventions/metadata/sitemap (2026-08-18)
- Image component — https://nextjs.org/docs/app/api-reference/components/image (2026-11-18)

Magento / Adobe Commerce
- route query — https://developer.adobe.com/commerce/webapi/graphql/schema/products/queries/route/
- products query — https://developer.adobe.com/commerce/webapi/graphql/schema/products/queries/products/
- Configurable product type — https://developer.adobe.com/commerce/webapi/graphql/schema/products/interfaces/types/configurable/
- GraphQL headers — https://developer.adobe.com/commerce/webapi/graphql/usage/headers/
- GraphQL caching — https://developer.adobe.com/commerce/webapi/graphql/usage/caching/
- availableStores — https://developer.adobe.com/commerce/webapi/graphql/schema/store/queries/available-stores/
- Released versions — https://experienceleague.adobe.com/en/docs/commerce-operations/release/versions
- 2.4.9 release notes — https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/adobe-commerce/2-4-9
- 2.4.7 release notes (urlResolver/route absolute-URL fix) — https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-7
- ACP2E-5143 — https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-84/acp2e-5143
- ACSD-55100 (10k results) — https://experienceleague.adobe.com/en/docs/commerce-knowledge-base/kb/support-tools/patches/v1-1-46/acsd-55100-graphql-does-not-return-products-beyond-10k-in-the-search-results
- Issues — https://github.com/magento/magento2/issues/40604 (closed 2026-09-30), https://github.com/magento/magento2/issues/41585 (open, 2026-10-18), https://github.com/magento/magento2/issues/40533, https://github.com/magento/magento2/issues/34908
- Fastly IO — https://experienceleague.adobe.com/en/docs/commerce-on-cloud/user-guide/cdn/fastly-image-optimization
- Live Search install — https://experienceleague.adobe.com/en/docs/commerce/live-search/install
- Mage-OS releases — https://github.com/mage-os/mageos-magento2/releases (4.0.0, 2026-10-30)

Search vendors
- Algolia extension releases — https://github.com/algolia/algoliasearch-magento-2/releases (3.19.2, 28 Sep 2026)
- Algolia Magento quick start — https://www.algolia.com/doc/integration/magento-2/getting-started/quick-start
- Algolia pricing — https://www.algolia.com/pricing (read 2026-11-19)
- InstantSearchNext — https://www.algolia.com/doc/api-reference/widgets/instantsearch-next/react ; https://npmjs.com/package/react-instantsearch-nextjs
- Typesense modules — https://packagist.org/packages/dmlab/module-typesense-core (0.2.1, 2026-10-30), https://github.com/develodesign/magento2-module-typesense
- Meilisearch module — https://packagist.org/packages/walkwizus/magento2-module-meilisearch ; https://walkwizus.github.io/magento2-module-meilisearch-docs
- Klevu / Doofinder pricing: secondary sources only; not verified.

i18n
- next-intl + root params — https://next-intl.dev/blog/nextjs-root-params (2026-08-04)
- next-intl #1493 — https://github.com/amannn/next-intl/issues/1493 (closed 2026-08-04); #2229 — https://github.com/amannn/next-intl/issues/2229

Google / web.dev
- Faceted navigation — https://developers.google.com/search/docs/crawling-indexing/crawling-managing-faceted-navigation
- Pagination and incremental loading — https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading
- Product snippet structured data — https://developers.google.com/search/docs/appearance/structured-data/product-snippet
- Core Web Vitals — https://web.dev/articles/vitals (updated 2024-10-31)

Secondary (used only where marked)
- Alokai `useImage` (Magento cache-hash URL shape) — https://docs.alokai.com/magento/composition/use-image.html
