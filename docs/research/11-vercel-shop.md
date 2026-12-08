# 11 — Vercel Shop (`vercel/shop`) reference storefront: what to copy, adapt and avoid

Studied 2026-11-19 from a read-only shallow clone. Nothing from the repository was installed, built or run.

- **Commit:** `52b3b87d78b724f8b0b49c3be37fe44f03a493a2`, committed 2026-11-15, "Release template 2026.11.2 (#667)". `package.json` version `2026.11.2`.
- **Size:** 313 tracked files, about 22,800 lines excluding the lockfile.
- **Also read:** `https://vercel.shop/llms.txt` (first half), `/docs/anatomy/webhooks`, `/docs/reference/storefront-api`, `/docs/getting-started/extending-with-agents`, and the Next.js 16.4 `ensureStatic` reference.
- **Live checks:** HTTP status codes were measured with `curl` against the public demo `template.vercel.shop` (URL from the repository README). The demo may not run exactly the commit studied.

Markers: **[V]** verified in source (path given). **[V-live]** measured against the demo. **[V-docs]** stated in Vercel Shop or Next.js documentation. **[I]** my inference.

Paths below are relative to the repository root.

---

## 0. The most important facts first

1. It is **not a standalone Next.js data layer**. Commerce (Storefront client, cart state and mutations, predictive search, customer OAuth, filter URL parsing, typed GraphQL) comes from `@shopify/hydrogen` 2026.10.2, a framework-agnostic SDK. A large share of what we would need to write for Magento is library code here, so the repo shows *where the seams are*, not how to implement what sits behind them. [V] `package.json`, `proxy.ts`, `lib/shopify/storefront/server.ts`
2. Every cached read is `'use cache: remote'` + `cacheLife("max")` + tags. There is no plain `'use cache'`, no `'use cache: private'`, no custom `cacheLife` profile and no time-based expiry anywhere. [V] `lib/*/server.ts`
3. Price and stock of a *selected variant* are fetched uncached per request; the default variant's price and stock come from the cached product. [V] `app/products/[handle]/page.tsx`
4. Filtered, sorted and paginated listings are **not cached at all**. Only the default first page of a collection is. [V] `lib/collections/server.ts`
5. The cart is mutated through **route handlers served from `proxy.ts`** (`/api/cart`), explicitly not Server Actions. [V] `AGENTS.md` boundary rule 2, `proxy.ts`
6. 404s are raised with `notFound()` inside Suspense. Measured result: the **first** browser request for an unknown product or collection returns **HTTP 200**; repeat requests return 404; Googlebot gets 404 on the first request. [V-live]
7. There are **no tests and no CI** in the repository, by written policy. [V] `AGENTS.md` "Testing (temporary policy)"

---

## 1. Repository layout and dependencies

**Layout** [V] `git ls-files`

```
app/            routes, route handlers, metadata files
components/     by domain (cart, collections, nav, product-detail, product-card, account, schema, agent, ui)
lib/            by domain, then by execution context (index/server/request/client/action/types)
lib/shopify/    storefront client, operations, fragments, transforms, errors, logging, html sanitizer
agent/          "Eve" shopping-agent tools (opt-in, off by default)
proxy.ts        Next.js 16 proxy
.agents/skills/ eight agent skills; .claude/skills is a symlink to it
AGENTS.md       20 KB of rules for coding agents
```

- **Single package, not a monorepo.** `turbo.json` exists only for task caching and to declare every env var in `globalEnv` (strict mode). [V] `turbo.json`
- **Package manager:** pnpm 12.18.0. **Node:** 26 (`.nvmrc`, `engines`, `devEngines` with `onFail: "download"`). [V] `package.json`
- **No `src/` directory**, path alias `@/*` → `./*`. [V] `tsconfig.json`

**Dependencies** (all exact-pinned, all in `dependencies`; there is no `devDependencies` block) [V] `package.json`

| Area | Package | Version |
|---|---|---|
| Framework | `next` | 16.4.6 |
| React | `react`, `react-dom` | 19.3.1 |
| Compiler | `babel-plugin-react-compiler` | 1.0.0 |
| Language | `typescript` | 7.0.2 |
| Commerce SDK | `@shopify/hydrogen` | 2026.10.2 |
| Styling | `tailwindcss`, `@tailwindcss/turbopack` | 4.3.5 |
| | `@tailwindcss/typography` | 0.5.20 |
| | `tw-animate-css` | 1.4.0 |
| UI primitives | `@base-ui/react` | 1.9.0 |
| | `class-variance-authority` 0.7.1, `cn` 0.5.2, `lucide-react` 1.71.0 | |
| Validation | `zod` | 4.6.7 |
| HTML | `sanitize-html` | 2.18.1 |
| Lint / format | `oxlint` 1.93.0, `oxfmt` 0.78.0 | |
| Build cache | `turbo` | 2.11.10 |
| Vercel | `@vercel/analytics` 2.0.1, `@vercel/speed-insights` 2.1.0, `botid` 1.5.13 | |
| Agent | `eve` 0.87.0, `ai` 7.0.166, `streamdown` 2.7.1 | |

Not present: ESLint, Prettier, Biome, Vitest, Jest, Playwright, `@next/playwright`, GraphQL codegen, Motion, Embla, `cmdk`, any carousel or animation library, Auth.js, next-intl (added only by a skill). [V] `package.json`

**Scripts** [V] `package.json`

```json
"lint": "oxlint . && oxfmt --check",
"typecheck": "next typegen && tsc --noEmit",
"build": "next build", "dev": "next dev", "format": "oxfmt"
```

`next typegen` runs before `tsc` because pages use the generated global `PageProps<"/products/[handle]">` and `LayoutProps<"/">` helpers. [V] `app/products/[handle]/page.tsx`

Our versions (Next 16.4.6, React 19.3.1, TypeScript 7.0.2, Tailwind 4.3.5) match theirs exactly. They use Node 26 and we plan Node 24; nothing in the source needs 26. [I]

---

## 2. `next.config.ts` in full

[V] `next.config.ts`

```ts
const nextConfig: NextConfig = {
  cacheComponents: true,
  images: {
    deviceSizes: [1320, 1920],
    imageSizes: [],
    minimumCacheTTL: 31536000,
    remotePatterns: [{ hostname: "cdn.shopify.com", protocol: "https" }],
    unoptimized: !!process.env.V0_CALLBACK_URL,
  },
  partialPrefetching: true,
  poweredByHeader: false,
  reactCompiler: true,
  turbopack: { rules: { "*.css": { as: "*.css", loaders: ["@tailwindcss/turbopack"] } } },
};
export default withShopConfig(nextConfig, [
  shopConfig.botid.isEnabled && withBotId,
  shopConfig.agent.isEnabled && withEve,
]);
```

| Setting | Value | Why |
|---|---|---|
| `cacheComponents` | `true` | Static shell + cached data + streamed holes. [V] |
| `partialPrefetching` | `true` | Visible links prefetch one reusable App Shell per route instead of per-URL data. [V] `.agents/skills/build-shop/references/rendering-architecture.md` |
| `reactCompiler` | `true` | No manual `useMemo`/`useCallback` discipline (a few `useCallback`s remain). [V] |
| `images.deviceSizes` | `[1320, 1920]` | **Only two image widths exist for the whole site.** Every `<Image>` uses `sizes="100vw"`, so every surface reuses the same two optimised assets. Fewer transformations, higher CDN hit rate. [V] `AGENTS.md` Next.js layer |
| `images.imageSizes` | `[]` | Removes the small-width ladder entirely. [V] |
| `images.minimumCacheTTL` | one year | Shopify CDN URLs are content-versioned. [I] |
| `images.unoptimized` | on inside v0 | v0 preview only. [V] |
| `poweredByHeader` | `false` | A custom `powered-by` header is set in `lib/auth/request.ts`. [V] |
| `turbopack.rules` | Tailwind via `@tailwindcss/turbopack` loader | Not PostCSS. [V] |

**Not set:** `typedRoutes`, any `experimental` key, custom `cacheLife` profiles, `cacheHandlers`, `redirects`, `rewrites`, `headers`, a CSP, an image `loader`. [V]

**`withShopConfig`** (`lib/config/server.ts`) is a small wrapper that (a) throws at dev/build/start if required env vars are missing, skipping the check when `process.argv` includes `typegen`, and (b) applies optional config plugins only when their feature flag is on. [V]

**Route segment config that matters as much as `next.config.ts`:** [V] `app/layout.tsx`

```ts
export const ensureStatic = "prefetch";
```

