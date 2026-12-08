# 12 — Vercel platform facts for the storefront

> **Partly outdated (2026-11-27):** see [17, section 6](17-best-practices-2026.md#6-vercel-hobby-and-pro-the-cache-fluid-compute-botid) for the Data Cache's move into the Runtime Cache, Hobby's monthly allowances and BotID's automatic routing, and [section 9](17-best-practices-2026.md#9-security-for-headless-commerce) for rate limiting on Hobby.

Read on 2026-11-19 from Vercel's and Next.js's own documentation only (vercel.com/docs, /changelog, /pricing, /kb, /legal; nextjs.org/docs), fetched as Markdown. Nothing here is from memory.

**Marking.** `[V]` = read on the cited page; the date in brackets is that page's own `last_updated` value. `[U]` = could not confirm on a primary source; treat as an open question or a spike. Pages without a date field (vercel.com/pricing, marketplace pages) are marked "no date, read 2026-11-19".

Short URL forms: `docs/…` means `https://vercel.com/docs/…`; `next/…` means `https://nextjs.org/docs/app/…`.

---

## 1. Plans and pricing

**Hobby vs Pro**

- [V] Hobby is for personal or non-commercial use only: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." Vercel may disable Hobby projects without notice. — https://vercel.com/legal/terms §4 (no date, read 2026-11-19). The docs index repeats it: "Hobby is free for personal, non-commercial projects." — https://vercel.com/docs/llms.txt (read 2026-11-19). **A shop needs Pro.**
- [U] The Fair Use Guidelines page no longer shows its "commercial usage" definition in the Markdown output (the two example lists render empty). The Terms sentence above is the confirmed source. — docs/limits/fair-use-guidelines [2026-11-12]
- [V] Pro: $20/month platform fee, which includes 1 deploying seat and $20/month usage credit. Extra Owner/Member seats $20/month each; Viewer seats free and unlimited. Credit expires monthly. — docs/plans/pro-plan [2026-09-15]
- [V] Hobby limits that matter: 1 function region, 100 deployments/day, 1 hour of runtime logs, 3 WAF custom rules, no Spend Management, no custom environments, no Skew Protection, no Static IPs, no drains. Pro: 6,000 deployments/day, 1 day of logs, 40 WAF custom rules. — docs/plans/hobby [2026-11-12]; https://vercel.com/pricing (no date)

**Usage meters (Pro, on-demand after the $20 credit). Frankfurt prices from docs/pricing/regional-pricing/fra1 [2026-09-14]; ranges from docs/pricing/regional-pricing [2026-09-14].**

| Meter | fra1 price | Notes |
|---|---|---|
| Function invocations | $0.60 / 1M | [V] docs/functions/usage-and-pricing [2026-06-16]. Proxy invocations are billed the same way (see §2). |
| Fluid Active CPU | $0.184 / hour | [V] Billed only while code executes; waiting on Magento I/O is not Active CPU. |
| Fluid Provisioned Memory | $0.0152 / GB-hour | [V] Billed for instance lifetime, including I/O wait. Default 2 GB / 1 vCPU. |
| CDN Requests | $2.60 / 1M | [V] Covered by Flat Rate CDN while enabled (below). |
| Fast Data Transfer | $0.15 / GB | [V] Covered by Flat Rate CDN while enabled. |
| Fast Origin Transfer | $0.06 / GB | [V] Usage-based, not covered by Flat Rate CDN. |
| ISR reads / writes | $0.52 / $5.20 per 1M units | [V] 8 KB units. A revalidation whose output is unchanged incurs no write. — docs/incremental-static-regeneration/limits-and-pricing [2026-08-11] |
| Runtime Cache reads / writes | $0.52 / $5.20 per 1M units | [V] 8 KB units. — docs/runtime-cache [2026-08-28] |
| Image transformations | $0.0601 / 1K | [V] Billed on every cache MISS and STALE. |
| Image cache reads / writes | $0.52 / $5.20 per 1M units | [V] 8 KB units. |
| WAF rate-limit requests | $0.65 / 1M allowed | [V] |
| Private Data Transfer (Static IPs) | $0.173 / GB | [V] On top of $100/month per project. |

- [V] **Flat Rate CDN** (GA for Pro since 2026-09-08, on by default for new Pro teams): fixed monthly tiers instead of per-unit CDN billing. Included with Pro: 1M CDN requests + 1 TB. $20/mo: 10M + 50 TB. $100/mo: 50M. $300/mo: 150M. Covers CDN requests, Fast Data Transfer, Blob transfer and CDN-generated observability events. A spike above the tier is served and not billed; if a whole cycle exceeds the tier, Vercel moves the team up a tier next cycle. — docs/pricing/flat-rate-cdn [2026-09-14]; https://vercel.com/changelog/flat-rate-cdn-is-now-ga-for-pro-teams [2026-09-08]
- [U] **Conflict between Vercel's own pages:** vercel.com/pricing says Pro CDN Requests are "10M / month included; then starting at $2 per 1M"; the Pro plan page, the Flat Rate CDN page and the changelog all say 1M included. Budget on 1M included and the $20 tier for 10M.
- [V] Data Cache (Next.js `fetch` cache, `unstable_cache`) is being folded into Runtime Cache and becomes billed at Runtime Cache rates. Teams created on or after 2026-10-30 use Runtime Cache from the start. — https://vercel.com/changelog/data-cache-is-moving-to-runtime-cache [2026-10-30]

**Spend management**

- [V] Pro only. New Pro teams get a default on-demand budget of $200 per cycle with notifications at 50/75/100 %. Options at 100 %: notify, call a webhook, **pause production deployments**. — docs/spend-management [2026-09-18]; docs/plans/pro-plan [2026-09-15]
- [V] Spend is checked "every few minutes", so the pause can land several minutes late; it is not a precise hard cap. — docs/spend-management [2026-09-18]
- [V] A pause shows visitors `503 DEPLOYMENT_PAUSED` for every project on the team; raising the budget does not resume projects, each must be resumed by hand. — https://vercel.com/kb/guide/black-friday-reliability [2026-11-17]
- [V] Requests denied, challenged or rate-limited by the firewall incur no CDN request or data transfer charges. — docs/vercel-firewall/vercel-waf/usage-and-pricing [2026-06-16]

---

## 2. `proxy.ts` on Vercel

- [V] Next.js 16 `proxy.ts` is deployed as Vercel **Routing Middleware**. Vercel's generic `proxy` setting in `vercel.json` cannot be used with Next.js: "In Next.js 16 and later, add a `proxy.ts` file at your project root instead." — docs/routing-middleware [2026-08-14]
- [V] Runtime is Node.js. Next.js: "Proxy defaults to using the Node.js runtime. The `runtime` config option is not available in Proxy files." — next/api-reference/file-conventions/proxy [2026-11-18]
- [V] Routing Middleware is "built on top of fluid compute" and priced on the Fluid model (invocations, Active CPU, memory). — docs/routing-middleware [2026-08-14]
- [V] It runs **before the CDN cache**: "Because it runs globally before the cache…". So every matched request pays a proxy invocation even when the page shell is a CDN hit. Without a matcher it runs on every request including static files. — docs/routing-middleware [2026-08-14]; docs/frameworks/full-stack/nextjs [2026-11-14]
- [V] **Regions: it does not follow the function region.** "Vercel deploys Routing Middleware to all regions by default, regardless of your region settings. On the Hobby plan, Routing Middleware runs in fewer regions." — docs/functions/configuring-functions/region [2026-08-11]. Static IPs page: middleware is "deployed at the edge". — docs/networking/static-ips [2026-06-30]
- [U] **Pinning the proxy to `fra1`: no documented way for Next.js.** The generic (non-Next.js) middleware accepts per-function options through `functions` in `vercel.json`, but that path is closed to Next.js, and Next.js's `preferredRegion` is deprecated (next/api-reference/file-conventions/route-segment-config/preferredRegion [2026-04-30]). Which Vercel region serves a visitor in Georgia is not documented either. **Spike: log `VERCEL_REGION` from the proxy for Georgian traffic.**
- [V] Limits on requests through Routing Middleware: URL 14 KB, **request body 4 MB**, 64 request headers, 32 KB of headers. — docs/routing-middleware [2026-08-14]
- [U] Maximum duration for Node-runtime middleware is not stated. The only number documented is for the Edge runtime (must begin responding within 25 s). Generic middleware can set `maxDuration` via `functions`; not available to Next.js. — docs/functions/limitations [2026-08-24]; docs/project-configuration/vercel-json [2026-08-14]
- [V] Bundle size: the general function limit is 250 MB uncompressed. — docs/functions/limitations [2026-08-24]. [U] No separate proxy size limit is documented.
- [V] `fetch` to an external origin from the proxy is supported (Vercel's own examples do it), and `waitUntil` is available via `NextFetchEvent`. — docs/routing-middleware/js-reference; next/…/proxy [2026-11-18]
- [V] `getCache()` from `@vercel/functions` works in Routing Middleware: Runtime Cache is for "storing and retrieving data across function, routing middleware, and build execution **within a Vercel region**". — docs/functions/functions-api-reference/vercel-functions-package [2026-09-03]
- [V] `revalidateTag` "cannot be called in … Proxy". — next/api-reference/functions/revalidateTag [2026-11-18]
- [V] Static IPs never apply to Routing Middleware. Vercel's own fix: "Move the IP-restricted call into a Vercel Function and call that function from your middleware." — docs/networking/static-ips [2026-06-30]
- [V] Cold starts: Fluid compute reuses instances, uses bytecode caching (production only, Node 20+) and pre-warms production deployments. — docs/fluid-compute [2026-08-24]. [U] Nothing specific to middleware cold starts.
- [V] Server Actions are POSTs to the page route, so they pass through the proxy too; "a Proxy matcher that excludes a path will also skip Server Function calls on that path." — next/…/proxy [2026-11-18]
- [V] `skipMiddlewareRequestBody: true` in `vercel.json`/`vercel.ts` stops Vercel sending request bodies to the proxy (less Fast Origin Transfer, better TTFB); functions and rewrite targets still receive the body. Vercel "strongly recommend[s]" not reading bodies in middleware. — docs/project-configuration/vercel-json [2026-08-14]; https://vercel.com/changelog/skip-sending-request-bodies-to-routing-middleware [2026-10-08]
- [V] Vercel's guidance: if routing does not need code, use static configuration (redirects, rewrites, `has`/`missing`) because it runs on the CDN without invoking code. Bulk redirects: 1,000 included per project on Pro. — docs/routing-middleware [2026-08-14]; docs/pricing [2026-09-14]

---

## 3. Cache Components on Vercel

**How shells are stored and served**

- [V] PPR "uses ISR for the static shell" and functions for the dynamic part. At deploy, "Vercel writes the shell to the global ISR cache"; the first request in each region pulls it into that region's CDN cache. Even on a shell hit, "your function still runs to render the dynamic holes … most PPR requests incur a function invocation." — docs/partial-prerendering [2026-09-22]
- [V] Two levels: an ephemeral CDN cache in every region (free; "typically minutes to hours", evictable) and a durable ISR cache in the project's default function region (billed reads/writes; kept until revalidated or unaccessed for 31 days). The ISR cache region "is set at build time" from the default function region. — docs/incremental-static-regeneration/limits-and-pricing [2026-08-11]
- [V] Request collapsing: concurrent requests for the same uncached or stale ISR path collapse into one function invocation per region. Routes cached only with `Cache-Control` headers do not get this. — docs/incremental-static-regeneration/request-collapsing [2026-08-11]
- [V] Failed revalidation keeps the stale page and retries after 30 s. A revalidation fails on network errors, function errors, or any status other than 200, 301, 302, 307, 308, 404, 410. — docs/incremental-static-regeneration [2026-08-28]

**Invalidation**

- [V] Next.js semantics: `revalidateTag(tag, 'max')` marks stale and serves stale while the next request revalidates; `{ expire: 0 }` means the next request blocks on fresh data ("Use it when … you cannot use `updateTag`", i.e. from a webhook Route Handler); `updateTag` works only in Server Actions. "A revalidation is triggered by a request, not by the `revalidateTag` call." — next/api-reference/functions/revalidateTag and /updateTag [2026-11-18]
- [V] On Vercel: `revalidateTag(tag, 'max')` = *invalidate*; `revalidateTag(tag)`, `revalidatePath`, `updateTag` = *delete* (foreground regeneration, stampede risk). "When you purge by cache tag, Vercel purges all three types of cache: CDN cache, Runtime Cache, and Data Cache." — docs/caching/cdn-cache/purge [2026-09-03]. [U] The table does not list `{ expire: 0 }` explicitly; by the Next.js definition it belongs in the delete column.
- [V] Propagation: "all caches across all regions update within 300ms", HTML and RSC payload purged together. — docs/incremental-static-regeneration [2026-08-28]; docs/partial-prerendering [2026-09-22]
- [V] Tag scope is **project + environment** (production or preview), across every deployment and domain — not per deployment. — docs/caching/cdn-cache/purge [2026-09-03]; docs/incremental-static-regeneration [2026-08-28]
- [V] Tag limits: 256 bytes per tag, 128 tags per cached response, **no commas** in a tag, case-sensitive. — docs/caching/cdn-cache/purge [2026-09-03]
- [V] **Rate limit:** Hobby 50/s per team, Pro 200/s per team, Enterprise 500/s per project. "The limit counts calls, not tags … averaged over a 30-second window, so short bursts above it are allowed." Over the limit the call is rejected and the cache unchanged; `revalidateTag`/`revalidatePath`/`updateTag` "don't throw. A rejected call logs a warning in your runtime logs"; `invalidateByTag()`/`dangerouslyDeleteByTag()` throw with status 429. — docs/runtime-cache [2026-08-28]; docs/caching/cdn-cache/purge [2026-09-03]
- [V] `invalidateByTag()` from `@vercel/functions` accepts `string | string[]`, and an array counts as **one call**. — docs/functions/functions-api-reference/vercel-functions-package [2026-09-03]. [U] Maximum array length is not stated (the REST API allows 16 tags per call). [U] Not stated that it reaches Next.js `'use cache'` entries exactly as `revalidateTag(tag,'max')` does — spike before relying on it.

**`'use cache'` vs `'use cache: remote'`**

- [V] Vercel: "`use cache` is in-memory by default … ephemeral, and disappears when the instance that served the request is shut down. `use cache: remote` … store[s] the cached output in a remote cache such [as] Vercel runtime cache." — docs/runtime-cache [2026-08-28]
- [V] Next.js: with the default handler in serverless, "Cache entries typically don't persist across requests … Build-time caching works normally"; a cached function shared by two pages re-executes on each shell revalidation. — next/api-reference/directives/use-cache [2026-11-18]
- [V] Runtime Cache is regional (one cache per region), isolated per environment, per project on Pro, LRU-evicted at an undisclosed storage limit; 2 MB per item, 128 tags per item, 256-byte tags. "Not a good fit for … data that must be retained for its full TTL." — docs/runtime-cache [2026-08-28]
- [V] Next.js on when to use remote: for shell content "`use cache` is usually sufficient"; use `remote` when the upstream "can't handle concurrent revalidation requests". Avoid it when keys are mostly unique per request (search filters, price ranges). — next/api-reference/directives/use-cache-remote [2026-08-18]
- [V] Vercel for commerce: cache and regenerate product and category pages; cache search "only where freshness and personalization requirements allow"; cart and checkout always live; "Always check price and inventory against your commerce system at purchase." — https://vercel.com/kb/guide/black-friday-preparation [2026-11-18]

**Deployments**

- [V] `'use cache'` and `'use cache: remote'` keys include the build ID, or `deploymentId` when set; "On Vercel, Next.js projects with Skew Protection enabled get a `deploymentId` set from the deployment's ID. Either way, a new build produces new keys … Expect a burst of traffic to your data sources after each deploy while the cache refills." Skew Protection therefore does not change the outcome. — docs/runtime-cache [2026-08-28]; next/api-reference/config/next-config-js/deploymentId [2026-11-18]
- [V] **What does survive a deploy:** Runtime Cache entries written with `getCache` under keys you choose, and `fetch` with `cache: 'force-cache'` / `unstable_cache`. Next.js says the same: "For data that needs to persist across deploys, use `unstable_cache` … or the `fetch` cache." — docs/runtime-cache [2026-08-28]; next/…/use-cache [2026-11-18]; https://vercel.com/kb/guide/black-friday-reliability [2026-11-17]
- [U] Whether `fetch(..., { cache: 'force-cache' })` behaves as documented *inside a Cache Components project* is ambiguous: the Vercel page introduces it with "If you don't enable `cacheComponents`", while its own table lists it for Next.js 16. Spike.
- [V] Each deployment has its own ISR cache; previous deployments' ISR content is kept for instant rollback but not reused. Shells prerendered at build are written to the ISR cache at deploy time, so they are warm; "runtime-generated ISR pages start uncached, so their first requests go back to upstream services." — docs/incremental-static-regeneration [2026-08-28]; kb/guide/black-friday-preparation [2026-11-18]
- [V] "Next.js is working on keeping `use cache: remote` entries readable across deployments"; treat the current behaviour as temporary. — docs/runtime-cache [2026-08-28]
- [U] **No Vercel guide on warming after deploy.** The only guidance is "allow for this additional backend load in your capacity plan" and "measure a release's effect under test traffic".
- [V] `getCache().expireTag()` propagates "globally across all Vercel regions within 300ms"; but "Runtime Cache entry tags will not apply to ISR pages, so you cannot use expireTag to invalidate both caches." — docs/functions/functions-api-reference/vercel-functions-package [2026-09-03]

---

## 4. Function configuration for Next.js

- [V] Default function region for new projects is `iad1` (Washington, D.C.). Change it in Project → Settings → Functions → Function Regions, with `"regions": ["fra1"]` in `vercel.json`/`vercel.ts`, or `vercel --regions fra1`. `vercel.json` overrides the dashboard. — docs/functions/configuring-functions/region [2026-08-11]; docs/project-configuration/vercel-json [2026-08-14]
- [V] Next.js's per-route `preferredRegion` export is deprecated ("Remove the `preferredRegion` export"). Use the project-level setting. — next/api-reference/file-conventions/route-segment-config/preferredRegion [2026-04-30]
- [V] Region list has 19 regions; European ones are `fra1`, `cdg1`, `lhr1`, `dub1`, `arn1`. Nothing in Turkey, the Caucasus or the Gulf (nearest non-European: `bom1` Mumbai). — docs/regions [2026-08-11]
- [V] The ISR cache region follows the default function region and is fixed at build time — set `fra1` before the first production build. — docs/incremental-static-regeneration/limits-and-pricing [2026-08-11]
- [V] Number of function regions: Hobby 1, Pro 5 (region page; the Fluid page says "Up to 3"), Enterprise all. Multi-region failover (`functionFailoverRegions`) is Enterprise only; all plans get multi-AZ redundancy within the region. — docs/functions/configuring-functions/region [2026-08-11]; docs/fluid-compute [2026-08-24]
- [V] Max duration with Fluid compute: default 300 s on every plan; maximum 300 s Hobby, 800 s Pro/Enterprise (1800 s extended, beta). Set per route with `export const maxDuration = N` in the App Router. Timeout returns 504 `FUNCTION_INVOCATION_TIMEOUT`. — docs/functions/limitations [2026-08-24]; docs/functions/configuring-functions/duration [2026-08-24]
- [V] Fluid compute is on by default for projects created since 2025-04-23. Default memory 2 GB / 1 vCPU (Pro max 4 GB / 2 vCPU), set in the dashboard, not in `vercel.json`. — docs/fluid-compute [2026-08-24]; docs/functions/limitations [2026-08-24]
- [V] Fluid runs many invocations in one instance (shared process and global state). Module-level state is shared between concurrent requests — never hold per-request data in module scope. — docs/fluid-compute [2026-08-24]
- [V] Request and response body limit for a function: **4.5 MB** (streamed responses exempt); over it → 413 `FUNCTION_PAYLOAD_TOO_LARGE`. 1,024 file descriptors per instance, shared across concurrent requests. — docs/functions/limitations [2026-08-24]
- [V] `after()` (Next.js) is implemented on Vercel with `waitUntil`; Vercel recommends `after()` over `waitUntil()` on Next.js 15.1+. Background work shares the function's timeout and is cancelled when it expires. `after` is usable in Server Components, Server Functions, Route Handlers and Proxy. — docs/functions/functions-api-reference/vercel-functions-package [2026-09-03]; next/api-reference/functions/after
- [V] "Don't rely on `waitUntil()` or Next.js `after()` alone for critical work. Both are bound by the function's lifetime and don't retry." Use Vercel Queues (beta) or Workflows for durable work. — kb/guide/black-friday-preparation [2026-11-18]
- [V] Cron Jobs: 100 per project on every plan; minimum interval once a minute on Pro (once a day on Hobby). — docs/cron-jobs/usage-and-pricing [2026-07-15]

---

## 5. Reaching the Magento backend

- [V] Without Static IPs, outbound traffic uses dynamic addresses and "Vercel doesn't publish a fixed range for you to allowlist." — docs/networking/static-ips [2026-06-30]
- [V] **Static IPs**: Pro and Enterprise, $100/month per project plus Private Data Transfer ($0.173/GB in fra1). Covers Vercel Functions; covers builds only if "Use for builds" is turned on; **never covers Routing Middleware**. Applies to all environments of the project. Up to three regions, one IP pair per region. The addresses are a **shared pool** ("a small group of customers in the same region shares them … Keep your backend's authentication in place"). — docs/networking/static-ips [2026-06-30]
- [U] Whether CDN-level external rewrites (the webhook pass-through in §6) leave from the Static IPs is not stated. They are not function traffic, so assume they do not.
- [V] **Secure Compute**: Enterprise only, custom price; dedicated VPC and dedicated IP pair, VPC peering. — docs/networking/secure-compute [2026-09-23]
- [V] **Shared secret header** is Vercel's documented way to make an origin accept only traffic that came through Vercel: generate a random value, store it as an environment variable, set it on the request, "reject any request where `x-origin-secret` doesn't match … Use a timing-safe comparison"; rotate by accepting old and new values together. For rewrites it is attached with a `routes` transform (`vercel.json`) or `requestHeaders` (`vercel.ts`). — docs/routing/rewrites [2026-08-11]; docs/project-configuration/vercel-ts [2026-08-25]
- [V] **OIDC federation is usable for a self-hosted API, on all plans.** `getVercelOidcToken()` from `@vercel/oidc` returns a short-lived JWT; send it as `Authorization: Bearer …`; the backend verifies it against `https://oidc.vercel.com/[TEAM_SLUG]/.well-known/jwks`, checking `iss`, `aud` (`https://vercel.com/[TEAM_SLUG]`) and `sub` (`owner:[TEAM]:project:[PROJECT]:environment:[ENV]`). Function tokens live two hours and are reused, not minted per request. Also available at build time as `VERCEL_OIDC_TOKEN`. — docs/oidc [2026-08-04]; docs/oidc/api [2026-09-17]; docs/oidc/reference [2026-09-17]
- [U] Whether the OIDC token is available inside Routing Middleware (the proxy) is not stated; the docs only describe builds and functions.
- [V] Vercel's own line on allow-lists: "An IP allowlist confirms where a request came from, but not who sent it." — docs/networking/static-ips [2026-06-30]

**Deployment Protection and webhooks on previews**

- [V] "New projects start with Standard Protection and Vercel Authentication": every URL except the production domains requires a Vercel login. This covers Routing Middleware as well. — docs/deployments/environments [2026-09-17]; docs/deployment-protection [2026-09-15]
- [V] So a webhook (Magento revalidation, Flitt callback, Quickshipper) aimed at a preview or staging URL is blocked unless it uses one of: **Protection Bypass for Automation** (all plans; header `x-vercel-protection-bypass: <secret>` or the same as a query parameter for senders that cannot set headers; also skips bot protection and system mitigations; exposed as `VERCEL_AUTOMATION_BYPASS_SECRET`), or a **Deployment Protection Exception** (all plans; makes a named preview domain public). — docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation [2026-09-16]; …/deployment-protection-exceptions [2026-09-15]
- [V] Password Protection is $20/month per project on Pro; Trusted IPs is Enterprise. — docs/deployment-protection [2026-09-15]

---

## 6. External rewrites / reverse proxy

- [V] Supported and intended: "Rewrites to external origins forward requests to these destinations, effectively allowing Vercel to function as a reverse proxy." Works with all frameworks; "Reverse Proxy" is listed as included on every plan. — docs/routing/rewrites [2026-08-11]; https://vercel.com/pricing (no date)
- [V] **Request bodies are forwarded**: "Vercel Functions and rewrite targets still receive the request body." — docs/project-configuration/vercel-json § skipMiddlewareRequestBody [2026-08-14]. [U] No page states in so many words that POST is forwarded or gives a body-size limit for external rewrites. Flitt and Quickshipper payloads are small; confirm with a spike.
- [V] If the request passes through the proxy first, the 4 MB middleware body limit applies. — docs/routing-middleware [2026-08-14]
- [V] Timeout: 120 s for a proxied request, then `ROUTER_EXTERNAL_TARGET_ERROR`. — docs/limits [2026-09-16]; docs/errors/ROUTER_EXTERNAL_TARGET_ERROR [2026-02-09]
- [V] Headers sent to the origin automatically: `x-real-ip` and `x-forwarded-for` (the visitor's public IP), `x-forwarded-host`, `x-forwarded-proto`. The origin should trust them only on requests carrying the shared secret. — docs/routing/rewrites [2026-08-11]
- [V] Adding a secret header to a rewrite needs `vercel.json` `routes` + `transforms` (with `"env": ["ORIGIN_SECRET"]`) or `vercel.ts` `routes.rewrite(src, dest, { requestHeaders })` with `deploymentEnv('…')`. `set` replaces any value the caller sent. [U] Next.js `rewrites()` in `next.config` documents no way to add request headers.
- [V] Caching: for projects created on or after 2026-04-06, Vercel **honours the upstream's `Cache-Control` / `CDN-Cache-Control` on external rewrites by default**. Turn it off per path with the response header `x-vercel-enable-rewrite-caching: 0`. — docs/routing/rewrites [2026-08-11]
- [V] The hostname must resolve to a public address (`DNS_HOSTNAME_RESOLVED_PRIVATE` otherwise). — docs/errors
- [V] Next.js: "By default Next.js will redirect URLs with trailing slashes to their counterpart without a trailing slash." `skipTrailingSlashRedirect: true` disables that so the proxy can decide per path. — next/api-reference/config/next-config-js/trailingSlash; next/…/proxy [2026-11-18]. **`/flitt/callback/` and `/qshpr/webhook/` both end in a slash.**
- [V] Next.js order: `headers` → `redirects` (next.config) → Proxy → `beforeFiles` rewrites → filesystem → `afterFiles` → dynamic routes → `fallback`. — next/…/proxy [2026-11-18]. [U] How a `vercel.json`/`vercel.ts` rewrite orders against Next.js's generated trailing-slash redirect is not documented. Spike.
- [V] `NextResponse.rewrite()` to another origin exists in the proxy API; Next.js warns that a hand-rolled `fetch`-based rewrite loses RSC headers. For webhooks a CDN rewrite is cheaper: no function runs. — next/…/proxy [2026-11-18]
- [V] **Vercel's stance** (docs/security/reverse-proxy [2026-09-18]) is about the opposite direction: "We do not recommend placing a reverse proxy server in front of your Vercel project" (firewall loses visibility, real client IPs lost; Bot Protection "doesn't work" behind Cloudflare and similar — docs/bot-management [2026-09-10]). Using Vercel itself as the reverse proxy toward an external origin is the supported pattern and the page links to it.
- [V] External rewrites show up in Observability → External Origins and in log drains. — docs/routing/rewrites [2026-08-11]

---

## 7. Storage for locks and short-lived state

- [V] **Vercel KV no longer exists.** "Vercel KV is no longer available … we automatically moved it to Upstash Redis in December 2024. For new projects, install a Redis integration from the Marketplace." — docs/redis [2026-01-13]
- [V] Redis-compatible Marketplace options today: **Upstash for Redis** (plans: Free, Pay as You Go, Fixed) and **Redis** (Redis Cloud; plans: Free, Essentials on RAM or Flex). Both are native integrations with the dashboard data browser and Redis CLI. — docs/marketplace-storage [2026-09-17]; https://vercel.com/marketplace/upstash and /marketplace/redis (no date, read 2026-11-19)
- [V] Provisioning: `vercel install upstash` or the dashboard; choose plan and region; credentials are injected as environment variables; billed "through your Vercel account". A resource can be scoped to chosen environments, including a Custom Environment. Marketplace charges are **outside** Spend Management budgets. — docs/marketplace-storage [2026-09-17]; docs/spend-management [2026-09-18]
- [U] Prices, quotas and the region list (Frankfurt / eu-central-1) are not on any Vercel page I could read; the Marketplace pages render them client-side. Check in the install dialog or `vercel install upstash --help`.
- [V] Vercel's storage advice: "Deploy your databases in regions closest to your Functions"; Redis "for session storage, rate limiting, and leaderboards". — docs/storage [2026-09-03]; docs/marketplace-storage [2026-09-17]
- [V] **Runtime Cache is the wrong tool for locks and state**: regional, ephemeral, LRU-evicted, "not a good fit for data that must be retained for its full TTL", and its API is get/set/delete/expireTag with no atomic set-if-absent. — docs/runtime-cache [2026-08-28]; docs/functions/functions-api-reference/vercel-functions-package [2026-09-03]
- [V] **Global Config** (the product formerly listed as Edge Config; `@vercel/global-config`): ultra-fast reads everywhere, writes take "up to 10 seconds" to propagate and cost $1 per 100; "avoid … frequently updated data". Good for a kill switch or circuit-breaker flag an operator flips, not for locks or counters. — docs/global-config [2026-08-17]; docs/global-config/global-config-limits [2026-07-29]
- [V] **Vercel Queues**: beta on all plans, at-least-once delivery, retries, idempotency keys. **Vercel Workflows**: durable multi-step runs. **Vercel Blob**: object storage. None is a lock or counter store. — docs/queues [2026-09-03]; https://vercel.com/pricing
- [V] **Rate-limit counter without Redis**: WAF rate-limit rules (fixed window 10 s–10 min, keyed by IP or JA4 on Pro) and the Rate Limiting SDK (`checkRateLimit('rule-id', { request, rateLimitKey })` from `@vercel/firewall`) for keys only code knows. Counters are per region. — docs/vercel-firewall/vercel-waf/rate-limiting [2026-08-28]; …/rate-limiting-sdk [2026-07-23]

Fit against the three needs:

| Need | Recommended | Why |
|---|---|---|
| Distributed lock with TTL | Marketplace Redis (`SET key val NX PX ttl`) | Needs an atomic conditional write; nothing first-party offers one. |
| 24 h key-value state machine | Same Redis | Needs guaranteed retention for the TTL; Runtime Cache may evict. |
| Rate-limit counter | Vercel WAF rule or `@vercel/firewall` SDK | Enforced before the function runs, blocked requests are not billed. Redis only where a limit must be global across regions or keyed on business data with exact counts. |

---

## 8. Vercel Firewall / WAF

- [V] Custom rules on all plans: 3 on Hobby, **40 on Pro**, 250 Enterprise. Actions: log, deny, challenge, bypass, rate limit, redirect. Changes apply at once, no redeploy ("globally within 300 ms"). IP blocks: 10 / 40 / 250. — docs/vercel-firewall/vercel-waf/usage-and-pricing [2026-06-16]; docs/vercel-firewall/vercel-waf/custom-rules [2026-09-10]; kb/guide/black-friday-reliability [2026-11-17]
- [V] Rules can also live in `vercel.json` (`routes` with `mitigate`), but only a subset of actions: `log`, `bypass` and `redirect` are **not** supported there. Bypass rules for webhook paths therefore have to be created in the dashboard or via the Firewall API. — docs/vercel-firewall/vercel-waf/custom-rules [2026-09-10]
- [V] Rate limiting on all plans: Hobby 1 rule, Pro 40 rules, usage-based ($0.65 per 1M allowed requests in fra1). Fixed window only on Pro; keys IP and JA4 digest (arbitrary header keys are Enterprise); window 10 s to 10 min. "Rate limit counters are tracked on a per-region basis." Follow-up action: 429, deny, challenge or log. Persistent actions (time-boxed block after a hit) on Pro. — docs/vercel-firewall/vercel-waf/rate-limiting [2026-08-28]
- [V] Managed rulesets: Bot Protection and AI Bots are on all plans and off by default; OWASP Core Ruleset is Enterprise. — https://vercel.com/pricing; kb/guide/black-friday-reliability [2026-11-17]
- [V] **Bot Protection challenges non-browser clients** with a JavaScript challenge; verified bots are exempt; it can run in log or challenge mode. Server-to-server callers (payment and courier webhooks) cannot pass a challenge — "Automated tools and scripts cannot establish challenge sessions. For legitimate automation needs, use Bypass." — docs/bot-management [2026-09-10]; docs/vercel-firewall/firewall-concepts [2026-08-11]
- [V] **Exempting webhook paths:** a custom rule with the **bypass** action ("the request is allowed through any custom or managed rules") placed above the others, matching Request Path and, ideally, method. System Bypass Rules (Pro: 10; by IP/CIDR) additionally exempt a source from platform DDoS mitigations — Vercel names "payment providers" as a use. — docs/vercel-firewall/firewall-concepts [2026-08-11]; docs/vercel-firewall/vercel-waf/system-bypass-rules [2026-08-11]; kb/guide/black-friday-reliability [2026-11-17]
- [V] **Attack Mode**: all plans, free, challenges every visitor for a chosen period; lets through verified bots (including listed webhook providers) and requests from your own functions and cron jobs. "It can block standalone APIs and unrecognized clients." [U] Flitt and Quickshipper are not confirmed to be in the verified-bot directory; assume they are not. — docs/vercel-firewall/attack-mode [2026-08-11]; kb/guide/black-friday-reliability [2026-11-17]
- [V] **BotID**: invisible challenge validated in server code with `checkBotId()`. Basic is free on all plans; Deep Analysis is $1 per 1,000 checks on Pro. Aimed at "checkouts, signups, and APIs". Returns `isBot: false` in local development. — docs/botid [2026-06-16]; kb/guide/black-friday-preparation [2026-11-18]
- [V] Deny and challenge rules also match Vercel's own Cron Job requests; exclude cron paths. — docs/vercel-firewall/vercel-waf/custom-rules [2026-09-10]
- [V] Firewall rules are published to production; they cannot be fully tested on a preview. — kb/guide/black-friday-preparation [2026-11-18]

---

## 9. Images

- [V] Three meters: transformations (billed on every cache MISS and STALE), cache reads and cache writes (8 KB units). Cache reads are billed only when the image has to come from the shared global cache, not on a regional hit. Delivery additionally counts as Fast Data Transfer and CDN Requests. fra1: $0.0601 per 1K transformations. Hobby includes 5K transformations; over that, new images return 402. — docs/image-optimization/limits-and-pricing [2026-11-12]; docs/pricing/regional-pricing/fra1 [2026-09-14]
- [V] Limits: transformed image ≤ 10 MB; source ≤ 8192 px per side; only JPEG, PNG, WebP, AVIF sources are optimised, other formats are served as-is. — docs/image-optimization/limits-and-pricing [2026-11-12]
- [V] `remotePatterns` is the allow-list of source URLs Vercel will optimise; if the hostname is not yours, include an account-specific `pathname`. Redirects from an allowed host are followed without re-checking the pattern (`maximumRedirects` limits that). — docs/image-optimization [2026-08-13]; next/api-reference/components/image [2026-11-06]
- [V] Next.js 16 requires `images.qualities` (default `[75]`); a `quality` outside the list is coerced to the nearest allowed value. — next/api-reference/components/image [2026-11-06]
- [V] Cache key for a remote image: the query parameters (`url`, `w`, `q`), the `Accept` header and the source URL. Once cached, "it remains so even if you update the source image" until TTL expiry or a purge. — docs/image-optimization [2026-08-13]
- [V] TTL = the larger of the upstream `Cache-Control: max-age` and `images.minimumCacheTTL`; cached for up to 31 days. [U] Default `minimumCacheTTL`: Vercel's page says 3600 s, the Next.js reference shows 14400 s (4 h). Set it explicitly.
- [V] Invalidate by source image without a deploy: `invalidateBySrcImage()` / `dangerouslyDeleteBySrcImage()` from `@vercel/functions`, the CLI, the REST API or the dashboard. — docs/caching/cdn-cache/purge [2026-09-03]
- [V] Vercel's cost levers: `minimumCacheTTL: 2678400` (31 days) when images rarely change; one output format (`['image/webp']`) instead of two; tight `deviceSizes`/`imageSizes`; `remotePatterns`; `unoptimized` for small images, SVG and GIF. — docs/image-optimization/managing-image-optimization-costs [2026-02-26]
- [V] A custom loader (`loader` prop or `images.loaderFile`) lets you "use a custom image optimization service instead of Next.js"; the `unoptimized` prop "bypasses optimization and serves the image directly from its source". — next/api-reference/components/image [2026-11-06]; docs/image-optimization [2026-08-13]
- [U] Vercel does not say outright that a custom loader avoids its Image Optimization charges. It follows from the mechanics (the browser requests the other service's URL, so Vercel never transforms or serves the image, and no transfer is billed either), but confirm on the Usage page during the spike.
- [U] Vercel's optimiser fetches the source image itself; the docs do not say from which addresses or whether custom request headers can be attached. Assume Magento's `/media` must be publicly readable for `next/image` to work.

---

## 10. Environments, configuration, monorepo, builds

- [V] Every push to a non-production branch or PR creates a preview deployment with a commit URL and a branch URL. The **first** deployment of a new project is always a production deployment and builds with Production variables. — docs/deployments/environments [2026-09-17]
- [V] Environment variables are scoped to Production, Preview (all branches or one named branch; branch-specific values override) and Development; changes apply only to new deployments. Max 64 KB per deployment in total. — docs/environment-variables [2026-09-17]
- [V] **Custom Environments** (e.g. `staging`): Pro and Enterprise. Pro includes **1 per project**; more at $50/month per pack of five. Own branch tracking, domain and variables; deploy with `vercel deploy --environment=staging`. — docs/deployments/environments [2026-09-17]; docs/pricing [2026-09-14]
- [V] In a custom environment `VERCEL_ENV` is `preview`; read `VERCEL_TARGET_ENV` to tell staging from a PR preview. — docs/environment-variables [2026-09-17]
- [V] Cache tags and Runtime Cache are split by environment as "production" and "preview" only. [U] Whether a custom environment gets its own cache or shares the preview one is not stated; assume shared.
- [V] **Pointing previews at a staging Magento:** set `MAGENTO_GRAPHQL_URL`, the origin secret and the webhook secret under Preview (and under the `staging` custom environment). Marketplace resources (Redis) can be connected per environment, including one custom environment only. Static IPs cannot be limited to one environment. — docs/environment-variables [2026-09-17]; docs/marketplace-storage [2026-09-17]; docs/networking/static-ips [2026-06-30]
- [V] Staging without a custom environment also works on any plan: a long-lived `staging` branch with a domain assigned to it and branch-specific Preview variables. — docs/deployments/environments [2026-09-17]
- [V] **`vercel.ts`**: documented, introduced 2025-12-19, no beta label. Same properties as `vercel.json`, evaluated at build time, typed via `@vercel/config/v1`; helpers `routes.rewrite/redirect/cacheControl` and `deploymentEnv()`. "Use only one configuration file: `vercel.ts` or `vercel.json`." — docs/project-configuration/vercel-ts [2026-08-25]; https://vercel.com/changelog/vercel-ts [2025-12-19]
- [V] **Monorepo:** one Vercel project per app with its Root Directory set to the app folder; Vercel skips builds for projects a commit does not affect when the repo uses npm/yarn/pnpm/Bun workspaces with unique package names (does not use a build slot). Turborepo is detected; the build command can be plain `turbo build` with the filter inferred from the Root Directory; Remote Cache is included on all plans. Declare environment variables that affect output in `turbo.json` (`env` / `globalEnv`), or a staging build can be replayed into production from cache. — docs/monorepos [2026-08-11]; docs/monorepos/turborepo [2026-08-28]; https://vercel.com/pricing
- [V] pnpm version is chosen from the lockfile version (the table lists up to pnpm 10); to pin an exact version set `packageManager` in the root `package.json` and the variable `ENABLE_EXPERIMENTAL_COREPACK=1`. — docs/package-managers [2026-08-11]; docs/builds/configure-a-build [2026-08-28]. [U] pnpm 11/12 are not in the detection table; pin with Corepack.
- [V] Build cache: up to 5 GB, kept one month, keyed per project/branch; includes `node_modules` and framework cache. — docs/limits [2026-09-16]; docs/deployments/troubleshoot-a-build [2026-09-21]
- [V] **Node.js:** available 26.x (**default for new projects**), 24.x, 22.x. Pin with `"engines": { "node": "24.x" }` in `package.json` (overrides the dashboard) or in Settings → Build and Deployment. — docs/functions/runtimes/node-js/node-js-versions [2026-02-27]; https://vercel.com/changelog/node-js-26-lts-is-now-generally-available-on-vercel [2026-10-29]
- [V] Builds: Pro uses Elastic build machines by default, billed per CPU-minute ($0.0035). — docs/plans/pro-plan [2026-09-15]; docs/pricing [2026-09-14]
- [U] The region builds run in is not documented. Build-time fetches to Magento come from dynamic addresses unless Static IPs "Use for builds" is on.
- [V] Skew Protection: Pro and Enterprise, on by default for new projects, max age 12 h by default on Pro. It pins framework requests (client navigations, Server Actions, assets) to the deployment that served the page, but not full-page navigations. For a multi-step checkout Vercel says to additionally set the `__vdpl` cookie (it shows doing so in Routing Middleware). — docs/skew-protection [2026-09-16]
- [V] Rolling Releases: Pro includes one project. Instant Rollback: all plans; does not undo backend changes, and after a rollback new deployments stop auto-promoting until one is promoted. — https://vercel.com/pricing; kb/guide/black-friday-reliability [2026-11-17]

---

## 11. Observability

- [V] Runtime logs: Hobby 1 hour, **Pro 1 day**, 30 days with Observability Plus. Per request: 256 lines, 256 KB per line, 1 MB total. — docs/logs/runtime [2026-08-28]
- [V] Observability (dashboards for functions, external APIs, ISR, PPR shell hit rate, Runtime Cache, image optimisation, firewall, external rewrites): included on all plans, Pro retention 1 day. **Observability Plus**: $1.20 per 1M events, 30-day retention, query engine, per-path breakdowns. — docs/observability [2026-09-10]; docs/observability/observability-plus [2026-07-06]
- [V] **Alerts** (error and usage anomalies, custom monitors; Slack, email, webhook) require Observability Plus. Anomaly alerts need 24 h (errors) to 3 days (usage) of baseline. — docs/alerts [2026-09-09]; kb/guide/black-friday-reliability [2026-11-17]
- [V] Speed Insights: free tier on all plans is 10,000 events per rolling 30 days per team and shows only the Real Experience Score; all Core Web Vitals need Speed Insights Plus ($10/project/month + $0.65 per 10K events). — docs/speed-insights/limits-and-pricing [2026-09-23]
- [V] Web Analytics: Hobby 50K events/month; Pro is on-demand ($3 per 100K events), 12 months of reporting, custom events included; excludes bots. — https://vercel.com/pricing; docs/pricing [2026-09-14]
- [V] **OpenTelemetry:** supported through `@vercel/otel` in `instrumentation.ts` (`registerOTel({ serviceName })`). Tracing is available on all plans with per-project sampling rules; with no rules nothing is collected. Infrastructure spans (routing, middleware, cache) and outbound `fetch` spans are automatic. Pro: $0.50 per 1M span units, 14 days retention. Default-on tracing applies only to new projects on **Next.js 16.5 or later** — not to 16.4.x. — docs/tracing [2026-11-03]; docs/tracing/instrumentation [2026-11-03]; docs/tracing/configure-tracing [2026-11-03]; https://vercel.com/pricing
- [V] **Drains** (logs, traces, Web Analytics, Speed Insights with Plus) are Pro and Enterprise only, $0.50 per GB. A trace drain with no sampling rules forwards all traces. — docs/drains [2026-09-01]; https://vercel.com/pricing

---

## 12. Draft Mode and `/editor`

- [V] On Vercel, Draft Mode works by a per-route `bypassToken` "assigned a generated, cryptographically-secure value at build time"; a request whose `__prerender_bypass` cookie matches bypasses the ISR cache and invokes the function. — docs/draft-mode [2026-08-11]
- [V] Next.js: `draftMode().enable()` in a Route Handler sets `__prerender_bypass`; with it present, `'use cache'` functions "re-execute on every request, and their results are not saved to the cache", and the `fetch` cache is neither read nor written. Works with Cache Components. — next/guides/draft-mode [2026-06-02]
- [V] Enter Draft Mode from a `<form>`, not a `<Link>`: "Next.js prefetches `<Link>` components by default, which would clear the cookie before the editor clicks." — next/guides/draft-mode [2026-06-02]
- [V] The Vercel Toolbar toggle for Draft Mode is limited to team members; that restriction is about the toolbar. A custom entry route guarded by your own secret (the signed link from Magento admin) is the documented Next.js pattern. — docs/frameworks/full-stack/nextjs [2026-11-14]; next/guides/draft-mode [2026-06-02]
- [U] Because the token is generated at build time, a draft cookie should stop working after the next deployment and is not valid on another deployment's URL; cookies are per host in any case. Not stated explicitly — design the editor to re-enter Draft Mode through the signed link whenever it gets a non-draft response.
- [U] The cookie's `SameSite`/`Secure` attributes are not documented on either site; matters only if the editor is ever framed inside Magento admin.
- [V] Draft requests always run the function, so they are uncached load on Magento; the entry route must be authenticated. — docs/frameworks/full-stack/nextjs [2026-11-14]
- [V] `/editor` on preview/staging deployments sits behind Vercel Authentication by default; an editor who is not a Vercel team member cannot open it unless the domain is a Deployment Protection Exception or they use a Shareable Link. On production there is no Vercel-side login (Trusted IPs is Enterprise; Password Protection covers the whole deployment, $20/month). `/editor` needs its own authentication, plus optionally a WAF rule on the path. — docs/deployment-protection [2026-09-15]

---

## 13. Vercel's Black Friday / commerce guides

Sources: https://vercel.com/kb/guide/black-friday-preparation [2026-11-18] and https://vercel.com/kb/guide/black-friday-reliability [2026-11-17]. All [V].

1. Never put cart, auth or preview data in a shared cache; keep cache keys to inputs that change the response so "an unrelated cookie or flag doesn't split or bypass the cache".
2. Product details must be in the cached HTML, not loaded by client JavaScript, or "the cache holds an empty shell and every shopper still hits your APIs". Name, price, availability and JSON-LD belong in the initial HTML (AI crawlers do not execute JavaScript).
3. Use ISR-style caching, not `Cache-Control` headers, for pages: only ISR gets request collapsing.
4. `revalidateTag(tag, 'max')` by default; immediate expiry only "when the next response must show the update".
5. "Always check price and inventory against your commerce system at purchase."
6. Run functions near the backend; scaling the storefront does not raise third-party rate limits.
7. A deployment during a sale empties runtime-generated ISR pages and `use cache: remote`; `getCache` with stable keys and `fetch` force-cache survive. Include this in the capacity plan and measure it.
8. Order processing: do not rely on `after()`/`waitUntil()` for critical work; make consumers idempotent.
9. Firewall: run new rules in log mode for one to two weeks; add System Bypass rules for payment providers; test that webhooks are not getting 403; exclude cron paths; decide in advance who may enable Attack Mode.
10. Bot Protection does not work behind another CDN/reverse proxy.
11. Spend Management's default action pauses production for the whole team; set the budget for peak or turn pausing off, and route notifications to on-call.
12. Skew Protection needs extra setup (`__vdpl` cookie) to keep a multi-step checkout on one deployment; test checkout across a release.
13. Rehearse Instant Rollback; it does not undo backend state, and auto-promotion stops until a deployment is promoted again.
14. Load tests of 50,000 requests/second or more require a ticket; test capacity (with bypass rules) and firewall policy (without) separately; firewall rules only exist in production.
15. Turn Observability Plus on at least a week before a peak so anomaly alerts have a baseline.

---

## Consequences for our design

1. **Plan: Pro.** Hobby is contractually non-commercial. Baseline $20/month (one deploying seat, $20 credit, Flat Rate CDN tier of 1M requests + 1 TB). Expect the $20 CDN tier (10M requests) soon after launch. Static IPs would add $100/month; a second custom environment $50/month; Observability Plus, Speed Insights Plus and Deep Analysis BotID are usage add-ons.
2. **The proxy does not run in `fra1`.** It runs in whichever Vercel region is nearest the visitor, with dynamic egress addresses, no Static IPs, and possibly no OIDC token. Three effects on PLAN §3.3: (a) the proxy's Magento `route(url)` call may start outside Frankfurt; (b) its Runtime Cache is the cache of *that* region, so each region warms separately; (c) Magento cannot recognise proxy traffic by IP at all. Spike: record `VERCEL_REGION` in the proxy for traffic from Georgia. If it is not `fra1`, weigh Vercel's own suggestion of having the proxy call a `fra1` function for resolution (costs an extra invocation per miss) against letting it call Magento directly.
3. **Every page view costs a proxy invocation plus, with PPR, a function invocation** — the proxy runs before the CDN cache and PPR always runs the function for the holes. Keep the proxy matcher as narrow as possible (exclude `_next/static`, `_next/image`, files with extensions, the webhook paths) and keep its hot path to one in-process lookup plus one Runtime Cache read.
4. **Rate limiting moves out of the proxy** into Vercel WAF rules (and `@vercel/firewall` where the key is business data). Blocked requests are then never billed and never reach the proxy. Counters are per region, which is acceptable for abuse control. The Redis rate-limit counter is needed only for limits that must be exact.
5. **The URL-resolution cache survives deploys.** `getCache` entries under keys we choose are readable by the next deployment. Version the key ourselves (`route:v1:<store>:<path>`) and bump the prefix when the stored shape changes. It can still be evicted, so Varnish stays behind it.
6. **"Deploys start cold" is only partly true.** Cold after a deploy: `'use cache: remote'` entries and ISR pages generated at runtime. Warm after a deploy: every shell prerendered at build (`generateStaticParams`) and anything in `getCache`/the `fetch` cache. So (a) put the top categories, top products and all CMS pages in `generateStaticParams` — that is Vercel's built-in warming and it loads Magento at build time, through Varnish; (b) consider holding the hottest catalog reads (navigation, store config, category trees) in a `getCache` wrapper or `fetch` force-cache rather than `'use cache: remote'`, after spiking that `fetch` force-cache works under `cacheComponents`; (c) the build needs to reach Magento with the origin secret.
7. **Invalidation limit is 200 calls/second per team averaged over 30 s, not 200 tags.** A rejected `revalidateTag` only logs a warning. Keep the bridge's batching and collapse rule as a hard requirement, and add: (a) a token bucket in the webhook handler well under 200/s; (b) spike `invalidateByTag([...])` from `@vercel/functions`, which takes an array as one call and throws 429 so failures are detectable and can be returned to Magento's consumer for retry; (c) a log-based alert on the warning text. Note the limit is per team: preview and staging environments spend from the same allowance.
8. **Tag hygiene.** No commas; ≤ 256 bytes; **≤ 128 tags per cached response**. A shell that aggregates many products (home page, category grid, CMS page with product widgets) can approach 128 once `cat_p_<id>` for each tile, the category, CMS blocks, `nav:` and `config:` are added. Give list contexts one coarse tag (for example the category's `cat_c_p_<id>`) instead of one tag per tile, and add a build-time check that counts tags per route. What Vercel does above 128 is not documented.
9. **CMS publish with `{ expire: 0 }`** is a "delete" on Vercel (foreground regeneration). Acceptable for single pages because ISR collapses concurrent requests; never use it for the collapsed generic tag or a full flush — those stay on `'max'`.
10. **Protecting Magento.** Primary control stays the shared secret header checked at Magento's web server, as PLAN says; it is also Vercel's documented method. Second layer options, in order of value: (a) OIDC — functions send `Authorization: Bearer <Vercel OIDC JWT>` and Magento's edge verifies issuer, audience and `sub` (project + environment), which removes the long-lived secret for function traffic and distinguishes production from preview; (b) Static IPs at $100/month, which cover functions and optionally builds only, from a pool shared with other customers. Neither covers the proxy. Recommendation: secret header everywhere, OIDC as a later hardening, no Static IPs at launch.
11. **Webhook pass-through (`/flitt/callback/`, `/qshpr/webhook/`).** Do it as a CDN-level external rewrite in `vercel.ts`, not in `proxy.ts` and not in a function: no invocation, 120 s timeout, body and client-IP headers forwarded, and the secret header can be attached. Four things must be handled or it will break:
    - Next.js redirects trailing-slash URLs by default, and both paths end in `/`. Set `skipTrailingSlashRedirect: true` and do slash normalisation in the proxy for storefront paths only. A redirected POST from a payment provider is a lost callback.
    - Exclude both paths from the proxy matcher.
    - Add a WAF **bypass** rule for the two paths (dashboard or API — not expressible in `vercel.json`), so Bot Protection, rate limits and Attack Mode never challenge them. Consider System Bypass rules for Flitt's and Quickshipper's source ranges.
    - New projects cache external rewrites according to upstream headers; send `x-vercel-enable-rewrite-caching: 0` on these paths.
    Magento must then trust `x-forwarded-for` only on requests that carry the secret, and Flitt's signature check remains the real authentication.
12. **Previews and staging.** All non-production URLs require a Vercel login by default. For staging: Magento's revalidation webhook sends `x-vercel-protection-bypass`; Flitt's and Quickshipper's callback URLs for staging carry the bypass secret as a query parameter, or the staging domain becomes a Deployment Protection Exception (then it is public — add our own gate). Use the one included custom environment as `staging`, pointing at the staging Magento; PR previews also point at staging Magento.
13. **Locks and checkout state: Upstash for Redis (or Redis Cloud) from the Marketplace**, in or next to Frankfurt, connected per environment. Vercel KV is gone; Runtime Cache cannot lock and may evict; Global Config is too slow to write. Region availability and price must be read in the install dialog. Marketplace charges are not covered by Spend Management. The circuit-breaker flag could alternatively live in Global Config (free reads, ≤ 10 s propagation) if it is flipped by an operator or a cron health check rather than per request.
14. **Bot protection in Server Actions:** BotID Basic is free and first-party; `checkBotId()` in the login, register, coupon and place-order actions can replace Turnstile/reCAPTCHA (PLAN §3.5), with Deep Analysis ($1 per 1,000 checks) on place-order only if abuse appears.
15. **Checkout across a deploy.** Skew Protection pins Server Actions and client navigations to the page's deployment for 12 h, but not full-page navigations, and PLAN rule 5 ends login in a hard navigation. State on the Magento quote already makes this safe; additionally set the `__vdpl` cookie on `/checkout` in the proxy, as Vercel documents, and add a Playwright test that deploys mid-checkout.
16. **Fluid compute shares a process between concurrent requests.** The Magento client, session helpers and any memoisation must not keep per-request data at module scope. Add to the lint rules in PLAN §3.1.
17. **Body limits:** 4.5 MB per function request/response, 4 MB through the proxy. Relevant to the `/editor` save action (large Puck documents, image uploads) — upload media straight to Magento or Blob, not through a Server Action.
18. **Images.** With Magento media as the source, `next/image` on Vercel costs about $0.06 per 1,000 new variants plus cache writes, and Magento's `/media` must be publicly fetchable. Set `minimumCacheTTL` to 31 days (Magento image URLs change when the file changes), one format, a short `qualities` list and tight size lists; purge by source image from the cache-tag bridge when a product image is replaced. A custom loader pointing at Magento's own resized cache or another image service avoids the meter but loses AVIF/WebP negotiation unless that service does it — decide after measuring the first month.
19. **Node:** Vercel's default is now 26.x. Pin `"engines": { "node": "24.x" }` to match PLAN §2, and pin pnpm with `packageManager` + Corepack.
20. **Observability at launch:** `instrumentation.ts` with `@vercel/otel` (default tracing does not apply to 16.4.x), tracing with a sampling rule, a log drain if logs are needed beyond one day, and Observability Plus before the first campaign so alerts have a baseline.
21. **Spend Management:** keep the budget but decide deliberately whether "pause production" is on. For a shop, a pause is an outage for the whole team; prefer notifications plus a webhook to on-call, with WAF rate limits as the cost defence.
22. **Draft Mode / `/editor`:** entry through the signed link in a GET Route Handler opened by form or direct navigation (never a `<Link>`); re-enter after each deployment; own authentication on `/editor` in every environment.

### Corrections to PLAN.md §3.8 (and the lines it depends on)

| PLAN statement | Status |
|---|---|
| "Functions default to Washington, D.C., so the region must be set explicitly" / nearest region `fra1` | Correct. **Missing:** the proxy ignores this setting and runs in all regions. |
| "Deploys still start cold … each deployment begins with an empty cache" | Too broad. True for `'use cache'`, `'use cache: remote'` and runtime-generated ISR pages. Build-prerendered shells are written at deploy; `getCache` and the `fetch` cache persist. |
| §2: Varnish "is the only cache that survives a deploy" | Wrong on Vercel, for the same reason. Varnish is still needed. |
| "Vercel accepts 200 tag revalidations per second … and silently drops the excess" | It is 200 **calls** per second **per team**, averaged over 30 s; a multi-tag `invalidateByTag` is one call; `revalidateTag` rejections log a warning, `invalidateByTag` throws 429. |
| "Static egress IPs exist on Pro and Enterprise, but they cover function traffic only, not the proxy" | Correct. Add: $100/month per project, shared pool, builds only if enabled. |
| "Callbacks … are rewritten through to Magento" | Feasible, but only with the four conditions in consequence 11 (trailing slash, matcher, WAF bypass, rewrite caching). |
| "Locks and short-lived checkout state need a hosted Redis from Vercel's marketplace; which one is to be confirmed" | Confirmed: Upstash for Redis or Redis (Redis Cloud). Vercel KV no longer exists. |
| Diagram: `proxy.ts … rate limits` | Should be the Vercel WAF, ahead of the proxy. |
| "Not verified: pricing and plan" | Verified: Pro required; $20/month + usage. |
| "Not verified: rate limiting and bot rules on that plan" | Verified: 40 custom rules, 40 rate-limit rules (fixed window, IP/JA4 keys), Bot Protection and AI Bots rulesets, Attack Mode, BotID Basic — all on Pro. |
| "Vercel is the only platform that does this for Next.js without custom work" | Not checked (not a Vercel-docs fact). |

---

## Recommended Vercel project configuration

**Team and project (dashboard)**

1. Team on Pro. Flat Rate CDN on (default); review the tier after the first full month.
2. One project for the storefront app; Root Directory = the app's folder in the monorepo; Framework Preset Next.js; "Skip deployment" for unaffected projects left on.
3. Settings → Functions: Function Region **Frankfurt (`fra1`) only**, set before the first production build (it fixes the ISR cache region). Fluid compute on (default). Memory 2 GB / 1 vCPU to start.
4. Settings → Build and Deployment: Node.js 24.x (also pinned in `package.json`).
5. Settings → Environments: create custom environment `staging`, tracking branch `staging`, domain `staging.<shop-domain>`.
6. Settings → Deployment Protection: keep Standard Protection + Vercel Authentication. Create a Protection Bypass for Automation secret. Add a Deployment Protection Exception for the staging domain only if payment callbacks must reach it without a query-string secret.
7. Skew Protection on (default), max age 12 h.
8. Spend Management: budget sized for peak; notifications to on-call by email and SMS; webhook configured; "pause production" off unless the business accepts an outage as a cost cap.
9. Marketplace: Upstash for Redis (or Redis Cloud), region nearest Frankfurt; one database connected to Production, a second connected to Preview + `staging`.
10. Firewall (published to production), in this order:
    1. Bypass — Request Path equals `/flitt/callback/` or `/qshpr/webhook/`.
    2. Bypass — Request Path equals `/api/revalidate` (it authenticates by HMAC itself).
    3. Rate limit — POST to login/register/coupon/place-order routes, per IP, fixed window, action 429; start in Log.
    4. Rate limit — `/search` and filtered category URLs, per IP; start in Log.
    5. Deny — internal prefixes (`/*/x-product/`, `/*/x-category/`, `/*/x-cms/`) if not already 404'd in the proxy.
    6. Bot Protection managed ruleset in Log for two weeks, then Challenge. AI Bots ruleset in Log.
    7. System Bypass rules for Flitt's and Quickshipper's published source ranges, if they publish any.
11. Observability: tracing on with a sampling rule (for example 100 % of `/checkout`, 5 % of the rest); log drain to the chosen log store; Observability Plus from two weeks before launch.

**Environment variables**

| Name | Production | Preview + `staging` | Notes |
|---|---|---|---|
| `MAGENTO_GRAPHQL_URL` | production Magento | staging Magento | Server-only. |
| `MAGENTO_ORIGIN` | production Magento origin | staging Magento origin | Read by `vercel.ts` at build time for the rewrites. |
| `ORIGIN_SECRET` | value A | value B | Sensitive. Sent by the proxy, functions, build and rewrites; checked at Magento's web server. |
| `REVALIDATE_HMAC_SECRET` | value A | value B | Sensitive. Shared with Magento's cache-tag bridge. |
| `SESSION_SEAL_SECRET` | value A | value B | Sensitive. Cookie sealing. |
| Redis variables | injected | injected | From the Marketplace connection. |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` | `1` | Pins pnpm from `packageManager`. |

List every variable that changes build output in `turbo.json` (`env`/`globalEnv`) so a staging build can never be replayed into production from the Turborepo cache.

**`package.json` (repository root)**

```json
{
  "engines": { "node": "24.x" },
  "packageManager": "pnpm@<exact version used locally>"
}
```

**`vercel.ts` (in the app's root directory; use this *or* `vercel.json`, not both)**

Draft — property names are taken from the `vercel.ts` and `vercel.json` references; verify the helper signatures against `@vercel/config` when implementing.

```ts
import { routes, deploymentEnv, type VercelConfig } from '@vercel/config/v1';

const magento = process.env.MAGENTO_ORIGIN!; // e.g. https://origin.<shop-domain>, set per environment

const toMagento = (path: string) =>
  routes.rewrite(path, `${magento}${path}`, {
    requestHeaders: { 'x-origin-secret': deploymentEnv('ORIGIN_SECRET') },
  });

export const config: VercelConfig = {
  framework: 'nextjs',
  regions: ['fra1'],
  // The proxy never reads request bodies; do not ship them to it.
  skipMiddlewareRequestBody: true,
  rewrites: [toMagento('/flitt/callback/'), toMagento('/qshpr/webhook/')],
  headers: [
    {
      source: '/(flitt/callback|qshpr/webhook)/',
      headers: [{ key: 'x-vercel-enable-rewrite-caching', value: '0' }],
    },
  ],
};
```

**`next.config.ts` (Vercel-relevant parts only)**

```ts
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Magento callback paths end in "/"; the proxy normalises storefront paths itself.
  skipTrailingSlashRedirect: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '<magento media host>', pathname: '/media/**' },
    ],
    formats: ['image/webp'],
    qualities: [75],
    minimumCacheTTL: 2678400, // 31 days
  },
};

export default nextConfig;
```

**`proxy.ts` matcher**

Exclude `_next/static`, `_next/image`, files with an extension, `/.well-known/`, `/flitt/callback/` and `/qshpr/webhook/`. Do not exclude routes that host Server Actions unless each action checks authorisation itself.

**`instrumentation.ts`**

```ts
import { registerOTel } from '@vercel/otel';

export function register() {
  registerOTel({ serviceName: process.env.VERCEL_PROJECT_NAME ?? 'storefront' });
}
```

**Per-route settings**

- `export const maxDuration = 60` on checkout Server Action routes that wait for Quickshipper geocoding; 15–30 s elsewhere, so a stuck Magento call fails fast instead of holding an instance for the 300 s default.
- Revalidation Route Handler: verify HMAC, batch tags, stay under the team-wide 200 calls/s, return a non-2xx to Magento's consumer when throttled so it retries.

**Spikes this research adds (extend S2)**

| # | Question | Why it matters |
|---|---|---|
| V1 | Which `VERCEL_REGION` does the proxy report for visitors in Georgia? | Latency of URL resolution; which regional Runtime Cache is used. |
| V2 | Does a `vercel.ts` external rewrite for `/flitt/callback/` forward a POST body intact with `skipTrailingSlashRedirect`, and in what order relative to Next.js routing? | Payment callbacks. |
| V3 | Does `invalidateByTag([...])` invalidate `'use cache'` shells and `'use cache: remote'` entries exactly as `revalidateTag(tag,'max')` does? Maximum array size? | Invalidation throughput and error detection. |
| V4 | Does `fetch(..., { cache: 'force-cache' })` or a `getCache` wrapper work under `cacheComponents`, and does it survive a deploy? | Protecting Magento after deploys. |
| V5 | What happens to a cached response with more than 128 tags? | Tag strategy for list pages. |
| V6 | Is the OIDC token available in the proxy? Do external rewrites and image-optimiser fetches come from Static IPs? | Origin protection options. |
| V7 | Upstash/Redis Cloud region list and prices in the Marketplace install dialog. | Lock latency and cost. |
| V8 | Does a staging custom environment share the Preview cache-tag and Runtime Cache scope? | Staging invalidation tests. |

