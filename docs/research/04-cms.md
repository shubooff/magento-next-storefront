# 04 — The CMS problem for a headless Magento 2 + Next.js storefront

Research date: 2026-11-19. Every item marked **[V]** was confirmed on a primary source during this pass (URL in Sources). Items marked **[I]** are my inference or recommendation. Items marked **[U]** could not be confirmed and must be re-checked before they drive a decision.

## 1. Executive answer

- **Do not make Magento Page Builder the primary CMS of a React Server Components storefront.** There is no maintained RSC renderer for it; the only official React renderer is welded to PWA Studio (React 17, Apollo, Venia). Treat Page Builder HTML as *legacy rich text* that must still render acceptably (product/category descriptions, old CMS blocks), not as the page-building system.
- **Top pick (solo / small team, low cost, self-hosted): Payload CMS**, run as its own Next.js app in the same monorepo, with a block-based content model, a custom Magento product/category picker, Draft Mode + Live Preview, and tag-based revalidation into the storefront.
- **Top pick (marketing-heavy, best visual editing): Storyblok**, with **Sanity** as the engineering-led alternative (Sanity has the best *documented* Next.js 16 Cache Components integration today).
- **Custom "JSON blocks in Magento + Puck editor"** is viable and attractive on paper (one backend), but you would be rebuilding drafts, versions, scheduling, media and permissions. Keep it as plan B, or add Puck later on top of Payload.

## 2. Baseline facts about the platform (so the CMS choice fits)

- **[V]** Next.js latest minor is **16.4** (blog post 2026-10-06). `cacheComponents: true` is a stable top-level flag since 16.0.0; it makes PPR the default App Router behaviour and enables `'use cache'`, `cacheLife`, `cacheTag`. The docs now tell you to set `partialPrefetching: true` alongside it. Cache Components requires the Node.js runtime; `runtime = 'edge'` exports must be removed.
- **[V]** Draft Mode under Cache Components: when the `__prerender_bypass` cookie is present, "components and functions inside `'use cache'` re-execute on every request, and their results are not saved". `draftMode()` may be *read* inside `'use cache'`; `enable()/disable()` may not be called there. This means preview needs no separate code path if the CMS serves drafts from the same query.
- **[V]** `revalidateTag(tag, profile)` — the single-argument form is deprecated. `'max'` = stale-while-revalidate; `{ expire: 0 }` = hard expiry and is the documented choice for webhooks/Route Handlers where `updateTag` is unavailable.
- **[V]** Magento Open Source 2.4.9 went GA in May 2026 (Adobe release notes page exists; GA date 12 May 2026 per multiple secondary sources). 2.4.9 swaps TinyMCE for HugeRTE in the admin WYSIWYG (secondary sources) — relevant to any Page Builder workflow.
- **[V]** Magento GraphQL `route(url: String!): RoutableInterface` returns `type`, `relative_url`, `redirect_code` and the concrete entity (product, category, CMS page). `cmsPage(identifier)` returns `content` as an HTML string that "may contain HTML markup and CSS styles".

## 3. Option A — Magento-native content rendered headlessly

### What you actually get over GraphQL
- **[V]** CMS content is a raw HTML string. Magento's own architecture proposal (`rich-content-graphql-api.md`, addendum 2019-02-25) states the storage format is "HTML with data attributes indicating structure and widget functionality" and proposed a structured `VisualContentNode` GraphQL tree. **That structured API was never shipped**; only "Phase 1" (parse the HTML in the client) happened, as PWA Studio's `@magento/pagebuilder`.
- **[V]** PWA Studio pipeline: `<RichContent>` detects Page Builder markup → `parseStorageHtml()` → per-content-type "config aggregators" read data attributes/inline styles → `<ContentTypeFactory>` renders React components. It supports the 15 native content types. **Dynamic Blocks are not supported; custom content types render blank** until you write a component + aggregator.
- **[V]** `@magento/pagebuilder` (develop branch `package.json`): version 9.3.9-beta2, **peer deps `react ~17.0.1`, `@apollo/client ~3.5.0`, `@magento/venia-ui`, `@magento/peregrine`, `react-slick`, `jarallax`**. It uses the browser DOM for parsing. It cannot be dropped into a React 19 RSC app. PWA Studio itself is in maintenance mode (latest v14.5.2, bug-fix releases).
- **[V]** Adobe Commerce `dynamicBlocks` query exists (returns `items { uid content { html } }`), supports only "display all" rotation, and audience targeting needs the `magento/audiences` module.
- **[V]** Staging preview over GraphQL exists on Adobe Commerce only, via `Preview-Version` (Unix timestamp) + admin `Authorization` headers, and the docs list `products` and `categoryList` as supported — **not CMS pages**.