New in Next.js 16.4.0. On the root layout it *requires* the App Shell and every per-link prefetch to be static; request data (`cookies()`, `headers()`, `searchParams`) is allowed only behind Suspense and resolves at navigation time. A child segment may be stricter but not weaker, or the build fails. [V-docs] Next.js `ensureStatic` reference. `AGENTS.md` forbids `export const instant = false` and `loading.tsx`. [V]

This is a framework-enforced version of PLAN.md rule 3.1.7 ("one test per page type proves the shell is static").

---

## 3. Caching model

### 3.1 Directives in use

[V] grep over `app/`, `components/`, `lib/`, `agent/`, `proxy.ts`

| API | Used? | Where |
|---|---|---|
| `'use cache: remote'` | Yes, 15 functions | `lib/{product,collections,pages,policies,blog,seo}/server.ts` |
| `'use cache'` (plain) | **No** | — |
| `'use cache: private'` | **No** | — |
| `cacheLife` | Always `cacheLife("max")` | same files |
| custom `cacheLife` profiles | **No** | — |
| `cacheTag` | Yes | same files |
| `revalidateTag(tag, { expire: 0 })` | Yes | `app/api/webhooks/shopify/route.ts`, `app/api/revalidate/route.ts` |
| `revalidateTag(tag, 'max')` | **No** | — |
| `updateTag` | **No** | — |
| `refresh()` from `next/cache` | Yes, after account mutations | `lib/customer/action.ts` |
| `revalidatePath` | **No** | — |
| React `cache()` | Yes, request memoisation only | `lib/cart/server.ts`, `lib/auth/server.ts`, `lib/shopify/operations/customer/server.ts` |
| `io()` from `next/cache` | Yes, once | `lib/auth/server.ts` (`await io()` before `headers()`); I could not find documentation for it [I] |

The canonical shape: [V] `lib/product/server.ts`

```ts
export async function getProduct(params: { handle: string; locale?: CommerceLocale }) {
  "use cache: remote";
  cacheLife("max");
  cacheTag("products", `product-${params.handle}`);

  const product = await fetchProduct(params);
  if (product) tagProducts([product]);   // adds product-<numericId>
  return product;
}
```

Why `remote` everywhere: "so every instance shares one cache in front of Shopify instead of revalidating separately. Remote reads still render into a static shell when the route prerenders." [V] `rendering-architecture.md`. This matches PLAN.md 3.8.

### 3.2 Two-layer rule: "Shopify fetches, Next.js caches"

[V] `AGENTS.md` boundary rule 3

- `lib/shopify/operations/**/server.ts` exports **uncached `fetch*`** functions and never imports `next/cache`.
- `lib/<domain>/server.ts` exports **cached `get*`** wrappers that own the directive, `cacheLife` and `cacheTag`.
- Pages call `get*`. Server Actions for "load more", the quick-shop dialog and the agent call `fetch*`.

The naming convention makes cache behaviour visible at every call site.

### 3.3 Tag naming

[V] `lib/*/server.ts`, `app/api/webhooks/shopify/route.ts`

| Tag | Meaning |
|---|---|
| `products`, `collections`, `pages`, `policies`, `blogs`, `articles` | Broad "break-glass" tag on every entry of that type; never fired by webhooks for catalog |
| `product-<handle>` and `product-<numericId>` | One product. Both, because "delete payloads carry only the ID and renames only the new handle" |
| `collection-<handle>` and `collection-<numericId>` | One collection |
| `products-index`, `collections-index` | Membership changed (create/delete); also on listings and sitemap |
| `recommendations-<handle>` | Recommendations for a product |
| `page-<handle>`, `blog-<handle>`, `article-<blog>-<article>` | Content |

Dependent tagging is done at fill time with a helper that is "only valid inside a cache directive scope": [V] `lib/product/server.ts`

```ts
export function tagProducts(products: Array<{ id: string }>): void {
  for (const product of products) {
    const numericId = getNumericShopifyId(product.id);
    if (numericId) cacheTag(`product-${numericId}`);
  }
}
```

Every listing, grid, recommendation list and collection thumbnail calls `tagProducts(result.products)`, so one product webhook refreshes every entry that rendered that product. [V] `lib/collections/server.ts`. A listing of 40 products carries about 43 tags, under Vercel's 128-per-entry limit. [I]

### 3.4 What is deliberately not cached

[V] `lib/collections/server.ts`, `lib/search/server.ts`, `app/products/[handle]/page.tsx`, `lib/cart/server.ts`

- Filtered or sorted collection results: "a cache entry per combination would rarely be reused."
- "Load more" pages: "cached cursor pages drift apart and duplicate products."
- Search results and their facets.
- The URL-selected variant: "the selected variant's price and stock are read live per request, and caching per option combination multiplies entries by variant count."
- Cart, customer, orders, addresses: request-memoised with React `cache()` only.

### 3.5 How locale, currency and customer context enter cache keys

- **Locale:** an explicit function argument. Every `get*` takes `locale?: { country, language }`, defaulting to `shopConfig.localization`. Because arguments are part of the `'use cache'` key, market separation is automatic. [V] `lib/product/server.ts`
- Rule in the Markets skill: "Cached functions must receive `locale` explicitly. Never read the locale cookie, `headers()`, or `cookies()` inside a `"use cache"` function … do not add a parallel market cache key." [V] `.agents/skills/enable-shopify-markets/SKILL.md`
- With i18n enabled, the locale is a **root param** read with `import { locale } from "next/root-params"`, not a header or cookie; `setRequestLocale` from next-intl is banned because it "forces dynamic rendering". [V] `.agents/skills/enable-i18n/SKILL.md`
- **Currency:** never an input. It is read from each Shopify money object; "never map locale to currency". [V] `AGENTS.md` rule 1
- **Customer:** never enters any cached function. There is no customer-group pricing concept at all. [V]

**Weak point:** `locale` is *optional with a default*. A forgotten argument silently caches the default market. PLAN.md rule 3.1.3 (mandatory `StoreContext`, throw without it) is stricter and better. [I]

### 3.6 Webhook and manual revalidation routes

**Shopify webhook** [V] `app/api/webhooks/shopify/route.ts`

```ts
function verifyWebhook(body: string, hmacHeader: string | null, secret: string): boolean {
  if (!hmacHeader) return false;
  const expected = crypto.createHmac("sha256", secret).update(body, "utf8").digest();
  const received = Buffer.from(hmacHeader, "base64");
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
```

- Reads the raw body with `request.text()` before parsing, verifies HMAC-SHA256, then switches on the topic header.
- Returns **404 when the secret is not configured** (endpoint does not exist), 401 on a bad signature, 400 on a missing topic.
- `products/update` fires `product-<handle>`, `recommendations-<handle>`, `product-<id>`. Create/delete add `products-index`. Collections are analogous. The broad `products` tag is never fired.
- A payload that cannot be parsed invalidates **nothing** rather than everything.
- Every call is `revalidateTag(tag, { expire: 0 })`: immediate expiry, not stale-while-revalidate.

**Manual endpoint** [V] `app/api/revalidate/route.ts`

```ts
function isAuthorized(header: string | null, secret: string): boolean {
  // Hashing both values gives timingSafeEqual the equal-length inputs it requires.
  const digest = (value: string) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}
```

`POST /api/revalidate?tag=pages&tag=policies` with a Bearer secret; zod-validated to 1–20 tags of at most 256 characters; de-duplicated.

**Missing from both:** replay protection (no timestamp or nonce), batching, storm control, a rate cap, a "flush everything" mapping. [V]

**Gaps they accept and document:** [V-docs] `/docs/anatomy/webhooks`

- Inventory changes send no handled webhook. "A product with all variants sold out can keep showing sold out after a restock" until the product entry refreshes.
- Pages, blogs, policies, menus and filter configuration have no webhook; the answer is the manual endpoint or a scheduler.
- With `cacheLife("max")` and no time-based fallback, a lost webhook is stale until the next deploy or eviction.

---

## 4. Data layer

### 4.1 Client

[V] `lib/shopify/storefront/server.ts`

- One exported object, `storefront.request(doc, { locale, variables, signal })`, returning `{ data, errors }`.
- Built on Hydrogen's `createStorefrontClient`; a new client is created per call because "Hydrogen overrides locale variables from client config, requiring a client per locale pair."
- A custom `fetch` appends `?operation=<name>` to the URL (operation name parsed from the query text by regex), sets `Accept-Encoding`, and logs duration when `DEBUG_SHOPIFY` is on.
- **Timeout 10 s. No retries. No circuit breaker. No concurrency cap.**
- `$country` and `$language` are injected from the `locale` option; callers never put them in `variables`.
- All requests are POST with a public Storefront token (`NEXT_PUBLIC_*`); there is no secret between Next.js and the backend.

### 4.2 Typed documents

[V] `lib/shopify/operations/products/server.ts`, `lib/shopify/types.ts`, `pnpm-lock.yaml`

