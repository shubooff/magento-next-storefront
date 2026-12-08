# 09 — Fact-check of research reports 01–08

> **Partly outdated (2026-11-27):** "no 2.4.9-p1" is still true, but Adobe now ships 2.4.9's security fixes as isolated patch files: see [17, section 5](17-best-practices-2026.md#5-headless-magento-249).

Checked on 2026-11-19 against primary sources: the npm registry, Packagist, `repo.mage-os.org` composer metadata, the `magento/magento2` source at tag `2.4.9`, nextjs.org docs fetched as Markdown, Adobe Experience League / developer.adobe.com, and GitHub pages.

**Result: 28 claims checked — 24 confirmed, 4 corrected, 0 unverifiable.**
The Next.js and version/date claims held up almost entirely. The corrections are all on the Magento side or in recommended packages.

## Corrections that change the plan

1. **`exchangeExternalCustomerToken` is not in Magento Open Source 2.4.9.** Report 06 builds its social-login and passkey design on it. It appears in Adobe's "Magento Open Source 2.4.9" release notes (LYNX-815), but a search of the full `2.4.9` source tarball returns zero matches, and it is absent from `2.4-develop` too. Adobe's mutation page says only "now available on Adobe Commerce 2.4.9". Treat it as Adobe Commerce only until introspection on a real instance proves otherwise.
   - Alternative that does exist: Mage-OS 4.0.0 bundles `mage-os/module-passkey-auth` 1.0.2, which has its own GraphQL mutations (`createPasskeyAuthenticationOptions`, `verifyPasskeyAuthentication`, `verifyPasskeyRegistration`, `renameCustomerPasskey`, `deleteCustomerPasskey`). Report 06 listed passkey GraphQL as "not verified"; it is verified.
   - Social login on Open Source still needs a small custom module that mints a customer token for an IdP-verified email.
2. **Duplicate orders from parallel `placeOrder` calls were fixed in core.** Report 06 says a BFF lock is required because issue #36274 was unresolved. The issue was closed as completed on 2022-11-07 (internal ticket ACP2E-1194). Community PR #36313 was closed unmerged, but Adobe shipped its own fix: at tag `2.4.9`, `Magento\Quote\Model\QuoteManagement` runs order placement inside `CartMutexInterface`. `PlaceOrderInput` is still `cart_id` only, so there is no idempotency key. A BFF lock is still useful for returning the same result on a retry, but it is not the only thing preventing double orders.
3. **`Yireo_GraphQlRateLimiting` is not installable as released.** Report 02 recommends it. The latest tagged release is 0.0.5 (2024-04-12) and requires `php: 7.4.*`. Only untagged `dev-master` (pushed 2026-11-18) declares `php >=8.2 <8.6`. Use CDN/BFF rate limiting, or pin a reviewed commit.
4. **`cacheLife` shell rules are stricter than reports 01 and 05 state.** There are three thresholds, not two:
   - `revalidate: 0` or `expire` under 5 minutes: excluded from prerenders (dynamic hole).
   - `stale` under 30 seconds: excluded from prerenders.
   - `stale` from 30 seconds to under 5 minutes: prerendered, but **excluded from the App Shell**.
   So "keep `expire` >= 5 minutes for anything in the shell" is incomplete: a custom profile also needs `stale` >= 300. Every profile proposed in report 05 should set `stale` explicitly.

## Disagreements between reports, resolved

