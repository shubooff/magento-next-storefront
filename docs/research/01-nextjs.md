# 01 - Next.js and React: state of the platform (as of 2026-11-19)

> **Partly outdated (2026-11-27):** see [17, section 1](17-best-practices-2026.md#1-nextjs-16x) for Server Actions across deploys, the answered `Cache-Control` open item and the newer APIs, and [section 2](17-best-practices-2026.md#2-react-19x-and-the-react-compiler) for the React Compiler.

Scope: what a greenfield, production-grade Magento 2 headless storefront should assume about Next.js, React and the surrounding toolchain today. Everything under "Verified" was read on a primary source on 2026-11-19 (URL in Sources). Everything under "Inference / recommendation" is my own judgement.

## 1. Versions and support (verified)

| Item | Value | Source |
|---|---|---|
| Latest stable Next.js | **16.4.6**, published 2026-11-09 (backport release: pins Tailwind 4.3.3 in create-next-app, auto-compresses route handler responses, Turbopack GC fixes) | npm registry, GitHub release v16.4.6 |
| Latest minor | **16.4**, 2026-10-06 | nextjs.org/blog/next-16-4 |
| Latest security floor | **16.4.5 / 15.5.29**, 2026-11-03 (7 advisories, several in `use cache`) | November 2026 Security Release |
| Next 16.0 GA | 2025-10-21 | nextjs.org/blog/next-16 |
| Next 15.0 GA | 2024-10-21; now Maintenance LTS, security fixes until 2027-01-31 per endoflife.date | blog, endoflife.date |
| Canary | 16.5.0-canary.54 (2026-11-17). No Next 17 release date published anywhere I could find | GitHub releases |
| React | Next 16.4 "ships with React 19.3" (React 19.3 released 2026-09-09; npm `react@19.3.1`, 2026-10-14). 16.0 shipped React 19.2 | next-16-4 blog, react.dev, npm |
| Minimums | Node.js >= 20.9, TypeScript >= 5.1, Chrome/Edge/Firefox 111+, Safari 16.4+ | next-16 blog, installation docs |

Release cadence note: since July 2026 Next.js runs a formal, roughly monthly security release programme with pre-announcements, plus out-of-band patches (2026-09-22 and 2026-10-14 both fixed Critical RCEs). Budget for a monthly patch upgrade.

### What changed in the last two majors

**Next 15 (Oct 2024):** React 19; request APIs (`cookies`, `headers`, `draftMode`, `params`, `searchParams`) became async; caching flipped to opt-in (`fetch`, GET route handlers and the client router cache uncached by default); Turbopack dev stable. 15.5 (Aug 2025): Turbopack builds beta, Node.js middleware stable, `next lint` deprecated.

**Next 16 (Oct 2025):** Cache Components (`cacheComponents: true`) replacing `experimental.ppr` / `dynamicIO`; `"use cache"` stable; Turbopack stable and default for dev and build (`--webpack` to opt out); `middleware.ts` renamed `proxy.ts`; `revalidateTag` signature change, new `updateTag` and `refresh`; React Compiler integration stable (opt-in); sync access to request APIs removed entirely; AMP, `next lint`, `serverRuntimeConfig`/`publicRuntimeConfig` removed; parallel routes require `default.js`; stricter `next/image` defaults.

**16.1 -> 16.4 (Dec 2025 -> Oct 2026):** Turbopack filesystem cache for dev (16.1) and build (16.3); stable Deployment Adapter API (16.2); `transitionTypes` on `<Link>` (16.2); Instant Navigations, Partial Prefetching, App-Shell ISR, `next/root-params`, `catchError`, `@next/playwright` `instant()` helper, TypeScript 7 type-checking, native Node streams for SSR (16.3); `ensureStatic`, `navigation()` / `prefetch()` deferral APIs, React 19.3, and the statement that Cache Components is now recommended "for every Next.js app" and "will become the default in Next.js 17" (16.4).

## 2. Cache Components / PPR: exact status and API (verified)

**Status.** Stable since 16.0, opt-in by flag, default in new `create-next-app` projects since 16.4. PPR is no longer a separate feature: `cacheComponents` "implements Partial Prerendering as the default behavior". The correct config today is two flags:

```ts
// next.config.ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true, // leaving it unset logs a warning; both become default in the next major
}
```

**Model.** Everything is dynamic by default. During prerender a component must either (a) complete synchronously / from predictable values, (b) be inside `"use cache"`, or (c) sit under `<Suspense>` (its fallback goes into the static shell and the content streams at request time). Violations surface as dev-overlay insights (`blocking-prerender-dynamic`, `blocking-prerender-runtime`) and, for sync non-determinism (`Date.now()`, `Math.random()`, `crypto.randomUUID()`), hard build errors.

**Directives**

| Directive | Server storage | May read cookies/headers/searchParams | Notes |
|---|---|---|---|
| `'use cache'` | in-memory LRU per process, or `cacheHandlers.default` | No (throws `next-request-in-use-cache`) | Fills the static shell; also defines client stale time |
| `'use cache: remote'` | `cacheHandlers.remote` (Redis etc.) | No | For request-time data shared across instances; costs a network hop |
| `'use cache: private'` | none in production (per-request dedupe + browser memory only) | Yes (`connection()` still forbidden) | Excluded from the static shell; no custom handler possible |
| `'use cache: <name>'` | any additional named handler in `cacheHandlers` | No | |

Cache key = build ID (or `deploymentId`) + function ID + serialized args + closed-over variables. Consequence: **no `use cache` entry, even remote, survives a deploy.** The docs explicitly say to keep `unstable_cache` or the `fetch` cache for data that must persist across deployments.

**`cacheLife(profile | {stale, revalidate, expire})`.** Presets: `default` (5 min / 15 min / never), `seconds` (30 s / 1 s / 1 min), `minutes`, `hours`, `days`, `weeks`, `max` (5 min / 30 d / 1 y). Thresholds: `revalidate: 0` or `expire < 5 min` makes the entry a dynamic hole (excluded from prerender); `stale < 30 s` is excluded from prefetch; client router enforces a 30 s minimum stale. A short-lived cache nested in a cache without explicit `cacheLife` is a build error. Docs recommend an explicit `cacheLife` in every cached scope.

**Invalidation**

- `cacheTag(...tags)` inside the cached scope.
- `revalidateTag(tag, profile)` - second argument now required (`'max'` recommended = stale-while-revalidate; `{ expire: 0 }` = hard expire). Single-argument form is deprecated and behaves like `{ expire: 0 }`. Usable in Server Functions and Route Handlers (i.e. webhooks).
- `updateTag(tag)` - Server Actions only; read-your-own-writes; re-renders the current route and clears the whole client prefetch/back-forward cache.
- `refresh()` - Server Actions only; refreshes uncached data, leaves caches alone.
- `connection()` (from `next/server`, stable since 15.0) - explicitly defer to request time.
- `unstable_cache` - still exists, "replaced by `use cache` for most use cases", retained for cross-deploy persistence.
- `fetch` - default is `auto no cache`; opt in with `cache: 'force-cache'` / `next.revalidate`.

**Route segment config.** With Cache Components, `dynamic`, `dynamicParams`, `revalidate`, `fetchCache` are removed and `runtime` must not be exported at all (Node.js only; `runtime = 'edge'` is deprecated framework-wide). New options: `ensureStatic = 'shell' | 'prefetch' | 'navigation'` (fails the build if dynamic content sneaks in - the docs name ecommerce as the target use case) and `instant` (navigation validation; `instant = false` is the incremental opt-out).

**Dynamic params / ISR.** `generateStaticParams` must return at least one param (`empty-generate-static-params` error otherwise); removing it opts the route out of ISR entirely. Unlisted params get the App Shell instantly, then are rendered in the background and stored (16.3+, requires `partialPrefetching` and `await params` inside `<Suspense>`). Default `<Link>` prefetches only the App Shell; URL-specific cached content needs `prefetch={true}`.

## 3. Other framework features (verified)

- **Proxy vs middleware.** `proxy.ts` (export `proxy`) is the convention; Node.js runtime only, `runtime` config throws. `middleware.ts` still works for Edge but is deprecated. Without a `matcher` it runs on every request including `_next/static`. `"use cache"` has no effect in Proxy. Server Functions are POSTs to the page route, so a matcher exclusion silently skips them: auth must be re-checked inside every Server Function.
- **Turbopack.** Stable and default for dev and build. Disk cache on by default for dev and build in 16.3; up to 90 % lower dev memory. Experimental: `turbopackGc`, `turbopackLazyDynamicImports`, worker-thread plugin runtime (falls back to child processes on Node >= 24.13.1 because of a Node bug).
- **React Compiler.** `reactCompiler: true` is stable but off by default; default path needs `babel-plugin-react-compiler` (1.0.0, 2025-10-07). The Rust port is `experimental.turbopackRustReactCompiler` (16.3+, 34-46 % faster dev startup on v0).
- **View Transitions.** `<ViewTransition>` and `addTransitionType` are stable in React 19.3 and "work in the App Router with no configuration"; `<Link transitionTypes={[...]}>` since 16.2. Fragment Refs also stable.
- **Activity.** With Cache Components, navigations keep recent routes mounted but hidden (`<Activity mode="hidden">`): state survives back/forward, effects are torn down and re-created. Dialogs, dropdowns and tests need care.
- **Server Functions security.** Treat every action as a public POST endpoint: validate input, authenticate and authorize (IDOR) inside the action, use a `server-only` Data Access Layer, control return values. Multi-instance deployments must set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` at build time and a `deploymentId`. React taint APIs remain experimental.
- **Typed routes.** `typedRoutes: true` is stable (top-level). Global `PageProps<'/route'>` / `LayoutProps<'/route'>` helpers and `next typegen` exist.
- **next/image (16.0 defaults).** `minimumCacheTTL` 4 h, `qualities` `[75]`, 16 px size removed, `maximumRedirects` 3, local IPs blocked (`dangerouslyAllowLocalIP`), local src with query string needs `localPatterns`, `images.domains` deprecated in favour of `remotePatterns`.
- **Instrumentation.** `instrumentation.ts` with `register()`; `@vercel/otel` 2.3.0 is the documented quick start.

## 4. Hosting (verified facts, then recommendation)

- "A single `next start` process handles every Next.js feature correctly", including PPR and Cache Components. Docker with `output: 'standalone'` is first-class.
- **Two different cache interfaces must both be shared in a multi-instance deployment:** `cacheHandler` (singular: ISR pages, route handlers, `fetch` / `unstable_cache`, optimized images) and `cacheHandlers` (plural: `use cache` family; methods `get`, `set`, `refreshTags`, `getExpiration`, `updateTags`). The official `cache-handler-redis` example implements both; its README lists community production handlers (`@trieb.work/nextjs-turbo-redis-cache`, `@mrjasonroy/cache-components-cache-handler`).
- **Streaming** must work end to end. For nginx, send `X-Accel-Buffering: no`. Without streaming PPR still works but loses its TTFB benefit.
- **CDN.** Static/ISR pages emit `s-maxage` + `stale-while-revalidate`; dynamic pages emit `private, no-cache, no-store`. `revalidateTag` does **not** purge a CDN; you must call the CDN purge API yourself. The CDN must forward the `rsc` header and keep `_rsc` in the cache key. Proxy should run before the CDN cache.
- **PPR at the edge** needs a "resume protocol": the edge serves the shell, then POSTs to origin with `next-resume: 1` and the `postponedState` body, and concatenates the streams. The docs list Cloudflare, Fastly, Akamai and CloudFront as having the primitives but state these are "building blocks, not finished integrations".
- **Adapter API** stable since 16.2. Verified adapters today: Vercel and Bun only. Cloudflare and Netlify adapters on the new API are "in development". `@opennextjs/cloudflare` 1.20.17 and `@opennextjs/aws` 4.1.16 (both 2026-11-12) declare peer `next >=16.4.5`, but open issues report request hangs and 500s with Cache Components on Workers (opennextjs-cloudflare #1464, #1450).

**Inference / recommendation.** For this project there are two sane targets: (1) Vercel, which is the only platform where shell-at-edge PPR and a shared `use cache` store are turnkey; or (2) self-hosted Node 24 containers (`output: 'standalone'`) behind a streaming-capable proxy, with Redis backing both cache interfaces. In option 2, partially static pages are served from origin (the shell from the Next.js cache, not from the CDN) unless you build the resume protocol into a Fastly/Cloudflare worker, which nobody ships off the shelf. That is still fast if origin is close to users, and fully static routes (`ensureStatic = 'navigation'`) remain CDN-cacheable. I would not put Cache Components on Cloudflare Workers/OpenNext today. I could not verify current Vercel pricing and make no claim about it.

## 5. Sharp edges with Cache Components and how to avoid them

1. **Runtime data in a cached scope.** `cookies()`/`headers()`/`searchParams` inside `use cache`, including in helpers it calls, throws `next-request-in-use-cache`; on a dynamic route this can pass `next build` and fail under `next start`. Pattern: read the cookie in an uncached component under `<Suspense>`, pass the plain value as an argument.
2. **Build hang (50 s timeout)** "Filling a cache during prerender timed out" - caused by passing un-awaited runtime promises, or a shared `Map` of promises, into a cached function.
3. **Uncached IO outside Suspense** - in dev this is only an overlay/log insight (the route still returns 200), so it is easy to miss without CI. Use the `@next/playwright` `instant()` helper and `ensureStatic` to make regressions fail.
4. **`params` awaited at the top of a layout/page** ties the shell to one URL or blocks it. Pass the promise down and await inside `<Suspense>`.
5. **`generateMetadata` reading runtime or uncached data** on an otherwise static page raises an error; cache the data it reads.
6. **Bots** (by user agent) skip the shell and get a full dynamic render, so every build-time data source must also work at request time or crawlers get 500s.
7. **`React.cache` does not cross a `use cache` boundary**; request-scoped memoization cannot be used to smuggle data in.
8. **GET route handlers now prerender**; a bail-out is thrown as an exception and will be swallowed by an existing `try/catch`.
9. **Deploys empty every `use cache` entry.** For a Magento backend this is a thundering-herd risk after each release (inference); protect it with `fetch` cache / `unstable_cache` or a warm-up job.
10. **Security history.** Since September 2026: an unauthenticated RCE in `use cache` returning typed arrays (fixed 16.4.1), cross-tenant leaks when mixing `unstable_cache` with `use cache` and root params, cache-identity collisions for binary arguments, and shared-shell poisoning on self-hosted `next start` when Partial Prefetching was unset (all fixed 16.4.5). Never key security-relevant data through cached functions; keep per-customer data out of shared caches entirely.
11. **Open bugs:** #100364 (short-lived cache entries cause "Unexpected cache miss" warnings, open), #100491 (default handler memory under-count, closed 2026-10-21).

## 6. Supporting tooling (versions verified on npm 2026-11-19)

| Tool | Latest | Recommendation (inference) |
|---|---|---|
| Node.js | 24.22.3 "Krypton" LTS, 26.13.1 "Lithium" LTS, 22.23.5 maintenance | **Node 24 LTS**. Vitest 5, ESLint 10, graphql 17 and Tailwind >= 4.3.4 all need >= 20.19/22.12 |
| TypeScript | 7.0.2 (2026-07-08, native compiler); 7.1 in beta | TS 7 for `tsc`/`next build`. Keep an eye on tools needing the programmatic API, reported to stabilise only in 7.1 (secondary source) |
| Tailwind CSS | 4.3.5 (2026-11-06) | v4. Note 4.3.4+ breaks on Node < 20.19 / 22.0-22.11 (ESM-only `magic-string`), which is why Next pinned 4.3.3 |
| Lint/format | ESLint 10.15.0 + `eslint-config-next` 16.4.6; Biome 2.6.8; oxlint 1.94.0 | **Biome** for format + fast lint, plus ESLint only for `@next/eslint-plugin-next` and React Compiler rules if wanted. `next build` no longer lints |
| Unit tests | Vitest 5.1.1, `@testing-library/react` 16.3.3, msw 3.0.7 | Vitest for pure logic and client components; async Server Components are better covered by E2E |
| E2E | `@playwright/test` 1.65.1, `@next/playwright` 16.4.6 | Playwright against `next build && next start`, never dev |
| Package manager | pnpm 12.21.0; turbo 2.11.13 | pnpm workspaces; add Turborepo only if there is more than one app/package |

## 7. Open items I could not confirm

- Next.js 17 release date and whether it removes the non-Cache-Components model.
- Exact `Cache-Control` emitted by `next start` for a partially static page (I infer `private, no-store` as for dynamic pages; test it).
- Vercel pricing and how Vercel bills `use cache: remote`.
- Whether any CDN vendor ships a supported PPR-resume integration.

## Sources

- Next.js blog index - https://nextjs.org/blog (read 2026-11-19)
- Next.js 16 (2025-10-21) - https://nextjs.org/blog/next-16
- Next.js 16.2 (2026-03-18) - https://nextjs.org/blog/next-16-2
- Next.js Across Platforms (2026-03-25) - https://nextjs.org/blog/nextjs-across-platforms
- Next.js 16.3 (2026-08-03) - https://nextjs.org/blog/next-16-3
- Next.js 16.4 (2026-10-06) - https://nextjs.org/blog/next-16-4
- Security update (2026-09-22) - https://nextjs.org/blog/nextjs-security-update-september-22-2026
- Security update (2026-10-14) - https://nextjs.org/blog/nextjs-security-update-october-14-2026
- November 2026 Security Release (2026-11-03) - https://nextjs.org/blog/november-2026-security-release
- GitHub release v16.4.6 (2026-11-09) - https://github.com/vercel/next.js/releases/tag/v16.4.6
- Tailwind pin PR #101061 (2026-11-03) - https://github.com/vercel/next.js/pull/101061
- Caching (updated 2026-11-18) - https://nextjs.org/docs/app/getting-started/caching
- use cache (updated 2026-11-18) - https://nextjs.org/docs/app/api-reference/directives/use-cache
- use cache: private (2026-10-15) - https://nextjs.org/docs/app/api-reference/directives/use-cache-private
- use cache: remote (2026-08-18) - https://nextjs.org/docs/app/api-reference/directives/use-cache-remote
- cacheComponents (2026-10-15) - https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents
- cacheLife - https://nextjs.org/docs/app/api-reference/functions/cacheLife
- cacheHandlers - https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheHandlers
- revalidateTag - https://nextjs.org/docs/app/api-reference/functions/revalidateTag
- updateTag - https://nextjs.org/docs/app/api-reference/functions/updateTag
- unstable_cache - https://nextjs.org/docs/app/api-reference/functions/unstable_cache
- fetch - https://nextjs.org/docs/app/api-reference/functions/fetch
- connection - https://nextjs.org/docs/app/api-reference/functions/connection
- Route segment config - https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config
- Migrating to Cache Components - https://nextjs.org/docs/app/guides/migrating-to-cache-components
- ISR with Cache Components - https://nextjs.org/docs/app/guides/incremental-static-regeneration-cache-components
- proxy - https://nextjs.org/docs/app/api-reference/file-conventions/proxy
- Self-hosting - https://nextjs.org/docs/app/guides/self-hosting
- Deploying - https://nextjs.org/docs/app/getting-started/deploying
- Deploying to platforms - https://nextjs.org/docs/app/guides/deploying-to-platforms
- PPR platform guide - https://nextjs.org/docs/app/guides/ppr-platform-guide
- CDN caching - https://nextjs.org/docs/app/guides/cdn-caching
- Data security - https://nextjs.org/docs/app/guides/data-security
- View transitions - https://nextjs.org/docs/app/guides/view-transitions
- Installation - https://nextjs.org/docs/app/getting-started/installation
- Error references - https://nextjs.org/docs/messages/blocking-prerender-dynamic , https://nextjs.org/docs/messages/next-request-in-use-cache , https://nextjs.org/docs/messages/edge-runtime-deprecated
- Redis cache handler example - https://github.com/vercel/next.js/tree/canary/examples/cache-handler-redis
- React 19.3 (2026-09-09) - https://react.dev/blog/2026/09/09/react-19-3
- npm registry (versions and publish dates, read 2026-11-19) - https://registry.npmjs.org/next and equivalents for react, typescript, tailwindcss, eslint, @biomejs/biome, vitest, @playwright/test, pnpm, turbo, @opennextjs/cloudflare, @opennextjs/aws
- Node.js release index - https://nodejs.org/dist/index.json
- endoflife.date (secondary) - https://endoflife.date/nextjs
- Issues - https://github.com/vercel/next.js/issues/100364 , https://github.com/vercel/next.js/issues/100491 , https://github.com/opennextjs/opennextjs-cloudflare/issues/1464 , https://github.com/opennextjs/opennextjs-cloudflare/issues/1450
- TypeScript 7 RC post (2026-06-18, for API caveat; GA date taken from npm) - https://devblogs.microsoft.com/typescript/announcing-typescript-7-0-rc/
