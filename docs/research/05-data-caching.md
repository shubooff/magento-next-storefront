# 05 - Data layer, caching and invalidation between Next.js and Magento GraphQL

> **Partly outdated (2026-11-27):** see [17, section 1](17-best-practices-2026.md#1-nextjs-16x) for what survives a deploy (Vercel is folding the Data Cache into the Runtime Cache), and [section 5](17-best-practices-2026.md#5-headless-magento-249) for Magento's cache control today.

Research date: 2026-11-19. Every claim is marked **[V]** (verified today on a primary source, URL in Sources) or **[I]** (my inference / recommendation). Where I could not confirm something I say so.

## 1. Version baseline

- **[V]** Next.js 16.4 (2026-10-06) is the current minor. Vercel now recommends Cache Components "as the best choice for every Next.js app"; it becomes the default in Next.js 17 and `create-next-app` enables it today. The model is two flags: `cacheComponents: true` and `partialPrefetching: true`.
- **[V]** Latest patched release I could confirm: **16.4.5** (2026-11-03 security release). Four of its advisories are cache-disclosure/poisoning bugs in `use cache`, including "shared shell cache poisoning in self-hosted `next start` with Cache Components enabled and Partial Prefetching disabled or unset". Treat `>=16.4.5` plus `partialPrefetching: true` as a hard floor.
- **[V]** Adobe Commerce / Magento Open Source 2.4.9 is the current line (Adobe's notes page carries no GA date; third-party trackers say 2026-05-12 - unconfirmed). Mage-OS 3.6.0 is built on 2.4.9.
- **[V]** `@graphql-codegen/client-preset` **7.0.0** (docs updated 2026-11-07); `gql.tada` **1.11.5** (14 Nov; the releases page omits the year). `@apollo/client-integration-nextjs` exists for Apollo Client 4 - exact current version **not confirmed** (npm snapshots disagreed: 0.14.1 vs 0.14.5).

## 2. GraphQL client for RSC

**Recommendation [I]: no GraphQL client library on the server.** One ~150-line `magentoFetch()` wrapper around `fetch`, with typed documents from GraphQL Code Generator's client preset.

Why:

- **[V]** Under Cache Components, `fetch` is not cached by default; caching is declared with `'use cache'` + `cacheLife` + `cacheTag`. A normalized client cache (Apollo `InMemoryCache`, urql graphcache) on the server duplicates this and fights it. **[V]** GraphCommerce's docs show the failure mode: its server-side Apollo cache "is never flushed" and Node processes need periodic restarts.
- **[V]** `client-preset` supports `documentMode: 'string'` (emits `TypedDocumentString`, no AST/`graphql` runtime in bundles), fragment masking on by default (`useFragment`, renameable via `unmaskFunctionName`), and `persistedDocuments: true` (writes `persisted-documents.json`, exposes `__meta__.hash`, sha256 by default).
- **[I]** Codegen only emits types for operations you write, so Magento's very large schema costs codegen time once, not editor latency. gql.tada infers types in the TS checker from the full introspection; on huge schemas this is the known risk (community reports of tsserver OOM on large Hasura schemas; gql.tada's own `turbo` cache and the Nov 2026 heap-limit change exist to mitigate it). gql.tada is the better DX on small schemas; for Magento I would not bet on it.
- **[I]** Browser side: cart/customer/wishlist go through Server Actions and thin Route Handlers, with TanStack Query or SWR for client islands. Add Apollo (`registerApolloClient`, `PreloadQuery`) only if a requirement appears for a normalized browser cache; it is not needed for a storefront.

Schema drift (Open Source vs Commerce vs installed modules) **[I]**: never codegen from a public reference schema. Commit `schema.graphql` introspected from *your* instance per edition, run `graphql-inspector diff` in CI against staging, and keep Commerce/B2B-only fields (`gift_registry`, `company`, `requisition_lists`, reward points, staging) in separate documents under `graphql/commerce/**` compiled only when an `EDITION=commerce` flag is set. Do not use `@include` for this - unknown fields fail validation regardless.

Persisted documents **[I]**: Magento core has no persisted-query endpoint (only third-party modules such as `scandipwa/persisted-query`; untested on 2.4.9). Generate the manifest anyway: use the hash as a stable operation id for logs/metrics and as an allow-list if you later add a gateway.

## 3. What Magento caches and how it varies

- **[V]** Cacheable queries: `attributesForm`, `attributesList`, `availableStores`, `categories`, `category`, `categoryList`, `cmsBlocks`, `cmsPage`, `countries`, `country`, `currency`, `customAttributeMetadata(V2)`, `products`, `route`, `storeConfig`, `urlResolver`. Explicitly not cached: `cart`, `customer`, `customerDownloadableProducts`, `customerOrders`, `customerPaymentTokens`, `wishlist`.
- **[V]** "Only queries submitted with an HTTP GET operation can be cached." Source confirms it: `CacheableQueryHandler` requires `$this->request->isGet()`. If a multi-query call includes any uncacheable query, the cache is bypassed for all of it.
- **[V]** Context = `Store` header + `Content-Currency` header. `X-Magento-Cache-Id` = `SHA256(store id + currency + is-logged-in + customer group + customer tax rate + salt)`, returned on queries (not mutations), extendable via `idFactorProviders`, "only compatible with Varnish or Fastly".
- **[V]** Stock VCL: hashes `X-Magento-Cache-Id`, `Store`, `Content-Currency`; passes `/graphql` requests that carry a Bearer token but no cache id; marks the object uncacheable when the backend returns a different cache id than was sent; `beresp.grace = 3d`; strips `X-Magento-Tags` on deliver.
- **[V]** Magento emits `X-Magento-Tags` on cacheable GET GraphQL responses (`GraphQlCache\Controller\Plugin\GraphQl`), with per-entity tags `cat_p_<id>` plus the generic `cat_p` (`CatalogGraphQl\...\Product\Identity`).

### Mapping to Next.js primitives

| Data | Varies by | Next.js primitive | Lifetime |
|---|---|---|---|
| `storeConfig`, `availableStores`, `currency`, `countries` | store | `'use cache'`, arg `store` | custom `config`: revalidate 1 h, expire 7 d + tag |
| Navigation / category tree | store | `'use cache'` | `catalog` profile + tags |
| CMS page / blocks, `route` | store | `'use cache'` | custom `cms`: revalidate 1 d, expire 30 d + tags |
| Product content (name, media, attributes, options) | store | `'use cache'` (in static shell) | `catalog`: revalidate 1 h, expire 7 d + tags |
| PLP items + aggregations | store, currency, filters, sort, page | `'use cache'` for unfiltered pages 1..n; `'use cache: remote'` for filtered | `catalog` |
| Price (guest / default group) | store, currency | `'use cache'`, may sit in shell | custom `price`: revalidate 5 min, expire 1 h |
| Price (other groups, B2B shared catalog) | + `X-Magento-Cache-Id` | `'use cache: remote'` keyed by cache id, in a Suspense hole | `price` |
| Stock / salable qty | store (+ source) | request-time hole with `'use cache: remote'`, `expire` 30-60 s | never in shell |
| Cart, customer, wishlist, orders, compare | session | uncached, in Suspense; mutations via Server Actions + `updateTag` | none |

**[V]** Rules that make this table work: cached scopes cannot read `cookies()`/`headers()` - read them outside and pass values as arguments (they become cache-key parts); `revalidate: 0` or `expire < 5 min` is excluded from prerenders and becomes a dynamic hole; `'use cache: remote'` is the directive designed for request-time content shared across users (the docs' own example is price-per-currency); `'use cache: private'` is never stored server-side.

### Customer-group / B2B pricing without wrecking hit rate [I]

1. The shell and all product *content* are group-agnostic. Never put the cache id or group into the page-level key.
2. On login, read `X-Magento-Cache-Id` from the `customer` response and store it in an httpOnly cookie next to the token; refresh it whenever Magento returns a different value.
3. A `<Price>` server component reads the cookie. No cookie: returns the guest price function (`getPrice(sku, store, currency)`). Cookie present: calls `getPrice(sku, store, currency, cacheId)` with `'use cache: remote'`. Cardinality is products x groups, not products x users.
4. Shared catalogs (visibility differs per company): the PLP/search *item list* must also take `cacheId` as an argument, and a PDP must do a group-scoped existence check in a hole and `notFound()`.
5. Per-customer negotiated prices: uncached.

## 4. Page designs (PPR / Cache Components)

- **PDP** `/[...slug]`: shell = layout, nav, gallery, title, description, attributes, guest price, JSON-LD. Holes: stock + delivery promise, group price override, add-to-cart state, reviews, recently viewed, cart badge. **[V]** Await `params` *inside* Suspense so unlisted products get the App Shell instantly and are upgraded to a cached page after the first visit (16.3+).
- **PLP**: shell = category header, CMS block, facets skeleton, unfiltered page 1 grid. `searchParams` (filters, sort, page) is request-time: grid in Suspense, data from `'use cache: remote'` keyed on a *normalized* filter object (sorted keys, allow-listed attributes) to stop key explosion. **[V]** The Next docs warn that near-unique keys give near-zero utilization - cap it: cache only single-facet combinations, fetch the rest uncached.
- **Home**: fully static (`ensureStatic = 'prefetch'`), personalization in holes.
- **Cart / checkout / account**: static chrome only; everything else request-time, POST straight to Magento.
- **[V]** `generateStaticParams` must return at least one param under Cache Components (empty array is a build error). **[I]** Prerender top ~500 PDPs and all level-1/2 categories from a sales-ranked list; everything else on demand. Never enumerate 100k SKUs at build.

## 5. Invalidation

### Facts

- **[V]** `revalidateTag(tag, 'max')` = mark stale, serve stale while refreshing. `revalidateTag(tag, { expire: 0 })` = next read blocks. The single-argument form is deprecated. `updateTag` is Server-Action-only and throws in Route Handlers. Regeneration is triggered by the next request, not by the call.
- **[V]** Limits: 128 tags per `cacheTag()` call, 256 chars each; tags can be derived from fetched data after `await`.
- **[V]** Magento side: `CacheInvalidate\Observer\InvalidateVarnishObserver` takes the event's object, resolves its tags through `Tag\Resolver` and calls `PurgeCache::sendPurgeRequest`, which sends HTTP `PURGE` with `X-Magento-Tags-Pattern`, chunked to 7680 bytes; it only runs when the cache application is Varnish. Indexer cache cleaning is deferred and flushed once per `updateMview`/`reindexAllInvalid` run (`Indexer\Model\Processor\CleanCache` -> `DeferredCacheCleaner`). **[I]** The event that observer is bound to is `clean_cache_by_tags` (from my knowledge of core `events.xml`; I did not re-open that file today - confirm before coding).
- **[I, search-level only]** Adobe I/O Events and Adobe Commerce Webhooks require Adobe Commerce; Open Source is not supported (per Adobe's install page as surfaced by search - I did not open the page itself).
- **[V]** `mage-os/mageos-async-events` (MIT, 4.x supports Magento 2.4.4+): HTTP subscriptions via `POST /rest/V1/async_event`, queue consumers `event.trigger.consumer` / `event.retry.consumer`, quadratic backoff, 5 attempts (backoff needs RabbitMQ).
- **Not found:** I could not find a maintained open-source Magento module that turns cache tags into Next.js `revalidateTag` calls. GraphCommerce lists "Cache Notify" in its demo stack, apparently a Pro feature; its public caching doc still says there is "no communication between Magento and Next.js".

### Recommended design [I]

Write one small module (`Vendor_NextRevalidate`, ~300 LOC):

1. Observer on `clean_cache_by_tags` (same hook and `Tag\Resolver` as the Varnish observer, so it stays in lock-step with core and works whether or not Varnish is configured). Append tags to a request-scoped buffer.
2. On `shutdown`/after-commit, publish one message `{tags[], ts, origin}` to topic `next.revalidate` (AMQP; DB queue as fallback).
3. A consumer batches for 2-5 s, de-duplicates, applies storm rules, and POSTs `{tags, mode}` to `https://storefront/api/revalidate` with an HMAC-SHA256 signature and timestamp. Retries with backoff; dead-letter after N.
4. The Next Route Handler verifies the signature, maps tags, and calls `revalidateTag`.

Alternative with zero PHP: register a tiny sidecar as an extra `http_cache_hosts` entry and translate `PURGE` + `X-Magento-Tags-Pattern` into the POST (Route Handlers do not accept the `PURGE` verb). It only fires when the cache application is Varnish and gives you no queue/retry - acceptable as a stopgap.

### Tag taxonomy (1:1 with Magento, no translation table)

| Next.js tag | Applied to | Magento trigger | Profile |
|---|---|---|---|
| `cat_p_<id>` | PDP content, every PLP/search/widget entry listing that product, price entries | product save, price/tier price, stock status flip, catalog-rule reindex | `'max'` |
| `cat_p` (generic) | all product entries | full reindex, mass import, cache flush | `'max'`, rate-limited to 1/min |
| `cat_c_<id>` | category header, breadcrumbs, nav tree | category save/move | `'max'` |
| `cat_c_p_<id>` | PLP item lists for that category | product (un)assigned, position change | `'max'` |
| `cms_p_<id>` / `cms_b_<id>` | CMS page / block and pages embedding the block | CMS save | `{ expire: 0 }` |
| `config:<store>` | `storeConfig`, currency, countries | config save, cache flush | `{ expire: 0 }` |
| `nav:<store>` | menu | any `cat_c*` (coalesced) | `'max'` |
| `price:<sku>` | price entries only | price-only events, scheduled jobs | `'max'` |
| `cart:<id>`, `customer:<id>` | private-cache client entries | Server Actions | `updateTag` |

Tags are computed from response data (entity ids). In development, assert `derivedTags ⊇ X-Magento-Tags` on direct-to-PHP GET responses to catch drift.

Storm control: more than 500 distinct `cat_p_*` in one window collapses to generic `cat_p`; `'max'` (stale-while-revalidate) for everything catalog so a reindex never produces blocking misses; a global semaphore (e.g. 8) in `magentoFetch` during cache fills; Varnish absorbs the rest.

Time-based fallback: every cached scope sets an explicit `cacheLife`; a lost webhook costs at most one `revalidate` period (1 h catalog, 5 min price).

Time-triggered changes with no entity save - special price from/to dates, catalog-rule start/end, Commerce Staging updates - are **not** reliably tag-driven **[I]**. Hence the 5-minute `price` profile, plus a nightly `price:*` sweep after the catalog-rule cron.

### Sequences

- **Product save**: admin save -> `clean_cache_by_tags` [`cat_p_42`, `cat_c_p_7`...] -> queue -> consumer batch -> signed POST -> `revalidateTag('cat_p_42','max')` -> `updateTags()` writes timestamps to Valkey -> every pod picks them up in `refreshTags()` -> next visitor gets stale PDP, background refill -> following visitor gets fresh. In parallel Magento purges Varnish natively, so the refill reads fresh data.
- **Price change** (admin, API, import): as above on `cat_p_<id>`; consumer also emits `price:<sku>`. Indexed prices land after the price indexer's mview run - the tag arrives *after* reindex because cache cleaning is deferred to indexer flush.
- **Stock change**: do not depend on tags. Stock is a 30-60 s remote-cached hole; the cart mutation is authoritative. Tags, when they arrive, refresh PLP "out of stock" badges. **[V]** Upstream issue magento2#37760 reports MSI reindex over-cleaning; a community fork reports under-cleaning when salability flips without leaving the index.
- **Category reassign**: `cat_c_p_<old>`, `cat_c_p_<new>`, `cat_p_<id>` -> both PLPs and the PDP breadcrumb refresh; `nav:<store>` only if category data itself changed.
- **CMS save**: `cms_p_<id>`/`cms_b_<id>` with `{ expire: 0 }` so editors see the change on next load. **[V]** Adobe patch ACSD-51120 exists for "GraphQL GET cache not cleared for CMS pages that contain CMS blocks" - tag pages with the ids of blocks they embed.

## 6. Transport, resilience, Varnish

**Keep Varnish/Fastly in front of Magento GraphQL [I].** Reasons:

- **[V]** `use cache` keys include the build id / `deploymentId`, so "neither caching directive carries over to a new deploy". Every deploy cold-starts the data cache; Varnish makes that refill nearly free.
- **[V]** Varnish serves stale for 3 days of grace when the backend is unhealthy - free stale-if-error.
- It already receives correct purges from Magento.

Rules: public catalog queries -> **GET** via Varnish with `Store`, `Content-Currency` (and `X-Magento-Cache-Id` for group-scoped reads). Private queries and all mutations -> **POST**, bypassing Varnish. Never mix a cacheable and a private root field in one document. Minify documents; if the GET URL exceeds ~6 KB, fall back to POST (Next still caches).

`magentoFetch` contract [I]:

- `AbortSignal.timeout`: 4 s in request-time holes, 20 s in cache fills (**[V]** the build-time fill timeout is 50 s).
- One jittered retry on network error/502/503/504 for queries; never for mutations.
- Parse the body regardless of status. Magento reports failures in `errors[]` with `extensions.category` (`graphql-no-such-entity`, `graphql-authorization`, `graphql-input`...) usually with HTTP 200 (widely observed; status behaviour not re-verified today; **[V]** 2.4.6 had a regression dropping categories). Policy: `graphql-no-such-entity` -> return `null` with `cacheLife('minutes')`; `graphql-authorization` -> clear session; anything else, or partial `data` with errors, inside a cached scope -> **throw** so it is never stored.
- **[V]** For ISR, a failed revalidation keeps the last good data. I did not find the same sentence for `use cache`; verify with a test before relying on it.
- Circuit breaker per upstream; open circuit renders the hole's fallback instead of hanging the stream.
- Dedup: `'use cache'` functions dedupe within a render and across requests; wrap uncached readers in `React.cache`. Magento has no array batching - combine fields in one document instead.

## 7. Self-hosted multi-instance

- **[V]** Two separate handlers are needed: `cacheHandler` (singular: prerendered shells/ISR/route handlers) and `cacheHandlers` (plural: `use cache`), both on shared storage, `cacheMaxMemorySize: 0`, and `refreshTags()` implemented or `revalidateTag` only affects the pod that received the call. Also `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `deploymentId`, and unbuffered streaming end to end (`X-Accel-Buffering: no`).
- **[V]** Next docs name `@trieb.work/nextjs-turbo-redis-cache` and `@mrjasonroy/cache-components-cache-handler` as production-oriented community handlers; the official `cache-handler-redis` example is explicitly learning-grade. **[I]** Evaluate both against Valkey 9, keep tag timestamps in a non-evicting keyspace, and catch errors in `get()`/`refreshTags()` (**[V]** uncaught errors there become render failures).
- **[V]** CDN in front of Next: on-demand revalidation does not reach the CDN; purge HTML and RSC variants yourself and keep `_rsc` in the cache key. **[I]** Start origin-only (no HTML caching at the CDN); PPR already gives shell-first TTFB from `next start`.
- Warm-up [I]: blue/green; before switching, crawl the top-N sitemap URLs against the new pods at concurrency 4-8.

## 8. Observability

- **[V]** `instrumentation.ts` + OpenTelemetry (`@vercel/otel` or `NodeSDK`); default spans include `fetch [method] [url]`; `NEXT_OTEL_FETCH_DISABLED=1` turns it off; `NEXT_PRIVATE_DEBUG_CACHE=1` logs cache hits/misses; `x-nextjs-cache` reports `HIT|STALE|MISS|REVALIDATED`.
- **[I]** Disable the default fetch span (GET GraphQL URLs make useless, high-cardinality span names) and emit `magento.graphql <OperationName>` with attributes: operation hash, store, method, duration, upstream cache status (`Age` / Varnish hit header), `errors[].extensions.category`. Count hit/miss/stale inside the cache handler `get()`. Log every revalidation batch (tags, source, lag between Magento `ts` and apply). Alert on revalidation lag, dead-lettered messages, circuit-open, and `cat_p` generic purges.

## Sources

Next.js (nextjs.org)
- Blog index, release dates - https://nextjs.org/blog (2026-11-17)
- Next.js 16.4 - https://nextjs.org/blog/next-16-4 (2026-10-06)
- November 2026 Security Release - https://nextjs.org/blog/november-2026-security-release (2026-11-03)
- `use cache` - https://nextjs.org/docs/app/api-reference/directives/use-cache (updated 2026-11-18)
- `use cache: remote` - https://nextjs.org/docs/app/api-reference/directives/use-cache-remote (2026-08-18)
- `use cache: private` - https://nextjs.org/docs/app/api-reference/directives/use-cache-private (2026-10-15)
- `cacheLife` - https://nextjs.org/docs/app/api-reference/functions/cacheLife (2026-11-18)
- `cacheTag` - https://nextjs.org/docs/app/api-reference/functions/cacheTag (2026-11-18)
- `revalidateTag` - https://nextjs.org/docs/app/api-reference/functions/revalidateTag (2026-11-18)
- `updateTag` - https://nextjs.org/docs/app/api-reference/functions/updateTag (2026-11-18)
- `cacheHandlers` - https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheHandlers (2026-10-15)
- Self-hosting - https://nextjs.org/docs/app/guides/self-hosting (2026-10-15)
- How revalidation works - https://nextjs.org/docs/app/guides/how-revalidation-works (2026-06-01)
- CDN caching - https://nextjs.org/docs/app/guides/cdn-caching (2026-08-25)
- PPR platform guide - https://nextjs.org/docs/app/guides/ppr-platform-guide (2026-03-30)
- ISR with Cache Components - https://nextjs.org/docs/app/guides/incremental-static-regeneration-cache-components (2026-11-18)
- ISR - https://nextjs.org/docs/app/guides/incremental-static-regeneration (2026-10-15)
- `generateStaticParams` - https://nextjs.org/docs/app/api-reference/functions/generate-static-params (2026-11-18)
- Fetching data - https://nextjs.org/docs/app/getting-started/fetching-data (2026-09-01)
- OpenTelemetry - https://nextjs.org/docs/app/guides/open-telemetry (2026-10-22)
- Redis cache handler example README - https://github.com/vercel/next.js/blob/canary/examples/cache-handler-redis/README.md (fetched 2026-11-19)

Magento / Adobe Commerce / Mage-OS
- GraphQL caching - https://developer.adobe.com/commerce/webapi/graphql/usage/caching (fetched 2026-11-19)
- Adobe Commerce 2.4.9 release notes - https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/adobe-commerce/2-4-9 (last update 2026-08-12; first 100k chars read)
- `GraphQlCache/Controller/Plugin/GraphQl.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/GraphQlCache/Controller/Plugin/GraphQl.php
- `GraphQlCache/Model/CacheableQueryHandler.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/GraphQlCache/Model/CacheableQueryHandler.php
- `CatalogGraphQl/.../Product/Identity.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/CatalogGraphQl/Model/Resolver/Product/Identity.php
- `CacheInvalidate/Observer/InvalidateVarnishObserver.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/CacheInvalidate/Observer/InvalidateVarnishObserver.php
- `CacheInvalidate/Model/PurgeCache.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/CacheInvalidate/Model/PurgeCache.php
- `Indexer/Model/Processor/CleanCache.php` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/Indexer/Model/Processor/CleanCache.php
- `PageCache/etc/varnish6.vcl` - https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/PageCache/etc/varnish6.vcl
- MSI indexer cache issue - https://github.com/magento/magento2/issues/37760 (2023)
- ACSD-51120 - https://experienceleague.adobe.com/en/docs/commerce-knowledge-base/kb/support-tools/patches/v1-1-33/acsd-51120-graphql-get-requests-cache-not-cleared-for-cms-pages
- Adobe I/O Events install (Commerce only) - https://developer.adobe.com/commerce/extensibility/events/installation (search result only)
- Mage-OS 3.6.0 - https://mage-os.org/releases/2026-10-14-mage-os-3-6-0-release/ (2026-10-14)
- Mage-OS Async Events - https://github.com/mage-os/mageos-async-events (fetched 2026-11-19)
- GraphCommerce caching - https://www.graphcommerce.org/docs/framework/caching (undated)

GraphQL tooling
- Client preset - https://the-guild.dev/graphql/codegen/plugins/presets/preset-client (v7.0.0, 2026-11-07)
- gql.tada releases - https://github.com/0no-co/gql.tada/releases (1.11.5, 14 Nov)
- gql.tada persisted documents - https://gql-tada.0no.co/guides/persisted-documents
- Apollo Next.js integration - https://www.apollographql.com/docs/react/integrations/nextjs (search result only)