```ts
const GET_PRODUCT_BY_HANDLE_QUERY = gql(`#graphql
  query getProductByHandle($handle: String!, $country: CountryCode, $language: LanguageCode)
    @inContext(country: $country, language: $language) {
    product(handle: $handle) { ...ProductFields }
  }`, [PRODUCT_FRAGMENT]);
```

- `gql()` from `@shopify/hydrogen` is **gql.tada** (1.9.2, transitive): types are inferred from the document string by TypeScript, **no codegen step and no generated files**. The schema types ship inside the SDK.
- Fragments are composed through the second argument; raw types are derived with `ResultOf<typeof FRAGMENT>`.
- A local `ResultOf` replaces Hydrogen's because "Hydrogen's StorefrontApi.ResultOf collapses on fragment documents".
- **TypeScript 7 caveat:** "Do not run `hydrogen gql check`; it needs the TypeScript compiler API, which TypeScript 7 does not ship." So documents are type-inferred but **never validated against the schema in CI**; validation is delegated to an external agent tool. [V] `AGENTS.md` GraphQL section
- Money and image selections are inlined rather than shared fragments "so diamond-shaped fragment composition never emits one leaf fragment twice". [V] `lib/shopify/fragments/product/index.ts`

### 4.3 Transforms and domain types

[V] `lib/shopify/transforms/**`, `lib/product/types.ts`, `AGENTS.md`

Every operation maps the raw response into a domain model (`ProductDetails`, `ProductCard`, `Collection`, `Facets`) before returning. "Presentation uses domain models, never raw Shopify responses." `components/ui/` may take primitive props only. The cart is the stated exception: its types derive from the SDK's handlers.

### 4.4 Error handling

[V] `lib/shopify/errors/server.ts`

```ts
// Shopify reports throttling and internal failures as GraphQL errors on HTTP 200 responses.
const TRANSIENT_ERROR_CODES = new Set(["INTERNAL_SERVER_ERROR", "THROTTLED"]);
```

`assertStorefrontOk(response, operation)` after every read:

- errors **and** (no data **or** a transient code) → throw, so a throttled partial response is never cached;
- errors with usable data → log a warning and continue;
- no data → throw.

Missing resources are not errors: operations return `undefined` and the page calls `notFound()`. `withFallback(promise, fallback)` is used only for non-critical holes (cart badge, checkout URL). [V] `components/nav/cart.tsx`

**Caching of "not found":** `getProduct` returns `undefined` from inside `'use cache: remote'` with `cacheLife("max")`, so a miss is cached indefinitely under tag `product-<handle>` and is cleared when a `products/create` webhook for that handle arrives. [V] `lib/product/server.ts`; consequence [I]

### 4.5 Server-only boundaries

- **`import "server-only"` is not used anywhere.** [V] grep
- The boundary is a **file-naming convention**: `server.ts` (server), `request.ts` (takes `Request`/`Headers`, imported by `proxy.ts`, must not import `next/cache`, `next/headers`, `next/navigation` or `react`), `client.ts` (`"use client"`), `action.ts` (`"use server"`), `index.ts` (universal, never a barrel), `types.ts`. [V] `AGENTS.md` Code Style → Files
- The `request.ts` rule exists because importing App Router modules "load[s] the App Router runtime into the proxy".

### 4.6 Public versus customer requests

- Public: `storefront.request` with the public token.
- Customer: a separate client, `customerAccountFetch({ accessToken, document, variables })`, against a different API. The token is obtained immediately before the call with `requireCustomerAccessToken()`. [V] `lib/shopify/customer-account/server.ts`
- Customer reads are wrapped in React `cache()` at most, never in `'use cache'`. [V] `lib/shopify/operations/customer/server.ts`

### 4.7 HTML from the backend

Rich text is passed through `sanitize-html` **inside the `fetch*` operation**, so only sanitised HTML is ever cached. Lint sets `react/no-danger` to `error`; each `dangerouslySetInnerHTML` needs a disable comment naming the sanitiser. [V] `lib/shopify/html/server.ts`, `.oxlintrc.json`, `components/product-detail/product-info.tsx`

---

## 5. Page anatomy

Common pattern for every route with runtime params: [V] `AGENTS.md` Next.js layer

> a synchronous page that wraps the async content in `Suspense` with a route skeleton. Do not use `loading.tsx`, which serializes the skeleton twice in every document's RSC payload … Export the skeleton beside the component it mirrors and mark its root `aria-busy="true"`.

`params` and `searchParams` are **passed down as promises** and awaited in the smallest component that needs them.

### 5.1 Root layout

[V] `app/layout.tsx`

- Static: fonts, skip link, site JSON-LD, nav chrome, footer, cart drawer shell.
- The cart is seeded by calling `seedCartData()` **without awaiting it** and handing the promise to the client `CartProvider`: "Un-awaited: the promise streams to the client provider; never block the shell on it."
- Holes: cart icon and account icon in the nav (each in its own Suspense with a same-size fallback), analytics.
- `generateMetadata` sets `metadataBase` and a title template.

### 5.2 Home

[V] `app/page.tsx`, `components/product/products-grid.tsx`

- Hero text is literal JSX. One product grid in Suspense with a skeleton, fed by cached `getSearchIndexProducts({ limit: 8 })`; because the read is cached, it prerenders into the shell.
- First four cards load eagerly, the rest lazily.

### 5.3 Collection (listing)

[V] `app/collections/[handle]/{layout,page}.tsx`, `app/collections/[handle]/refine/page.tsx`

- `layout.tsx` owns `generateStaticParams` (one handle), the header, breadcrumbs, JSON-LD, toolbar and filter sheet. It awaits `params`, calls cached `getCollection`, and `notFound()`s if missing.
- `page.tsx` (default view) renders the cached first page. It never uses `searchParams` except in a null-rendering "probe" (see section 7).
- `refine/page.tsx` (filtered or sorted) awaits `searchParams` and fetches uncached.

### 5.4 Product

[V] `app/products/[handle]/page.tsx`

```tsx
export default function ProductPage({ params, searchParams }: PageProps<"/products/[handle]">) {
  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      <ProductPageContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
```

Inside `ProductPageContent`: await `params` → cached `getProduct` → `notFound()` if missing → build **two separate promises** from `searchParams`:

- `selectedOptionsPromise`: cheap, pure parsing; drives the colour gallery.
- `variantPromise`: returns the cached default variant when the URL has no options, otherwise one uncached `fetchProductVariant` call; drives price, stock and the buy button.

"Split one request input into multiple promises when their costs differ, so cheap UI never waits on a network round-trip it does not need." [V] `rendering-architecture.md`

Static with the product: title, description, shared media, JSON-LD, breadcrumbs, Open Graph, uniform price. Holes: per-variant price, option state, buy buttons, colour image, recommendations.

### 5.5 Search

[V] `app/search/page.tsx`

- Shell: the `<h1>Search</h1>`. Holes: the query label, result count, toolbar/facets, grid; each its own boundary.
- "Don't await searchParams here — it would force the route fully dynamic."
- Products and facets are two queries started together with `Promise.all`.
- `robots: { index: false, follow: false }`.

### 5.6 Cart

[V] `app/cart/page.tsx`, `components/cart/cart-page.tsx`

Entirely a client component under Suspense, reading the shared cart store with `useSuspenseCart`. The skeleton reuses the real page's layout component so geometry matches. `noindex`.

### 5.7 `generateStaticParams`

[V] `app/products/[handle]/page.tsx`, `lib/static-params/index.ts`

```ts
export async function generateStaticParams() {
  try {
    const { products } = await getSearchIndexProducts({ limit: 1 });
    const first = products[0];
    return [{ handle: first ? first.handle : PLACEHOLDER_HANDLE }];
  } catch {
    return [{ handle: PLACEHOLDER_HANDLE }];
  }
}
```

- **Exactly one param per dynamic route**, "so build work does not grow with the catalog; other collections render on first request".
- `PLACEHOLDER_HANDLE = "__placeholder__"` because "Cache Components needs one static param per dynamic route even when Shopify has no content; routes 404 on it." The `try/catch` lets a build succeed when the backend is down.
- Route handlers return `[]` from `generateStaticParams` to opt into stored output: "every handle renders on demand and is kept until its tag is invalidated." [V] `app/md/products/[handle]/route.ts`

### 5.8 `generateMetadata`

Awaits `params`, calls the same cached `get*` as the page (deduplicated by the cache, not by React `cache()`), calls `notFound()` if missing. Canonical is built by `buildAlternates`, which strips `cursor`. Product-specific Open Graph `property=` tags that the Metadata API cannot emit are rendered as raw `<meta>` elements and hoisted by React. [V] `lib/seo/index.ts`, `components/product-detail/open-graph.tsx`

