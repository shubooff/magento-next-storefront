# 02 - Magento 2 as a headless backend (state on 2026-11-19)

Legend: **[V]** = verified on a primary source during this research (URL in Sources). **[I]** = my inference or recommendation. **[U]** = could not be confirmed on a primary source.

## 1. Release line, requirements, lifecycle

**[V] Current lines** (Adobe "Released versions", page updated 2026-10-14; GitHub tags):

| Line | Latest | Released | Regular support ends |
|---|---|---|---|
| 2.4.9 | 2.4.9 (no `-p1` exists) | 2026-05-12 | 2029-05-31 |
| 2.4.8 | 2.4.8-p5 | 2026-05-12 | 2028-05-31 |
| 2.4.7 | 2.4.7-p10 | 2026-05-12 | 2027-05-31 (extended to 2028-05-31) |
| 2.4.6 | - | - | ended 2026-08-11 |

- **[V]** `2.4.10-alpha1` is tagged; its notes list 152 Open Source fixes, several GraphQL fixes (route query no longer renders full CMS content when only URL metadata is requested; no duplicate active carts under concurrency) and Predis 3.x. No GA date is published; the policy says the full patch ships annually in May.
- **[V] Cadence changed.** One full release per year (May), one alpha and one beta per year, security patches "at least annually", plus **isolated security patch files** released independently. There has been no `2.4.9-p1`; the August and October 2026 fixes shipped as isolated patches (`249-2026-08-001-CE`, `249-2026-10-001-CE`, the latter APSB26-153 including a CVSS 10.0 unauthenticated RCE, CVE-2026-103849).
- **[V] 2.4.9 on-premises requirements** (system requirements page, updated 2026-10-13): PHP 8.5, Composer 2.10, MySQL 8.4, MariaDB 12.3, OpenSearch 3, Valkey 9, Varnish 8, RabbitMQ 4.3, ActiveMQ Artemis 2, nginx 1.30. Redis, Elasticsearch and Apache are not listed for 2.4.9. For 2.4.8-p5: PHP 8.4/8.3, MariaDB 11.4/11.8, OpenSearch 3, Elasticsearch 8, Valkey 8.1.
- **[V]** 2.4.9 highlights: PHP 8.5, Symfony 7.4 LTS, 580 core fixes.
- **[V] Gotcha:** the 2.4.9 tag ships only `varnish4/5/6/7.vcl` in `Magento_PageCache/etc` although Varnish 8 is the stated requirement. Use `varnish7.vcl` as the base (or the Elgentos VCL) and test it.
- **[U]** An Adobe support notice (seen only as a search snippet) says 2.4.8 and 2.4.9 are the last lines supporting MySQL. Treat MariaDB as the safer default.

## 2. Mage-OS

