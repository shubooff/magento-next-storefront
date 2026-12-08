# 13 — CMS editor: Puck on the storefront, Magento 2.4.9 as the content store

Research date: 2026-11-19. Scope: PLAN.md section 5 (and 3.1–3.4).

**Marking.** `[V]` = verified today against a primary source (URL or file path given). `[I]` = inference, design decision, or general knowledge not re-verified in this pass. Magento paths are relative to `<reference store>/vendor/magento/` (Magento Open Source 2.4.9 — `magento2-base/composer.json` says `"version": "2.4.9"` [V]). Nothing in that project was modified; only files under `vendor/magento/` were read. Magento behaviour was established by **reading code, not by running it** — the items listed in section C.2 must be confirmed by a spike.

Puck sources: docs as Markdown at `https://puckeditor.com/docs/...md` (index: `https://puckeditor.com/llms.txt`), the repo `https://github.com/puckeditor/puck` (branch `main`), the npm registry.

---

## 0. Findings that change the plan

1. **A single block registry with one `Component` per block (PLAN §5.4 code sketch) cannot work as written.** The `<Puck>` editor is client-only; an `async` Server Component that fetches Magento data cannot run in the editor canvas. Puck's documented answer is two configs: a server config for `<Render>` and a client config for `<Puck>` (A.5). Each data-driven block needs a server render and an editor render sharing one presentational view.
2. **Puck's `external` field selects exactly one row and has no pagination.** "Search *drill* and tick three products" (PLAN §5.4 step 3) is not possible with the built-in field. Multi-select is an open feature request (#1730). Use `array` + `external`, or a custom field (A.4).
3. **Do not store the JSON in new columns on `cms_page` / `cms_block` (PLAN §5.3 "in their own columns").** Reading the save path shows that nullable custom columns on `cms_block` are written back as `NULL` by the admin Block form save, while `cms_page` happens to be protected by an unrelated re-hydration step. Use a side table (B.1, C.1.1).
4. **Custom fields cannot travel through `/V1/cmsPage` or `/V1/cmsBlock`.** `PageInterface`/`BlockInterface` have no extension attributes and the REST input processor rejects unknown properties. Draft/publish/revisions need dedicated endpoints anyway (B.7).
5. **There is no "publish" ACL in Open Source and CMS blocks have a single ACL resource** for view/save/delete. The content module must add its own resources (B.5).
6. **Admin tokens are not usable for the editor round-trip when 2FA is on**: `POST /V1/integration/admin/token` always throws under `Magento_TwoFactorAuth`; a token needs username + password + OTP posted to a provider endpoint (B.6).
7. **No REST or GraphQL upload exists in Open Source**, and the CMS image allow-list is jpg/jpeg/png/gif only (no WebP, AVIF, SVG) (B.8).
8. **The category `cms_block` GraphQL field has no cache identity**, so publishing a block does not put `cms_b_<id>` on GET-cached category responses in Varnish (B.9).
9. **Good news:** Puck 0.24.1 (released 2026-11-18) is the version in the plan; its Next recipe is on Next `^16.4.6`; its server `<Render>` renders each block as a React element, so `async` Server Components work on the live site; and a bug report shows someone running Puck in production with `cacheComponents: true` (A.1, A.5).

---

# Half A — Puck

## A.1 Version, licence, cadence, compatibility