### 5.9 Errors, not-found, status codes

- `app/error.tsx` and `global-error.tsx` use a `retry` prop (not `reset`). [V]
- `app/not-found.tsx` is a static page. Optionally (off by default) it looks up a backend redirect **inside Suspense** and calls `redirect()`/`permanentRedirect()`. [V]
- **No redirect lookup happens in the proxy.** [V] `proxy.ts`

**Measured status codes** on `template.vercel.shop`, 2026-11-19: [V-live]

| Request | User agent | Result |
|---|---|---|
| Unknown product, first request | browser-like | **200**, `x-vercel-cache: PRERENDER`, body has skeleton + not-found UI + `<meta name="robots" content="noindex">` |
| Same URL, 3 s later and after | browser-like | **404**, `x-vercel-cache: HIT` |
| Unknown product, first request | Googlebot | **404** |
| Unknown collection | same pattern as product | 200 then 404 |
| Path with no matching route | any | 404 |
| Direct `/collections/all/refine` | any | 404 (from the proxy) |
| Unknown product `.md` | any | 404 (route handler) |
| Trailing slash | any | 308 to the clean path |

So the claim in PLAN.md ("a 404 raised inside a page returns HTTP 200") is **true for the first browser request to a URL that has never been generated**, and false afterwards and for crawlers. Vercel's reference accepts that. A redirect raised inside Suspense cannot be a real 3xx on that first request either. [I]

---

## 6. Routing

### 6.1 `proxy.ts`

[V] `proxy.ts` (95 lines)

Order of work:

1. Hydrogen's `handleShopifyRoutes` answers SDK-owned paths directly from the proxy: `/api/cart`, predictive search, and (when auth is on) login, authorize, logout, refresh.
2. A direct request to an internal `…/refine` path gets `404`.
3. Otherwise compute an optional **rewrite**: Markdown negotiation (`Accept: text/markdown` or a `.md` suffix → `/md/...`), or a collection URL with filter/sort params → `/collections/<handle>/refine`.
4. Forward request headers, including `x-storefront-url` (the public URL, so Server Components can know it) and a one-shot refresh marker.

```ts
if (isRefinedCollectionPath(pathname)) return new Response("Not Found", { status: 404 });
const rewritePath =
  getMarkdownRewritePath(request) ?? getRefinedCollectionPath(pathname, request.nextUrl.search);
```

- The matcher is one negative look-ahead that skips static and metadata files by exact name. [V]
- **No backend lookup per page request.** URLs are fixed patterns (`/products/<handle>`), so nothing needs resolving. [V]
- The proxy does no caching, rate limiting or bot filtering. [V]

### 6.2 i18n and locale routing

- Default: one deployment, one market, unprefixed URLs, **inline English copy, no i18n library**. [V] `lib/config/index.ts`, `AGENTS.md` rule 6
- Multi-locale is an opt-in skill: move everything under `app/[locale]/` (which must be the **root** layout, with no `app/layout.tsx` above it), export `generateStaticParams` for locales, read the locale with `next/root-params`, compose next-intl middleware at the end of the proxy. [V] `.agents/skills/enable-i18n/SKILL.md`
- Three strategies offered: sub-path, per-domain, and cookie-based "invisible" routing (internal rewrite to `/[locale]/…`). [V] `.agents/skills/enable-shopify-markets/SKILL.md`

### 6.3 Sitemap, robots, structured data

- **Sitemap:** two hand-written route handlers, not `app/sitemap.ts`. `/sitemap.xml` is an index; `/sitemap/<type>-<n>.xml` are shards read from a backend sitemap API, cached with `'use cache: remote'` and tagged like the catalog. Only `<loc>` and `<lastmod>`. [V] `app/sitemap.xml/route.ts`, `app/sitemap/[shard]/route.ts`, `lib/seo/server.ts`
- **Robots:** `app/robots.ts` disallows `/cart`, `/account`, `/search`, and collection URLs containing `sort=` or `filter.`. [V]
- **Filtered listing pages are blocked by robots.txt, not by a `noindex` meta tag.** `/search` uses `noindex` meta. [V]
- **JSON-LD:** plain `<script type="application/ld+json">` Server Components: `Organization` + `WebSite` with `SearchAction` (root layout), `BreadcrumbList`, `CollectionPage`, `Product`. [V] `components/schema/*`, `components/product-detail/schema.tsx`
- Product schema emits a single `Offer` when min and max price match, otherwise `AggregateOffer`, because "Google merchant listings require an Offer; an AggregateOffer only qualifies for product snippets." Price comes from the cached product. [V]
- **Answer-engine surface:** `/llms.txt` generated from live collections and policies; Markdown mirrors of home, product, collection and search with `X-Robots-Tag: noindex`, `Link: rel="canonical"` and `Vary: Accept`. [V] `app/llms.txt/route.ts`, `app/md/**`, `lib/markdown/representation/index.ts`

---

## 7. Listing filters, sorting and pagination

### 7.1 URL state

- Vocabulary is Shopify's theme-compatible `filter.*` and `sort_by=price-descending`. One function, `resolveBrowseParams`, is "the only place that turns a search string into" a filter list and sort; the routes, the load-more action and the proxy all call it. [V] `lib/collections/index.ts`, `.agents/skills/build-shop/references/plp-search.md`
- A client store (Hydrogen `CollectionProvider`) holds filter/sort state; a change calls `router.push(path + search, { scroll: false })`. [V] `components/collections/collection-browse-provider.tsx`
- Every filter option and active-filter badge is a **real `<a href>`** that `preventDefault`s into the store action, "so no-JS navigation still works". [V] `components/collections/filters-client.tsx`

### 7.2 The static-default / dynamic-refine split (the most original pattern in the repo)

[V] `lib/collections/index.ts`, `proxy.ts`, `components/collections/collection-page.tsx`

```ts
// The default view never reads search params so its products stay in the static shell and prefetches;
// filtered and sorted views render from the request-time `refine` route.
export function getRefinedCollectionPath(pathname: string, search: string): string | null {
  const handle = COLLECTION_PATH.exec(pathname)?.[1];
  return handle && resolveBrowseParams(search).dataSearch ? `/collections/${handle}/refine` : null;
}
```

- `/collections/shoes` → `app/collections/[handle]/page.tsx`: cached first page of products **and facets** in the static shell.
- `/collections/shoes?filter.x=…` → the proxy rewrites to `app/collections/[handle]/refine/page.tsx`: uncached fetch at request time. The public URL does not change.
- Only parameters the parser *recognises* trigger the rewrite, so `?utm_source=…` still serves the static page. [V]
- Direct requests to `/refine` return 404 from the proxy, so each view has one public URL. [V]
- Both routes share one `layout.tsx`, which owns the header, toolbar, filter sheet and client store, "so a filter never remounts them". Each page publishes its facets up to the layout through a small `useSyncExternalStore` store. [V]

**The `SearchParamsProbe` workaround.** [V] `components/collections/collection-page.tsx`

```tsx
// The static default view otherwise renders from the client cache for any search string; reading
// search params makes the router ask the server, which proxy.ts rewrites to the refine route.
async function SearchParamsRead({ searchParams }: { searchParams: Promise<unknown> }) {
  await searchParams;
  return null;
}
```

Without a component that awaits `searchParams`, the client router reuses the cached static page for every query string and the proxy rewrite never runs. The related rule: never call `useSearchParams()` or `usePathname()` in the default view or the layout; pass the public path as a prop. [V] `plp-search.md`

**Transition behaviour:** the first filter from the default view shows the grid skeleton; later changes keep the current grid dimmed (`data-pending` + opacity) rather than blanking it; clearing back to the default renders from the router cache. [V] `components/collections/infinite-product-grid.tsx`

### 7.3 Caching of variants

None. See 3.4. Facets for the default view are cached with the products in one entry; for filtered views they are fetched live. [V] `lib/collections/server.ts`

### 7.4 Pagination

- **Infinite scroll**, cursor-based, 40 products per page. An `IntersectionObserver` sentinel with a 400 px margin calls a Server Action. [V] `components/collections/infinite-product-grid.tsx`
- The Server Action receives `{ cursor, search, source }`, validates it with a `z.strictObject` schema and returns an empty page on invalid input. [V] `lib/collections/action.ts`
- Appended products are de-duplicated by ID because "live cursor pages can re-emit a boundary product if the ranking shifts mid-scroll". [V]
- The first page is server-rendered as children of the client grid; later pages are rendered on the client from returned JSON. [V]
- **There are no paginated URLs.** Page 2 onward has no link, no canonical and nothing for a crawler to follow. The canonical helper strips `cursor`. [V] `lib/seo/index.ts`