### What others did
- **GraphCommerce**: uses **Hygraph** for page content ("rows") rather than Page Builder; v11 is in canary (11.0.0-canary.56, Nov 2026) and is still Pages Router. **[V]** A `@graphcommerce/magento-pagebuilder` package existed (8.x); **[U]** one registry mirror lists it as removed — treat as unmaintained.
- **Hyvä**: abandoned Page Builder as the go-forward path and built **Hyvä CMS** — content stored as **structured JSON component trees** with draft/published versions, history, scheduling (cron, since 1.0.2) and **REST + GraphQL endpoints since 1.1.0 (2026-02-03)**; preview is an iframe driven over `postMessage` ("Liveview Bridge"). Rendering is PHTML. It is part of Hyvä Commerce (EUR 3,000/year per installation per several secondary sources **[U]**). This is the strongest evidence that "JSON blocks in Magento + iframe live editor" is the right *shape* of solution — but nobody documents consuming it from React.
- **Community parsers**: `mage-os-lab/module-page-builder-graph-ql` adds `cmsPageContent(slug) { contentJson }` which applies template filters (widget/variable directives) and converts Page Builder HTML to JSON. **[V]** It has a single commit, 3 stars, no releases — a proof of concept, not a dependency. `yakartpvtltd/magento-headless` (Next.js 16 + Magento 2.4.9) renders *Magezon* Page Builder via a JSON bridge — 0 stars, not Adobe Page Builder.
- **[V]** No maintained React Server Components library for Adobe Page Builder was found in several differently-worded searches.