| Question | Resolution |
|---|---|
| Which Magento version are Mage-OS 3.6.0 and 4.0.0 based on? (05 said 3.6.0 is on 2.4.9 and had not examined 4.0.0; 06 said the release page does not say) | Both. Composer metadata for `mage-os/product-community-edition` 3.5.0, 3.6.0 and 4.0.0 all carry `extra.magento_version: 2.4.9`; 4.0.0 also `replace`s `magento/product-community-edition 2.4.9`. |
| Is `exchangeExternalCustomerToken` in Open Source? (02 doubted it, 06 asserted it) | Report 02 was right. See correction 1. |
| Do the Mage-OS passkey modules have GraphQL? (02 yes, 06 unverified) | Yes. See correction 1. |
| Exact version of `@apollo/client-integration-nextjs` (05: 0.14.1 vs 0.14.5) | 0.14.5, published 2026-04-09. |
| Was a `2.4.9-p1` tagged? (07 unsure) | No. Adobe's released-versions page (updated 2026-10-14) lists none; `2.4.10-alpha1` is dated 2026-10-13. |

## Verdict table

| # | Topic | Claim (short) | Status | Evidence |
|---|---|---|---|---|
| 1 | nextjs | Latest stable Next.js 16.4.6 (2026-11-09); 16.4 on 2026-10-06; 16.0 GA 2025-10-21; canary 16.5.0-canary.54 | Confirmed | npm: `latest` 16.4.6 at 2026-11-09T20:33Z, 16.4.0 at 2026-10-06, 16.0.0 at 2025-10-22T00:12Z UTC, canary tag matches |
| 2 | nextjs / design | 16.4 ships React 19.3 (2026-09-09) with stable `<ViewTransition>`; react latest 19.3.1 | Confirmed | 16.4 blog; npm react 19.3.0 at 2026-09-09, 19.3.1 at 2026-10-14; view-transitions guide: "work in the App Router with no configuration" |
| 3 | nextjs | Cache Components stable since 16.0, recommended since 16.4, create-next-app default, default in 17; `cacheComponents` + `partialPrefetching`; `experimental.ppr` removed | Confirmed | 16.4 blog and `cacheComponents` reference (version history 16.0.0; unset `partialPrefetching` logs a warning) |
| 4 | nextjs / caching / cms | `revalidateTag(tag, profile \| {expire})`; single-arg deprecated; `'max'` = SWR; `{expire: 0}` for webhooks; `updateTag` Server Actions only | Confirmed | `revalidateTag` and `updateTag` references, updated 2026-11-18. Note: the deprecated single-arg form behaves like `{expire: 0}` |
| 5 | nextjs / caching | `cacheLife` prerender thresholds and "expire >= 5 min keeps content in the shell" | **Corrected** | See correction 4 |
| 6 | nextjs / caching | `use cache` and `use cache: remote` entries do not survive a deploy; `use cache: private` is never stored server-side in production | Confirmed | `use-cache`, `use-cache-remote`, `use-cache-private` references |
| 7 | nextjs | `middleware` renamed `proxy`, Node runtime only, setting `runtime` throws; `dynamic`/`revalidate`/`fetchCache`/`dynamicParams` removed under Cache Components; `ensureStatic` exists | Confirmed | proxy reference and route-segment-config version history |
| 8 | nextjs / caching | Multi-instance self-hosting needs `cacheHandler` and `cacheHandlers`, `refreshTags()`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `deploymentId`; two community Redis handlers are named in the docs | Confirmed | Self-hosting guide. Package status: `@trieb.work/nextjs-turbo-redis-cache` 1.18.2 (2026-10-16), peers `next >=15.0.3 <17` and `redis` pinned to exactly `4.7.0`; `@mrjasonroy/cache-components-cache-handler` 16.4.6 (2026-11-10), peer `next ~16.4.0` |
| 9 | nextjs / caching | 16.4.5 (2026-11-03) is the security floor: `use cache` disclosure bugs and self-hosted shared-shell poisoning with Partial Prefetching unset | Confirmed | November 2026 Security Release post; npm 16.4.5 at 2026-11-03 |
| 10 | catalog-seo | Under Cache Components a request-time `notFound()`/`redirect()` in a page leaves HTTP 200; docs point request-time 404s to Proxy | Confirmed | `loading` reference, "Status codes". Caveat the report underplays: the same page says "Keep Proxy checks fast, and avoid fetching full content there" |
| 11 | nextjs | Adapter API stable since 16.2; only Vercel and Bun verified; OpenNext Cloudflare has open hang bugs with `use cache` | Confirmed | `adapterPath` version history; deploying guide; opennextjs-cloudflare #1464 open since 2026-10-22; `@opennextjs/cloudflare` 1.20.17 (2026-11-12) |
| 12 | nextjs | Toolchain versions (TypeScript 7.0.2, Tailwind 4.3.5, ESLint 10.15.0, Biome 2.6.8, Vitest 5.1.1, Playwright 1.65.1, pnpm 12.21.0, turbo 2.11.13; Node LTS 24 Krypton and 26 Lithium) | Confirmed | npm registry and nodejs.org/dist/index.json, all exact |
| 13 | magento | 2.4.9 GA 2026-05-12, support to 2029-05-31; no 2.4.9-p1; 2.4.10-alpha1 exists | Confirmed | Adobe released-versions page, updated 2026-10-14 |
| 14 | magento | 2.4.9 requirements: PHP 8.5, Composer 2.10, MySQL 8.4, MariaDB 12.3, OpenSearch 3, Valkey 9, Varnish 8, RabbitMQ 4.3; no Redis/Elasticsearch/Apache listed; only varnish4–7 VCL shipped | Confirmed | Adobe system requirements table; `PageCache/etc` at tag 2.4.9. Note: `composer.json` at 2.4.9 allows `~8.3.0\|\|~8.4.0\|\|~8.5.0`, so the PHP 8.4 recommendation installs but is not the version Adobe lists as tested |
| 15 | magento | GraphQL limits: depth 20, complexity 1000, nesting 200, alias 10, query length 1,048,576; `graphql/session/disable` defaults to 0 | Confirmed | `Magento_GraphQl` `etc/di.xml` and `etc/config.xml` at tag 2.4.9 |
| 16 | magento / cms | Core CMS GraphQL is `cmsPage` and `cmsBlocks` returning raw HTML only | Confirmed | `CmsGraphQl/etc/schema.graphqls` at 2.4.9: "The content of the CMS page in raw HTML" |
| 17 | magento | Open Source 2.4.9 GraphQL coverage: has `estimateTotals`, `clearCart`, `clearWishlist`, `guestOrderByToken`, `cancelOrder`; no returns or product alerts | Confirmed | 41 `schema.graphqls` files under `app/code` at 2.4.9; `clearCart` lives in `QuoteCommerceCeGraphQl` |
| 18 | commerce-flows | `exchangeExternalCustomerToken` is in Open Source 2.4.9 core | **Corrected** | See correction 1 |
| 19 | magento / caching | GraphQL caching is GET only via Varnish/Fastly; VCL hashes `X-Magento-Cache-Id`, `Store`, `Content-Currency`; Bearer without cache ID bypasses; one uncached query bypasses the whole call; 3-day grace; tag-clean event is `clean_cache_by_tags` | Confirmed | Adobe caching doc; `varnish7.vcl` at 2.4.9 lines 106–151; `events.xml` in PageCache, CacheInvalidate, GraphQlResolverCache. This closes report 05's "not re-verified" item on the event name |
| 20 | magento | Mage-OS 4.0.0 (2026-10-30) is on 2.4.9, PHP `~8.3\|\|~8.4\|\|~8.5`, bundles RMA and passkey modules with GraphQL, installs without Marketplace keys, only latest branch gets fixes | Confirmed | `repo.mage-os.org` metadata (module-rma 2.5.1, module-passkey-auth 1.0.2); both module schemas read; `repo.` and `mirror.mage-os.org` return 200 unauthenticated; releases page |
| 21 | magento / frameworks / catalog-seo | Adobe-only features: drop-ins, GraphQL Application Server, I/O Events, Live Search are not available to Magento Open Source | Confirmed | Storefront backends page (2026-10-28): "Magento Open Source is not supported for this storefront path"; licensing page; Application Server page: "not available for Magento Open Source"; Events install page: "Magento Open Source is not supported"; Live Search install lists Adobe Commerce 2.4.4+ only |
| 22 | commerce-flows | Customer token: JWT, 1-hour default, no refresh token; session cookies can be disabled since 2.4.5 | Confirmed | Adobe authorization-tokens page (admin token 4 hours) |
| 23 | commerce-flows | `placeOrder` parallel calls create duplicate orders; fix status unknown; BFF lock required | **Corrected** | See correction 2 |
| 24 | magento | Redis session-lock issue #34758 closed 2026-10-07 by PR #40788, after 2.4.9 shipped | Confirmed | GitHub issue page. No milestone is set, so the release that carries it is still unknown |
| 25 | magento | Recommended package `Yireo_GraphQlRateLimiting` | **Corrected** | See correction 3 |
| 26 | frameworks | GraphCommerce: Pages Router only, App Router "Researching / Considering", stable 10.0.3 (2026-01-07), ELv2 with licence-key clause, Pro at EUR 1,000/2,500 per year. vercel/commerce archived 2026-10-20 with no Magento provider. Vercel Shop and Catalyst stack details | Confirmed | Roadmap page; `LICENSE.md`; example README and `package.json` (next 16.2.6, MUI 7.3.6, Apollo ^4; `pages/` exists, `app/` 404); vercel/commerce banner; vercel/shop `next.config.ts`; Catalyst `core/package.json` 1.15.0 (next ~16.4.3, react 19.1.7, next-auth 5.0.0-beta.30, no `cacheComponents`); `@makeswift/runtime` 0.29.3 peer `next ^15.0.0` |
| 27 | cms | Payload 3.94.0 stable and 4.0.0-beta.10 (both 2026-11-17); Cache Components support arrives in 4.0 (beta.3, 2026-10-19). next-sanity v13 guide for `cacheComponents: true`. Storyblok and Strapi pricing. `@magento/pagebuilder` pinned to React 17 | Confirmed | npm; Payload beta.3 release notes ("support cache components"); Sanity guide; Storyblok pricing (Starter free 1 seat, Growth $99, Growth Plus $349); Strapi (Growth $45/mo for Live Preview, Releases, History); pagebuilder `package.json` |
| 28 | caching / commerce-flows / catalog-seo / design | Package versions: client-preset 7.0.0, gql.tada 1.11.5, Adyen 11.4.0, Mollie 3.3.0, Algolia extension 3.19.2, mageos-async-events, shadcn Base UI default, Vaul unmaintained, GSAP licence, Motion 14.14.0, scroll-driven animations Baseline 2026-10-27, DDEV 1.25.5 on Rancher Desktop, Hyva theme free | Confirmed | npm and Packagist dates all match; Adyen `schema.graphqls` and Mollie `HEADLESS.md` contain the named operations; shadcn changelog; Vaul README; GSAP standard licence (effective 2025-04-30); web-features explorer; DDEV docs ("has automated testing with DDEV", "turn off Kubernetes"); Hyva post 2025-11-06 |