---

## 8. Product page

### 8.1 Variant selection

- **URL state**: `/products/shirt?color=blue&size=m` with lowercased option names as query keys. `router.replace(url, { scroll: false })` on change. [V] `components/product-detail/product-form.tsx`, `lib/product/index.ts`
- Option values are real `<Link href>`s with `aria-current`, `preventDefault`ed into the store; values belonging to a sibling product navigate normally. [V] `components/product-detail/option-picker.tsx`
- Three visual states per value: exists and available; exists but sold out (dashed border, line-through, still selectable, `aria-label` says "sold out"); does not exist (disabled button). [V]
- Visible buttons and swatches, not dropdowns. [V]
- The client store "is seeded from the URL-resolved variant so server HTML and client state agree on first paint" (no client-side re-parse of the URL). [V] `components/product-detail/product-detail-section.tsx`
- Layout stability trick: each pill renders an invisible bold twin so selecting it does not change its width. [V] `option-picker.tsx`

### 8.2 Price and availability

[V] `app/products/[handle]/page.tsx`, `components/product-detail/product-detail-section.tsx`

| Case | Source |
|---|---|
| All variants same price (`hasUniformPricing`) | Cached product, in the static shell |
| Single-variant product | Cached default variant; no hole for buy buttons |
| URL has no options | Cached default variant |
| URL selects a variant | One **uncached** variant query per request |
| Product entirely sold out, shared gallery | Cached variants answer the selection; "a restock shows once that cache refreshes" |

Because `ensureStatic = "prefetch"` defers `searchParams` to navigation, "link prefetches never render per-variant data". [V] `pdp.md`

There is no separate stock request, no stock TTL, no delivery promise and no customer-specific price.

### 8.3 Gallery

[V] `components/product-detail/product-media.tsx`, `lightbox.tsx`

- **Hand-written**, no carousel library. Mobile: CSS scroll-snap strip with dot indicators. Desktop: 2×2 grid. Lightbox: a Base UI dialog.
- LCP image gets `{ fetchPriority: "high", loading: "eager", preload: true }`; all others `loading="lazy"`. "`preload` alone does not set high fetch priority."
- Desktop preloads the four grid tiles with a media-query-scoped `preload()` built from `getImageProps`, because "the preload must share the `<img>`'s srcset and sizes, or the browser downloads the tile twice."
- The LCP placeholder is a plain empty box: "a pulsing skeleton in the LCP slot flashes harder than an empty image canvas."
- Only the colour option partitions images; the selected colour's image streams in a hole.

### 8.4 Add to cart

[V] `components/product-detail/buy-buttons.tsx`

- A real `<form>` bound with Hydrogen's `useProductForm`, posting to `/api/cart`. Hidden inputs for variant ID and quantity.
- The drawer opens in `beforeSubmit` (optimistically, before the response).
- While the variant is unresolved the button shows "Add to Cart", is disabled, but keeps full opacity so the fallback and resolved states look identical.
- The fallback renders the real option pickers and a same-size button, not grey bars. [V] `ProductInfoFallback`
- **Quick shop** on product cards: a dialog that loads purchase data through a Server Action "on intent so catalog grids do not carry every product's variants". [V] `lib/product/action.ts`

---

## 9. Cart

- **Cart ID:** a cookie written by the SDK's `/api/cart` handler response. Read on the server from the raw `cookie` header. [V] `lib/cart/server.ts`
- **Mutations:** HTTP POST to `/api/cart`, answered **in `proxy.ts`** by Hydrogen's handlers. "No Server Actions or cache-tag invalidation for carts." Next.js "must not mutate the cart through Server Actions". [V] `AGENTS.md`
- The one cart Server Action only *reads* the confirmed checkout URL. [V] `lib/cart/action.ts`
- **Optimistic UI:** owned by the SDK's client store, not `useOptimistic`. It exposes `pending.lines`, `pending.cost`, `pending.discountCodes`, `revalidating`, grouped errors and warnings. Optimistic lines have IDs prefixed `optimistic:`. [V] `components/cart/line-item.tsx`, `lib/cart/client.ts`
- **Drawer:** a Base UI sheet; open state in a tiny React context separate from cart data. [V] `components/cart/context.tsx`, `overlay.tsx`
- **Totals** show "Updating…" while any mutation is pending; **checkout is disabled** while the cart is updating. [V] `components/cart/summary.tsx`, `lib/cart/client.ts`

**How the badge avoids making the shell dynamic** [V] `app/layout.tsx`, `lib/cart/server.ts`, `components/nav/index.tsx`

```ts
// Carts are never put in the Next.js data cache — layout and page share only this per-request promise.
export const seedCartData = cache(async (): Promise<CartSeedData> => {
  return getCartData(await getCartIdFromCookie());
});
```

1. The root layout calls `seedCartData()` and passes the **unresolved promise** to the client provider.
2. The nav renders `<Suspense fallback={<CartIconFallback />}><CartIcon /></Suspense>`; the fallback is the same icon without a count, same size.
3. `CartIcon` awaits the same memoised promise (wrapped in `withFallback`, so a backend failure shows an empty badge instead of breaking the header) and passes the count to a client component, which then follows the live store.

The skill file lists eleven acceptance checks for any cart change (for example "Empty cart, add one: `0 → 1`, never `0 → 1 → 2 → 1`", "Add during delayed bootstrap; the late seed must not overwrite the mutation"). [V] `.agents/skills/build-shop/references/cart-provider.md`

---

## 10. Customer auth and account

Opt-in (`shopConfig.auth.isEnabled`, default `false`). [V] `lib/config/index.ts`

- **Protocol:** OAuth against Shopify's hosted login. Login, callback, logout and refresh are answered in the proxy. [V] `proxy.ts`
- **Session:** hand-written AES-256-GCM encrypted cookie, HttpOnly, SameSite=Lax, 7 days, split into up to four 3,800-byte chunks. No session library. Note the comment "Without authTagLength, Node accepts a forged tag as short as 4 bytes." [V] `lib/auth/request.ts`
- **Rule: "Server Components read auth; they never refresh it."** Three helpers with distinct jobs: `isCustomerLoggedIn()` for UI state, `requireCustomerSession()` for route gates, `requireCustomerAccessToken()` immediately before an API call. An expired token redirects through `/account/refresh` (where cookies can be written) and back, guarded against loops by a one-shot marker. [V] `lib/auth/server.ts`, `AGENTS.md` rule 4
- **Sign-in link is a plain `<a>`**, not `<Link>`: "Sign-in must be a full document navigation that is never prefetched". **Sign-out is a same-origin form POST.** Both are hard navigations. [V] `components/nav/account.tsx`, `components/account/sign-out-button.tsx`
- **Account layout:** static chrome; the gate is an async component inside Suspense that calls `requireCustomerSession()`. [V] `app/account/(authenticated)/layout.tsx`
- **Account mutations:** Server Actions, each validating with `z.strictObject`, mapping backend user errors to `{ success, error, fieldErrors }`, then `refresh()`. `unstable_rethrow(error)` is called first in every `catch` so redirects thrown inside the action are not swallowed. [V] `lib/customer/action.ts`
- Pages: profile, addresses, orders (cursor pagination through `searchParams`), order detail. No registration or password reset (hosted by Shopify). [V] `app/account/**`

---

## 11. Checkout hand-off

[V] `lib/cart/client.ts`, `lib/cart/action.ts`

The button calls a Server Action that re-reads the cart and returns its `checkoutUrl`, then sets `window.location.href`. Guards: disabled while any cart mutation is pending; aborts if the cart changed during the round trip; resets on `pageshow` so the back button does not leave a stuck spinner. "Buy with Shop Pay" is a plain link to a Shopify URL. There is no checkout code in the repository.

---

## 12. UI and design system

- **Components:** shadcn/ui, style `base-nova`, on **Base UI** primitives (`@base-ui/react`), not Radix. 22 files in `components/ui/`. [V] `components.json`, `components/ui/sheet.tsx`
- **Tailwind 4**, CSS-first. Tokens are CSS variables in `:root`, mapped in `@theme inline`. Colours are **hex**, light theme only; there is no dark token set. [V] `app/globals.css`
- **Fonts:** Geist and Geist Mono via `next/font/google`, Latin subset. Prices are set in mono with `tabular-nums`. [V] `app/layout.tsx`, `components/product/price.tsx`
- **View transitions:** none. **Animation library:** none. Only CSS transitions and `tw-animate-css` for dialog enter/exit. [V] grep
- **Command palette:** `⌘K` opens a Base UI dialog with predictive search and recently viewed products (from `localStorage`); no `cmdk`. [V] `components/nav/search-modal.tsx`
- **Layout primitives:** `Container` (horizontal padding and max width only), `Page` (top padding), `Sections` (vertical gap). Rule: parents space children with `grid gap-*`; children carry no outer margins. [V] `AGENTS.md` Spacing
- **Styling conventions:** `data-slot` hooks, `data-[attr=value]` selectors in preference to conditional classes, `cva` for variants. [V] `AGENTS.md` Tailwind