- **[V]** Latest: **Mage-OS 4.0.0**, dated 2026-10-30 (GitHub release published 2026-11-03), based on **Magento Open Source 2.4.9**. Composer constraint: `php ~8.3.0||~8.4.0||~8.5.0` (read from `repo.mage-os.org`). 2026 history: 2.1.0 (Jan), 2.3.0 (May, last 2.x), 3.0.0 (May 18-20, first on 2.4.9), 3.3.0-3.6.0 (Aug-Oct security releases), 4.0.0.
- **[V] Support policy:** security fixes for the **latest release branch only**; 3.6.0 went end-of-life the day 4.0.0 shipped. Mage-OS ports Adobe's isolated patches "within days".
- **[V] Differences from Magento Open Source** (features page, 4.0 notes, composer metadata): public Composer repo without keys; bundled `mage-os/module-rma` 2.5.1 (returns), `mage-os/module-passkey-auth` 1.0.2, `module-seo` (JSON-LD, hreflang, canonical), `module-aeo` (llms.txt), `module-faq`, `module-shopping-feed`, AI admin assistant, `elgentos/magento2-varnish-extended` 2.0.7, `swissup/module-ignition`, `n98/magerun2-dist` ^10, ScopeHint, native WebP/AVIF upload, faster `setup:di:compile`, MSI source-level reservations. Page Builder and Luma are still included.
- **[V] Headless-relevant additions:**
  - `mage-os/module-rma` ships a GraphQL schema: queries `customerReturns`, `customerReturn`, `guestReturn`, `returnComments`; mutations `createCustomerReturn`, `createGuestReturn`, `addReturnComment`. This closes the largest Open Source gap (RMA is otherwise Adobe Commerce only). Note the names differ from Adobe's `requestReturn`.
  - Passkey module exposes GraphQL (`createPasskeyAuthenticationOptions`, `verifyPasskeyAuthentication`, `verifyPasskeyRegistration`, ...). Requires HTTPS; off by default.
  - 4.0.0 restored deferred product batching in Catalog and Bundle GraphQL resolvers (#390), fixed the customer resolver-cache key to include website ID (#389), fixed order dates in sales GraphQL (#369).
- **[I] Production readiness:** credible. Same core as 2.4.9, claimed 100% extension compatibility (their claim, no published methodology), monthly security follow-up. The cost is the "latest branch only" policy: you must take every release, including feature releases that add ~30 packages.

## 3. Adobe's direction and what is paid-only

- **[V] Four offerings** (page updated 2026-11-13): on-prem, Cloud (PaaS), **Adobe Commerce as a Cloud Service (ACCS, SaaS)**, **Adobe Commerce Optimizer (ACO)**.
- **[V] ACCS** (overview updated 2026-11-11): continuous updates (sandbox first, auto-applied to production after 30 days), **does not support Luma**, storefront is "Commerce Storefront" on Edge Delivery Services, extensibility out-of-process via API Mesh, App Builder, Events, Webhooks, Admin UI SDK. The SaaS GraphQL schema **removes all deprecated queries/fields** and replaces core `products`/`categories` with Catalog Service versions (not backward compatible).
- **[V] Edge Delivery storefront + drop-ins** (backends page updated 2026-10-28): "All drop-in components require an Adobe Commerce as a Cloud Service or Adobe Commerce Optimizer license." PaaS alone is not enough. "**Magento Open Source is not supported for this storefront path.**"
- **[V]** Catalog Service, Live Search, Product Recommendations: preinstalled on ACCS, installable extensions on PaaS. Open Source availability is not stated on Adobe's table; secondary sources say Commerce licence required **[U]**. B2B is a separately licensed extension on PaaS. Payment Services is available to Open Source.
- **[V]** Adobe I/O Events for Adobe Commerce: "Magento Open Source is not supported." **[I]** Treat App Builder, API Mesh and Commerce Webhooks as paid-only as well.
- **[V] GraphQL Application Server** (Swoole): "It is not available for Magento Open Source." Requires Commerce 2.4.7+, Swoole 5+, `bin/magento server:run` behind an nginx `/graphql` proxy; Adobe claims up to 30% lower response time.
- **[V] PWA Studio:** still released (14.5.1 May 2026 for PHP 8.5; 14.5.2 on 2026-11-03), but only compatibility and bug fixes, and every release since 14.0.1 carries the same known issue (stale cart ID after logout). No formal deprecation notice exists. **[I]** It is in de facto maintenance mode; do not build on it.
- **[V] Luma:** still shipped in 2.4.9 and Mage-OS 4.0 (`theme-frontend-luma`), unsupported on ACCS. **[U]** No official end-of-life date.
- **[V] Hyvä** theme has been free/open source (OSL 3.0/AFL 3.0) since November 2025; it is the mainstream non-headless path, which matters because most new community modules target Hyvä, not GraphQL.

**[I] Conclusion:** Adobe's headless investment is entirely on the licensed SaaS side. On Open Source/Mage-OS the core GraphQL API (`/graphql`) is stable, receives fixes, but gets few new features. A Next.js storefront should target the **PaaS/Open Source schema**, avoid every deprecated field (so an ACCS move stays possible), and wrap catalog reads behind an interface so Catalog Service could be swapped in later.

## 4. GraphQL coverage map

Open Source column verified by reading every `etc/schema.graphqls` at tag `2.4.9` (41 GraphQL modules) plus `magento/inventory`. Commerce-only items are per Adobe's docs (`commerce-only` include on the page) and are absent from the Open Source repo.

| Domain | Open Source 2.4.9 | Key operations | Gaps / notes |
|---|---|---|---|
| Catalog, search, layered nav | Yes | `products(search, filter, sort, pageSize, currentPage)` with `aggregations`, `sort_fields`, `suggestions`, `page_info` | `filters` deprecated. No autocomplete endpoint beyond `products`. Live Search/Catalog Service are paid |
| Categories | Yes | `categories` (paginated); `category`, `categoryList` deprecated | - |
| Product types | Yes: simple, virtual, configurable, bundle, grouped, downloadable | `addProductsToCart` (generic); type-specific add mutations are legacy | Gift-card product type is Commerce only |
| URL resolution | Yes | `route(url)` returning `RoutableInterface` (PRODUCT, CATEGORY, CMS_PAGE, `redirect_code`); `urlResolver` deprecated | No query to enumerate all URLs/rewrites (sitemap must paginate products, categories and use REST/custom for CMS pages) |
| CMS | Partial | `cmsPage(identifier)`, `cmsBlocks(identifiers)` | Only **raw HTML** `content` (Page Builder markup with data attributes). No page listing, no structured Page Builder JSON, no widgets API, no menus |
| Store config | Yes | `storeConfig`, `availableStores`, `currency`, `countries`, `country` | - |
| Customer + addresses | Yes | `generateCustomerToken`, `revokeCustomerToken`, `createCustomerV2`, `updateCustomerV2`, `updateCustomerEmail`, `changeCustomerPassword`, `requestPasswordResetEmail`, `resetPassword`, `confirmEmail`, `resendConfirmationEmail`, `deleteCustomer`, `create/update/deleteCustomerAddress(V2)`, `isEmailAvailable`, `customerGroup` | No social login. Customer token default lifetime **1 hour**. `exchangeExternalCustomerToken` is listed in the Open Source 2.4.9 notes but I did not find it in the 2.4.9 Open Source schema files [U] |
| Cart | Yes | `createGuestCart`, `customerCart`, `cart`, `addProductsToCart`, `updateCartItems`, `removeItemFromCart`, `applyCouponToCart`, `mergeCarts`, `assignCustomerToGuestCart`, `estimateTotals`, `estimateShippingMethods`, `clearCart` (new for Open Source in 2.4.9) | `createEmptyCart` superseded by `createGuestCart` |
| Checkout | Yes | `setGuestEmailOnCart`, `setShippingAddressesOnCart`, `setBillingAddressOnCart`, `setShippingMethodsOnCart`, `setPaymentMethodOnCart`, `placeOrder`, `checkoutAgreements`, `pickupLocations` (MSI) | - |
| Payments | Partial | Offline methods, PayPal Express/Payflow/Hosted Pro, `customerPaymentTokens`, `deletePaymentToken` | Each PSP (Adyen, Stripe, Mollie, Braintree, Payment Services) needs its own GraphQL module; verify per PSP |
| Orders | Yes | `customer.orders` (filter, scope) with `invoices`, `shipments.tracking`, `credit_memos`; `guestOrder`, `guestOrderByToken`; `reorderItems`; `cancelOrder`, `confirmCancelOrder`, `requestGuestOrderCancel` | No PDF/print documents |
| Wishlist | Yes (single list) | `customer.wishlists`, `wishlist_v2`, `addProductsToWishlist`, `removeProductsFromWishlist`, `updateProductsInWishlist`, `addWishlistItemsToCart`, `clearWishlist` (2.4.9) | Multiple wishlists: Commerce only. No guest wishlist |
| Compare | Yes | `compareList`, `createCompareList`, `addProductsToCompareList`, `removeProductsFromCompareList`, `assignCompareListToCustomer`, `deleteCompareList` | - |
| Reviews | Yes | `product.reviews`, `customer.reviews`, `productReviewRatingsMetadata`, `createProductReview` | - |
| Newsletter, contact | Yes | `subscribeEmailToNewsletter`, `is_subscribed` via `updateCustomerV2`, `contactUs`, `sendEmailToFriend` | No guest unsubscribe mutation |
| Gift messages | Yes | `gift_message` on cart, items, orders | Gift wrapping/registry: Commerce only |
| Downloadable library | Yes | `customerDownloadableProducts` | - |
| Product alerts, recently viewed | **No** | - | No `ProductAlertGraphQl` module exists; custom module needed |
| Returns / RMA | **No** (Commerce only: `requestReturn`, `addReturnComment`, `addReturnTracking`) | - | Mage-OS: `mage-os/module-rma` GraphQL |
| Gift cards, store credit, reward points | **No** (Commerce only) | - | Third-party modules |
| B2B: company, negotiable quotes, requisition lists, purchase orders, shared catalogs | **No** (Commerce + B2B licence) | - | Shared catalogs have no dedicated storefront queries; they alter catalog/price visibility |
| Staging preview (`Preview-Version`), segments, dynamic blocks | **No** (Commerce only) | - | - |

## 5. GraphQL performance and caching

**[V] HTTP caching rules** (Adobe caching doc + `varnish7.vcl` at 2.4.9):
- Only **GET** queries are cacheable; POST never is. Fastly/Varnish cache GETs carrying `query=` in the URL.
- Cacheable root queries: `products`, `categories`, `category`, `categoryList`, `cmsPage`, `cmsBlocks`, `route`, `urlResolver`, `storeConfig`, `availableStores`, `countries`, `country`, `currency`, `customAttributeMetadata(V2)`, `attributesForm`, `attributesList`. Uncached: `cart`, `customer`, `customerOrders`, `customerDownloadableProducts`, `customerPaymentTokens`, `wishlist`.
- **One uncached query in a request disables caching for the whole request**, so never mix `cart`/`customer` with catalog queries.
- VCL hashes on `X-Magento-Cache-Id`, `Store`, `Content-Currency`. Requests with `Authorization: Bearer` but no `X-Magento-Cache-Id` bypass the cache. `X-Magento-Vary` is not used for GraphQL.
- `X-Magento-Cache-Id` (since 2.4.4) = SHA-256 of store ID, currency, logged-in flag, customer group, tax rate, salt. Returned on query responses, not on mutations; works only with Varnish/Fastly, not the built-in FPC. Extend with `idFactorProviders` in `di.xml`.
- `X-Magento-Tags` and `X-Magento-Cache-Debug` appear only in developer mode.
- **[V] Resolver cache** (`Magento_GraphQlResolverCache`, in Open Source): application-level caching registered for `cmsPage`, `cmsBlocks`, `customer`, and product `media_gallery`.

**[V] Limits** (from `Magento_GraphQl/etc/di.xml` and `config.xml` at 2.4.9): `queryDepth` 20, `queryComplexity` 1000, parser `maxNestingDepth` 200, alias limit 10 (`graphql/validation/maximum_alias_allowed`), query length 1,048,576. Depth/complexity are DI arguments on `Magento\Framework\GraphQl\Query\QueryComplexityLimiter`; change via `di.xml` or `Yireo_CustomGraphQlQueryLimiter`.

**[V] Sessions:** set `bin/magento config:set graphql/session/disable 1` (since 2.4.5). Adobe advises against cookies with GraphQL and against mixing cookies and bearer tokens. Issue #34758 (Redis session lock on every GraphQL GET, serialising concurrent requests) was open from 2021 until PR #40788 closed it on 2026-10-07; that fix is not in 2.4.9, so the config flag is mandatory.

**[V] Persisted queries:** not in core. The only community module found (`danslo/magento2-module-automatic-persisted-queries`) was last pushed 2023-08. **[I]** Do not depend on APQ; send GET with a compact query string and keep queries well under URL limits (~8 KB), falling back to POST only for uncacheable operations.

**Known bugs/gotchas (with links):**
- **[V]** #36142: `route` results for products and CMS pages were never cached (2.4.5 era).
- **[V]** #40823 (May 2026): reported loss of `cat_p_*`/`cat_c_*` tags on GraphQL FPC entries; maintainers could not reproduce, closed 2026-08-20 without a fix. **[I]** Add an integration test that edits a product and asserts the Varnish entry is purged.
- **[V]** #30467: product position changes in a category do not invalidate cached GraphQL results.
- **[V]** Mage-OS 4.0 #390 "restored deferred product batching" implies an N+1 regression existed in the 2.4.9-based 3.x line.
- **[I] N+1 hotspots:** `products` with `aggregations` (layered nav dominates cost), configurable `variants` with full child product fields, `categories { products }`, `related/upsell/crosssell` with nested prices, `price_range` on large lists. Request only needed fields, cap `pageSize` (24-48), split PLP items from aggregations if profiling shows it helps.
- **[U] Typical response times:** no authoritative 2026 benchmark exists. Field experience: Varnish hits single-digit ms; uncached PHP-FPM GraphQL bootstrap rarely under 150-300 ms, heavy PLP queries 500 ms-2 s. Measure with k6 on real data.

**[I] Consequence for Next.js:** two cache layers. Next.js Cache Components own page/data caching; Varnish in front of `/graphql` protects origin for cache misses and revalidation storms. Invalidation needs a Magento-to-Next webhook; none exists in core for Open Source.

## 6. Local development on Apple Silicon with Rancher Desktop (moby)

| Tool | Version (date) | Rancher Desktop | Notes |
|---|---|---|---|
| **DDEV** | v1.25.5 (2026-10-26) | **[V] Officially supported, with automated tests.** "Choose only the Docker option and turn off Kubernetes." | `magento2` project type; OpenSearch via `ddev add-on get ddev/ddev-opensearch` (2.2.2). Honors `DOCKER_HOST`. Mage-OS recommends it |
| markshust/docker-magento | 53.2.0 (2026-10-28) | **[U]** Docs name Docker Desktop and OrbStack only | Defaults to Mage-OS (`onelinesetup ... magento.test mageos 3.6.0`), PHP 8.2-8.5 images, OpenSearch 3, Varnish 7.7 optional, MariaDB 11.4 default; `bin/init` adds sample data. Plain compose, so likely fine on moby [I] |
| Warden | 0.16.1 (2026-04-14) | **[U]** Docs list Docker Desktop for Mac only; requires Mutagen | Works on moby in principle; unsupported combination |
| Plain docker compose | - | Yes | Most control, most maintenance |

**[I] Recommendation: DDEV.** It is the only option with a documented, tested Rancher Desktop path, and it gives Varnish, Valkey/Redis, RabbitMQ and OpenSearch as add-ons so local matches production caching. Rancher Desktop latest is v1.25.0 (2026-11-05); use dockerd (moby), Kubernetes off, VZ + virtiofs, 8 GB+ RAM. This machine uses a custom `DOCKER_HOST` socket, which DDEV respects.

**[V] Getting packages:**
- Mage-OS (no keys): `composer create-project --repository-url=https://repo.mage-os.org/ mage-os/project-community-edition:4.0.0 .` Both `repo.mage-os.org` and `mirror.mage-os.org` returned HTTP 200 without authentication; the mirror serves `magento/project-community-edition` 2.4.9 (and 2.4.10-alpha1) as a drop-in for `repo.magento.com`.
- Adobe repo: `repo.magento.com` needs Marketplace public/private keys in `auth.json` (DDEV: `~/.ddev/homeadditions/.composer/auth.json`).
- Sample data: `bin/magento sampledata:deploy && bin/magento setup:upgrade` (documented for both DDEV and Mage-OS).

## 7. Community modules for headless (status on 2026-11-19, from GitHub)

| Module | Purpose | Last push |
|---|---|---|
| `elgentos/magento2-varnish-extended` | Optimised VCL, tracking-param stripping, VCL tests; bundled in Mage-OS | 2026-11-06 |
| `elgentos/magento2-prismicio` | Prismic CMS integration | 2026-11-18 |
| `yireo/Yireo_GraphQlRateLimiting` | Rate limiting for GraphQL | 2026-11-18 |
| `yireo/Yireo_CustomGraphQlQueryLimiter` | Configure depth/complexity limits | 2026-11-18 |
| `yireo/Yireo_AdditionalEndpointsGraphQl` | Extra GraphQL endpoints | 2026-11-18 |
| `yireo/magento2-replace-graphql` | Composer `replace` to remove GraphQL modules (do not use here) | 2026-09-11 |
| `graycoreio/magento2-graphql-introspection-cache` | Caches introspection (speeds codegen) | 2026-10-28 |
| `graycoreio/magento2-graphql-logger` | Logs unique queries in development | 2026-10-27 |
| `SnowdogApps/magento2-menu` | Menu editor with GraphQL (fills the navigation gap) | 2026-11-01 |
| `graphcommerce-org/magento2-GraphCommerce_*` | Catalog GraphQL helpers for GraphCommerce (Next.js) | 2026-10 |
| `graphcommerce-org/magento2-GraphCommerce_PagebuilderGraphQL` | Structured Page Builder data over GraphQL | 2025-01 (stale) |
| `mage-os/module-rma`, `mage-os/module-passkey-auth` | Returns and passkeys with GraphQL | 2026-11 |
| `hyva-themes/magento2-graphql-tokens`, `-graphql-view-model` | Hyvä-side GraphQL helpers (not useful for a separate frontend) | 2026-04 |
| `run-as-root/magento2-prometheus-exporter` | Metrics | 2026-08-04 |
| `mageplaza/magento-2-webhook` | Generic webhooks | **archived**, 2023 |

**[V] Gap:** GitHub searches found no maintained open-source "Magento to Next.js revalidation webhook" module. **[I]** Write a small in-house module: observe cache-tag invalidation (`clean_cache_by_tags` / the same point where Magento sends Varnish `PURGE`), queue via the message queue, POST batched tags (`cat_p_123`, `cat_c_45`, `cms_p_7`, `cms_b_x`) to a signed Next.js route handler that maps them to `revalidateTag`.

## 8. Recommendations

1. Backend: **Mage-OS 4.0.x (base 2.4.9)** on PHP 8.4, MariaDB, OpenSearch 3, Valkey, Varnish, RabbitMQ; stay schema-compatible with Magento Open Source 2.4.9.
2. Use only non-deprecated GraphQL: `route`, `categories`, `products.aggregations`, `createGuestCart`, `addProductsToCart`, `createCustomerV2`, `customer.orders`, `wishlist_v2`.
3. Split operations by cacheability; send cacheable ones as GET with `Store`/`Content-Currency`; never combine with `cart`/`customer`.
4. Set `graphql/session/disable=1`; bearer tokens only; plan for the 1-hour token lifetime (raise it or re-authenticate).
5. Build the revalidation webhook module and a schema-diff CI job (introspection snapshot per upgrade).
6. Local: DDEV on Rancher Desktop with the Mage-OS repo and sample data.
7. Do not rely on core CMS for rich content; see the CMS report.

## Sources

- Adobe, Released versions (updated 2026-10-14): https://experienceleague.adobe.com/en/docs/commerce-operations/release/versions
- Adobe, Lifecycle policy: https://experienceleague.adobe.com/en/docs/commerce-operations/release/planning/lifecycle-policy
- Adobe, Release schedule (updated 2026-10-08): https://experienceleague.adobe.com/en/docs/commerce-operations/release/planning/schedule
- Adobe, System requirements (updated 2026-10-13): https://experienceleague.adobe.com/en/docs/commerce-operations/installation-guide/system-requirements
- Adobe, Magento Open Source 2.4.9 release notes (2026-05-12): https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-9
- Adobe, Magento Open Source 2.4.10-alpha1 notes (updated 2026-10-13): https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-10
- Adobe, MySQL end-of-support notice (snippet only): https://experienceleague.adobe.com/en/docs/support-resources/adobe-support-tools-guide/adobe-commerce-support/mysql-end-of-support-notice-and-database-compatibility-guidance-for-adobe-commerce
- magento/magento2 tag 2.4.9 (schema files, `GraphQl/etc/di.xml`, `PageCache/etc/varnish7.vcl`): https://github.com/magento/magento2/tree/2.4.9/app/code/Magento
- magento/inventory GraphQL modules: https://github.com/magento/inventory
- Adobe, GraphQL caching: https://developer.adobe.com/commerce/webapi/graphql/usage/caching
- Adobe, GraphQL headers: https://developer.adobe.com/commerce/webapi/graphql/usage/headers
- Adobe, Authorization tokens: https://developer.adobe.com/commerce/webapi/graphql/usage/authorization-tokens
- Adobe, GraphQL overview (PaaS vs SaaS schema): https://developer.adobe.com/commerce/webapi/graphql/
- Adobe, `requestReturn` (commerce-only): https://developer.adobe.com/commerce/webapi/graphql/schema/orders/mutations/request-return/
- Adobe, GraphQL Application Server (updated 2026-10-08): https://experienceleague.adobe.com/en/docs/commerce-operations/performance-best-practices/concepts/application-server
- Adobe, Commerce options (updated 2026-11-13): https://experienceleague.adobe.com/en/docs/commerce-learn/tutorials/getting-started/capabilities/adobes-available-commerce-options
- Adobe, ACCS overview (updated 2026-11-11): https://experienceleague.adobe.com/en/docs/commerce/cloud-service/overview
- Adobe, Platform and services (updated 2026-10-21): https://experienceleague.adobe.com/en/docs/commerce/information-center/explore-platforms-and-services/platform-and-services
- Adobe, Storefront backends (updated 2026-10-28): https://experienceleague.adobe.com/en/tools/commerce-storefront/get-started/backends/
- Adobe, I/O Events installation: https://developer.adobe.com/commerce/extensibility/events/installation
- PWA Studio releases: https://github.com/magento/pwa-studio/releases
- Hyvä open-source announcement (Nov 2025): https://hyva.io/blog/news/hyva-is-free-open-source.html
- Mage-OS releases: https://mage-os.org/product/releases/
- Mage-OS 4.0.0 (2026-10-30): https://mage-os.org/releases/2026-10-30-mage-os-4-0-0-release/ and https://github.com/mage-os/mageos-magento2/releases/tag/4.0.0
- Mage-OS 3.6.0 (2026-10-14): https://mage-os.org/releases/2026-10-14-mage-os-3-6-0-release/
- Mage-OS features: https://mage-os.org/product/features/
- Mage-OS installation: https://mage-os.org/get-started/installation
- Mage-OS Composer repo metadata: https://repo.mage-os.org/p2/mage-os/product-community-edition.json and https://mirror.mage-os.org/packages.json
- mage-os/module-rma: https://github.com/mage-os/module-rma ; mage-os/module-passkey-auth: https://github.com/mage-os/module-passkey-auth
- Issues: https://github.com/magento/magento2/issues/34758 , https://github.com/magento/magento2/pull/40788 , https://github.com/magento/magento2/issues/40823 , https://github.com/magento/magento2/issues/36142 , https://github.com/magento/magento2/issues/30467
- DDEV Docker providers: https://docs.ddev.com/en/stable/users/install/docker-installation/ ; DDEV quickstart (Magento 2): https://docs.ddev.com/en/stable/users/quickstart/ ; DDEV releases: https://github.com/ddev/ddev/releases
- Warden install docs: https://docs.warden.dev/installing.html ; https://github.com/wardenenv/warden
- docker-magento: https://github.com/markshust/docker-magento
- Rancher Desktop releases: https://github.com/rancher-sandbox/rancher-desktop/releases
- Community modules: https://github.com/elgentos/magento2-varnish-extended , https://github.com/elgentos/magento2-prismicio , https://github.com/yireo/Yireo_GraphQlRateLimiting , https://github.com/yireo/Yireo_CustomGraphQlQueryLimiter , https://github.com/yireo/Yireo_AdditionalEndpointsGraphQl , https://github.com/graycoreio/magento2-graphql-introspection-cache , https://github.com/SnowdogApps/magento2-menu , https://github.com/graphcommerce-org/magento2-GraphCommerce_PagebuilderGraphQL , https://github.com/danslo/magento2-module-automatic-persisted-queries , https://github.com/mageplaza/magento-2-webhook