## Extra findings not in any report

- **Payload's Node floor is very recent.** `payload` 3.94.0 and 4.0.0-beta.10 declare `engines.node: ^22.23.5 || ^24.22.3 || >=26.13.1`. Node 24.22.3 was released 2026-11-10. The CMS app needs an up-to-date Node 24 image.
- **next-auth v5 is still beta.** npm `latest` is 4.24.15; `beta` is 5.0.0-beta.32. Catalyst ships on a beta. The "Auth.js session pattern" recommendation should either accept that or use `iron-session`/`jose` directly, as report 06 proposes.
- **`@trieb.work/nextjs-turbo-redis-cache` pins `redis` to exactly 4.7.0** as a peer dependency. Check that against Valkey 9 before adopting it.
- **`react-instantsearch-nextjs`** (1.4.17, 2026-11-17) declares peer `next >= 13.4 < 17` and its README still links to the "app-router-experimental" section of Algolia's docs.
- **Hyva UI** costs EUR 250 per store, and Hyva Enterprise is EUR 7,500/year; report 03 gave no figures for these.
- **`mage-os/mageos-async-events`** latest tag is v4.0.8 (2026-07-08), MIT, not archived. Backoff retries need RabbitMQ; with DB queues you must write your own retry manager.
- **Alokai nuance:** the 2024-09-02 announcement says the Magento middleware and SDK parts "will remain Open Source"; only the storefront is closed. This does not change the recommendation.