| Item | Finding |
|---|---|
| Package | `@puckeditor/core` (renamed from `@measured/puck` in 0.21; the old package's latest is 0.20.2 and is marked "Puck has moved") [V npm registry `registry.npmjs.org/@puckeditor/core`, `/@measured/puck`] |
| Current version | **0.24.1**, published 2026-11-18T17:13Z; `canary` tag `0.24.1-canary.e4f43fef` [V npm] |
| Licence | MIT [V npm `license`, GitHub API `license.spdx_id`] |
| Repo health | 13.7k stars, 209 open issues+PRs, last push 2026-11-18 [V `api.github.com/repos/puckeditor/puck`] |
| Peer deps | `react: ^18.0.0 \|\| ^19.0.0`. **No `next` peer.** `engines.node >= 20` [V npm] |
| Entry points | `.` (client; under the `react-server` export condition it resolves to `dist/rsc`), `./rsc`, `./internal`, `./puck.css`, `./no-external.css` [V npm `exports`] |
| Bundle | Bundlephobia for 0.24.1: main 631 kB min / **174 kB gzip**, plus lazy chunks (largest 304 kB / 93 kB gzip, Tiptap) [V `bundlephobia.com/api/size?package=@puckeditor/core@0.24.1`]. npm unpacked size 2.95 MB, 58 files [V npm]. This is the editor entry; it loads only on the editor route. The RSC entry was not measured. |
| Runtime deps worth knowing | Tiptap 3 (`@tiptap/*` ^3.30.4), `happy-dom` ^21 (server-side rich text), `@dnd-kit/*` 0.4.0, `zustand` 5, `@vercel/detect-agent`, and **`@puckeditor/cli: "latest"`** (an unpinned dependency, added with 0.24.1's "agent-friendly CLI") [V npm `dependencies`, release notes v0.24.1] |
| Release cadence | Minors: 0.19 Jun 2025, 0.20 Aug 2025, 0.21 Jan 2026, 0.22 Jun 2026, 0.23 Aug 2026, 0.24 Oct 2026 — every 2–5 months, with patch releases between [V npm `time`, `CHANGELOG.md`] |
| Distance to 1.0 | A GitHub milestone **"v1"** is open with 3 issues and no due date: #202 "Remove old APIs" (2023), #871 "Remove private types from build", #989 "More portable data model (pt. 2)" [V `api.github.com/.../milestones`, issue search `milestone:v1`]. No 1.0 date is announced. The data-migration doc says "Puck follows semantic versioning. Major releases may introduce breaking changes for your Data payload" [V `docs/editor/migrations/data-migration.md`]. `overrides` and `plugins` props are still labelled **Experimental** [V `docs/editor/api-reference/components/puck.md`]. |

**Breaking and notable changes, last four minors** [V `puckeditor.com/blog/upgrading-to-puck-021…024.md`]

| Version | Breaking | Notable |
|---|---|---|
| 0.21 (2026-01-14) | None declared, but the package scope changed: every import moves from `@measured/puck` to `@puckeditor/core` | Rich text field (Tiptap), plugin rail UI by default, a new full-width default viewport, `resolveData`/`resolvePermissions` now also run when a component moves to another parent |
| 0.22 (2026-06-25) | None | Theming via CSS variables, CSS auto-injected at runtime (importing `puck.css` is now optional), `iframe.syncHostStyles`, root data available in `resolveData` |
| 0.23 (2026-08-07) | **Node 20 required** | New drag-and-drop default (`dnd.behavior`), reimplemented outline, `Dictionary` API for UI strings; slot `allow`/`disallow` should move from the render prop to the field definition |
| 0.24 (2026-10-29) | None | `renderFields`, field groups and tabs, `checkbox` field, drag handle, field transforms in `<Render>`; the `fields` override no longer exposes each field as a direct child |
| 0.24.1 (2026-11-18) | — | Fix: "don't crash richtext editor when revealed inside `<Activity>`"; experimental CLI |

**Next.js 16 / React 19.x / Compiler / Activity / Cache Components**

- The official Next recipe depends on `next ^16.4.6`, `react ^19.2.1`, uses `proxy.ts`, and awaits `params` [V `recipes/next/package.json`, `recipes/next/proxy.ts`, `recipes/next/app/[...puckPath]/page.tsx`]. Note that the recipe renders public pages through a **client** component (`"use client"` + `<Render>`), with `export const dynamic = "force-static"`; it does not demonstrate RSC rendering or Cache Components [V `recipes/next/app/[...puckPath]/client.tsx`, `page.tsx`]. The RSC example lives in `apps/demo/app/rsc/page.tsx` [V].
- **Activity + Cache Components:** issue #1865 (closed 2026-11-05, fixed by PR #1900, shipped in 0.24.1) reports a rich-text crash and states: "We hit it in production with Next.js `cacheComponents: true`. Next parks a route you navigate away from inside `<Activity mode="hidden">`" [V `github.com/puckeditor/puck/issues/1865`]. This is the only issue found that mentions Cache Components behaviour; searching issues for `cacheComponents` / `"cache components"` / `"use cache"` returned nothing else relevant [V GitHub issue search, 2026-11-19].
- **React Compiler:** zero issues or PRs match "react compiler" [V search]. No statement of support either way. [I] The docs deliberately call hooks inside `render` functions (the demo disables `react-hooks/rules-of-hooks`), so the editor config files are a poor fit for the compiler; exclude the editor directory from compilation or mark those files `"use no memo"`.
- **React 19.3:** nothing found mentioning 19.3 [V search `"19.3"`]; the peer range `^19.0.0` admits it. Unproven.
- Open bugs relevant to us (all open on 2026-11-19) [V issue search]: #1896 slot children get flattened props while an ancestor's `resolveData` is loading (can unmount the editor; reproduces on 0.24.0 with Next 16); #1885 slot content remounts on every `<Render>` re-render (client state under a slot is lost); #1884 children of `<Puck>` remount once after the iframe mounts; #1895 / #1849 / #1797 rich-text sync problems (inline + sidebar edits, rich text inside arrays, long `resolveData`); #1397 race conditions in resolver caches; #1026 Tailwind classes not applied after hot reload under Turbopack (dev only); #1515 no first-class way to inject extra stylesheets into the iframe.

## A.2 The saved data shape, versioning and migration

`Data` [V `docs/editor/api-reference/data-model/data.md`, `component-data.md`, `root-data.md`]:

```json
{
  "root": { "props": { "title": "Winter sale" } },
  "content": [
    { "type": "Hero",
      "props": { "id": "Hero-1234", "heading": "Winter tool sale" } },
    { "type": "Columns",
      "props": { "id": "Columns-5678",
                 "left":  [ { "type": "RichText", "props": { "id": "RichText-9", "body": "<p>…</p>" } } ],
                 "right": [] } }
  ],
  "zones": {}
}
```

- `content`: array of `ComponentData` = `{ type, props, readOnly? }`. **`props.id` is required and unique**; Puck generates it [V].
- `root`: `{ props, readOnly? }`. Root props placed directly on `root` are a deprecated shape that `migrate()` moves under `props` [V `functions/migrate.md`].
- `zones`: keyed `"<componentId>:<zone>"`; belongs to the legacy `<DropZone>` API and "will soon be deprecated". **Slots are stored inline as arrays of `ComponentData` inside the parent's props** (the `left`/`right` arrays above) [V `data.md`, `fields/slot.md`, `functions/migrate.md`].
- `readOnly`: a per-component map written by `resolveData`; it is part of the saved payload [V `component-data.md`].
- The PLAN §5.4 example omits `props.id` and `root`; the stored JSON must include both.

Versioning and migration [V `functions/migrate.md`, `functions/transform-props.md`, `migrations/data-migration.md`]:

- `migrate(data, config?, options?)` upgrades Puck's own format changes (root props → `root.props`; DropZone `zones` → inline slots, which needs the config). Run it on load in both the editor and the renderer.
- `transformProps(data, { BlockName: (props) => newProps, root: … }, config?)` rewrites props for one block type across `content`, `zones` and (with `config`) slots. The docs' advice: either keep props backwards compatible or run transforms "every time you render your content, or perform a batch operation against your database".
- Puck stores **no version number** in the payload. [I] We keep our own `schema_version` integer beside the JSON (not inside it), and a list of ordered migrations `v1→v2→…`, each a `transformProps` call. The renderer and the editor both run `migrateTo(latest)` on read; publish always writes the latest version; a batch command can rewrite stored rows later.
- `walkTree(data, config, fn)` is exported from the RSC entry for tree-wide passes (collecting referenced SKUs, validating) [V `packages/core/bundle/rsc.tsx`].

## A.3 Config API

`Config` = `{ components, root?, categories? }` [V `api-reference/configuration/config.md`]. `ComponentConfig` [V `configuration/component-config.md`]:

| Key | What it does |
|---|---|
| `render(props)` | Required. Receives the field props plus `id` and `puck: { isEditing, dragRef, metadata, renderDropZone (deprecated) }` |
| `fields` | Map of prop name → field definition |
| `defaultProps` | Props for a newly inserted instance |
| `label`, `metadata`, `inline` | Display label; free-form data merged with `<Puck metadata>`/`<Render metadata>`; `inline: true` removes the wrapper div (then `puck.dragRef` must be attached) |
| `permissions` | Static per-type permissions (`delete`, `drag`, `duplicate`, `edit`, `insert`, plus custom keys) |
| `resolveData(data, { changed, lastData, metadata, parent, root, trigger })` | Async; returns partial `props` and `readOnly`. Runs when `<Puck>` loads, when a field changes, when the block moves parent, and from `resolveAllData`. `trigger` is `insert`/`replace`/`move`/`load`/`force`. **Its output is merged into the stored props.** |
| `resolveFields(data, { changed, fields, lastFields, lastData, appState, parent, metadata })` | Async; returns the field map to show for this instance (conditional fields) |
| `resolvePermissions(data, { changed, permissions, lastPermissions, lastData, appState, parent })` | Async per-instance permissions |
| `renderFields({ fields })` | 0.24: custom field layout, with `<FieldGroup>` / `<FieldTab>` |

Field types [V `docs/editor/api-reference/fields/*.md`]: `text`, `textarea`, `number`, `select`, `radio`, `checkbox` (0.24), `richtext` (0.21, Tiptap), `array` (`arrayFields`, `defaultItemProps`, `getItemSummary`, `min`, `max`), `object` (`objectFields`), `external`, `custom` (`render({ field, id, name, value, onChange(value, ui?) })`), `slot` (`allow`, `disallow`). All extend Base: `label`, `labelIcon`, `metadata`, `visible`. `text`/`textarea`/`richtext`/`custom` accept `contentEditable` for inline editing on the canvas.

Root config [V `components-and-fields/root-configuration.md`, `config.md`]: `root` is a `ComponentConfig` whose `render` receives `children`; it can have `fields` (page-level settings), `defaultProps`, `resolveData`, `permissions`.

Categories [V `config.md`, `customize/categories.md`]: `categories: { key: { title?, components: [...], visible?, defaultExpanded? } }`; `other` collects the rest.

Permissions [V `api-reference/permissions.md`]: global `<Puck permissions>`, per-type `permissions`, per-instance `resolvePermissions`; read with `getPermissions()` from `PuckApi`.

## A.4 The `external` field, and the product/category pickers

Parameters [V `docs/editor/api-reference/fields/external.md`]:

| Param | Meaning |
|---|---|
| `fetchList({ query, filters })` | Required. Returns an array of objects; the modal renders them as a table ("The table will only render strings and numbers") |
| `showSearch`, `initialQuery` | Show a search box; its value arrives as `query` |
| `filterFields`, `initialFilters` | Extra filter inputs, defined with the normal Fields API; values arrive as `filters` |
| `mapRow(item)` | Shape of the row shown in the table (display only; may return React elements since 0.17) |
| `mapProp(item)` | Shape written into the page data. It receives the **original** item from `fetchList`, not the `mapRow` result [V `packages/core/components/ExternalInput/index.tsx`: `onChange(mapProp(data[i]))`] |
| `getItemSummary(item)` | Label shown once an item is selected |
| `placeholder`, `renderFooter({ items })` | Cosmetics |
| `cache: { enabled }` | `fetchList` results are cached in memory by default |

Limits [V]:

- **Single selection.** `mapProp` maps one row to the prop value. Issue #1730 "External field: allow selecting multiple rows (array output)" is open, in triage, no comments; its predecessor #486 was closed as not planned.
- **No pagination.** `fetchList` receives only `query` and `filters`; the component calls `field.fetchList({ query, filters })` and renders the whole result [V `ExternalInput/index.tsx`]. Cap the result (for example 50 rows) and rely on search; a `page` number in `filterFields` is a workable hack [I].
- `fetchList` runs in the browser, inside the editor. It must call a storefront endpoint, never Magento directly (store header, CORS, credentials) [I].

**ProductCarousel, built-in fields only** — `array` of `external`. Works today; each array row opens the searchable modal and stores one product. Stored shape is `products: [{ product: { sku, id, name } }]`.

```tsx
// packages/blocks/src/product-carousel/editor.tsx — client only
"use client";
import type { ComponentConfig } from "@puckeditor/core";
import { ProductCarouselPreview } from "./preview";

export type ProductRef = { sku: string; id: number; name: string };
export type ProductCarouselProps = {
  title: string;
  products: { product: ProductRef | null }[];
};

type PickerRow = ProductRef & { type: string; status: string };

export const productCarouselEditor: ComponentConfig<ProductCarouselProps> = {
  label: "Product carousel",
  defaultProps: { title: "Bestsellers", products: [] },
  fields: {
    title: { type: "text", label: "Title" },
    products: {
      type: "array",
      label: "Products",
      min: 1,
      max: 12,
      defaultItemProps: { product: null },
      getItemSummary: (item) => item.product?.name ?? "Pick a product",
      arrayFields: {
        product: {
          type: "external",
          label: "Product",
          placeholder: "Select a product",
          showSearch: true,
          filterFields: {
            category: { type: "text", label: "Category ID (optional)" },
          },
          fetchList: async ({ query, filters }): Promise<PickerRow[]> => {
            const qs = new URLSearchParams({ q: query ?? "" });
            if (filters?.category) qs.set("category", String(filters.category));
            const res = await fetch(`/editor/api/products?${qs}`, {
              credentials: "same-origin",
            });
            if (!res.ok) throw new Error("Product search failed");
            return (await res.json()).items; // at most 50 rows
          },
          mapRow: ({ name, sku, type, status }: PickerRow) => ({ name, sku, type, status }),
          mapProp: ({ sku, id, name }: PickerRow): ProductRef => ({ sku, id, name }),
          getItemSummary: (item: ProductRef) => `${item.name} (${item.sku})`,
        },
      },
    },
  },
  render: (props) => <ProductCarouselPreview {...props} />,
};
```

`/editor/api/products` is a Route Handler guarded by the editor session; it runs Magento `products(search: $q, filter: { category_id: … }, pageSize: 50)` with the session's store view and returns `{ items: [{ sku, id, name, type, status }] }` — no price, no stock [I].

**ProductCarousel, recommended** — a `custom` field that opens our own multi-select dialog (search box, checkboxes, drag to reorder) and writes exactly the PLAN's shape `products: [{ sku, id, name }]`:

```tsx
products: {
  type: "custom",
  label: "Products",
  render: ({ field, value, onChange }) => (
    <FieldLabel label={field.label ?? "Products"}>
      <ProductMultiPicker
        value={(value as ProductRef[]) ?? []}
        max={12}
        onChange={(next: ProductRef[]) => onChange(next)}
        search={(q) => fetch(`/editor/api/products?q=${encodeURIComponent(q)}`).then((r) => r.json())}
      />
    </FieldLabel>
  ),
},
```

`custom` fields receive `{ field, id, name, value, onChange }`; `FieldLabel` and `AutoField` are exported for building them [V `fields/custom.md`, `components-and-fields/custom-fields.md`]. Start the spike with the built-in version; build the custom picker once, then reuse it for categories [I].

**Category picker** — single select fits the built-in field:

```tsx
category: {
  type: "external",
  label: "Category",
  showSearch: true,
  fetchList: async ({ query }) =>
    (await fetch(`/editor/api/categories?q=${encodeURIComponent(query ?? "")}`)).json(),
  mapRow: ({ name, path }) => ({ name, path }),                      // "Power tools / Drills"
  mapProp: ({ uid, id, name, url_path }) => ({ uid, id, name, url_path }),
  getItemSummary: (c) => c.name,
},
```

## A.5 Rendering in React Server Components — the central question

**What is documented** [V `docs/editor/data-and-rendering/server-components.md`]:

- Server-safe APIs are `<Render>` and `resolveAllData`. "All other Puck APIs, including the core `<Puck>` component, cannot run in an RSC environment."
- Three approaches: (1) keep components free of client-only code; (2) put client components in their own `"use client"` files and call them from `render` ("You must call the component, rather than passing it in directly. This will change in the future."); (3) **separate configs**: a client config for `<Puck>` and a server config for `<Render>`, sharing a `Config<Props>` type — "This approach can enable you to have different rendering behavior for a component for when it renders on the client or the server."
- The server config may drop editor-only keys but must keep the fields "required for render-time transforms like `richtext` and `slot`". If they are omitted, "rich text will be escaped as plain strings, and slot data will not be converted into nested components."
- "It's possible for Puck components to load their own data internally on the client, or on the server using React server components. This doesn't require any Puck configuration." [V `data-and-rendering/external-data-sources.md`]

**What the code does** [V `packages/core/bundle/rsc.tsx`, `components/ServerRender/index.tsx`, `components/SlotRender/server.tsx`]:

- The RSC entry exports `Render`, `resolveAllData`, `transformProps`, `migrate`, `walkTree`. Import from `@puckeditor/core/rsc` (or from `@puckeditor/core` in a server file, where the `react-server` condition selects the same build).
- `Render` is a plain synchronous function component. For each item it does `const Component = config.components[item.type]` and returns **`<Component.render {...renderProps} />`** — a React element, not a function call. So `render` may be an `async` Server Component, and React resolves it like any other; it can sit under `<Suspense>` and call `'use cache'` functions. [I] This follows from how RSC handles async components; it is not stated in the Puck docs and is the first thing the spike must prove under `cacheComponents: true`.
- **Unknown block types render nothing**: `if (!Component) return null` at the root, `if (!config.components[item.type]) return null` in slots. This matches PLAN §5.3 ("an unknown block renders nothing") without extra code.
- There is **no per-block error boundary and no validation**. A throwing block fails the page. We add both ourselves (C.1.5).
- Slots render through `SlotRender`, which wraps slot content in an element (`as ?? "div"`).
- Rich text on the server goes through `React.lazy` + `<Suspense>` + `@tiptap/html`'s `generateHTML` + `dangerouslySetInnerHTML`, and pulls `happy-dom` [V `components/RichTextEditor/lib/use-richtext-props.tsx`, `components/RichTextEditor/components/Render.tsx`]. [I] To keep that out of the storefront, leave rich-text fields out of the server config so the raw HTML string reaches our own component (A.7).
- Importing the RSC entry runs `logAgentMessage()`, which dynamically imports `@vercel/detect-agent` and, if it detects an AI coding agent in the environment, prints a console warning telling agents to read the package README [V `packages/core/lib/log-agent-message.ts`]. Harmless at runtime, but it is import-time work in a storefront bundle.
- The demo app shows the split per block: `apps/demo/config/blocks/Hero/server.tsx` is `{ fields: heroRenderFields, render: HeroComponent }`, with a separate `client` file, and `apps/demo/config/server.tsx` assembles the server config [V].

**`resolveAllData(data, config, metadata?)`** runs every `resolveData` once per node and returns new `Data` [V `functions/resolve-all-data.md`, `packages/core/lib/resolve-all-data.ts`]. We do **not** need it on the live site: blocks fetch their own data. Avoid `resolveData` for Magento data altogether, because in the editor its result is merged into the props and therefore **saved** — a product's name, price or stock would be frozen into the stored JSON, which PLAN §5.3 forbids [V `data-and-rendering/dynamic-props.md`: "the Puck state will update twice… reflected in the undo/redo history"; `external-data-sources.md` "Data syncing"].

**What the editor canvas does for data-driven blocks.** Three options:

| Option | How | Verdict |
|---|---|---|
| A. Client fetch in the editor render | The editor variant is a client component: it takes the stored references (`[{ sku, id, name }]`), fetches display data from `/editor/api/products/by-sku?skus=…` (editor session, store-scoped), shows a skeleton, then renders the **same presentational view** the server variant renders | **Recommended.** Nothing leaks into the payload; matches the docs' "load their own data internally on the client". The name snapshot gives an instant placeholder. |
| B. `resolveData` + `external` ("Data syncing" in the docs) | The editor fetches fresh data into props on load and on change | Rejected: resolved data is persisted, adds history entries, and resolver caches have an open race-condition bug (#1397) |
| C. Server Action returning rendered JSX | The editor posts `{ type, props }` to an action that renders the real Server Component and returns it | Highest fidelity, but one server round trip per edit, and unproven with Puck's canvas. Keep as a spike stretch goal [I] |

So each data-driven block is three small files plus a shared view:

```
view.tsx      presentational, no data fetching, no hooks that need the server → used by both
server.tsx    async Server Component: validate props → getProductsBySku() ('use cache') → <View/>
editor.tsx    "use client": fields + render that fetches via /editor/api → <View/>
schema.ts     Zod schema + TypeScript props type
```

Static blocks (Hero, USP bar, FAQ) need only `view.tsx` and can use it in both configs.

## A.6 The editor component

`<Puck>` props [V `docs/editor/api-reference/components/puck.md`]:

| Prop | Notes |
|---|---|
| `config`, `data` | Required. **`data` "cannot be changed once `<Puck>` has been mounted"** — to load another revision, remount with a new `key` |
| `onPublish(data)` | Fires from the built-in "Publish" header button |
| `onChange(data)` | Fires on every change — the hook for autosave and a dirty flag |
| `onAction(action, appState, prevAppState)` | Every dispatched action (`insert`, `set`, …) |
| `overrides` (Experimental) | Replace parts of the UI: `header`, `headerActions`, `fields`, `fieldTypes`, `drawer`, `drawerItem`, `outline`, `actionBar`, `componentOverlay`, `iframe`, `preview`, `puck` |
| `plugins` (Experimental) | Plugin rail entries; `legacySideBarPlugin`, `blocksPlugin`, `fieldsPlugin`, `outlinePlugin` ship in core |
| `iframe` | `{ enabled = true, waitForStyles = true, syncHostStyles = true }` |
| `viewports` | Array of `{ width, height?, label?, icon? }`; defaults are 360, 768, 1280 and full-width. Disabled when the iframe is disabled |
| `headerTitle`, `headerPath` | Text in the header |
| `permissions` | Global permissions |
| `initialHistory` | `{ histories, index, appendData? }` to restore undo history |
| `metadata` | Passed to every `render` and `resolveData` as `puck.metadata` — use it for store view, entity id, preview flags |
| `dictionary` | UI strings (0.23) |
| `ui`, `dnd`, `height`, `fieldTransforms`, `children` | Initial UI state; drag behaviour; layout height; value transforms on the canvas; compositional layout with `<Puck.Preview>`, `<Puck.Fields>`, `<Puck.Components>`, `<Puck.Outline>` |

**Save draft and Publish as separate actions.** Puck has one built-in action. Add the second through the `headerActions` override, reading the current data from `useGetPuck()` [V `overrides/header-actions.md`, `customize/internal-puck-api.md`; the pattern `onPublish(getPuck().appState.data)` is in `apps/demo/app/custom-ui/[...puckPath]/client.tsx`]:

```tsx
"use client";
import { Puck, Button, useGetPuck } from "@puckeditor/core";

function HeaderActions({ saveDraft, publish }: Props) {
  const getPuck = useGetPuck();
  return (
    <>
      <Button variant="secondary" onClick={() => saveDraft(getPuck().appState.data)}>Save draft</Button>
      <Button onClick={() => publish(getPuck().appState.data)}>Publish</Button>
    </>
  );
}

<Puck
  key={`${entityType}:${entityId}:${loadedRevision}`}
  config={editorConfig}
  data={draft}
  metadata={{ store, entityType, entityId }}
  onChange={scheduleAutosave}                 // debounce 2–3 s → PUT draft with lockVersion
  overrides={{ headerActions: () => <HeaderActions saveDraft={saveDraft} publish={publish} /> }}
/>
```

Returning only our two buttons (not `children`) drops the default Publish button [I]. `Button` is exported from core (the demo imports it) [V].

**Autosave** is not built in; `onChange` + debounce + our draft endpoint is the whole implementation [I]. Puck Cloud's paid "Pages" product is where Puck itself offers "built-in drafts, versions and data migrations" [V `data-and-rendering/save-and-render-pages.md`].

**Undo history** is built in and in memory: `usePuck().history` exposes `back`, `forward`, `hasPast`, `hasFuture`, `histories`, `index`, `setHistories`, `setHistoryIndex`; `initialHistory` restores it [V `api-reference/puck-api.md`]. It is lost on reload unless we persist it (for example to `sessionStorage`) [I].

**Preview.** (a) `ui.previewMode: "interactive"` switches the canvas from editing to a clickable preview [V `data-model/app-state.md`]. (b) The canvas shows only what the root `render` draws. The storefront header and footer are Server Components with Magento data, so the canvas cannot show the full page; PLAN's draft-mode link remains the way to see the real page [I]. (c) Viewport switching gives real responsive behaviour because the iframe has its own viewport width [V `customize/viewports.md`].

**Styling isolation and Tailwind v4.** The canvas is an iframe by default; Puck mirrors the host document's `<style>` and stylesheet `<link>` tags into it and waits for them to load (`syncHostStyles`, `waitForStyles`) [V `customize/styling.md`]. Consequences:

- The storefront's compiled Tailwind CSS reaches the canvas automatically, as long as the editor route's document includes the storefront stylesheet [I].
- Tailwind only emits classes it finds in source. Block options must map to literal class names (`{ sm: "gap-2", md: "gap-4" }`), never `` `gap-${n}` ``; Puck's own Tailwind v4 article recommends a static map, or a safelist text file pulled in with `@source` [V `blog/how-to-build-a-react-page-builder-puck-and-tailwind-4.md`].
- Editor chrome CSS: since 0.22 Puck injects its stylesheet at runtime; bundling `@puckeditor/core/puck.css` avoids a flash but "consider the impact on your production CSS bundle", and bundled editor styles are also mirrored into the iframe unless sync is off [V `customize/styling.md`]. Import it only in the editor route's layout, or rely on runtime injection [I]. `no-external.css` avoids the external font import [V].
- Extra stylesheets or fonts inside the iframe go through the `iframe` override (`({ children, document }) => …`); there is no declarative option yet (#1515 open) [V].
- Open dev-only bug: Tailwind classes stop applying in the canvas after hot reload under Turbopack until a full refresh (#1026) [V].

**Editor route rules for this stack** [I unless marked]:

- Enter and leave the editor with full page loads, not `<Link>`. With `cacheComponents: true` Next keeps the previous route inside `<Activity mode="hidden">`; that is the mechanism behind #1865 [V issue text]. 0.24.1 fixes the known crash, but an editor that is hidden and revealed is an untested state.
- The editor page is fully dynamic (reads the session cookie, fetches the draft uncached) and lives outside the cached storefront layout tree — its own route group with its own root layout, so no storefront header/footer and no accidental `cookies()` in a shared shell (PLAN rule 3.1.7).

## A.7 Rich text

**Native.** Since 0.21 Puck has a `richtext` field built on Tiptap 3 [V `fields/richtext.md`, `components-and-fields/rich-text-editing.md`]:

- Included extensions: Blockquote, Bold, BulletList, Code, CodeBlock, Document, HardBreak, Heading, HorizontalRule, Italic, ListItem, ListKeymap, Link, OrderedList, Paragraph, Strike, Text, TextAlign, Underline. Each can be disabled or configured through `options` (`{ codeBlock: false, heading: { levels: [2, 3, 4] } }`); more can be added with `tiptap.extensions`; the toolbar is customised with `renderMenu` / `<RichTextMenu>`; `contentEditable: true` edits inline on the canvas.
- **It stores an HTML string**: the sync hook calls `editor.getHTML()` and passes that to `onChange` [V `components/RichTextEditor/lib/use-synced-editor.ts`]. The renderer also accepts a ProseMirror JSON doc as input, but the field does not emit one [V `components/RichTextEditor/components/Render.tsx`].
- Rendering is `generateHTML` → `dangerouslySetInnerHTML`, with no sanitising step in that component [V same file]; #1859 "RichText fallback use dangerouslySetInnerHTML" is open [V].
- It is the youngest part of Puck and the buggiest: #1895, #1849, #1797 open; #1865, #1805, #1894 recently closed [V].

**Custom field with our own Tiptap or Lexical** (`type: "custom"`) is possible and would let us store ProseMirror/Lexical JSON, but we would rebuild the toolbar, inline editing and focus handling that the native field already has [I]. Current versions: `@tiptap/core` 3.34.0, `lexical` 0.53.0, both MIT [V npm].

**Recommendation [I].** Use the native `richtext` field in the **editor** config with a restricted extension set, and store HTML. On the live site, leave that field out of the **server** config so our `RichText` block receives the raw string, then run it through the same sanitise-and-map pipeline PLAN §5.6 already needs for product and category descriptions (allow-list of tags and attributes, links and images mapped to components). One HTML renderer, no Tiptap or happy-dom in the storefront bundle, and sanitising happens on our side at render and again as a publish-time check. Revisit JSON storage only if structured rich text (embedded product links, footnotes) becomes a requirement.

## A.8 Image field

No media field or media library ships with Puck; build a `custom` field [V field list in `llms.txt`; `fields/custom.md`]:

```tsx
image: {
  type: "custom",
  label: "Image",
  render: ({ field, value, onChange }) => (
    <FieldLabel label={field.label ?? "Image"}>
      <ImageInput
        value={value as ImageRef | null}          // { path, width, height, alt }
        onUpload={async (file) => {
          const body = new FormData();
          body.append("file", file);
          const res = await fetch("/editor/api/media", { method: "POST", body });
          if (!res.ok) throw new Error((await res.json()).message);
          const { path, width, height } = await res.json();
          onChange({ path, width, height, alt: "" });
        }}
        onAltChange={(alt) => onChange({ ...(value as ImageRef), alt })}
        onClear={() => onChange(null)}
      />
    </FieldLabel>
  ),
},
```

Store a path relative to Magento's media root (`wysiwyg/content/2026/11/hero-3f9a1c.jpg`), plus intrinsic `width`/`height` (to reserve space) and `alt`. The storefront image loader turns the path into a URL; the stored JSON never contains a host name [I]. The Magento side of the upload is B.8.

## A.9 Localisation and store views

- **Editor UI strings:** the `dictionary` prop (0.23) translates Puck-owned strings and can change at runtime; labels we define (component labels, field labels, category titles, viewport labels) are translated by building the config per locale [V `customize/localization.md`, `api-reference/dictionary.md`].
- **Content:** Puck has **no** concept of locale, translation, or multiple variants of one document. One `Data` object is one document [V absence across the docs index; `Data` model].
- So store views are entirely Magento's job: one CMS page (or block) per store view where content differs, each with its own document (B.10). The editor session carries the store view, used for picker queries, preview data and currency. A "copy content from another page" action is ours to build later [I].

## A.10 Limitations, pain points, and fallbacks

Limitations that matter here [V unless marked]:

1. Pre-1.0; `overrides` and `plugins` are experimental; minor releases change default UI and behaviour (A.1).
2. Editor is client-only; data-driven blocks need a second render path (A.5).
3. `external` is single-select and unpaginated (A.4).
4. `resolveData` output is persisted and adds history entries; resolver caches have a known race (#1397); a slow `resolveData` on a slot parent can crash children (#1896).
5. No drafts, versions, autosave, locking or collaboration in the open-source package (they are in paid Puck Cloud). Two editors on one page overwrite each other unless we add optimistic locking [I].
6. No media library, no link picker, no content localisation.
7. `data` is immutable after mount.
8. Rich text is new and has open sync bugs (A.7).
9. Slot content remounts on re-render in `<Render>` (#1885) — affects client state inside slots, including on the live site if a client parent re-renders.
10. The canvas wraps each block in a div (unless `inline`) and slots in an element, so editor and live DOM differ slightly; CSS that depends on direct-child selectors can look different [V `component-config.md` `inline`; `SlotRender`].
11. Supply chain: `@puckeditor/cli` is depended on as `latest`; commit a lockfile and consider a pnpm override to pin it [V npm; I for the mitigation].
12. The project is increasingly oriented to Puck Cloud and AI features (most 2026 blog posts and a large docs section) [V `llms.txt`]. The MIT core is unaffected today; watch the direction.

Fallbacks (versions from npm on 2026-11-19 [V]; assessments [I]):

- **Payload CMS** (`payload` 3.94.0, MIT). Separate app with its own database; blocks edited in forms with live preview rather than drag-and-drop on the page. Brings drafts, versions, media and roles; costs a second service, a second login and a separate URL/cache-tag integration (PLAN §5.5).
- **Craft.js** (`@craftjs/core` 0.2.12, MIT, last published 2025-02-14). A lower-level toolkit for building an editor yourself; you write the panels, fields and serialisation. Stale release history; more work than Puck for the same result.
- **GrapesJS** (`grapesjs` 0.23.9, BSD-3-Clause). Mature HTML/CSS page builder that outputs markup and styles, not a tree of our React components. That is Page Builder's model again and defeats the design-system goal.
- **Plasmic** (`@plasmicapp/loader-nextjs` 2.0.31, MIT loader; hosted studio). Visual builder with registered code components; content lives in Plasmic's service (or codegen). Strong editor, but a second system of record and a vendor.
- **Builder.io** (`@builder.io/sdk-react` 5.4.6; hosted SaaS). Polished editor with scheduling and targeting; content in Builder's cloud, per-seat pricing, its own preview and cache integration. Not "one backend".
- **Makeswift** (`@makeswift/runtime` 0.29.3, MIT runtime; hosted builder). Closest to Puck in feel, with registered React components; hosted content, and its peer range is `next ^15.0.0` — Next 16 is not in range as of the 2026-11-10 release [V npm].

---

# Half B — Magento 2.4.9

## B.1 Schema, custom columns, data interfaces, repositories

**Tables** [V `module-cms/etc/db_schema.xml`]:

- `cms_page`: `page_id` smallint PK, `title`, `page_layout`, `meta_keywords`, `meta_description`, `identifier` varchar(100), `content_heading`, `content` mediumtext, `creation_time`, `update_time`, `is_active`, `sort_order`, layout/theme columns, `meta_title`. Index on `identifier` (not unique), fulltext on title/meta/identifier/content.
- `cms_block`: `block_id` smallint PK, `title`, `identifier` varchar(255), `content` mediumtext, `creation_time`, `update_time`, `is_active`. Index on `identifier` (not unique).
- `cms_page_store`, `cms_block_store`: link tables `(page_id|block_id, store_id)`, FK cascade both ways.
- IDs are signed `smallint` (max 32 767). Any side table must use the same type for a foreign key.

**How a module adds columns.** Declare the same table name in the module's own `etc/db_schema.xml` with only the new columns, and generate `etc/db_schema_whitelist.json` (`bin/magento setup:db-declaration:generate-whitelist --module-name=…`). Core does this in `module-page-builder/etc/db_schema.xml`, which adds `is_pagebuilder_enabled` to `catalog_eav_attribute` [V]. No module in `vendor/` extends `cms_page` or `cms_block` [V grep over `vendor/*/*/etc/db_schema.xml`]. Declarative schema supports `mediumtext`, `longtext` and `json` column types [V `framework/Setup/Declaration/Schema/etc/types/texts/`].

**Data interfaces.** `Magento\Cms\Api\Data\PageInterface` and `BlockInterface` are plain interfaces: fixed getters/setters, **no `ExtensibleDataInterface`, no `getExtensionAttributes()`** [V `module-cms/Api/Data/PageInterface.php`, `BlockInterface.php`]. Extension attributes are therefore not available for CMS entities. A custom column is reachable in PHP only as model data (`$page->getData('x')`).

**Persistence.** Both resource models delegate to EntityManager (`$this->entityManager->save($object)`) [V `module-cms/Model/ResourceModel/Page.php`, `Block.php`]. The update path is:

- `UpdateMain::execute` takes `$hydrator->extract($entity)` — for CMS that is `$entity->getData()` [V `framework/EntityManager/Operation/Update/UpdateMain.php`, `framework/EntityManager/AbstractModelHydrator.php`, hydrator registration in `module-cms/etc/di.xml`].
- `UpdateRow::prepareData` walks **every column of the table**: if the data has a value it is written; **else if the column is nullable it is written as `NULL`**; non-nullable columns without a value are left alone [V `framework/EntityManager/Db/UpdateRow.php` lines 50–63].
- So any nullable column that is missing from the model's data at save time is erased.

Whether a custom column is missing depends on the caller:

| Caller | What happens to a nullable custom column |
|---|---|
| Admin **page** form save | `Save` controller does `$model->setData($data)` with the form post (this replaces all model data), then `pageRepository->save()`. The repository preference is `PageRepository\ValidationComposite`, whose `save()` re-loads the page and merges the posted data over it (`hydrate(getById(id), extract($page))`). **Preserved.** [V `module-cms/Controller/Adminhtml/Page/Save.php`, `Model/PageRepository/ValidationComposite.php`, `etc/di.xml` line 18] |
| Admin **block** form save | `Save` controller loads the block via the repository, `setData($data)` with the form post, `blockRepository->save()`. `BlockRepository::save` re-hydrates only when the model has **no** original data; a loaded model has it, so no merge happens. The update writes `NULL` to every nullable column not in the form. **Erased.** [V `module-cms/Controller/Adminhtml/Block/Save.php`, `Model/BlockRepository.php`] |
| REST `PUT /V1/cmsPage/:id`, `/V1/cmsBlock/:id` | The object is built fresh from JSON, then merged over the stored row. **Preserved.** [V same repository code] |

This is asymmetric and accidental, and it has not been run — the spike should confirm it with one real block save. It is reason enough not to hang content on these tables: **use a side table written only by the content module** (C.1.1). A side table also keeps megabytes of JSON out of `SELECT *` on the CMS grids and out of the fulltext index.

**What the repositories validate** [V]:

- Page: identifier format `^[a-z0-9][a-z0-9_\/-]+(\.[a-z0-9_-]+)?$` and not numeric-only (`ResourceModel/Page::_beforeSave`); identifier must not equal a frontend route front name (`PageRepository::validateRoutesDuplication`); layout-update rules; `content` is checked by the WYSIWYG HTML validator when it changes (`Model/Page::beforeSave`); design-field changes need `Magento_Cms::save_design` (`Model/Page/Authorization.php`, enforced for REST by `Observer/PageAclPlugin` registered in `etc/webapi_rest/di.xml`). **There is no identifier-per-store uniqueness check in the page resource**; uniqueness comes only from URL rewrites (B.4).
- Block: identifier unique per store (`ResourceModel/Block::getIsUniqueBlockToStores`); content must not reference itself; WYSIWYG HTML validation on change (`Model/Block::beforeSave`).

## B.2 CMS GraphQL

Files [V `module-cms-graph-ql/`]: `etc/schema.graphqls`, `Model/Resolver/Page.php`, `Model/Resolver/Blocks.php`, `Model/Resolver/DataProvider/Page.php`, `DataProvider/Block.php`, `Model/Resolver/Page/Identity.php`, `Block/Identity.php`, plus `ResolverCacheIdentity` classes.

- `cmsPage(identifier)` → `DataProvider\Page::getDataByPageIdentifier($identifier, $storeId)`; `cmsPage(id)` (deprecated) → `getDataByPageId($id)`. Both end in the **private** `convertPageData()`, which throws for inactive pages and returns an array with `url_key`, `title`, `content`, `content_heading`, `page_layout`, `meta_*`, **`page_id`**, `identifier`.
- **`content` goes through the widget filter**: `$this->widgetFilter->filter($page->getContent())` for pages, `filterDirective($block->getContent())` for blocks, where the filter is `Magento\Widget\Model\Template\FilterEmulate` (template directives such as `{{widget …}}`, `{{media …}}`) [V `DataProvider/Page.php`, `DataProvider/Block.php`, `module-widget/Model/Template/FilterEmulate.php`]. Confirms PLAN §5.3: JSON must not live in `content`.
- `cmsBlocks(identifiers)` looks each one up through `BlockRepository::getList` filtered by identifier (or numeric id), store `IN (current, 0)` and `is_active`; a missing block becomes a per-item GraphQL error. Each item array carries **`block_id`**, `identifier`, `title`, `content`.
- `update_time` is not exposed for pages or blocks.

**Adding fields.** Because the provider's array already carries `page_id` / `block_id`, the cleanest extension is a **field-level resolver** in our own module's `schema.graphqls`; the resolver receives the parent array as `$value`:

```graphql
type CmsPage {
    blocks_json: String @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\BlocksJson")
    blocks_version: Int @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\BlocksVersion")
    updated_at: String  @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\UpdatedAt")
}
```

Magento merges type definitions across modules, so this extends `CmsPage` without touching core [I — standard practice; `module-catalog-cms-graph-ql/etc/schema.graphqls` extends `CategoryInterface` the same way [V]]. The alternative, an after-plugin on the two public data-provider methods, also works but puts the JSON into the resolver result cache (below) and computes it even when not requested [I]. The same field resolvers serve the `route` query, because for CMS pages `route` calls the same `getDataByPageId` (B.4) [V].

**Cache identity and tags for GET caching** [V]:

- `cmsPage` is declared `@cache(cacheIdentity: "Magento\\CmsGraphQl\\Model\\Resolver\\Page\\Identity")`, which returns `['cms_p', 'cms_p_<page_id>']`. `cmsBlocks` uses `Block\Identity`, returning `'cms_b'` plus `cms_b_<block_id>` and `cms_b_<identifier>` for each item.
- Mechanism: `Magento\GraphQlCache\Model\Plugin\Query\Resolver::afterResolve` runs after **any** resolver whose field has a cache annotation and, for GET requests, adds the identity's tags to the response (`CacheableQueryHandler::handleCacheFromResolverResponse`); a field without an identity on a GET, or any POST, makes the response uncacheable [V `module-graph-ql-cache/Model/Plugin/Query/Resolver.php`, `Model/CacheableQueryHandler.php`]. Nested fields can therefore carry their own `@cache(cacheIdentity:)`.
- Our added scalar fields need no annotation of their own: the parent query already tags the response with the page or block tag.
- Separately, 2.4.9 caches the *resolver results* of `Resolver\Page` and `Resolver\Blocks` in the application cache (`Magento_GraphQlResolverCache`), keyed by store, currency, customer group and login state, tagged `cms_p_<id>` / `cms_b_<id>`, and invalidated by an observer on `clean_cache_by_tags` [V `module-cms-graph-ql/etc/graphql/di.xml`, `etc/di.xml`, `module-graph-ql-resolver-cache/etc/events.xml`]. A field-level resolver is outside that cache, so the published JSON is always read fresh from our table [I].

## B.3 What a save emits

Page save, in order [V `framework/EntityManager/Observer/BeforeEntitySave.php`, `AfterEntitySave.php`, `framework/Model/AbstractModel.php`, `module-cms/etc/events.xml`, `module-cms/Model/Page.php`]:

1. `model_save_before`, `cms_page_save_before` (from `beforeSave()`, called by the EntityManager "before save" observer).
2. Row update, then store-link handlers.
3. `afterSave()`: `cleanModelCache()` cleans the application cache by the model's general tag (`cms_p`); then `model_save_after`, **`clean_cache_by_tags`** (object = the page), **`cms_page_save_after`**.
4. On commit: `model_save_commit_after`, `cms_page_save_commit_after`.

- `clean_cache_by_tags` observers resolve tags through `Magento\Framework\App\Cache\Tag\Strategy\Identifier`, i.e. `$object->getIdentities()` [V `framework/App/Cache/Tag/Strategy/Identifier.php`]. Page → `['cms_p_<id>']`; block → `['cms_b_<id>', 'cms_b_<identifier>']` [V `module-cms/Model/Page.php::getIdentities`, `Model/Block.php::getIdentities`]. Listeners in 2.4.9: Varnish purge (`module-cache-invalidate`), built-in FPC (`module-page-cache`), GraphQL resolver cache, layout cache [V the four `events.xml` files]. PLAN §3.4's bridge listens to the same event, so its tags are exactly these.
- `cms_page_save_after` is also where URL rewrites are regenerated (B.4).
- Block save is the same sequence with prefix `cms_block`.

**What a block save invalidates.** Only its own two tags. There is no code that finds pages embedding the block. In Luma that works because a rendered page carries the tags of every block on it (`Magento\Cms\Block\Block::getIdentities`, `Block\Widget\Block::getIdentities`) [V]. In GraphQL, a page whose HTML embeds a block through a widget is tagged only `cms_p`/`cms_p_<id>` — the embedded block's tag is not added. For us this means: any storefront render that reads a CMS block must tag itself `cms_b_<id>` (our own `cacheTag` call), and any Magento GET response that includes block content must carry that tag (B.9) [I].

**Consequence for the side-table design.** Saving a draft touches only our table → no event, no tag, nothing changes for visitors. Publishing must emit the tag explicitly: load the page/block model and `dispatch('clean_cache_by_tags', ['object' => $model])` (and `cleanModelCache()` for the application cache). No need to re-save the CMS entity [I].

## B.4 URL rewrites, the `route` query, home and no-route

**Generation** [V `module-cms-url-rewrite/`]:

- `Observer/ProcessUrlRewriteSavingObserver` listens to `cms_page_save_after` and regenerates rewrites only when `identifier` or `store_id` changed (or `rewrites_update_force` is set): it deletes the page's existing rows and inserts new ones.
- `Model/CmsPageUrlRewriteGenerator` creates one `url_rewrite` row **per store view**: `entity_type = 'cms-page'`, `request_path = identifier`, `target_path = cms/page/view/page_id/<id>`, `is_autogenerated = 1`. A page assigned to "All Store Views" (store 0) gets a row for every store.
- An empty URL key is filled from the title (plugins on the repository and the resource model). Deleting a page deletes its rewrites.

**Uniqueness and scoping** [V]:

- `url_rewrite` has a unique constraint on `(request_path, store_id)` (`module-url-rewrite/etc/db_schema.xml`, `URL_REWRITE_REQUEST_PATH_STORE_ID`). It covers products, categories and CMS pages together. A clash raises `UrlAlreadyExistsException` ("URL key for specified store already exists.") from `module-url-rewrite/Model/Storage/DbStorage.php`.
- This is the **only** thing preventing two CMS pages with the same identifier in one store. Two pages with the same identifier in *different* stores are allowed — that is how per-store-view content is done.
- The identifier must not equal a frontend route front name such as `checkout` or `customer` (B.1).
- PLAN §5.3 "the URL rewrite table rejects duplicate paths" holds [V]. Because the observer runs inside the save, the clash surfaces as a failed page save [I].

**`route(url)`** [V `module-url-rewrite-graph-ql/Model/Resolver/Route.php`, `AbstractEntityUrl.php`, `etc/schema.graphqls`; `module-cms-url-rewrite-graph-ql/`]:

- Looks up `url_rewrite` by request path and the **current store id**, follows redirects, then asks the entity data provider for the type. For CMS it is `CmsUrlRewriteGraphQl\Model\DataProvider\UrlRewrite\Page`, which calls `getDataByPageId($id)` and adds `type_id`. The result is a `CmsPage` (it implements `RoutableInterface`) with `type: CMS_PAGE`, `relative_url`, `redirect_code`, and every `CmsPage` field — including ours.
- An inactive page makes the provider throw `NoSuchEntityException`, which `Route` turns into `null`.
- Cache identity: `CmsUrlResolverIdentity` → `['cms_p', 'cms_p_<id>']`.

**Home page** [V]:

- `HomePageUrlLocator` maps `route(url: "/")` to the configured home identifier (`web/default/cms_home_page`, store scope), so **`route(url: "/")` returns the home `CmsPage` directly**. No separate lookup is needed in the proxy.
- `storeConfig { cms_home_page, cms_no_route, no_route, front, cms_no_cookies }` exposes the raw config values (`module-cms-graph-ql/etc/schema.graphqls`, `etc/graphql/di.xml`). Defaults: `home`, `no-route`, `cms/noroute/index`, `cms`, `enable-cookies` (`module-cms/etc/config.xml`). The home value may be stored as `identifier|page_id`; core splits on `|` (`HomePageUrlLocator::HOME_PAGE_URL_DELIMITER`), and the storefront should too.
- The home page also has an ordinary rewrite, so `/home` resolves as well. [I] The proxy should 301 `/<cms_home_page>` to `/`.
- `Magento\Cms\Api\GetUtilityPageIdentifiersInterface` returns the home, no-route and no-cookies identifiers (used by the sitemap to skip them) [V `module-cms/Model/GetUtilityPageIdentifiers.php`]. [I] The storefront's 404 page reads `cmsPage(identifier: <cms_no_route>)` and renders its block tree with a 404 status.

## B.5 Admin: button, hiding the WYSIWYG, ACL

**"Edit visually" button.** The forms declare buttons in UI component XML [V `module-cms/view/adminhtml/ui_component/cms_page_form.xml`, `cms_block_form.xml`]:

```xml
<settings>
  <buttons>
    <button name="save" class="Magento\Cms\Block\Adminhtml\Page\Edit\SaveButton"/>
    <button name="delete" class="Magento\Cms\Block\Adminhtml\Page\Edit\DeleteButton"/>
    <button name="back" class="Magento\Cms\Block\Adminhtml\Page\Edit\BackButton"/>
  </buttons>
```

A button class implements `ButtonProviderInterface::getButtonData()` and returns `label`, `class`, `on_click`, `sort_order`; core's `DeleteButton` returns an empty array for a page that has no id yet [V `module-cms/Block/Adminhtml/Page/Edit/DeleteButton.php`, `GenericButton.php`]. Our module ships its own `view/adminhtml/ui_component/cms_page_form.xml` and `cms_block_form.xml` containing only an extra `<button name="edit_visually" class="Shubo\Content\Block\Adminhtml\Page\Edit\EditVisuallyButton"/>`; UI component XML merges by name [I — standard]. The button shows only for saved entities and only if the admin has the edit resource; `on_click` opens the admin launch controller in a new tab (B.6).

**Hiding or disabling the editor field.**

- Page Builder replaces the WYSIWYG globally through a DI preference: `Magento\Ui\Component\Form\Element\Wysiwyg` → `Magento\PageBuilder\Component\Form\Element\Wysiwyg`, active when `cms/pagebuilder/enabled` is on (default scope only), and skipped for a field whose `wysiwygConfigData.is_pagebuilder_enabled` is `false` [V `module-page-builder/etc/di.xml`, `Component/Form/Element/Wysiwyg.php`, `Model/Config.php`, `etc/adminhtml/system.xml`].
- The WYSIWYG itself is controlled by `cms/wysiwyg/enabled` (`enabled` / `hidden` / `disabled`) [V `module-cms/Model/Wysiwyg/Config.php`].
- Both CMS form data providers extend `ModifierPoolDataProvider`, whose `getMeta()` runs a modifier pool [V `module-cms/Model/Page/DataProvider.php`, `Model/Block/DataProvider.php`, `module-ui/DataProvider/ModifierPoolDataProvider.php`]. No pool is configured for them in `module-cms/etc/adminhtml/di.xml` [V].
- [I] Recommended: an `afterGetMeta` plugin (or a configured modifier) on each data provider that, when a content document exists for the entity, sets the `content` field to hidden/disabled and adds a notice "This page is edited visually". Leave `cms_page.content` empty for such pages. Once every page uses blocks, switch `cms/pagebuilder/enabled` off (PLAN §5.6).

**ACL** [V `module-cms/etc/acl.xml`, controller `ADMIN_RESOURCE` constants, `etc/webapi.xml`]:

| Resource | Covers |
|---|---|
| `Magento_Cms::page` | Page grid; REST GET |
| `Magento_Cms::save` (child of `page`) | Open the edit form, save, inline edit, mass enable/disable; REST POST/PUT |
| `Magento_Cms::save_design` (child of `save`) | Change layout/theme fields |
| `Magento_Cms::page_delete` | Delete |
| `Magento_Cms::block` | **Everything** for blocks: grid, edit, save, delete; all block REST routes |
| `Magento_Cms::media_gallery` → `Magento_MediaGalleryUiApi::upload_assets` etc. | WYSIWYG image browser; Media Gallery actions [V `module-media-gallery-ui-api/etc/acl.xml`] |

There is **no publish resource** in Open Source (publishing/staging ACLs belong to Adobe Commerce). The content module defines its own (C.1.3).

## B.6 Authentication for the editor round-trip

Facts [V]:

- REST ACL: `Magento\Webapi\Controller\Rest\RequestValidator::checkPermissions` calls `$this->authorization->isAllowed($route->getAclResources())` for the current user context; the role is found by `(userId, userType)` in `Magento\Webapi\Model\WebapiRoleLocator`; `Magento\Framework\Authorization\Policy\Acl::isAllowed($roleId, $resourceId)` is the underlying check and can be called for **any** role id [V `module-webapi/Controller/Rest/RequestValidator.php`, `Model/WebapiRoleLocator.php`, `framework/Authorization/Policy/Acl.php`].
- **Admin tokens and 2FA.** `Magento_TwoFactorAuth` re-points `POST /V1/integration/admin/token` to its own service, which validates the credentials and then **always throws** ("Please use the 2fa provider-specific endpoints to obtain a token", or a configuration-required message). A token is obtained from, for example, `POST /V1/tfa/provider/google/authenticate` with `username`, `password` and `otp` (anonymous route) [V `module-two-factor-auth/etc/webapi.xml`, `etc/di.xml`, `Model/AdminAccessTokenService.php`, `Api/GoogleAuthenticateInterface.php`]. Admin token lifetime defaults to 4 hours (`oauth/access_token_lifetime/admin`) [V `module-integration/etc/config.xml`].
- **Integration tokens.** Using an integration's access token as a plain Bearer token is off unless `oauth/consumer/enable_integration_as_bearer` is set (no default in `config.xml`, so false); otherwise requests must be OAuth 1.0a-signed [V `module-integration/Model/Config/AuthorizationConfig.php`, `Model/Validator/BearerTokenValidator.php`, `etc/adminhtml/system.xml`, `etc/config.xml`].
- A webapi route may declare `<resource ref="anonymous"/>` and do its own authentication inside the service (the 2FA routes do exactly this) [V].

Options:

| Option | Assessment |
|---|---|
| (b) Admin user token | **Rejected.** With 2FA on, the storefront would have to collect the admin's password and OTP; that puts admin credentials on the storefront, breaks "click a button in admin", and the token expires after 4 hours. Turning 2FA off for this is not acceptable. |
| (a) Signed link → storefront session; saves use an integration token and "pass the admin user id" | Sound shape, one weakness: Magento would be trusting an admin id supplied by the storefront. Anyone holding the integration token could act as any admin. |
| (c) Custom endpoint validating an HMAC payload | Sound for authenticating the storefront, but a stateless HMAC grant cannot be single-use or revoked, and Magento still needs to know which admin is acting. |

**Recommendation: (a) and (c) combined, with Magento as the authority on who the admin is.** Magento issues the editor session and re-checks the admin's permissions on every call; the storefront only relays an opaque token. Step by step in C.1.4. In short:

1. Admin clicks the button → an adminhtml controller (normal admin session, form key, ACL) creates a one-time **entry code** bound to admin user, entity and store view, and redirects the new tab to the storefront.
2. The storefront exchanges the code server-to-server for an **editor session token** issued by Magento, stores it in a sealed httpOnly cookie, and redirects to a clean editor URL.
3. Every editor call goes storefront-server → Magento custom REST with two credentials: proof that the caller is the storefront (integration token *or* HMAC signature) and the editor session token. Magento loads the session, checks it is live, loads the admin user, checks `is_active`, and checks the specific ACL resource for that admin's role with `Policy\Acl::isAllowed`.

Storefront-to-Magento credential: either (i) an integration with resource `Shubo_Content::storefront_api`, used as Bearer — requires switching on `enable_integration_as_bearer`, which is global; or (ii) `anonymous` routes plus an HMAC-SHA256 header over `timestamp + method + path + sha256(body)` with a shared secret, the same scheme PLAN §3.4 already uses in the other direction for the revalidation webhook. **(ii) is preferred**: no global setting changes, one signing scheme for both directions, and the secret never leaves the two servers [I]. If the storefront already uses a bearer integration token for other server-side calls, (i) is equally fine.

## B.7 Saving through REST

Core contracts [V `module-cms/etc/webapi.xml`]:

| Route | Service | ACL |
|---|---|---|
| `GET /V1/cmsPage/:pageId`, `GET /V1/cmsPage/search` | `PageRepositoryInterface::getById` / `getList` | `Magento_Cms::page` |
| `POST /V1/cmsPage`, `PUT /V1/cmsPage/:id` | `save` | `Magento_Cms::save` |
| `DELETE /V1/cmsPage/:pageId` | `deleteById` | `Magento_Cms::page_delete` |
| `GET/POST/PUT/DELETE /V1/cmsBlock…` | `BlockRepositoryInterface` | `Magento_Cms::block` (all verbs) |

Do custom fields pass through? **No.**

- Input: `ServiceInputProcessor::_createFromArray` builds the object by finding a getter and setter on the **interface** for each JSON property; a property with no getter raises `"%fieldName" is not supported. Correct the field name and try again.` [V `framework/Webapi/ServiceInputProcessor.php`, `_createFromArray` and `processInputErrorForNestedSet`]. With no extension attributes on the CMS interfaces there is no sanctioned place for extra data.
- Output is likewise built from the interface's getters, so a custom column would not be returned [I — same reflection mechanism].
- Side note: string properties of data objects are rejected if they contain a `<script>…</script>` pair (`validateParamsValue`) [V same file]. It applies to nested object properties, not to top-level scalar parameters, but an Embed block should store a provider and an id, never raw script, regardless.

**A dedicated endpoint family is cleaner and is required** for draft, publish, discard, revisions, optimistic locking and per-admin ACL checks — none of which the core contracts model. Routes and payloads in C.1.3. Settings that already belong to the CMS entity (title, URL key, meta, store views, active) stay in Magento's own form and core routes; the editor does not write them.

## B.8 Media

How admin upload works [V]:

- WYSIWYG: `cms/wysiwyg_images/upload` → `Magento\Cms\Controller\Adminhtml\Wysiwyg\Images\Upload` (ACL `Magento_Cms::media_gallery`) → `Magento\Cms\Model\Wysiwyg\Images\Storage::uploadFile($targetPath, $type)`: checks the directory is allowed, restricts extensions, checks MIME, allows renaming on collision, saves under the media `wysiwyg` root (`Wysiwyg\Config::IMAGE_DIRECTORY = 'wysiwyg'`), then creates a thumbnail. It reads a multipart file field named `image` and the current folder from the **admin session**.
- New Media Gallery: `Magento\MediaGalleryUi\Controller\Adminhtml\Image\Upload` (ACL `Magento_MediaGalleryUiApi::upload_assets`) → `MediaGalleryUi\Model\UploadImage::execute` → the same `Storage::uploadFile`. `module-media-gallery-api/Api` has services for assets, keywords, directories and search, **but no upload service**.
- Allowed types for CMS: **jpg, jpeg, png, gif** only (`module-cms/etc/di.xml`, `Storage` `extensions.allowed` / `image_allowed`). No WebP, AVIF or SVG.

REST / GraphQL upload in Open Source: **none**. No `webapi.xml` or `schema.graphqls` under `vendor/magento` mentions upload [V case-insensitive grep across `*/etc/webapi.xml` and `*/etc/schema.graphqls`]. The nearest thing is product media, `POST /V1/products/:sku/media`, which takes base64 through `Magento\Framework\Api\Data\ImageContentInterface` (`base64_encoded_data`, `type`, `name`) [V `module-catalog/etc/webapi.xml`, `framework/Api/Data/ImageContentInterface.php`]. Magento's REST layer has no multipart handling of its own; base64-in-JSON is the house pattern [I].

**Simplest safe custom endpoint [I, built on verified parts]:** `POST /V1/shubo-content/media` taking an `ImageContentInterface`.

1. Auth as in B.6; require `Magento_Cms::media_gallery` for the acting admin.
2. Validate with `Magento\Framework\Api\ImageContentValidator`: it base64-decodes strictly, runs `getimagesizefromstring`, requires the detected MIME to equal the declared type and to be on the allow-list (jpg/jpeg/gif/png by default; constructor argument `allowedMimeTypes` extends it), and rejects names containing `\ / ? * : " ; < > ( ) | { }` [V `framework/Api/ImageContentValidator.php`]. Add `image/webp` (and AVIF if the PHP build's `getimagesize` recognises it) through DI. **Do not allow SVG.**
3. Enforce a size cap (for example 8 MB decoded) and a pixel cap (for example 6000 px on the long edge) before writing.
4. Ignore the client's file name for the path: write to `wysiwyg/content/<yyyy>/<mm>/<slug>-<8 hex of content hash>.<ext>` where `<ext>` comes from the detected MIME. Never accept a client-supplied directory.
5. Write through the media directory's `WriteInterface` (so remote storage drivers keep working), not raw file functions.
6. Return `{ path, width, height, mime, size }`; `path` is relative to the media root.
7. Optionally register the asset with the Media Gallery (`SaveAssetsInterface`) so it appears in the admin gallery.

Transport: browser → storefront Route Handler (multipart) → base64 JSON → Magento. Base64 adds a third to the size, and the hosting platform's function request-body limit applies to the first hop — to be checked on Vercel before promising large hero uploads (C.2).

## B.9 Category and product content blocks

**Category** [V]:

- `module-catalog-cms-graph-ql/etc/schema.graphqls` adds `cms_block: CmsBlock` to `CategoryInterface`, resolved by `CatalogCmsGraphQl\Model\Resolver\Category\Block`: it reads the category's `landing_page` value (a block id), and calls `BlockProvider::getBlockById($blockId, $storeId)` — the same provider as `cmsBlocks`, so the returned array has `block_id` and our `CmsBlock` field resolvers work unchanged. It does not look at `display_mode`.
- `landing_page` is an `int`, `select`, store-scoped category attribute labelled "CMS Block", source model `Magento\Catalog\Model\Category\Attribute\Source\Page` (`module-catalog/Setup/CategorySetup.php`). `display_mode` values are `PRODUCTS`, `PAGE`, `PRODUCTS_AND_PAGE` (`module-catalog/Model/Category.php`).
- Both attributes are exposed on `CategoryInterface` automatically: `CatalogGraphQl\Model\Config\CategoryAttributeReader` adds every category attribute except a short banned list, and neither is on it.
- **Gap:** the `cms_block` field has no `@cache(cacheIdentity:)`. A GET-cached category response that includes block content is tagged only with category tags, so publishing the block does not purge it from Varnish. Two fixes [I]: (a) redeclare the field in our schema with an identity returning `cms_b_<id>`; or (b) query only `cms_block { identifier }` with the category and fetch the content with `cmsBlocks`, which is tagged correctly. (b) needs no schema override and matches PLAN's "separate documents" habit; prefer it.
- Whether the storefront shows the block is its own decision; use `display_mode` to choose between grid only, block only, or both [I].

**Product** [V + I]:

- **Yes, a reusable source model exists:** `Magento\Catalog\Model\Category\Attribute\Source\Page`. Despite the name it lists CMS **blocks** — it is built on `Magento\Cms\Model\ResourceModel\Block\CollectionFactory` and its empty option reads "Please select a static block." [V `module-catalog/Model/Category/Attribute/Source/Page.php`]. It lists blocks of all store views and does not show the store, so identically titled per-store blocks are indistinguishable; a small custom source model that appends the identifier and store is nicer [I].
- Add a product attribute by data patch: code `content_block`, `int`, `select`, source as above, store scope, not required, in a "Content" group [I].
- GraphQL: product attributes are exposed automatically only if user-defined **and** flagged comparable / filterable / visible on front / used in listing / sortable (`CatalogGraphQl\Model\Resolver\Products\Attributes\Collection`) [V], and then only as a scalar id. Better to declare an explicit field [I]:

```graphql
interface ProductInterface {
    content_block: CmsBlock
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Product\\ContentBlock")
        @cache(cacheIdentity: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\SingleBlockIdentity")
}
```

  The resolver reads the attribute from the product model in `$value['model']` and returns `BlockProvider::getBlockById()` output; the identity returns `cms_b_<block_id>` so a block publish purges product responses that include it. Same alternative as for categories: return only the identifier and fetch content with `cmsBlocks`.

## B.10 Store-view scoping

- A page or block is **one row** with one content body, linked to one or more store views through `cms_page_store` / `cms_block_store`; store `0` means all [V `db_schema.xml`, `ResourceModel/Page/Relation/Store/SaveHandler.php`].
- GraphQL takes the store from the `Store` header: `StoreGraphQl\Controller\HttpHeaderProcessor\StoreProcessor` and `Model\Context\AddStoreInfoToContext` put it in the resolver context, read as `$context->getExtensionAttributes()->getStore()` [V file presence; usage in `CmsGraphQl/Model/Resolver/Page.php`, `Blocks.php`].
- `cmsPage(identifier)`: `GetPageByIdentifier` sets the store on the model, and the resource's load select joins `cms_page_store` with `store_id IN (0, <store>)`, `is_active = 1`, `ORDER BY store_id DESC LIMIT 1` — a store-specific page wins over an all-stores page with the same identifier [V `module-cms/Model/GetPageByIdentifier.php`, `ResourceModel/Page::_getLoadSelect`].
- `cmsPage(id)` has **no store filter** (plain `getById`), so it can return a page from another store view. It is deprecated; the storefront must use `identifier` or `route` [V `DataProvider/Page::getDataByPageId`].
- `route` is store-scoped through `url_rewrite.store_id` (B.4).
- `cmsBlocks` filters by `store_id IN (<store>, 0)` and `is_active` [V `DataProvider/Block::fetchBlockData`]. Block identifiers are unique per store (B.1), so "same identifier, one block per store view" is the supported pattern for global slots such as the announcement bar.
- Consequence for the content module: the document hangs off the page/block **entity**, not off (entity, store). Different content per store view means separate CMS pages with the same URL key, exactly as Magento works today. The editor session records the store view it was opened for (needed for pickers and preview when an entity is assigned to several stores) [I].

---

# C. Recommended technical design

Everything in this part is design [I], built on the verified facts above. Module names follow the existing `Shubo_*` convention: `Shubo_Content` (storage, REST, admin, ACL) and `Shubo_ContentGraphQl` (schema and resolvers).

## C.1.1 Data model

No columns are added to `cms_page` or `cms_block` (B.1). Three tables in `Shubo_Content/etc/db_schema.xml`:

**`shubo_content_document`** — one row per CMS page or block that uses blocks.

| Column | Type | Notes |
|---|---|---|
| `document_id` | int unsigned, PK, identity | |
| `entity_type` | varchar(16), not null | `cms_page` or `cms_block` |
| `entity_id` | smallint, not null | Same type as `cms_page.page_id` / `cms_block.block_id` |
| `schema_version` | smallint unsigned, not null, default 1 | Version of **our** block schema for `draft_json` |
| `draft_json` | mediumtext, null | Puck `Data`, serialised |
| `draft_updated_at` / `draft_updated_by` | timestamp null / int unsigned null | Admin user id |
| `lock_version` | int unsigned, not null, default 0 | Incremented on every draft write; optimistic locking |
| `published_json` | mediumtext, null | The live tree. Null = never published |
| `published_schema_version` | smallint unsigned, null | |
| `published_revision_id` | int unsigned, null | |
| `published_at` / `published_by` | timestamp null / int unsigned null | |

Unique key `(entity_type, entity_id)`. Rows are removed by observers on `cms_page_delete_commit_after` and `cms_block_delete_commit_after` (a single polymorphic table cannot carry a foreign key to both parents).

**`shubo_content_revision`** — one row per publish (and per restore).

| Column | Type |
|---|---|
| `revision_id` | int unsigned, PK, identity |
| `document_id` | int unsigned, FK → document, cascade |
| `revision_no` | int unsigned (unique with `document_id`) |
| `content_json` | mediumtext |
| `schema_version` | smallint unsigned |
| `created_at`, `created_by`, `created_by_name` | timestamp, int unsigned null, varchar(255) (name snapshot survives user deletion) |
| `note` | varchar(255) null |

Keep the newest 50 per document; a daily cron prunes the rest.

**`shubo_content_editor_session`**

| Column | Type |
|---|---|
| `session_id` | int unsigned, PK |
| `code_hash`, `code_expires_at` | char(64) null unique, timestamp — one-time entry code, SHA-256, 60 s |
| `token_hash` | char(64) null unique — SHA-256 of the session token |
| `admin_user_id` | int unsigned, FK → `admin_user`, cascade |
| `entity_type`, `entity_id`, `store_id` | as above; smallint unsigned |
| `created_at`, `expires_at`, `revoked_at` | timestamps; session lifetime 8 h |

Notes: `mediumtext` (16 MB) rather than the `json` column type, to avoid MySQL/MariaDB differences; the service validates JSON on write. `cms_page.content` stays empty for block-based pages. "Uses blocks" is defined as "a document row exists" — no flag column.

## C.1.2 GraphQL schema additions (`Shubo_ContentGraphQl/etc/schema.graphqls`)

```graphql
type CmsPage {
    blocks_json: String
        @doc(description: "Published block tree (Puck Data) as a JSON string. Null when the page has no published blocks.")
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\BlocksJson")
    blocks_version: Int
        @doc(description: "Block schema version of blocks_json.")
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\BlocksVersion")
    blocks_revision: Int
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\BlocksRevision")
    updated_at: String
        @doc(description: "Later of the page's update_time and the last publish time (UTC).")
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Page\\UpdatedAt")
    page_id: Int @doc(description: "Numeric id, needed to build the cms_p_<id> cache tag.")
}

type CmsBlock {
    blocks_json: String    @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\BlocksJson")
    blocks_version: Int    @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\BlocksVersion")
    blocks_revision: Int   @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\BlocksRevision")
    updated_at: String     @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\UpdatedAt")
    block_id: Int @doc(description: "Numeric id, needed to build the cms_b_<id> cache tag.")
}

interface ProductInterface {
    content_block: CmsBlock
        @resolver(class: "Shubo\\ContentGraphQl\\Model\\Resolver\\Product\\ContentBlock")
        @cache(cacheIdentity: "Shubo\\ContentGraphQl\\Model\\Resolver\\Block\\SingleBlockIdentity")
}
```

- Each field resolver reads `$value['page_id']` / `$value['block_id']` (already in the core arrays, so `page_id` and `block_id` need no resolver) and asks one request-scoped `DocumentProvider` that loads the row once and memoises it.
- Only `published_json` is ever returned. Drafts are not reachable through GraphQL.
- JSON is returned as a `String`; the storefront parses and validates it.
- No extra cache annotations on the scalar fields: `cmsPage`, `route` and `cmsBlocks` already tag responses `cms_p_<id>` / `cms_b_<id>` (B.2).
- Storefront rule: content queries are GET (Varnish), and every cached function that reads a page or block calls `cacheTag('cms_p_<id>')` / `cacheTag('cms_b_<id>')` using the ids above — the same strings Magento emits (PLAN §3.4).

## C.1.3 REST endpoints, payloads, ACL

All routes are in `Shubo_Content/etc/webapi.xml` under `/V1/shubo-content/`, declared `anonymous` and authenticated by the service itself (storefront HMAC header + editor session token; B.6). `:type` is `cms-page` or `cms-block`.

| Route | Body → Result | Admin ACL checked |
|---|---|---|
| `POST /editor-session/exchange` | `{ code }` → `{ session_token, expires_at, admin: { id, name }, entity: { type, id, title, identifier, store_ids, is_active }, store: { id, code }, permissions: { edit, publish, restore, upload } }` | edit resource for the entity type |
| `DELETE /editor-session` | — → `true` (revokes) | — |
| `GET /document/:type/:id` | → `{ entity, draft_json, schema_version, lock_version, draft_updated_at, published_revision, published_at, has_unpublished_changes }` (draft falls back to published, then to an empty tree) | edit |
| `PUT /document/:type/:id/draft` | `{ json, schema_version, lock_version }` → `{ lock_version, saved_at }`; `409` if `lock_version` is stale | edit |
| `POST /document/:type/:id/publish` | `{ lock_version, note? }` → `{ revision, published_at, warnings: [...] }` | publish |
| `POST /document/:type/:id/discard-draft` | → document (draft reset to published) | edit |
| `GET /document/:type/:id/revisions` | `?page=` → `{ items: [{ revision, created_at, created_by_name, note }], total }` | edit |
| `GET /document/:type/:id/revisions/:revision` | → `{ json, schema_version }` | edit |
| `POST /document/:type/:id/revisions/:revision/restore` | → document (revision copied into the **draft**; the editor then publishes) | restore |
| `POST /media` | `{ image: { base64_encoded_data, type, name } }` → `{ path, width, height, mime, size }` | `Magento_Cms::media_gallery` |

Publish, inside one transaction:

1. Check the lock version and the admin's publish permission.
2. Validate: JSON parses; shape is `{ root, content }`; size under a cap (for example 2 MB); every `type` is a string and every `props.id` is unique. Block-level schema validation stays on the storefront (Zod) and runs before the storefront calls publish.
3. Insert a revision; copy the draft to `published_json`; set revision, time, user.
4. After commit: load the CMS page/block model, `cleanModelCache()`, and `dispatch('clean_cache_by_tags', ['object' => $model])`. The PLAN §3.4 bridge then delivers `cms_p_<id>` or `cms_b_<id>` (and `cms_b_<identifier>`) to the storefront, which revalidates with `{ expire: 0 }`.

`warnings` on publish are produced by the storefront before calling Magento (missing or disabled products referenced by pickers, PLAN §5.3) and are shown to the editor; they do not block.

ACL additions (`Shubo_Content/etc/acl.xml`), nested under the core resources so existing roles read naturally:

```
Magento_Cms::page
└─ Magento_Cms::save
   ├─ Shubo_Content::page_edit        edit visually, save drafts
   ├─ Shubo_Content::page_publish     publish
   └─ Shubo_Content::page_restore     restore a revision
Magento_Cms::block
├─ Shubo_Content::block_edit
├─ Shubo_Content::block_publish
└─ Shubo_Content::block_restore
```

Upload reuses `Magento_Cms::media_gallery`. The service resolves the acting admin's role and calls `Policy\Acl::isAllowed($roleId, $resource)` on every request, so revoking a role or deactivating a user takes effect immediately.

## C.1.4 Auth flow, step by step

1. **Admin clicks "Edit visually"** on a saved CMS page or block. The button opens, in a new tab, the admin URL `shubo_content/editor/launch/type/cms-page/id/42/store/1` (adminhtml controller; admin session, secret key, `ADMIN_RESOURCE = Shubo_Content::page_edit`). When the entity is assigned to several store views the button is a small dropdown of store views.
2. The controller generates a random 32-byte **entry code**, stores its SHA-256 with a 60-second expiry and the tuple (admin user id, entity type, entity id, store id), and responds `302` to `https://<storefront host for that store>/editor/enter?code=<code>`. The storefront base URL comes from a store-scoped config field.
3. **Storefront `GET /editor/enter`** (Route Handler, never cached) calls `POST /V1/shubo-content/editor-session/exchange` with the code, signed with the shared HMAC secret. Magento verifies the signature and timestamp (±60 s), finds the unexpired code, deletes it (single use), re-checks the admin is active and allowed, creates a random 32-byte **session token**, stores its hash with an 8-hour expiry, and returns it with the entity and permission summary.
4. The storefront seals `{ session_token, entity, store, admin name, expires_at }` into an **httpOnly, Secure, SameSite=Lax cookie scoped to `/editor`** (same sealing as the customer session cookie, PLAN §3.5) and responds `303` to `/editor/cms-page/42`. The code never stays in the address bar or history.
5. **`/editor/[type]/[id]`** (dynamic Server Component) reads the cookie, checks it matches the URL's entity, loads the document through `GET /document/...`, runs `migrate` and our schema migrations, and renders the client editor with the draft. No cookie, or a mismatch → a plain "Open this page from Magento admin" screen with a 401/403.
6. **Save draft / autosave / publish / revisions / upload**: the browser calls storefront Server Actions or `/editor/api/*` Route Handlers (same-origin; Origin header checked). Each handler reads the cookie and calls Magento with the HMAC signature and `X-Shubo-Editor-Session: <token>`. Magento re-validates session, admin and ACL per request.
7. **Pickers and previews** (`/editor/api/products`, `/editor/api/categories`, `/editor/api/products/by-sku`) require the same cookie and query Magento GraphQL for the session's store view, uncached or with a short private lifetime.
8. **Full-page preview**: "Preview page" calls a handler that verifies the cookie, enables Next.js draft mode and redirects to the page's public URL; in draft mode the CMS route fetches the **draft** through the REST document endpoint (uncached) instead of the published tree. Draft mode is switched off when the editor is closed or the session expires.
9. **Expiry and logout**: a 401 from Magento clears the cookie and shows "Session expired — reopen from Magento admin" while keeping the unsaved tree in memory so the editor can copy it. A "Close editor" action calls `DELETE /editor-session`.

Properties: no admin password, OTP or admin token ever reaches the storefront; 2FA applies as usual at admin login; a leaked link is useless after 60 seconds or one use; a stolen HMAC secret alone cannot write content (no session); a stolen session token alone cannot either (no signature); Magento remains the only place where permissions are decided.

## C.1.5 Storefront file layout and code sketch

```
packages/blocks/
  src/
    types.ts                      Props map shared by both configs: Config<BlockProps, RootProps>
    migrations.ts                 LATEST_VERSION, ordered transformProps steps, migrateTo()
    validate.ts                   Zod schemas per block; validateTree() used before publish
    hero/
      schema.ts                   heroSchema, HeroProps
      view.tsx                    presentational; safe on server and client
      editor.tsx                  "use client": fields, defaultProps, render → <HeroView/>
    product-carousel/
      schema.ts
      view.tsx                    <CarouselView title items/>
      server.tsx                  async Server Component: getProductsBySku → <CarouselView/>
      editor.tsx                  "use client": fields (picker) + client-fetching preview
    rich-text/ …                  server.tsx sanitises stored HTML (shared with PLAN §5.6)
    columns/ …                    layout block with slot fields
  config.server.tsx               import "server-only"; server render functions + slot fields only
  config.editor.tsx               "use client"; full fields, categories, editor renders
  fields/                         product-picker, category-picker, image-field, link-field

apps/storefront/
  app/(shop)/[store]/x-cms/[...path]/page.tsx     live CMS page (cached)
  components/cms/BlockTree.tsx                    <Render> wrapper, used for pages and blocks
  components/cms/safe-block.tsx                   validation + error boundary + Suspense
  app/(editor)/layout.tsx                         separate root layout, no shop chrome
  app/(editor)/editor/enter/route.ts              code exchange → cookie → redirect
  app/(editor)/editor/[type]/[id]/page.tsx        dynamic; loads the draft
  app/(editor)/editor/[type]/[id]/editor-client.tsx   "use client"; <Puck>
  app/(editor)/editor/api/{products,categories,media,document}/route.ts
  lib/editor/session.ts                           cookie sealing; only place that reads it
  lib/magento/content.ts                          getCmsPage/getCmsBlocks ('use cache'), content REST client
```

`config.server.tsx` must never be imported by the editor, and `config.editor.tsx` never by shop routes; `server-only` / `"use client"` plus a lint rule enforce it.

Server config and the safety wrapper:

```tsx
// packages/blocks/config.server.tsx
import "server-only";
import type { BlocksConfig } from "./src/types";
import { safeBlock } from "./src/safe-block";
import { HeroView } from "./src/hero/view";
import { heroSchema } from "./src/hero/schema";
import { ProductCarousel } from "./src/product-carousel/server";
import { carouselSchema } from "./src/product-carousel/schema";
import { Columns } from "./src/columns/view";

export const serverConfig: BlocksConfig = {
  components: {
    Hero:            { render: safeBlock("Hero", heroSchema, HeroView) },
    ProductCarousel: { render: safeBlock("ProductCarousel", carouselSchema, ProductCarousel) },
    // slot fields must stay in the server config, or slot content is not rendered
    Columns: {
      fields: { left: { type: "slot" }, right: { type: "slot" } },
      render: Columns,
    },
    // RichText deliberately declares no richtext field: the raw HTML string reaches our sanitiser
  },
};
```

```tsx
// packages/blocks/src/safe-block.tsx — server
import { Suspense, type ComponentType } from "react";
import type { ZodType } from "zod";
import { BlockErrorBoundary } from "./block-error-boundary"; // "use client" class component

export function safeBlock<P extends object>(
  name: string,
  schema: ZodType<P>,
  Component: ComponentType<P & { puck: PuckContext }>,
  fallback: React.ReactNode = null,
) {
  return function SafeBlock(raw: P & { id: string; puck: PuckContext }) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      logBlockWarning(name, raw.id, parsed.error);   // invalid block: render nothing, keep the page
      return null;
    }
    return (
      <BlockErrorBoundary name={name} id={raw.id}>
        <Suspense fallback={fallback}>
          <Component {...parsed.data} puck={raw.puck} />
        </Suspense>
      </BlockErrorBoundary>
    );
  };
}
```

A data-driven block on the server:

```tsx
// packages/blocks/src/product-carousel/server.tsx
import { getProductsBySku } from "@repo/magento/catalog"; // 'use cache'; cacheTag per product; explicit cacheLife
import { CarouselView } from "./view";

export async function ProductCarousel({ title, products, puck }: ProductCarouselProps & { puck: PuckContext }) {
  const store = puck.metadata.store as StoreContext;        // mandatory, PLAN rule 3.1.3
  const items = await getProductsBySku(store, products.map((p) => p.sku));
  if (items.length === 0) return null;                      // all gone: block disappears, page stays up
  return <CarouselView title={title} items={items} />;
}
```

The live page:

```tsx
// apps/storefront/components/cms/BlockTree.tsx — server
import { Render } from "@puckeditor/core/rsc";
import { serverConfig } from "@repo/blocks/config.server";
import { migrateTo, LATEST_VERSION } from "@repo/blocks/migrations";

export function BlockTree({ json, version, store }: { json: string; version: number; store: StoreContext }) {
  const data = parseTree(json);                // JSON.parse + shape check; null on failure
  if (!data) return null;
  return <Render config={serverConfig} data={migrateTo(data, version, LATEST_VERSION)} metadata={{ store }} />;
}

// apps/storefront/app/(shop)/[store]/x-cms/[...path]/page.tsx
export default async function CmsPage({ params }: Props) {
  const { store, path } = await params;
  const ctx = storeContext(store);
  const page = await getCmsPage(ctx, path.join("/"));   // 'use cache'; cacheTag(`cms_p_${page.page_id}`); cacheLife('cms')
  if (!page) notFound();
  return page.blocks_json
    ? <BlockTree json={page.blocks_json} version={page.blocks_version} store={ctx} />
    : <LegacyHtml html={page.content} />;               // PLAN §5.6
}
```

The editor variant of the same block:

```tsx
// packages/blocks/src/product-carousel/editor.tsx (render part)
"use client";
function ProductCarouselPreview({ title, products }: ProductCarouselProps) {
  const skus = products.map((p) => p.sku);
  const { data, isLoading } = useEditorQuery(["products", skus], () =>
    fetch(`/editor/api/products/by-sku?skus=${skus.map(encodeURIComponent).join(",")}`).then((r) => r.json()));
  if (products.length === 0) return <EmptyBlockHint label="Pick products" />;
  if (isLoading) return <CarouselView title={title} items={products.map(toPlaceholderItem)} />; // name snapshot
  return <CarouselView title={title} items={data.items} />;
}
```

`CarouselView` is the single source of truth for markup, so the canvas and the live page stay visually identical. If the spike finds a problem with Puck's server `<Render>`, the fallback is a ~50-line tree walker of our own over the same `serverConfig` (the data shape is simple: `content[]` of `{ type, props }`, slots as arrays in props); nothing else changes.

## C.1.6 Smaller decisions

- **Version field.** `schema_version` lives beside the JSON, not inside it. Read path: `migrate()` (Puck format) then `migrateTo()` (our props).
- **No `resolveData` for Magento data** (A.5). Allowed only for pure, cheap derivations.
- **Rich text** stored as HTML from Puck's field; sanitised by our renderer and checked at publish (A.7).
- **References** store `{ sku, id, name }` / `{ uid, id, name, url_path }`; images store `{ path, width, height, alt }`; links store a typed object (`{ kind: "category" | "product" | "cms" | "url", … }`) resolved at render, so URL-key changes do not break content.
- **Pin Puck exactly** (`0.24.1`, not a range) and pin `@puckeditor/cli` with a pnpm override; upgrade deliberately, one minor at a time, with the editor Playwright test.
- **Editor navigation** is always a full page load; `<Puck>` is keyed by entity and loaded revision.
- **Concurrency**: `lock_version` on every draft write; on `409` the editor offers "reload theirs" or "overwrite".

---

## C.2 Risks, and what the spike must prove first

Ordered by how much of the design depends on them.

| # | Risk | What the spike must show (pass/fail) |
|---|---|---|
| 1 | Puck's server `<Render>` with **async Server Components under `cacheComponents: true`** is inferred from source, not documented | A CMS route renders a tree containing an async `ProductCarousel` that calls a `'use cache'` function with `cacheTag`/`cacheLife`; the build prerenders it into the static shell (PLAN rule 3.1.7 test passes); no "uncached data outside Suspense" errors; a slot block (`Columns`) renders nested blocks. If it fails, repeat with the own tree walker. |
| 2 | The editor inside this app: Next 16.4, React 19.3, `partialPrefetching`, `<Activity>`, possibly React Compiler | `/editor/...` loads `<Puck>` 0.24.1 in its own route group; drag, edit, undo, viewport switch work; entering and leaving by full page load leaves no broken state; with the compiler on (if used) the editor still works, or the exclusion is documented. Check the shop bundles contain no Puck editor code. |
| 3 | Editor preview for data blocks | The client-fetch variant shows real product tiles in the canvas, using the shared view; saved JSON contains only `{ sku, id, name }` — confirmed by inspecting the stored row. |
| 4 | Product picker UX | Built-in `array` + `external` works end to end against Magento `products(search:)`; decide whether the custom multi-select field is needed for v1 (probably yes). |
| 5 | Tailwind v4 in the iframe | Storefront styles appear in the canvas at all three viewports; no editor CSS in shop pages; the Turbopack hot-reload bug (#1026) is tolerable in development. |
| 6 | Magento save path, read but not run | (a) Add a throwaway nullable column to `cms_block`, save the block from the admin form, confirm it becomes `NULL` (validates the side-table decision). (b) With the side table: draft save emits no cache tag; publish emits `cms_p_<id>` through `clean_cache_by_tags`, purges Varnish, and reaches the storefront through the bridge. (c) Saving the page's own form in admin leaves the document untouched. |
| 7 | GraphQL extension | `cmsPage`, `route(url)`, `route(url: "/")` and `cmsBlocks` all return `blocks_json`; the GET response carries `X-Magento-Tags` with the entity tag; an unpublished document returns `null`; `cmsPage(identifier)` honours the `Store` header. |
| 8 | Auth round trip | Button → code → exchange → cookie → editor → save → publish works with 2FA enabled for the admin; replaying the entry URL fails; removing the admin's `page_publish` permission makes the next publish fail without re-login; an HMAC timestamp outside the window is rejected. |
| 9 | Media upload path and limits | A 3 MB JPEG and a WebP upload through storefront → Magento and render through the image loader; measure the platform's request-body ceiling for the Route Handler and set the editor's client-side limit below it; if it is too low, add a direct browser-to-Magento upload with a short-lived signed upload grant. |
| 10 | Category and product blocks | Category page renders its block via `cms_block { identifier }` + `cmsBlocks`; publishing the block refreshes the category page (tag `cms_b_<id>` reaches both Varnish and the storefront). |
| 11 | Puck is pre-1.0, one day past a release, with an unpinned transitive dependency and a commercial cloud roadmap | Not a spike item: mitigated by exact pinning, the adapter boundary, the own-walker fallback on the render side, and Payload as plan B (PLAN §5.7). Budget a few days per Puck minor upgrade. |
| 12 | Scope the plan undercounts | Drafts, locking, revisions, sessions, upload, pickers, link field, per-block editor variants and migrations are all ours. The "3–4 weeks" in PLAN §5.5 looks tight once the editor-side variants and the custom picker are included; re-estimate after the spike. |

Spike exit criteria: items 1–3 and 6–8 pass. Items 4, 5, 9, 10 may pass with documented workarounds. If item 1 fails with both `<Render>` and the own walker, or item 2 fails outright, fall back to Payload as PLAN §5.7 already states.

---

## Sources

Puck (all fetched 2026-11-19):

- npm registry: `https://registry.npmjs.org/@puckeditor/core`, `https://registry.npmjs.org/@measured/puck`; sizes: `https://bundlephobia.com/api/size?package=@puckeditor/core@0.24.1`
- Repo and releases: `https://github.com/puckeditor/puck` — `CHANGELOG.md`, releases v0.21.0–v0.24.1, `packages/core/bundle/rsc.tsx`, `packages/core/components/ServerRender/index.tsx`, `packages/core/components/SlotRender/server.tsx`, `packages/core/lib/props/render/use-render-props.tsx`, `packages/core/lib/resolve-all-data.ts`, `packages/core/lib/log-agent-message.ts`, `packages/core/components/RichTextEditor/**`, `packages/core/components/ExternalInput/index.tsx`, `recipes/next/**`, `apps/demo/app/rsc/page.tsx`, `apps/demo/config/server.tsx`, `apps/demo/config/blocks/Hero/server.tsx`, `apps/demo/app/custom-ui/[...puckPath]/client.tsx`
- Issues: #1865, #1900, #1730, #486, #1896, #1885, #1884, #1895, #1849, #1797, #1859, #1397, #1026, #1515; milestone "v1" (#202, #871, #989)
- Docs (`https://puckeditor.com/` + path + `.md`): `docs/editor/data-and-rendering/{server-components,save-and-render-pages,dynamic-props,external-data-sources}`, `docs/editor/api-reference/components/{puck,render}`, `docs/editor/api-reference/configuration/{config,component-config}`, `docs/editor/api-reference/data-model/{data,component-data,root-data,app-state}`, `docs/editor/api-reference/fields/{external,richtext,custom,slot,array,base,checkbox}`, `docs/editor/api-reference/functions/{migrate,transform-props,resolve-all-data,walk-tree}`, `docs/editor/api-reference/{permissions,puck-api,dictionary,field-transforms}`, `docs/editor/api-reference/overrides/header-actions`, `docs/editor/components-and-fields/{rich-text-editing,custom-fields,root-configuration}`, `docs/editor/customize/{styling,localization,feature-toggling,composition,viewports,categories,internal-puck-api}`, `docs/editor/migrations/data-migration`, `blog/upgrading-to-puck-{021,022,023,024}`, `blog/how-to-build-a-react-page-builder-puck-and-tailwind-4`
- Alternatives' versions: npm registry entries for `payload`, `@craftjs/core`, `grapesjs`, `@plasmicapp/loader-nextjs`, `@builder.io/sdk-react`, `@makeswift/runtime`, `@tiptap/core`, `lexical`

Magento 2.4.9 (`<reference store>/vendor/magento/`, read-only): `module-cms` (`etc/db_schema.xml`, `etc/di.xml`, `etc/acl.xml`, `etc/webapi.xml`, `etc/webapi_rest/di.xml`, `etc/events.xml`, `etc/config.xml`, `Api/Data/*`, `Model/Page.php`, `Model/Block.php`, `Model/PageRepository.php`, `Model/PageRepository/ValidationComposite.php`, `Model/BlockRepository.php`, `Model/ResourceModel/Page.php`, `Model/ResourceModel/Block.php`, `Model/GetPageByIdentifier.php`, `Model/GetUtilityPageIdentifiers.php`, `Model/Page/Authorization.php`, `Observer/PageAclPlugin.php`, `Controller/Adminhtml/Page/Save.php`, `Controller/Adminhtml/Block/Save.php`, `Controller/Adminhtml/Wysiwyg/Images/Upload.php`, `Model/Wysiwyg/Images/Storage.php`, `Block/Adminhtml/Page/Edit/*`, `view/adminhtml/ui_component/cms_page_form.xml`, `cms_block_form.xml`); `module-cms-graph-ql`; `module-cms-url-rewrite`; `module-cms-url-rewrite-graph-ql`; `module-url-rewrite` (`etc/db_schema.xml`, `Model/Storage/DbStorage.php`); `module-url-rewrite-graph-ql`; `module-catalog-cms-graph-ql`; `module-catalog` (`Model/Category/Attribute/Source/Page.php`, `Setup/CategorySetup.php`, `etc/webapi.xml`); `module-catalog-graph-ql` (`Model/Config/CategoryAttributeReader.php`, `Model/Resolver/Products/Attributes/Collection.php`); `module-graph-ql-cache`; `module-graph-ql-resolver-cache`; `module-page-builder`; `module-media-gallery-ui`, `module-media-gallery-api`, `module-media-gallery-ui-api`; `module-two-factor-auth`; `module-integration`; `module-webapi`; `module-widget`; `module-ui`; `framework` (`EntityManager/**`, `Model/AbstractModel.php`, `Webapi/ServiceInputProcessor.php`, `Api/ImageContentValidator.php`, `Authorization/Policy/Acl.php`, `App/Cache/Tag/Strategy/Identifier.php`).

Not verified in this pass (general knowledge, marked [I] where used): Next.js draft mode and Server Action behaviour under Cache Components; the hosting platform's request-body limit; GraphQL schema-merge behaviour when redeclaring an existing field; AVIF support in `getimagesize`.