**Images** [V] `next.config.ts`, `AGENTS.md`, `rendering-architecture.md`

- Default `next/image` loader with one `remotePatterns` host. No custom loader.
- Every image, thumbnails included, uses `sizes="100vw"` with `deviceSizes: [1320, 1920]`. A 48 px thumbnail therefore downloads a 1320 px-wide asset. The stated trade is fewer optimisations and more cache hits against larger transfers.
- `priority` is not used; the audit script flags it as "deprecated in Next.js 16".

**The `Link` wrapper** [V] `components/ui/link.tsx` (237 lines)

`next/link` is banned in favour of a wrapper with `prefetch="intent"`:

- Default: `prefetch="auto"` (App Shell only, shared by every product link).
- Upgrades to `prefetch={true}` (URL-specific static content) after 100 ms of hover or keyboard focus.
- On touch devices, after scrolling settles for 300 ms, upgrades the four links nearest the viewport centre.
- Skips on `saveData`, 2G, hidden tab, offline, same-path links, modifier keys.
- Cancels a pending upgrade on pointer-down: "Navigation renders the cached shell instead of waiting on an in-flight per-link prefetch, so an upgrade after a press only duplicates the request."

**Accessibility practices seen** [V]

- Skip link; `<main id="main-content">`. `app/layout.tsx`
- `aria-busy="true"` on every skeleton root; `role="status"`/`role="alert"` on cart messages; `aria-live` on quantity.
- Dialog titles and descriptions always present (`sr-only` when not visible).
- Product card: the link is stretched with `after:absolute after:inset-0` instead of wrapping the card, "so Quick Shop isn't a button inside an anchor".
- Mega menu opens on `:focus-visible`, not `:focus-within`, "so post-click mouse focus doesn't pin the menu open".
- Sold-out state is conveyed in text and `aria-label`, not colour alone.
- `prefers-reduced-motion` handled for the one custom animation.
- No automated accessibility checks. [V]

---

## 13. Testing, linting, CI

| Item | State |
|---|---|
| Unit tests | **None** [V] |
| End-to-end tests, `@next/playwright` instant tests | **None** [V] |
| CI (`.github/`) | **None in the repository** [V] |
| Git hooks | None [V] |
| Type check | `next typegen && tsc --noEmit`, `strict: true` [V] `package.json`, `tsconfig.json` |
| Lint | `oxlint` with `correctness` and `suspicious` at `warn`; plugins `typescript`, `react`, `nextjs`; `react/no-danger` at `error` [V] `.oxlintrc.json` |
| Format | `oxfmt`, with import sorting [V] `.oxfmtrc.json` |
| Static audit | `node .agents/skills/build-shop/scripts/audit-storefront.mjs`: a 118-line regex scan [V] |
| Schema validation of GraphQL | Not in the repo; delegated to an external agent toolkit [V] `AGENTS.md` |
| Shell-is-static check | `ensureStatic = "prefetch"` fails the build [V-docs] |

`AGENTS.md`, "Testing (temporary policy)": "Do not add tests, test files, runners, dependencies, or scripts unless the user explicitly asks; missing coverage is not permission … A coordinated testing effort comes later." Verification is lint, typecheck, build and a browser loop driven by the agent. [V]

The audit script flags: native `<img>`; a `page`/`layout` marked `"use client"`; `export const instant = false`; any `loading.tsx`; direct imports of `next/link`; `<Image fill>` without `sizes`; `<Image priority>`. It reports "review" items and fails only on `<img>`. [V]

---

## 14. Agent and AI collaboration files

### 14.1 What exists

| File | Size | Role |
|---|---|---|
| `AGENTS.md` | 164 lines, 20 KB | The single always-loaded rule file |
| `CLAUDE.md` | absent | — |
| `.claude/skills` | symlink → `../.agents/skills` | So Claude Code finds the same skills |
| `.agents/skills/build-shop/` | `SKILL.md` (142 lines) + 7 reference files + 1 script | How to build or change any route |
| `.agents/skills/shopify-graphql-reference/` | 42 + 101 lines | Where a new GraphQL operation goes |
| `.agents/skills/update-shop/` | 99 lines | Upgrade from one template release to the next |
| `.agents/skills/enable-i18n/`, `enable-shopify-markets/`, `enable-shopify-menus/`, `enable-analytics/` | 168–459 lines | Feature recipes |
| `.agents/skills/init-vercel-shop/` | 33 + 66 lines | Scaffolding |
| `.vercel-shop/template.json` | `{ "version": "2026.11.2" }` | Which template release this code is based on |
| `app/llms.txt/route.ts` | — | `llms.txt` for the *storefront's shoppers' agents*, not for coding agents |
| `vercel.shop/llms.txt` | docs site | Documentation index for coding agents [V-docs] |

`.gitignore` lists `WORK.md`, `PLAN.md` and `progress.txt`, so agent scratch files are expected and kept out of git. [V]

### 14.2 How `AGENTS.md` is structured

[V] `AGENTS.md`

1. **One-sentence identity.**
2. **"Three owners"**: Shopify owns commerce, Next.js owns the app, Eve owns the agent. For each: *Owns*, *Lives in* (paths), *Must not*. Opening rule: "Every feature belongs to exactly one owner. If a change cannot name its owner, or reaches into another owner's territory, redesign it."
3. **"Describe the product, not the change"**: code, comments, docs, commits and PRs "describe current behavior, not the work that produced it".
4. **Eight numbered boundary rules**, each a bold imperative sentence followed by the concrete files and function names that implement it.
5. A fenced block, `<!-- BEGIN:nextjs-agent-rules -->`, saying "This is NOT the Next.js you know … Read the relevant guide in `node_modules/next/dist/docs/` before writing any code."
6. Per-layer sections (Shopify, Next.js, Eve) with short bullets, each naming a file.
7. Testing policy; environment-file rules.
8. A fenced **Code Style** block: ordering and exports, files, naming, spacing, Tailwind, comments.

**Tone:** imperative and specific. Almost every rule states the *reason* in a clause ("…which serializes the skeleton twice in every document's RSC payload"). Prohibitions are paired with the allowed alternative. No history, no rationale essays.

**Comment policy** (worth quoting whole): "Default to none. A comment is one line stating a hidden constraint, an upstream workaround, a non-obvious invariant, or a cross-system quirk, and survives only if an agent would otherwise break behavior. Never restate names, narrate code, reference current work or PRs, add banners, leave a `TODO` without `TODO(handle): reason`, or write multi-line prose." The source follows it: nearly every comment in the code base is a one-line "why", and there is not a single `TODO`. [V] grep

### 14.3 How skills are structured

[V] `.agents/skills/build-shop/`

- YAML front matter with `name` and a `description` that lists trigger situations.
- `SKILL.md` is a **router**: "Read `references/rendering-architecture.md` for every route. Then read only the route references that apply", followed by a list of one reference per page type. This keeps each load small.
- Each reference file opens with a **"Reference implementation"** list of exact source paths and says to "inspect the source files … before relying on this prose".
- A **five-layer model** to write down before editing: route orchestration, data operation, server composition, client island, mutation boundary, with a table of what each layer owns and must not own.
- A decision **table for cache ownership** (data kind → treatment).
- "Storefront gotchas": five sentences naming the classic failure modes.
- **Acceptance checks** written as observable behaviour, not implementation.
- A **browser feedback loop** as a numbered procedure, and a closing "Verify the architecture" checklist ending with "Report the final layer boundaries, blocking dependencies, cache ownership, and remaining risks."
- Explicit limits on evidence: "Do not … claim measured improvement from code inspection"; "Say which checks were mocked, local, or against a preview."

`update-shop` is notable: three modes (audit, plan, apply), release notes whose items each carry `Apply when`, `Skip when` and `Validate`, and the rule that template differences no release note describes "are internal and are not upgrade work". [V]

### 14.4 Ideas worth copying into our docs