## Not checked

Baymard, Shopify, NN/g and Awwwards statistics; EN 301 549 status; Algolia, Klevu and Doofinder pricing; Adobe staging-preview headers; the claim that no maintained Magento-to-Next.js revalidation module exists (a negative search result, not a verifiable fact); and the claim that no core setting rewrites email links to a headless domain (same).

## Sources

- https://registry.npmjs.org/next (and the other package endpoints named above)
- https://repo.packagist.org/p2/yireo/magento2-graph-ql-rate-limiting.json
- https://repo.mage-os.org/p2/mage-os/product-community-edition.json
- https://github.com/magento/magento2/tree/2.4.9/app/code/Magento
- https://raw.githubusercontent.com/magento/magento2/2.4.9/app/code/Magento/Quote/Model/QuoteManagement.php
- https://github.com/magento/magento2/issues/36274 and https://github.com/magento/magento2/pull/36313
- https://github.com/magento/magento2/issues/34758
- https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/exchange-external-customer-token
- https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-9
- https://experienceleague.adobe.com/en/docs/commerce-operations/release/versions
- https://experienceleague.adobe.com/en/docs/commerce-operations/installation-guide/system-requirements
- https://developer.adobe.com/commerce/webapi/graphql/usage/caching
- https://developer.adobe.com/commerce/webapi/graphql/usage/authorization-tokens
- https://experienceleague.adobe.com/en/tools/commerce-storefront/get-started/backends/
- https://experienceleague.adobe.com/en/tools/commerce-storefront/licensing/
- https://experienceleague.adobe.com/en/docs/commerce-operations/performance-best-practices/concepts/application-server
- https://developer.adobe.com/commerce/extensibility/events/installation
- https://experienceleague.adobe.com/en/docs/commerce/live-search/install
- https://nextjs.org/blog/next-16-4
- https://nextjs.org/blog/november-2026-security-release
- https://nextjs.org/docs/app/api-reference/functions/cacheLife
- https://nextjs.org/docs/app/api-reference/functions/revalidateTag
- https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents
- https://nextjs.org/docs/app/api-reference/directives/use-cache-remote
- https://nextjs.org/docs/app/api-reference/file-conventions/proxy
- https://nextjs.org/docs/app/api-reference/file-conventions/loading
- https://nextjs.org/docs/app/guides/self-hosting
- https://nextjs.org/docs/app/getting-started/deploying
- https://github.com/opennextjs/opennextjs-cloudflare/issues/1464
- https://github.com/vercel/commerce
- https://www.graphcommerce.org/docs/roadmap
- https://raw.githubusercontent.com/graphcommerce-org/graphcommerce/canary/LICENSE.md
- https://github.com/payloadcms/payload/releases/tag/v4.0.0-beta.3
- https://www.sanity.io/docs/nextjs/cache-components
- https://www.storyblok.com/pricing
- https://strapi.io/pricing-self-hosted
- https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default
- https://gsap.com/community/standard-license/
- https://web-platform-dx.github.io/web-features-explorer/features/scroll-driven-animations
- https://docs.ddev.com/en/stable/users/install/docker-installation/
- https://www.hyva.io/blog/news/hyva-is-free-open-source.html
- https://github.com/mage-os/mageos-async-events
- https://alokai.com/news/alokai-licensing-and-open-source-changes
