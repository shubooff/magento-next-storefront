# Loading skeletons that match their content

Research for the owner's question of 2026-11-26: streamed parts of the storefront show skeleton placeholders, most are fine, but the owner wants skeletons with exactly the structure and styles of the content they stand for. Is there a good way to do that, how do the best sites do it, and what single approach should the project use for everything loaded dynamically?

Status: research, not built. The owner agreed the plan on 2026-11-26 (section 6.0; D-113, roadmap task DS-12). Nothing here was run in a browser; numbers marked "by arithmetic" are read from the classes, not measured.

## 1. Short answer

Yes. The approach that gives an exact match, costs no JavaScript and fits React Server Components is **one view, two states**: every component with streamed content is split into an async loader and a plain view, and its fallback is **the same view rendered without data**. Its text elements stay the real elements with their real classes, and only their text is replaced by a sized placeholder whose height is the element's own line height (`1lh`) and whose width is a number of characters (`ch`). Margins, paddings, borders, gaps, grid tracks, image ratios and font sizes are then the real ones by construction, not copies. Where the number of items or lines is known in the static shell (the page size, a product's attribute count), the placeholder uses it; where it is not, a declared default.

A test keeps it honest: a test page renders each view with fixture data and without data side by side, and the boxes of the two must match within ±1 px (the design tests' layout tolerance); and on the real pages whose holes are request-time, the browser tests freeze the page at its static stage with Next.js's `instant()` helper, release it, and require no layout shift on the reveal. That is the "loading check" spec 11 section 5.3 already names and nothing builds yet.

The project already does this in four places, and they are the model: the buy box's fallback is `BuyBoxView` with `stock={null}`, the option picker's and the variant price's fallbacks are the same component with nothing chosen, the cart badge's is `CartBadge` with `count={null}` (invisible, same size), and the listing count's `ListingTotalPlaceholder` is an empty figure one line (`h-lh`) and 11 characters (`w-[11ch]`) wide. The rest of the skeletons are hand-drawn copies, and they drift (section 3).

## 2. When a skeleton is seen at all

Most of what the storefront streams is cached and prerendered, so its fallback is not in the page a visitor gets (spec 01 section 3.2, D-112). A skeleton is seen in three cases only:

1. **Request-time holes**, on every visit: the cart's contents, search results (frame, grid, count), a refine view's grid and count, the buy box's stock, the editor and its preview, the cart badge's count (read by the browser).
2. **The App Shell of a URL that was never rendered**: the first visit to, or the first full prefetch of, a product or category the warm-up did not list (spec 01 section 6, #153). Then the route's own boundary shows its whole-page skeleton (`ProductViewSkeleton`, `CategoryFrameSkeleton`) until the page is rendered.
3. **A failed read at prerender**: a hole whose cached read failed is left out of the prerender as a dynamic hole (D-077) and shows its skeleton, then the region's error.

React's server renderer adds a constraint #334 found: a finished boundary over 500 bytes, once about 12.8 KB of HTML has gone out, is written after the footer and revealed at least 300 ms after first paint. So **content that is ready at build time must not sit in a Suspense boundary at all** (D-112), and skeletons are only for request-time holes and for the cases above. The first lever is therefore still fewer holes, not better skeletons; this document is about the holes that remain.

## 3. Inventory of today's fallbacks

`Skeleton` (`components/ui/skeleton.tsx`) is shadcn's: a `div` with `animate-pulse rounded-md bg-muted`. `Hole` (`components/shell/hole.tsx`) is `<Suspense>` in an error boundary. "Kind" says how each fallback is built: **view** (the real component without data), **copy** (hand-written bars imitating the layout), **block** (one bar of a guessed size), or **null**.

| Fallback | Stands for | Seen when | Kind | Where it differs from the content (by reading) |
|---|---|---|---|---|
| `BuyBoxView stock={null}`, `VariantBuyBox variants={null}`, `PurchaseOptionsForm prices={null}`, `PurchaseBuyBox stock={null}` (`product-purchase.tsx`) | the buy box with stock | every product visit (stock hole) | view | none known: same component, controls disabled |
| `OptionPicker`, `VariantPrice`, `VariantGallery` fallbacks | the same with a chosen variant | every configurable product | view | none known |
| `CartBadge count={null}` (`cart-link.tsx`) | the badge's count | every page | view (invisible) | none known |
| `ListingTotalPlaceholder` (`listing-total.tsx`) | "46 products" | refine views, search | sized placeholder (`h-lh w-[11ch]`) | a count other than 11 characters changes the width in a wrapping toolbar row |
| `ProductCardSkeleton` (`product-card.tsx`) | a product tile | grids and rails when seen (cases 1–3) | copy | text bars of 12, 14 and 12 px where the card's lines are 20 px (`text-sm`) and 16 px (`text-xs`); no swatch row; one foot bar. By arithmetic the text area is 105 px against 97 px for a card with a one-line name and details and no swatches, 115 px with swatches, 20 px more per extra name line. The design system's own `ProductCardSkeleton` (`design/source/design-system/components/bundle.js`) draws four bars and two foot bars, so ours already differs from the design system too. |
| `ProductGridSkeleton count` (`product-grid.tsx`) | the grid | as above; search and refine every visit | copy (the grid's own classes) | the grid itself matches; its cards are the copy above. Search and refine pass the page size (24) where the result may have fewer. |
| `CategoryHeaderSkeleton` | breadcrumb, name, description | unlisted category (case 2) | copy | the heading bar matches the heading's line (38/48 px); the description is missing, so a category with one shifts everything under it |
| `CategoryFrameSkeleton` (category `layout.tsx`) | the whole category frame | unlisted category | copy | toolbar as a fixed `h-[90px] md:h-[50px]` box, not the toolbar; no category block |
| `FilterPanelSkeleton` | the facets | unlisted category, search | copy | three 128 px blocks for any number of facets; in a side column with `items-start`, so a difference does not move the grid |
| `SearchResultsSkeleton` | heading, toolbar, facets, grid | every search | copy | 24 px between parts where the frame has 20 (`gap-6` against `gap-5`); toolbar a fixed 48 px box (`h-12`) where the category's skeleton guesses 50 and 90 px for the same toolbar; no results gives the empty state, a different layout |
| `ProductViewSkeleton` | the whole product | unlisted product (case 2) | copy | no breadcrumb, brand, SKU line, short description or buy box; title bar 36 px (`h-9`) where the name's line is 38/48 px and often two lines |
| `ProductPriceSkeleton` | the price | failed price read (case 3) | block (`h-6 w-40`) | one bar for every price display (from, range, reduced) |
| `ProductDetailsSkeleton` | spec table | case 3 | block | caption bar 28 px where the caption is 32 (24 + 8); a 160 px block for any row count, although the row count is known in the shell (`product.attributes.length`) |
| `ProductRailsSkeleton` | related and upsell rails | case 3 | copy | one rail of four cards; the content is zero, one or two rails |
| `ProductGallerySkeleton`, `GallerySkeleton` | the gallery | unlisted product; a product without images | view-like (the image slot, `SLOT`) | no thumbnail row |
| `EmptyCartSkeleton` (`empty-cart.tsx`) | the cart's contents | **every cart visit** | block (`h-60`) | the empty cart's box only: a cart with lines, the common case, has an entirely different layout |
| `Skeleton h-20` in search's `EmptyState` | category suggestions | search prompt or no results | block | guessed height |
| `TopCategoriesSkeleton` (`not-found-view.tsx`) | top category links | case 3 | block (`h-8`) | guessed height of one row of links, which wrap |
| `FooterCategoriesSkeleton` | footer category column | case 3 | block (`h-40 max-w-48`) | guessed height |
| `NavigationSkeleton`, `MobileNavigationSkeleton` (`header.tsx`) | the menu | case 3 | block | the desktop bar matches the row; acceptable |
| `CmsPageSkeleton` | a CMS page | the editor preview only (since D-112) | block (`h-32`) | editor only |
| `EditorSkeleton`, `PreviewSkeleton` | the editor, the preview | every editor visit | copy | editor only, outside the shop's budgets |
| `fallback={null}` (category block, delivery note, footer CMS columns, announcement bar, the product page's head slot, the home page) | optional slots | case 3 | null | collapses to nothing; acceptable for slots that are optional by design (spec 04 section 4.6) |

Other differences that apply to all copies:

- **Motion differs from the design system.** The design system's skeleton is `nl-pulse`: opacity to 0.55 over 1.6 s with `ease-standard`, `radius-sm`, and `aria-hidden="true"` (`bundle.css` line 350, `Skeleton/README.md`). Ours is Tailwind's `animate-pulse` (opacity to 0.5 over 2 s, `cubic-bezier(0.4, 0, 0.6, 1)`) with `rounded-md`. Reduced motion is handled: `tokens.css` stops every animation under `prefers-reduced-motion: reduce`.
- **`aria-busy` sits on the bars themselves** in most components (`<Skeleton aria-busy="true" …>`), where it means nothing: it belongs on the region that is loading, and the bars should be hidden from assistive technology, as the design system's are.
- **Nothing tests a skeleton's size.** Spec 03 section 1 and spec 07 require "same dimensions"; spec 11 section 5.3 names a loading check ("skeleton dimensions equal to the loaded content") that no task has built. The static-shell tests only check that a skeleton is attached.

## 4. How others do it

Read from docs and source on 2026-11-26. Marked **[unverified]** where the primary page could not be read. LinkedIn, YouTube and Amazon publish no engineering write-up on their skeletons. Their skeletons are only seen in screenshots and articles (Smashing Magazine, <https://www.smashingmagazine.com/2020/04/skeleton-screens-react/>; NN/g, <https://www.nngroup.com/articles/skeleton-screens/>), so this section relies on design systems and frameworks whose source can be read.

### 4.1 Design systems and frameworks

- **React and Meta.**
  - The facebook.com rebuild ships "UI skeletons for initial loading states" in its first tier of code, and keeps the previous screen during a navigation until the next one "suspends into a 'good' loading state" (<https://engineering.fb.com/2020/05/08/web/facebook-redesign/>).
  - react.dev: boundaries "should not be more granular than the loading sequence that you want the user to experience"; do not wrap every component; the designer decides where loading states go (<https://react.dev/reference/react/Suspense>).
  - React reveals suspended content at most once every 300 ms. React 19.2 batches streamed reveals and stops batching as load time approaches 2.5 s, so LCP is not delayed (<https://react.dev/blog/2025/10/01/react-19-2>).
  - Not found in Meta's or React's words: the rule that a placeholder must match its layout **[unverified]**.
- **Shopify Polaris.**
  - Show static titles ("Products") as real text, and skeletons only for dynamic content.
  - Give the skeleton as many actions as the page has.
  - Never show placeholder content that changes after load: it "will confuse merchants and create a jumpy loading experience" (<https://unpkg.com/@shopify/polaris@1.12.2/docs/components/SkeletonPage/README.md>).
  - `SkeletonBodyText` takes `lines`; `SkeletonDisplayText` takes its height from the type scale's line-height token.
  - **No animation at all** (<https://github.com/Shopify/polaris/blob/main/polaris-react/src/components/SkeletonDisplayText/SkeletonDisplayText.module.css>).
  - The newer Polaris web components drop the text skeletons for a labelled spinner and warn against "decorative boxes that imitate text without conveying loading state" (<https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/skeleton-body-text>).
- **GitHub Primer.**
  - `SkeletonText` takes a type size, `lines` and `maxWidth`.
  - Its CSS makes the bar exactly one line of that type tall: the font size plus half the leading above and below. This is the same as `1lh` (<https://github.com/primer/react/blob/main/packages/react/src/SkeletonText/SkeletonText.module.css>).
  - `SkeletonBox` has a `delay` of 300 or 1000 ms (<https://github.com/primer/react/blob/main/packages/react/src/Skeleton/SkeletonBox.tsx>).
  - Its guidance: no loading state under 1 s (<https://primer.style/product/ui-patterns/loading/>).
  - Primer keeps Playwright snapshots of its skeletons.
- **MUI.**
  - The default `text` variant takes its size from the font and is scaled to 60 % of the line height, so it sits inside the line box without changing it.
  - With children, it takes their size and hides them with `visibility: hidden` (<https://github.com/mui/material-ui/blob/master/packages/mui-material/src/Skeleton/Skeleton.js>).
- **Chakra, Ant Design, Ionic.**
  - Chakra and Ant wrap real children and hide them while loading (Chakra: `color: transparent`, descendants `visibility: hidden`; <https://github.com/chakra-ui/chakra-ui/blob/main/packages/react/src/theme/recipes/skeleton.ts>). Ant's `paragraph={{ rows, width }}` sets line counts (<https://ant.design/components/skeleton/>).
  - Ionic swaps a skeleton list for the real one (<https://ionicframework.com/docs/api/skeleton-text>).
- **Atlassian.** `@atlaskit/skeleton` is a sized box with an optional colour shimmer, 1.5 s (<https://atlassian.design/components/skeleton/examples>).
- **Carbon (IBM).**
  - Skeletons only for container and data components, never for buttons, inputs or menus.
  - Some areas stay as empty reserved space, an image slot for example.
  - Skeletons should show "only a few seconds".
  - The animation stops under reduced motion (<https://carbondesignsystem.com/patterns/loading-pattern/>).
- **Vercel's Next.js Commerce.**
  - Its search fallback reuses the real `Grid` and `Grid.Item` with `animate-pulse` boxes, a shared layout primitive.
  - The gallery fallback is an empty `aspect-square` box.
  - The other fallbacks are hand-written `h-6` / `h-4` bars, with `fallback={null}` for the description (<https://github.com/vercel/commerce>).
  - The same mix as this project today.
- **Next.js's own guidance** (installed docs, `streaming.md`): fallbacks that "match the dimensions" of the content, fixed or `min-height` containers around boundaries, and LCP elements outside boundaries. `instant-navigation.md`: "the best loading states keep as much real, cached content visible as possible and only show fallbacks where data is actually in flight."

### 4.2 Techniques and tools

- **The component draws its own loading state.**
  - `react-loading-skeleton` tells you not to build separate skeleton screens but to "make components with built-in skeleton states": `BlogPost` renders `<Skeleton/>` in the title's place and `<Skeleton count={10}/>` in the body's.
  - Its bar takes the font size as its height, and the README admits containers come out "off by a few pixels" because of line height (<https://github.com/dvtng/react-loading-skeleton>).
  - About 0.9 KB gzip, but marked `'use client'`.
- **Real markup, made invisible.**
  - Chakra's recipe; Neciu Dan renders the real component with mock data under `color: transparent` and measures its leaves in the browser (<https://neciudan.dev/lets-build-dynamic-shimmer-skeletons>).
  - Both need text to size the lines, and the measuring version needs client code.
  - Taylor Hunt styles a streamed container as a skeleton only while it is `:empty`, with no JavaScript (<https://dev.to/tigt/skeleton-screens-but-fast-48f1>).
- **Line units.**
  - `lh` and `rlh` have been in every major browser since 2023 (<https://webkit.org/blog/16831/line-height-units/>).
  - No published skeleton documents `height: 1lh` as its pattern **[unverified as a pattern]**, but Primer computes the same value.
  - `text-box-trim` is newly available in 2026 (<https://developer.mozilla.org/en-US/docs/Web/CSS/text-box-trim>).
- **Generated from a snapshot.**
  - `page-skeleton-webpack-plugin` (Eleme): Puppeteer, webpack only; last change 2020.
  - `boneyard`: active. At build time Playwright measures the elements inside a named skeleton at 375, 768 and 1280 px and writes JSON; at run time absolutely positioned boxes draw it (<https://boneyard.vercel.app/how-it-works>).
  - `react-content-loader`: hand-drawn SVG, under 2 KB, a client component.
  - None documents Server Components. Boxes captured at fixed widths and from fixture data drift at other widths and with other text.
- **Reserve size.** `min-height`, `aspect-ratio`, and `contain-intrinsic-size: auto <length>`, which remembers the last rendered size (<https://web.dev/articles/optimize-cls>, <https://web.dev/articles/content-visibility>).
- **No skeleton.**
  - Under Cache Components, cached output is in the static shell and needs no fallback; only request-time work sits behind Suspense (<https://nextjs.org/docs/app/getting-started/caching>).
  - Transitions keep the current content instead of falling back (react.dev).

### 4.3 Accessibility

- **Adrian Roselli** (<https://adrianroselli.com/2020/11/more-accessible-skeletons.html>):
  - `aria-hidden="true"` on the shapes;
  - a visually hidden "Loading";
  - `aria-busy="true"` on the content's container (only JAWS honoured it in his tests);
  - animation only under `prefers-reduced-motion: no-preference`, stopped after 5 s;
  - 3:1 contrast for the shapes;
  - system colours in forced-colors mode.
- **Primer:** one announcement per group, not per bar, from a `role="status"` element that is always rendered.
- **Polaris:** `SkeletonPage` is `role="status"` with a label.
- **Reduced motion:**
  - Primer, MUI, Carbon and react-loading-skeleton stop their animation; Polaris has none.
  - Tailwind's `animate-pulse` does not by default (<https://tailwindcss.com/docs/animation>). This project stops every animation in `tokens.css`.
- **WCAG:**
  - 2.2.2 (Pause, Stop, Hide) covers motion beside other content that lasts more than 5 s (<https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html>).
  - 2.3.3 covers only animation that an interaction starts.

### 4.4 Perceived speed (small, mixed evidence)

- **NN/g** (<https://www.nngroup.com/articles/skeleton-screens/>):
  - no indicator under 1 s;
  - skeletons for full-page loads under 10 s;
  - progress bars beyond 10 s;
  - a "frame-display" skeleton (header and footer only) is not recommended.
- **Viget** (2017, 136 people): skeletons felt slowest, 2.82 s against 2.41 s for a spinner and 2.29 s for a blank screen. **[unverified: page blocked, numbers from secondary sources]**
- **A uxdesign.cc study:** a slow left-to-right shimmer felt shorter than a pulse. **[unverified]**
- **Mejtoft et al.** (ECCE 2018, doi 10.1145/3232078.3232086): skeletons rated faster. **[full text not read]**
- **For this project:** a skeleton is a CLS tool first. Whether its motion makes waits feel shorter is not settled, which favours a quiet pulse, or none.

### 4.5 Testing that a skeleton matches

- **Gleb Bahmutov** compares the skeleton's heading box with the real heading's in Cypress, and slows the data so the skeleton actually shows (<https://glebbahmutov.com/blog/testing-loading-skeletons/>).
- **A public CLS gate** (<https://github.com/lukedj78/dev-flow/pull/40>):
  - network throttling hid the shift, so it delays the data itself ("the data, not the network");
  - it measures at three widths;
  - it reworks the skeleton until CLS ≤ 0.05.
  - Next.js's `instant()` does exactly this: it holds the dynamic data, not the network.
- **Layout Instability API:** `layout-shift` entries without recent input, and their `sources[].previousRect` / `currentRect`, name what moved (<https://web.dev/articles/debug-layout-shifts>). `performance.spec.ts` already collects them.

### 4.6 What the sources agree on

1. Put as much as possible in the shell; give few, deliberate boundaries; keep static labels as real text.
2. Build the fallback from the content's own layout primitives; size text bars from the type (Primer's one-line height, MUI's font-size bar, Polaris's line-height token), and counts from known data (`lines`, `rows`).
3. Libraries that wrap or measure real children need the children, or client code. Neither fits a server-rendered Suspense fallback, whose children do not exist yet.
4. Hide the shapes from assistive technology, announce once per region, and stop the motion under reduced motion.
5. Test geometry by holding the data, comparing boxes, and summing layout shifts.

## 5. The options compared

| Option | Matches the content | JS cost | Maintenance | Fit with RSC and Cache Components | Verdict |
|---|---|---|---|---|---|
| **A. Hand-drawn copies** (today, shadcn's `Skeleton` bars) | only as well as the copy; drifts silently | none | two markups per component | good | what drifted (section 3) |
| **B. One view, two states** (the real view rendered without data, text replaced by a `1lh` × `n ch` placeholder) | exact for structure, spacing, type and borders; line and item counts from the shell or a default | none for Server Components; client views already shipped | one markup; the view gains a `null` branch per leaf | good: the fallback is a Server Component rendered into the static shell | **recommended** |
| **C. Wrapper that infers size from children** (MUI `Skeleton` with children, Chakra `isLoaded`, `react-loading-skeleton` inside the component) | exact only when the children are rendered with placeholder data; inferring from nothing gives nothing | a client library (several KB) for most; wrappers that read children need the children | low | poor: most are client components, and the content does not exist yet when the fallback is rendered on the server | rejected (B gives the same result without a library) |
| **D. CSS over the real markup** (`color: transparent` text over a fill, `:empty`) | exact, but needs real or dummy text to size the lines | none | low | good | folded into B: the placeholder is the sized span instead of dummy text, so no fake words reach the HTML, search engines or screen readers |
| **E. Generated from a layout snapshot at build time** | exact for the snapshot's data only; any other data length differs | none at run time; a build step | tooling to keep alive; few maintained tools | poor: snapshots need a rendered page per state and width | rejected |
| **F. Reserve size only** (`min-height`, `aspect-ratio`, no shape) | height only; no structure | none | low | good | used inside B for image slots and unknown counts, not alone |
| **G. No skeleton: content in the static shell or prefetched** | n/a: nothing to match | none | none | best | first choice wherever data is cacheable (D-112, spec 01); B is for what must remain a hole |

## 6. Recommendation

### 6.0 Decided by the owner (2026-11-26)

Sections 6.1 to 6.8 are the recommendation as written for the discussion. Where they leave a choice, this section settles it (D-113):

1. **Placeholders match their content exactly where its shape is known.** "Exact" means every box, line height, gap and border, and therefore the position of everything after it. The width of a bar inside a line is an estimate when the text is unknown, which moves nothing.
2. **Where the content itself cannot be known, a general loader**, not imitation shapes: a reserved area with a still muted fill, a labelled spinner, and one status announcement. This covers search results and search without results, the first switch to a refine view, the cart's contents on a full page load, rails, and the whole-page fallback of a product or category URL never rendered before.
3. **The cart on a client navigation** draws as many placeholder lines as the cart has lines. The cart summary carries only Magento's total quantity today (`itemCount`), so DS-12 adds the line count; a cart action's snapshot, which holds the lines, comes first. A full page load shows the general loader. No hint cookie (section 6.7).
4. **Motion: a delayed pulse.** The design system's pulse (opacity to 0.55 over 1.6 s, `ease-standard`) starts after 300 ms, so a fast hole never flickers. The general loader's spinner appears after the same 300 ms; its region and fill are there from the first paint. Nothing moves under reduced motion.
5. **Static labels stay real text**: headings, captions and button labels.
6. **Two checks** keep it exact (section 6.3, as amended by spec 11 section 5.3.1): the pair check, and the reveal check, which requires no movement over exact placeholders and, over the general loader and the cart's lines, nothing above or beside the hole moving and the page within the 0.01 CLS budget.
7. **The task is DS-12 in Phase 4 — Design**, the unbuilt loading check of spec 11 section 5.3. The checks are built first, then the components, in the order visitors see them.

Where sections 6.1 to 6.8 differ from this section, this section wins. In particular: 6.2's declared default counts for search and the cart, and its "accept a shorter result", give way to the general loader; 6.5's "no live announcement" does not apply to the general loader, which announces once; and in 6.6's table, the rows for `SearchResultsSkeleton`, `ProductRailsSkeleton`, `ProductViewSkeleton`, `CategoryFrameSkeleton` and `EmptyCartSkeleton` become the general loader (the cart: placeholder lines on a click), and `ProductCard` keeps a placeholder state only where its product is known and only its price is missing (the cached grid's store-config hole), where it is exact. The questions of section 7 are answered here.

**One view, two states, with a sized text placeholder and a box test.** It is the only option that matches by construction rather than by care, it adds no JavaScript (the views are mostly Server Components; the client views are shipped already), and it is what the project's four exact fallbacks already do.

### 6.1 How a component declares its skeleton

- An async component with a hole is split into a loader and a view: `ProductDetails` (async: reads, then renders) becomes `ProductDetails` → `<SpecTableView rows={…} />`, and the fallback is `<SpecTableView rows={null} count={attributes.length} />`. The view takes its data or `null`, plus whatever the shell already knows (counts, names, the page size). Spec 03's rule "every async component exports its skeleton beside it" becomes "every async component's view renders its own placeholder state"; the exported `…Skeleton` is at most a one-line wrapper that passes `null`.
- Inside the view, the placeholder state changes **only leaves**:
  - **Text** keeps its element and classes; its text is replaced by `<Placeholder chars={n} />` (or `lines={n}` for a paragraph): an `inline-block` span with height `1lh` (the element's own line height, so a 38 px heading line gets a 38 px placeholder line with no number written down), width `n ch` capped at 100 %, `vertical-align: top` so it does not add the baseline's descender space to the line, the muted fill and the pulse, `aria-hidden`. The project already uses `h-lh` and `ch` widths (`ListingTotalPlaceholder`). The box is the full line, so layout is exact. The painted bar can be thinner, about the text's x-height to cap height, through vertical padding and `background-clip: content-box`, which MUI's 60 % scale and Primer's half-leading also give. That is a look decision, not a layout one.
  - Static labels stay real text: headings such as "Description", "Related products", the spec table's caption, and button labels (Polaris's rule).
  - **Images** keep their slot (the ratio box with the muted fill, as the product card and the gallery's `SLOT` already are), without the pulse: spec 03 already says the LCP slot is a static box.
  - **Controls** render as themselves, disabled (as `BuyBoxView` does).
  - **Repeated items** render `count` placeholder items through the same item component.
  - Borders, hairlines, paddings, gaps and grid tracks are not touched, because they are the view's.
- `Skeleton` stays for the few places with no view to reuse (the editor), and takes the design system's motion.

### 6.2 Variable content

| Case | Rule |
|---|---|
| The count is in the shell (a cached grid's `products.length`, spec rows from `product.attributes`) | pass it; exact |
| The count is not known (search results, the cart's lines) | a declared default (the page size; one cart line?) and accept a shorter result shrinking the page **only below the fold**: a reveal that shrinks content in view is a CLS cost |
| Text whose length is unknown (a product name in a card) | the placeholder's line count is the view's own reserved minimum. If names wrap to two lines often, the honest fix is a design choice: reserve two lines in the **real** card too (`min-h-[2lh]`), which makes the card rows even and the placeholder exact (open question 2) |
| The result is empty, or a different layout (no search results, an empty cart) | the placeholder shows the more common layout; the rare one may move content. Where it is above the fold and common, give the rare layout the same reserved height |
| An optional slot that may render nothing | `fallback={null}`, as today (spec 04 section 4.6) |

### 6.3 Keeping skeleton and content in sync: two checks

1. **The pair check** (a browser test on the fixture-origin build, cheap and deterministic): a test-only page under `tests/e2e/pages/` renders, for each view, the view with recorded fixture data and the view without data in two containers of the same width, at 390 and 1440 px. For every element present in both (by `data-slot`, plus the root), the boxes must be equal within ±1 px (spec 11's layout tolerance); the root's height must be equal unless the view declares a variable part (section 6.2) and says which. A new hole without an entry fails a lint-like check in the same test ("every `Hole` fallback is a view with `null` or listed as an exception").
2. **The reveal check** (spec 11 section 5.3's loading check, on the real pages with request-time holes: search, refine, cart, product stock): with `instant()` (already used by `link-prefetch.spec.ts` and the Instant Navigation testing API already in the e2e build), load the page, record the fallback's box and the boxes of what follows it, release, wait for the content, and require the same boxes and a layout-shift sum of 0 over the reveal (the `PerformanceObserver` that `performance.spec.ts` already uses). It runs in the targeted pull-request check only for the pages a diff touches (#315).

The design boards stay as they are: a board draws content, not loading states, and spec 11 section 7 already routes skeletons to the loading check instead.

### 6.4 Motion and reduced motion

- Keep a **pulse of opacity**, not a shimmer: opacity animates on the compositor, a moving gradient repaints every frame (spec 11's budgets require compositor-only animation). Take the design system's values (`nl-pulse`: 0.55 at 1.6 s, `ease-standard`, `radius-sm`) instead of Tailwind's.
- Reduced motion is already handled globally in `tokens.css`; the placeholder then stands still.
- Optionally start the pulse after a short delay (`animation-delay`, 300 ms as Primer's `SkeletonBox` does; open question 3) so a hole that resolves quickly never flickers; the placeholder's fill is there from the first paint either way, so this changes motion only, never layout.

### 6.5 Accessibility

- `aria-busy="true"` on the region that is loading (the view's root in its placeholder state), not on each bar; the placeholders `aria-hidden` (Roselli; the design system's `Skeleton` already is). `aria-busy` alone is honoured by few screen readers, so it is a hint, not the announcement.
- No live announcement for holes that load with the page (they would announce on every visit). For loads the visitor started (a refine, delivery options, the card form) the existing pending state and a visually hidden status ("Loading results") are enough; spec 03 section 1 already keeps the old grid dimmed during a refine.
- A disabled control in placeholder state keeps its accessible name, so a screen reader hears "Add to cart, dimmed" rather than nothing.

### 6.6 What would change

| Today | After |
|---|---|
| `ProductCardSkeleton` (copy) | `ProductCard` with `product={null}`: image slot, `Placeholder` in the name, details and price lines; `ProductGridSkeleton` and the rails' fallback use it |
| `FilterPanelSkeleton` | the panel's own facet group with placeholder heading and `n` placeholder option rows (n = a default, or the facets of the default view where the shell has them) |
| `CategoryHeaderSkeleton`, `CategoryFrameSkeleton` | `CategoryHeader` without data (breadcrumb and heading placeholders, description lines when the shell knows there is one), the real toolbar in its placeholder state instead of a fixed box |
| `SearchResultsSkeleton` | `SearchFrame`'s view without data: same heading, toolbar and gaps |
| `ProductViewSkeleton` | `ProductView` without data, every part of the buy column present |
| `ProductPriceSkeleton` | `ProductPriceView` without prices (one figure placeholder in the price's own type) |
| `ProductDetailsSkeleton` | `SpecTable` with `attributes.length` placeholder rows: exact |
| `ProductRailsSkeleton` | one rail heading and four placeholder cards; it is below the fold, so the variable count is accepted (or `null`, open question 4) |
| `EmptyCartSkeleton` | the cart page's view without data in the common layout: the lines' list with one or two placeholder lines and the summary (open question 1) |
| `TopCategoriesSkeleton`, footer, header and search-suggestion blocks | the link list's view with placeholder links; low priority (seen only after a failed prerender) |
| `Skeleton` | the design system's pulse and radius, `aria-hidden`; `Placeholder` added beside it |
| exact fallbacks (buy box, picker, badge, count) | unchanged |

The order follows what visitors see: the cart and search first (every visit), then the product card (every grid, search, rail), then the unlisted-URL page skeletons, then the rest.

### 6.7 Placeholders for different states (the owner's question, 2026-11-26)

A placeholder can take a different form for each state of its content. What limits it is **what is known when the placeholder is drawn**: the fallback sits in the static shell, which is built before any request, so the server cannot choose the fallback from the visitor's cookies without making the shell request-time.

| What decides the state | Example | Can the placeholder match it? | How |
|---|---|---|---|
| Data in the static shell | product type (simple, configurable, bundle, grouped), number of attributes, whether a category has a description, a grid's page size | **Yes, exactly, at no cost** | the view gets those values, which the page already has; the buy box already does this per product type |
| The visitor's state, on a client navigation | the cart has 3 lines; signed in or not | **Yes** | the fallback is a client view that reads the cart provider (already on every page): on a click from another page the count is known, so the fallback draws 3 placeholder lines, or the empty box. A full page load shows the default (below) |
| The visitor's state, on a full page load | the same, typed in the address bar or reloaded | **Only with a hint read before first paint** | both forms in the HTML, and a tiny inline script sets a class on `<html>` from a non-secret hint cookie (for example "cart has N lines"), and CSS shows one form. Costs a new cookie and about 200 bytes of inline script per page; a stale hint shows the wrong form, as today. The sealed cart cookie cannot be read by the browser, so it needs a separate hint (a design decision, open question 6) |
| The result itself | a search with or without results; the result count | **No** | nobody knows before Magento answers; show the common form (results) and let the rare form (no results) differ |
| A transition from content already on screen | changing a filter or sort | **Not needed** | the current grid stays, dimmed (spec 03 section 1); better than any placeholder |

### 6.8 Cost

- JavaScript: none for Server Component views; client views (the buy box, the gallery) already ship their code. `Placeholder` is CSS only. Rough bytes per route stay as they are (today 260–270 KB against the 280 KB budget).
- HTML: a placeholder view is about as large as today's copies; a 24-card placeholder grid is a few kilobytes, which matters only for the request-time holes (they stream after the shell anyway).
- Maintenance: one markup per component instead of two; the pair check fails when they drift.

## 7. Open questions for the owner (answered in section 6.0)

1. **The cart page:** the skeleton must guess between an empty cart and a cart with lines. Show the lines' layout (one or two placeholder lines and the summary, right for returning shoppers), or keep the empty box? A third option: the browser already knows the cart count (the badge reads it), but the page's fallback is in the static shell, so that cannot pick the layout without client code.
2. **Product names in cards:** reserve two lines for the name in the real card (`min-h-[2lh]`), so rows are even and the placeholder is exact? It changes the Category, Search and Product boards slightly (a one-line name leaves a 20 px gap), so it is a design decision.
3. **The pulse:** keep it from first paint (the design system today), delay it about 300 ms, or drop motion entirely and show a still fill (cheapest; many shops do)?
4. **Holes below the fold with an unknown count** (rails, the empty cart's "New in"): accept that they shrink on reveal (no CLS when out of view), or reserve the most likely size?
5. **Visitor-dependent placeholders on a full page load** (section 6.7): add a non-secret hint cookie and a tiny inline script so a reload of the cart page draws the right number of lines? Or use the visitor's state only on client navigations, where it costs nothing?
6. **Where the task goes:** Phase 4 — Design (spec 11's loading check is its unfinished part, and every page task there is merged), or Phase 7 — Hardening? And should the test-only pair page be built first, as a measuring tool, before changing the components?