1. One `AGENTS.md` with `.claude/skills` symlinked to `.agents/skills`, so several agents share one source.
2. An **ownership table** (Owns / Lives in / Must not) as the first section. Ours would be Magento, Next.js, the content module.
3. Rules as numbered imperatives that name the file and function that enforce them, with the reason in the same sentence.
4. The **"read the installed framework docs first"** block, because Next.js 16.4 APIs (`ensureStatic`, `'use cache: remote'`, `next/root-params`) post-date most model training.
5. A **router skill** plus one short reference per page type, each starting from source paths.
6. The **`fetch*` / `get*` naming rule** so cache behaviour is visible in every call.
7. The **execution-context file names** (`server.ts`, `request.ts`, `client.ts`, `action.ts`, `types.ts`, `index.ts`).
8. **Acceptance checks as behaviour** for cart, variant selection and filters.
9. A small **static audit script** whose output is "review prompts, not measurements".
10. The **comment policy** and "describe the product, not the change".
11. "Every `process.env.X` read has a row in `.env.example`."

Not worth copying: the no-tests policy, and an instruction that makes the agent check a remote repository for updates at the start of every session.

---

## 15. Surprises, workarounds and things that contradict expectations

1. **Hydrogen inside Next.js.** Vercel's own reference no longer hand-writes the commerce layer. [V] `package.json`
2. **Cart handlers run in the proxy**, including cookie writes, and login/refresh too. The proxy is used as a small edge API, not only as a router. [V] `proxy.ts`
3. **First-request 200 for missing pages is accepted.** [V-live]
4. **No time-based revalidation anywhere**, with the stale-after-restock case documented rather than fixed. [V-docs]
5. **`'use cache: remote'` only**; plain `'use cache'` does not appear once. [V]
6. **`revalidateTag(tag, { expire: 0 })` everywhere**: immediate expiry, never `'max'`/stale-while-revalidate. [V]
7. **One static param per route plus a `__placeholder__` handle** that 404s, to satisfy Cache Components. [V] `lib/static-params/index.ts`
8. **`loading.tsx` is banned** for a measurable reason (duplicate skeleton in the RSC payload). [V] `AGENTS.md`
9. **`SearchParamsProbe`**: a null component that exists only to stop the client router reusing the static page. [V]
10. **`sizes="100vw"` on every image with two device sizes.** Contrary to usual responsive-image advice. [V]
11. **`request.ts` must not import `react` or `next/*`** or the proxy bundle pulls in the App Router runtime. [V] `AGENTS.md`
12. **TypeScript 7 broke the GraphQL schema checker** (`hydrogen gql check` "needs the TypeScript compiler API, which TypeScript 7 does not ship"). Directly relevant to our spike S6. [V] `AGENTS.md`
13. **`next typegen` trips the env-var check**, so the config wrapper special-cases `process.argv.includes("typegen")`. [V] `lib/config/server.ts`
14. **An empty `x-request-id` header** is passed to the SDK to suppress "Hydrogen's synchronous UUID fallback" (a random value during prerender would break static output [I]). [V] `lib/shopify/storefront/server.ts`
15. **Storefront search cursors are anchored to the original page size**: "using a different page size returns count=0". [V] `lib/collections/action.ts`
16. **`unstable_rethrow`** must be the first statement in a Server Action `catch`. [V] `lib/customer/action.ts`
17. **Error boundaries receive `retry`**, not `reset`. [V] `app/error.tsx`
18. **Server Actions are treated as public endpoints**: every argument is parsed with a module-private `z.strictObject` before any other work. [V] `AGENTS.md`, `lib/*/action.ts`
19. **No i18n runtime by default**; copy is inline JSX. [V]
20. **No CSP, no rate limiting, no retry, no circuit breaker, no concurrency cap, no deploy warm-up.** Shopify's hosted API absorbs what our Varnish and Redis are planned for. [V]
21. **No `TODO`/`FIXME` comments in the code base.** [V] grep
22. An undocumented-looking `io()` import from `next/cache` in `lib/auth/server.ts`. [V]; purpose unknown [I]

---

## Adopt for the Magento build

1. **`export const ensureStatic = "prefetch"` on the root layout.** Framework-enforced static shell and static prefetches. Keep our per-page shell tests as a second line.
2. **Sync page → Suspense → async content, with the skeleton exported beside its component and `aria-busy="true"`. No `loading.tsx`.**
3. **Pass `params`/`searchParams` down as promises; split one request input into several promises by cost.**
4. **`fetch*` (uncached operation) versus `get*` (cached wrapper) naming**, with `next/cache` imports allowed only in the wrapper layer. Enforce by lint.
5. **Tag dependents at fill time** with a `tagProducts(products)` helper, so one product save refreshes every listing that showed it.
6. **Two tags per entity where identifiers can change** (URL key and numeric ID), plus an `…-index` tag for membership.
7. **Never cache a partial or throttled response**: an `assertOk` that throws on transient errors even when data is present.
8. **Sanitise backend HTML inside the fetch operation** and set `react/no-danger` to error with a named-sanitiser exemption.
9. **Webhook route details:** raw body before parse; `timingSafeEqual` on equal-length digests; 404 when the secret is unset; a malformed payload invalidates nothing.
10. **A manual `/api/revalidate?tag=` endpoint** with a Bearer secret and a tag-count cap, for support and for content with no event.
11. **The intent-prefetch `Link` wrapper** and a lint rule against importing `next/link` directly. This is a more complete answer to the prefetch trade-off in PLAN.md section 7 than "prefetch on pointer-enter".
12. **Cart badge pattern:** un-awaited request-memoised promise from the root layout into a client provider; same-size icon fallback; `withFallback` so a backend failure cannot break the header.
13. **Cart UX rules:** totals read "Updating…" while pending; checkout disabled while any mutation is in flight; the eleven acceptance checks.
14. **Hard navigations for sign-in and sign-out** (plain `<a>`, form POST). Confirms PLAN.md rule 3.1.5.
15. **"Server Components read auth; they never refresh it."** Token changes happen only where cookies can be written.
16. **Server Actions validate every argument with `z.strictObject`** and return their normal failure result; `unstable_rethrow` first in `catch`.
17. **Filter options, option pickers and badges as real links** that `preventDefault` into client state.
18. **Variant states: available / sold out but selectable / non-existent**, with text labels.
19. **Structured-data details:** `Offer` versus `AggregateOffer`; raw `<meta property>` tags for product Open Graph.
20. **Config wrapper that fails fast on missing env vars**; every env read listed in `.env.example` and `turbo.json`.
21. **Execution-context file naming** and "no barrel files".
22. **Agent documentation structure** (section 14.4).
23. **LCP handling:** `preload` + `fetchPriority="high"` + eager on one image only; a static box, not a pulsing skeleton, in the LCP slot.
24. **Keep the current grid dimmed during filter changes** instead of replacing it with a skeleton.

## Adapt (works differently on Magento, say how)

1. **Static-default / dynamic-`refine` split through a proxy rewrite.** Adopt the idea; PLAN.md 3.3 already has `x-category/[uid]` and `…/filtered`. Add two things from their implementation: the rewrite must trigger only on *recognised* filter, sort and page parameters (so tracking parameters keep the static page), and the default page needs the `SearchParamsProbe`, or client navigation never reaches the proxy. Our proxy also resolves the URL through Magento first; theirs does not.
2. **Filtered listings uncached.** They can afford it because Shopify's API is a global, rate-managed service. Ours hits one Magento server through Varnish. Keep PLAN.md's remote-cached function on a normalised filter object, but note their reasoning: per-combination entries are rarely reused. A sensible middle: cache single-filter and sort-only variants, leave multi-filter combinations to Varnish alone. To be measured.
3. **`cacheLife("max")` + webhooks only.** Works for them only by accepting stale stock. Magento has scheduled price rules with no save event, so keep PLAN.md's time-based fallbacks (catalog 1 h, price 5 min, CMS 1 day).
4. **`revalidateTag(tag, { expire: 0 })`.** They use immediate expiry everywhere; PLAN.md uses `'max'` (stale-while-revalidate) for catalog and `{ expire: 0 }` for CMS. Ours protects Magento better during bursts. Keep ours; their choice shows immediate expiry is viable at low volume.
5. **Variant price and stock.** Their model: cached default variant in the shell, one uncached query only when the URL selects a variant. Ours: stock never in the shell, one 60 s request for all variants. Their model shows the default variant's stock in the first paint, which is better UX. Adaptation: allow the *default* selection's price in the shell (PLAN.md already does when `pricing.variesByCustomer` is false) and keep stock in the hole, since Magento stock has no reliable invalidation event for every source.
6. **One static param per route.** They prerender one product; PLAN.md prerenders about 500 products and all top-level categories. Both are valid. Take the `__placeholder__` + `try/catch` idea so a build never depends on Magento being up, then choose the count by build time.
7. **Typed GraphQL.** They use gql.tada with a schema shipped in the SDK. We have a schema file from our own Magento. gql.tada generates its types from an introspection file with a CLI and needs no per-document codegen; that is a real alternative to the codegen client preset in PLAN.md section 8. But their TypeScript 7 warning probably applies to gql.tada's own checker and editor plugin too, since both are built on the TypeScript API [I], so spike S6 should test **both** tools under TypeScript 7.
8. **Locale in cache keys.** Same mechanism (explicit argument; root param via `next/root-params` for the `[store]` segment). Keep ours mandatory rather than defaulted.
9. **Infinite scroll with a Server Action.** Fine as an enhancement, but Magento paginates by page number and PLAN.md section 6 wants real paginated links. Render `?p=N` links as the base and layer "load more" on top.
10. **Sitemap shards.** Their sharded index + cached shard handlers map onto our planned `storefrontUrls` query. Use route handlers, not `app/sitemap.ts`, and tag shards with the `…-index` tags.
11. **Two image widths with `sizes="100vw"`.** Attractive because Vercel bills image transformations, but a dense "Spec Sheet" grid with small thumbnails would ship 1320 px images into 200 px slots. Adapt: a short ladder (for example three widths) and one `sizes` value per component family, not per breakpoint.
12. **Sanitiser allow-list.** Theirs permits `style`, `iframe` and `class`. For Magento descriptions and legacy Page Builder HTML, start from their list and tighten.
13. **Not-found redirects.** They look up redirects inside the not-found page. We do it in the proxy, which is the only way to get a real 301 on the first request.
14. **Markdown mirrors and `/llms.txt`.** Cheap to add later from the same domain types; not in PLAN.md. Optional.
15. **`⌘K` search.** They build it on a Base UI dialog without `cmdk`. Either works; fewer dependencies their way.