### What breaks (inference from the format, to verify in a spike)
- `{{widget}}`-backed content types (Products carousel, Block, Dynamic Block): the master format stores only a directive; output depends on Magento running the template filter, and yields Luma-styled HTML, not data **[I/U]** (issues magento2#26114 and mage-os-lab/module-blog#28 show directives leaking unresolved in GraphQL contexts).
- Inline `style` attributes, per-breakpoint styles emitted in `<style>` blocks, `data-background-images` JSON, Slick/Jarallax/Google-Maps behaviours, `{{media url=}}` paths that bypass `next/image`, custom content types from extensions, and "Full Width / Full Bleed" row semantics that assume Luma containers.
- Preview: Page Builder's stage preview is rendered inside the admin with Luma CSS; there is no supported way to point it at a headless frontend. Unsaved content cannot be previewed on Next.js; saved-but-disabled pages are not returned by `cmsPage`.
- Scheduling/staging for CMS pages is Adobe Commerce only and not exposed for headless preview.

**Verdict [I]:** build a *small* legacy renderer (see §7.7) and stop there. Full Page Builder parity is 4–6 weeks of work with a permanent tail of edge cases, and the editor still previews in Luma.

## 4. Option B — External headless CMS

Pricing was read from vendor pricing pages on 2026-11-19 unless marked [U].

| CMS | Hosting / licence | Entry pricing | Visual editing | Next.js 16 Cache Components story | Magento product picker | Notes / lock-in |
|---|---|---|---|---|---|---|
| **Payload** | Self-host, MIT [U: licence text not re-read; secondary sources] | Free; you pay for Postgres/hosting | Live Preview iframe (`postMessage`); server variant uses `RefreshRouteOnSave` → `router.refresh()`; blocks edited in forms, not on canvas | **3.94.0 (2026-11-17) stable requires Next ≥16.4.5 but Cache Components support is only in 4.0 beta (beta.3, 2026-10-19: "support cache components"); 4.0.0-beta.10 on 2026-11-17, no GA date** | Build as custom field (React component in admin) | Owned by Figma (mid-2025, secondary sources). Data in your DB — lowest lock-in |
| **Puck** | Self-host, MIT; editor only, bring your own storage | Free | True drag-and-drop canvas, inline rich text, slots | `<Render>` and `resolveAllData` run in RSC; editor is client-only. v0.24.1 (2026-11-18), package `@puckeditor/core` | Built-in `external` field (`fetchList`, `showSearch`, `mapProp`) fits a picker | Pre-1.0 API churn; no drafts/versions/locales/permissions out of the box |
| **Storyblok** | SaaS | Free (1 seat, 2 locales, 100k req); Growth $99/mo (5 seats); Growth Plus $349/mo | Best-in-class visual editor (bridge + iframe) | Official tutorial targets Next 15.4 / `@storyblok/react` 5.4.3 (2025-08-25); **no Cache Components guidance found** | Official e-commerce field plugins exist for 12 platforms but **Magento is community-only** (Wind & Kite module); official plugins are "higher-tier plans" only → build a field plugin | Component model maps 1:1 to a React registry; moderate lock-in |
| **Sanity** | SaaS (Studio is OSS, content lake is not) | Free up to 20 seats; Growth $15/seat/mo | Presentation tool, click-to-edit overlays (stega), live preview — included on all plans | **Best documented: `next-sanity` v13 (2026-05-21) + official Cache Components guide; requires Next 16, recommends ≥16.2; three-layer pattern for draft mode** | Build a custom input (documented pattern for third-party data) | GROQ + content lake lock-in |
| **Contentful** | SaaS | not re-verified | Live preview / Studio | not verified | Third-party connector (Vaimo) | **Acquired by Salesforce (completed 2026-09-01)** — strategic risk next to an Adobe stack |
| **Strapi 5** | Self-host MIT core, or cloud | Community free; **Live Preview, Releases, Content History are Growth ($45/mo, 3 seats) or Enterprise** | Preview iframe (paid) | not verified | Custom field plugin | Open core gating the features you most want |
| **Directus** | Self-host on every tier | Free under "Open Innovation Grant" (<$5M revenue and <50 employees); Core $89–99/mo | not verified | not verified | Custom interface | Licence is not plain OSS; read terms |
| **Prismic** | SaaS | Free (1 user); $10 / $25 / $150 per repo/mo | Page Builder + Slice Machine, live preview on all plans | not verified | Integration fields (custom API catalog) | Slices tie you to their tooling |
| **Hygraph** | SaaS | Free (3 seats, 2 locales); Growth from $199/mo | Click to Edit | not verified | Marketplace lists an "Adobe Commerce app" (features not documented on the page); GraphCommerce's default CMS | Extra locales $150/mo each — expensive for multi-store |
| **DatoCMS** | SaaS | Free (1 seat, 300 records); Pro EUR 149–199/mo | Visual Editing on Pro+ | not verified | Plugin SDK | — |
| **Builder.io** | SaaS | Pricing page now leads with the AI "Visual IDE" (Pro $24/user, Team $40/user); **Publish (CMS) pricing not confirmable** | Drag-and-drop | not verified | not verified | Product focus has shifted; high lock-in |
| **Makeswift** | SaaS | Basic free (5 publishes); Growth $39; Scale $99 (annual) | Excellent on-page editing of your own React components | not verified | not verified | Owned by BigCommerce; pricing page is now split "With BigCommerce" / "Makeswift only" |
| TinaCMS, Plasmic | — | not verified in this pass | — | — | — | Not evaluated deeply; neither has a Magento story |

Observations:
- **[V]** No vendor ships a first-party Adobe Commerce/Magento product picker for Storyblok, Sanity or Payload. Whatever you choose, **you build the picker** — it is a ~1–2 day task against `products(search:…)`.
- **[I]** The only two integrations with primary-source proof of working under `cacheComponents: true` are Sanity (documented guide) and Payload 4 beta (release note). Everything else is "works via plain fetch + Draft Mode", which is fine because Draft Mode bypasses `'use cache'` — but the visual-editor bridges need a spike.

## 5. Option C — Hybrid ownership model (recommended regardless of CMS)

| Concern | Owner | Why |
|---|---|---|
| Products, prices, stock, categories, attributes, URL rewrites, search/merchandising rules | Magento | Source of truth; indexers and promotions depend on it |
| Product/category *descriptions* (short rich text) | Magento (rendered by the legacy renderer) | Imports/PIM write here |
| Home page, landing/campaign pages, brand/about/legal pages, blog, navigation/mega-menu, footer, announcement bars, global promos, SEO defaults | CMS | Editorial workflow, preview, scheduling |
| PLP/PDP content slots (hero above grid, inline grid tiles, PDP story sections, size guides) | CMS "placements" keyed to Magento identifiers | Lets marketing enrich commerce pages without touching Magento |
| Transactional pages (cart, checkout, account) | Code | No CMS |

**Routing conflicts [I].** Use explicit route segments for code-owned paths and one catch-all `app/[store]/[...slug]/page.tsx` resolver:
1. look up the path in a cached map of published CMS paths (tag `cms:paths`);
2. otherwise call Magento `route(url)`; honour `redirect_code` (301/302) with `permanentRedirect()`/`redirect()` to `relative_url`;
3. otherwise `notFound()`.
Enforce uniqueness at publish time: a CMS `beforeValidate` hook calls Magento `route()` for the proposed slug and rejects collisions. Decide once whether Magento CMS pages are disabled (recommended: keep only `no-route`/legal fallbacks).

**Product references [I].** Store `{ sku, nameSnapshot, urlKeySnapshot }`. SKU is the merchant-stable key; `uid` is derived from the entity id and changes on re-import/migration. Never store prices or stock. Resolve at render with one batched `products(filter: { sku: { in: [...] } })` in a cached function tagged `product:<sku>`; silently drop missing/disabled items, log them, and run a nightly job that flags stale references back into the CMS. Categories: reference by `uid` + path snapshot and resolve with `categories(filters: { category_uid: { in } })`.

**Scheduling [I].** Do not evaluate `Date.now()` inside a cached shell. Let the CMS publish/unpublish on schedule and fire the revalidation webhook at the boundary. For Adobe Commerce price rules/staging, Magento remains the scheduler.

**A/B tests and personalisation [I].** Bucket in `proxy.ts` and encode the variant in the rewritten path (Flags SDK "precompute" pattern) so each variant stays a cached static shell; watch the combinatorial explosion (locales x flags). Truly per-user content (customer segment banners, Adobe `dynamicBlocks`) goes in a `<Suspense>` dynamic hole that reads cookies — never in the shell.

## 6. Option D — Custom solution, assessed honestly

| Variant | Effort [I] | Editor experience | Risk |
|---|---|---|---|
| D1: JSON block model in a custom Magento module (+GraphQL) with Puck embedded in Next.js | 5–8 weeks to reach parity with a CMS (drafts, versions, scheduling, media, ACL, store-view scope, admin SSO into the editor) | Very good canvas editing; single backend; URLs native to `url_rewrite` | You own a CMS forever; Magento upgrade surface; Puck is pre-1.0 |
| D2: Payload as separate app + Magento picker (top pick) | 2–3 weeks for a robust v1 | Structured forms + live iframe preview; not drag-on-canvas | Second service + Postgres to run; Payload 4 migration in 2027 |
| D3: Payload + Puck (`@delmaredigital/payload-puck`, MIT, 111 stars, needs `@puckeditor/core` ≥0.24, `payload` ≥3.69) | D2 + 1 week | Canvas editing with Payload's drafts/versions/ACL underneath | Small community plugin; no stated Payload 4 support |
| D4: License Hyvä CMS and consume its GraphQL JSON from React | Unknown | Hyvä Liveview editor | **Undocumented for headless**; preview bridge would need re-implementation; licence cost |

## 7. Reference architecture for the top pick (Payload, separate app)

### 7.1 Topology
`apps/storefront` (Next.js 16.4, `cacheComponents: true`, `partialPrefetching: true`) · `apps/cms` (Payload 3.94.x on its own Next.js, Postgres adapter, S3-compatible media) · `packages/blocks` (shared block schemas + types). **Why separate [I]:** Payload 3.x does not support Cache Components in the host app (discussion #14460; fix lands in 4.0 beta), and separation keeps the admin bundle, DB connections and Payload's strict Next peer range (≥16.4.5 today) out of the storefront's release cadence. Re-evaluate co-location after Payload 4.0 GA.

### 7.2 Content model
- Collections: `pages` (slug path, `layout: blocks[]`, SEO group), `posts`, `placements` (`targetType: category|product|global`, `targetKey`, `slot`, `layout`, optional date window), `media`, `redirects`.
- Globals: `navigation`, `footer`, `announcements`, `seoDefaults`.
- `localization.locales` = Magento store-view codes (one mapping table: locale ↔ `Store` header ↔ URL prefix ↔ currency), with fallback locale.
- `versions: { drafts: { autosave: true, schedulePublish: true } }` — **[V]** scheduled publish requires a running Jobs queue; `read` access must restrict anonymous users to `_status: 'published'` because `draft: true` alone does not hide drafts.

### 7.3 Component registry
One entry per block in `packages/blocks`: `{ slug, payloadBlockConfig, zodSchema, Component (RSC), ClientIsland? }`. `RenderBlocks` validates each block with Zod and renders `null` + a logged warning on unknown/invalid blocks (a bad block must never 500 a page). Start with ~12 blocks: Hero, RichText, MediaText, ProductCarousel, ProductGrid (manual SKUs or category + sort), CategoryTiles, Editorial/Lookbook with product hotspots, Banner, USP bar, FAQ, Video, Embed. Commerce blocks are separate async Server Components so their data has its own cache tags.

### 7.4 Product/category picker
Custom Payload field component: debounced search → server endpoint in `apps/cms` → Magento `products(search:, pageSize: 20) { items { sku name small_image { url } } }` with the correct `Store` header. Saves `{ sku, nameSnapshot }[]`. Same pattern for categories.

### 7.5 Data access and caching in the storefront
```
async function getPage(store, path) { 'use cache'; cacheTag('cms:page:'+store+':'+path, 'cms:pages'); cacheLife('max'); … fetch CMS REST/GraphQL … }
async function getProductsBySku(store, skus) { 'use cache'; skus.forEach(s => cacheTag('product:'+s)); … Magento GraphQL … }
```
Navigation/footer are cached once per store (`cms:global:<slug>`) and live in the static shell.

### 7.6 Preview and revalidation
- **Preview:** Payload `admin.livePreview.url` → `https://shop/api/draft?secret=…&path=…&store=…` → Route Handler validates secret and that the document exists, calls `(await draftMode()).enable()`, redirects. In draft mode the same cached functions re-execute uncached; they branch on `draftMode().isEnabled` to add `?draft=true` + API key. `<RefreshRouteOnSave>` (`@payloadcms/live-preview-react`) calls `router.refresh()` on each autosave. **[V]** Add the CMS origin to CSP `frame-ancestors`. Exit preview via a POST server action, not a `<Link>` (prefetch would clear the cookie).
- **Revalidation:** Payload `afterChange`/`afterDelete` hooks → HMAC-signed POST to `/api/revalidate` → `revalidateTag(tag, { expire: 0 })` for editorial publishes (editors expect immediacy) and `revalidateTag(tag, 'max')` for bulk/background changes. A small Magento module (observers on product/category/stock save, or Adobe I/O Events on Adobe Commerce) posts `product:<sku>` / `category:<uid>` to the same endpoint. **[V]** Revalidation happens on the next request, not eagerly — warm critical pages after campaign publishes. Multi-instance self-hosting needs a shared cache handler for tag coordination.

### 7.7 Legacy Page Builder renderer (keep it small)
Server-only transform for `description`, `cmsBlocks` and any retained CMS pages: parse with `htmlparser2`/`html-react-parser` inside an RSC, sanitise, map `data-content-type` = row, column-group/column, heading, text, image, buttons, divider, video, banner to registry components, rewrite media URLs through `next/image`, extract `<style>` rules into a scoped block, and fall back to sanitised HTML for anything unknown. Forbid Products/Dynamic Block/custom content types editorially (document it) rather than emulating them. Budget: 3–5 days.

## 8. Ranked recommendations

**(1) Solo / small team, low cost, self-hosted:** 1. Payload separate app (D2). 2. Payload + Puck when canvas editing becomes a real need (D3). 3. Custom Magento JSON + Puck (D1) only if "no second service" is a hard constraint. Not recommended: Strapi (preview/releases are paid), Directus (licence thresholds), Page Builder as primary.

**(2) Marketing-heavy, best visual editing:** 1. Storyblok (budget Growth $99–349/mo; build the Magento field plugin; spike the bridge under Cache Components first). 2. Sanity (cheapest seats, strongest verified Next 16 support, click-to-edit rather than drag-and-drop). 3. Makeswift or Builder.io only after confirming current product direction and pricing.

The storefront-side architecture in §5 and §7.3–7.7 (registry, references by SKU, catch-all resolver, tag revalidation, legacy renderer) is identical for all of these — choose the CMS behind an adapter interface so it can be swapped.

## 9. Open items to spike before committing

1. Payload 3.94 Live Preview against a storefront with `cacheComponents: true` + `partialPrefetching: true` (iframe, autosave refresh, Activity-preserved state).
2. What `cmsPage.content` / `cmsBlocks.items.content` actually return on 2.4.9 for the Products and Block content types (resolved HTML vs raw directive).
3. Storyblok bridge behaviour under Cache Components, if option (2) is chosen.
4. Self-hosted cache handler choice for distributed tag invalidation.

## Sources

Next.js
- Next.js blog index (16.4 on 2026-10-06; 16.3 on 2026-08-03; 16.0 on 2025-10-21) — https://nextjs.org/blog
- Draft Mode guide (lastUpdated 2026-06-02) — https://nextjs.org/docs/app/guides/draft-mode
- `revalidateTag` (lastUpdated 2026-11-18) — https://nextjs.org/docs/app/api-reference/functions/revalidateTag
- `cacheComponents` config (lastUpdated 2026-10-15) — https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents

Magento / Adobe
- `cmsPage` query — https://developer.adobe.com/commerce/webapi/graphql/schema/store/queries/cms-page/
- `route` query — https://developer.adobe.com/commerce/webapi/graphql/schema/products/queries/route/
- `dynamicBlocks` query — https://developer.adobe.com/commerce/webapi/graphql/schema/store/queries/dynamic-blocks/
- Staging queries (`Preview-Version`) — https://developer.adobe.com/commerce/webapi/graphql/usage/staging-queries
- PWA Studio Page Builder integration — https://developer.adobe.com/commerce/pwa-studio/integrations/pagebuilder/
- `@magento/pagebuilder` package.json (develop) — https://raw.githubusercontent.com/magento/pwa-studio/develop/packages/pagebuilder/package.json
- PWA Studio releases (v14.5.2) — https://github.com/magento/pwa-studio/releases
- Rich content GraphQL design doc (addendum 2019-02-25) — https://github.com/magento/architecture/blob/master/design-documents/rich-content-graphql-api.md
- magento2 issue #26114 (cmsPage content / widgets) — https://github.com/magento/magento2/issues/26114
- Magento Open Source 2.4.9 release notes — https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/magento-open-source/2-4-9
- Universal Editor (deprecated, updated 2026-10-28) — https://experienceleague.adobe.com/en/tools/commerce-storefront/merchants/quick-start/universal-editor/

Community Magento
- mage-os-lab/module-page-builder-graph-ql — https://github.com/mage-os-lab/module-page-builder-graph-ql
- mage-os-lab/module-blog issue #28 — https://github.com/mage-os-lab/module-blog/issues/28
- yakartpvtltd/magento-headless — https://github.com/yakartpvtltd/magento-headless
- GraphCommerce releases (11.0.0-canary.56) — https://github.com/graphcommerce-org/graphcommerce/releases
- GraphCommerce Hygraph docs — https://graphcommerce.org/docs/hygraph
- Hyvä CMS architecture — https://docs.hyva.io/hyva-commerce/features/cms/architecture-overview.html
- Hyvä CMS overview — https://docs.hyva.io/hyva-commerce/features/cms/index.html
- Hyvä CMS changelog (1.1.0 on 2026-02-03) — https://docs.hyva.io/hyva-commerce/features/cms/changelog.html
- Hyvä Commerce — https://www.hyva.io/hyva-commerce.html

Payload / Puck
- Payload releases (3.94.0 and 4.0.0-beta.10, 2026-11-17) — https://github.com/payloadcms/payload/releases
- Payload 4.0.0-beta.3 (2026-10-19, cache components) — https://github.com/payloadcms/payload/releases/tag/v4.0.0-beta.3
- Payload 4.0.0-beta.10 — https://github.com/payloadcms/payload/releases/tag/v4.0.0-beta.10
- Payload discussion #14460 (Cache Components) — https://github.com/payloadcms/payload/discussions/14460
- Payload Live Preview overview / server — https://payloadcms.com/docs/live-preview/overview , https://payloadcms.com/docs/live-preview/server
- Payload drafts and scheduled publish — https://payloadcms.com/docs/versions/drafts
- Puck releases (v0.24.1, 2026-11-18) — https://github.com/puckeditor/puck/releases
- Puck server components — https://puckeditor.com/docs/integrating-puck/server-components
- Puck `external` field — https://puckeditor.com/docs/api-reference/fields/external
- payload-puck plugin — https://github.com/delmaredigital/payload-puck

SaaS CMS vendors (pricing pages read 2026-11-19)
- Storyblok pricing — https://www.storyblok.com/pricing
- Storyblok e-commerce integrations — https://www.storyblok.com/docs/concepts/e-commerce
- Storyblok Next.js Draft Mode tutorial (2025-08-25) — https://www.storyblok.com/tp/nextjs-draft-mode-visual-editor
- Sanity pricing — https://www.sanity.io/pricing
- Sanity Live with Cache Components (next-sanity v13, 2026-05-21) — https://www.sanity.io/docs/nextjs/cache-components
- Strapi self-hosted pricing — https://strapi.io/pricing-self-hosted
- Directus pricing — https://directus.com/pricing
- Prismic pricing — https://prismic.io/pricing
- Hygraph pricing — https://hygraph.com/pricing ; Adobe Commerce app — https://hygraph.com/marketplace/apps/hygraph-adobe-commerce-app
- DatoCMS pricing — https://www.datocms.com/pricing
- Makeswift pricing — https://www.makeswift.com/pricing
- Builder.io pricing — https://www.builder.io/m/pricing
- Salesforce / Contentful acquisition — https://www.salesforce.com/news/stories/salesforce-signs-definitive-agreement-to-acquire-contentful/
- Vaimo Contentful connector — https://vaimo.com/vaimo-contentful-connector

A/B testing
- Vercel guide: e-commerce A/B testing and Core Web Vitals — https://vercel.com/kb/guide/ecommerce-ab-testing-core-web-vitals
- Flags SDK reference — https://vercel.com/docs/flags/flags-sdk-reference