## Do not copy (and why)

1. **`@shopify/hydrogen` and anything shaped by it** (cart handlers, collection store, product form store, predictive search, session helper). Shopify-only. We must write these.
2. **Cart mutations as proxy route handlers / "no Server Actions for carts".** That rule exists because the SDK ships HTTP handlers. Our PLAN.md choice (Server Actions returning the full cart, sealed httpOnly cookies) is sound and keeps the Magento token off the client. Their client store design (pending sets per line, separate confirmed and optimistic state) is still a good model for our reducer.
3. **Public backend token in `NEXT_PUBLIC_*` and direct browser-visible API identity.** We keep Magento private behind a shared secret.
4. **No retries, no circuit breaker, no concurrency cap, no storm control, no replay protection on webhooks.** Acceptable in front of Shopify, not in front of one Magento server.
5. **Optional `locale` argument with a default.** Risks silent cross-store cache entries.
6. **Accepting HTTP 200 on the first request for a missing page.** We resolve in the proxy.
7. **Robots.txt as the only control for filtered URLs.** A blocked URL can still be indexed from links. Keep `noindex` meta on facet URLs as PLAN.md says.
8. **No paginated URLs.** Hurts crawl depth on a large technical catalogue.
9. **No tests, no CI.** A temporary policy of a template; PLAN.md's quality gates stand.
10. **Inline English copy with no i18n layer.** Our shop is Georgian-first and may add languages.
11. **Hex colour tokens, light theme only, no view transitions.** PLAN.md section 7 chooses OKLCH, first-class dark mode and a card-to-gallery morph.
12. **`cacheLife("max")` on "not found" results.** A product created after a miss stays missing until an event clears it. Use a short lifetime for negative results (PLAN.md already has a 60 s negative cache in the proxy).
13. **The Eve agent, BotID wiring and UCP endpoints.** Out of scope.
14. **Geist loaded with the Latin subset only.** Georgian script needs its own check (already noted in PLAN.md).

## Where this contradicts or improves our PLAN.md

**Contradictions**

| PLAN.md | Vercel Shop | Assessment |
|---|---|---|
| 3.1.6 / 3.3: status codes come only from the proxy; "a 404 raised inside a page returns HTTP 200" | `notFound()` inside Suspense. Measured: 200 only on the first browser request for a never-generated URL; 404 afterwards; 404 for Googlebot from the first request | PLAN.md's statement is too absolute. Proxy resolution remains right for Magento because URLs are arbitrary rewrites and redirects must be real, but the SEO risk it removes is smaller than stated. Reword section 1 and 3.3; spike S1 should record both cases. |
| 3.5: cart through Server Actions with `useOptimistic` | Cart through route handlers; "No Server Actions … for carts"; SDK store instead of `useOptimistic` | A consequence of their SDK, not evidence against Server Actions. No change, but model our cart state on per-line pending sets rather than one optimistic cart object. |
| 3.2 / 3.4: filtered listings from a remotely cached function | Filtered, sorted, paginated and search results never cached | Different backend economics. Keep ours; limit which combinations are cached. |
| 3.4: time-based fallback lifetimes | `cacheLife("max")` everywhere, no fallback | Keep ours. |
| 3.4: `revalidateTag(tag, 'max')` for catalog | `{ expire: 0 }` for everything | Keep ours. |
| 3.2: stock never in the shell; 60 s stock request | Default variant's stock and price in the shell from the cached product; live only for a URL-selected variant | Worth reconsidering for products with one variant: their page has no buy-button hole at all in that case. |
| 6: prerender ~500 products and all top-level categories | One param per route, everything else on first visit | Not a conflict in correctness. Start with theirs plus placeholders, raise the count if cold first visits matter. |
| 6: paginated URLs self-canonical with real links | Infinite scroll, no page URLs | Keep ours. |
| 6: facet URLs `noindex` | robots.txt disallow | Keep ours. |
| 7: `cmdk`, Motion, Embla, `<ViewTransition>` | None of them; hand-written scroll-snap gallery, CSS transitions | Their result shows the library list can be shorter. Add each only when a component needs it. |
| 8: monorepo with `packages/magento`, `packages/ui`, `packages/blocks` | Single package, domains under `lib/` | A single app with strict folder rules is less overhead for one storefront. `packages/blocks` (shared with the editor) is the only clear reason to split. Consider one app + one shared package. |
| 8: GraphQL codegen client preset | gql.tada inference, no generated files | Evaluate both in S6. |
| 10 quality gates: `next/headers` import lint rule | Naming convention (`request.ts`, `server.ts`) + `ensureStatic` build failure; no `server-only` | Complementary. Use all three: `ensureStatic`, `import "server-only"` in the Magento client, and the lint rule. |

**Improvements to fold into PLAN.md**

1. Add `ensureStatic = "prefetch"` to the baseline in section 2 and to rule 3.1.7. It was introduced in 16.4.0 and does at build time what our shell tests do afterwards.
2. Add `next/root-params` as the way the `[store]` segment reaches cached code (section 6, multi-store). The `[store]` layout must be the root layout, with no `app/layout.tsx` above it, and must export `generateStaticParams` for every store.
3. Add a rule to 3.1: **no `loading.tsx`**; skeletons are inline Suspense fallbacks.
4. Add to 3.3: the default category page needs a `searchParams` probe, and the filtered rewrite triggers only on recognised parameters.
5. Add to 3.4: dependent tagging helper; dual identifier tags; "malformed payload invalidates nothing"; a manual revalidate endpoint.
6. Add to 3.6: never cache a response that carries a transient error, even with partial data.
7. Add to section 7: the intent-prefetch link wrapper as the concrete mechanism for the prefetch trade-off.
8. Add to 3.5: Server Actions validate with strict zod schemas; `unstable_rethrow` in `catch`; token refresh only where cookies can be written.
9. Add to S6: TypeScript 7 does not ship the compiler API that GraphQL checkers rely on; Vercel disabled their checker for this reason.
10. Add a `request.ts`-style rule for code imported by `proxy.ts`: no `react`, `next/cache`, `next/headers` or `next/navigation` imports.
11. Reconsider Node 26 (their pin) versus Node 24 LTS (ours): no functional need found; stay on 24.
12. Adopt the agent-documentation structure in section 14.4 for `AGENTS.md` and skills in our repository.

---

## Sources

- `vercel/shop` at `52b3b87d78b724f8b0b49c3be37fe44f03a493a2` (2026-11-15): https://github.com/vercel/shop
- Vercel Shop docs: https://vercel.shop/llms.txt, https://vercel.shop/docs/anatomy/webhooks, https://vercel.shop/docs/reference/storefront-api, https://vercel.shop/docs/getting-started/extending-with-agents
- Next.js `ensureStatic` reference (16.4.3 package docs): https://unpkg.com/next@16.4.3/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/ensureStatic.md
- Next.js `partialPrefetching`: https://nextjs.org/docs/app/api-reference/config/next-config-js/partialPrefetching
- Live status-code measurements: `https://template.vercel.shop`, 2026-11-19

Not verified: anything that needs the code to run (build output, actual prefetch request counts, cache hit rates, deploy behaviour); the second half of `vercel.shop/llms.txt`; the meaning of `io()` from `next/cache`; whether the demo site runs the exact commit studied.
