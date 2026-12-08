# 08 — Design & UX for a distinctive, high-converting Next.js storefront

Research date: 2026-11-19. Versions were read from the npm registry and vendor changelogs on that day.
Labels: **[V]** = verified on a primary source (URL in Sources). **[I]** = my inference / recommendation. **[U]** = could not confirm on a primary source.

---

## 1. What the best storefronts are doing right now

### 1.1 Award galleries (verified entries)

Awwwards "E-commerce Honors" list, read 2026-11-19 **[V]**:

| Site (award date) | What makes it feel fresh | Stack tags on Awwwards | Jury dev scores worth noting |
|---|---|---|---|
| Serotoninn (SOTD 4 Aug 2026), womenswear | Two-colour red/black palette, campaign video section, best-seller card slider, slider/page transitions, pre-loader | WordPress, GSAP, Swiper.js | Animations 7.60, **Accessibility 6.60** |
| Bucks Sauce (SOTD 3 Jul 2026), BBQ sauce | Interactive 3D fruit spread, stop-motion bottle animation, vertical menu, animated product grid, cream/near-black palette | GSAP, Vercel | Dev 7.28 |
| Aardvark Book Club (SOTD 30 Aug 2026), books | Scroll-driven 3D book reveal, "jiggly" CTA, genre discovery on hover, page transitions | GSAP, Barba.js, Webflow | **Accessibility 6.80, Performance (WPO) 6.60** |
| Oura Ring (Hon. Mention Apr 2025), wearables, by Instrument | Calm cream/navy palette, video hero, "spend a day with" storytelling page, PLP→PDP transition, strong UX writing | — | — |

Other 2025–26 honourees on the same list: Maison Des Elites, Coutumes, Outfit, Drop Edition, Gielly Green, LAB46, CANCAN Furnishings, Polène, Telepathic Instruments, Daylight (basement studio) **[V]**.

Pattern reading **[I]**: the award tier is dominated by (a) a restricted two-colour palette, (b) one "hero object" in 3D or stop-motion, (c) oversized display type, (d) page transitions, (e) GSAP. The same jury gives these sites their lowest marks on accessibility and performance (6.6–6.8/10) **[V]** — exactly the gap a Next.js build with native browser features can close.

Godly and Land-book could not be machine-read (redirect / HTTP 403) **[U]**; use them for manual moodboarding only.

### 1.2 Reference builds on commerce frameworks

- **Vercel Shop** (github.com/vercel/shop, MIT) is the reference Next.js storefront for Shopify's rebuilt, framework-agnostic Hydrogen (GA 14 Oct 2026). README: Next.js 16 App Router, React 19 + React Compiler, Tailwind CSS 4, shadcn/ui, partial prerendering with tagged caches invalidated by webhooks, optimistic cart, and an opt-in "Shop Agent" AI assistant in a side drawer **[V]**. This is the closest architectural twin to our build; clone it to study loading states and cart UX, not to copy its look.
- **BigCommerce Catalyst** (MIT, Next.js, Node 24) ships accessibility- and performance-oriented commerce components **[V]**; a good second reference for component inventory.

### 1.3 The patterns worth adopting (and how each maps to our stack) [I]

| Pattern | Adopt? | Implementation |
|---|---|---|
| Editorial / bento landing sections | Yes | CSS grid + container queries; server components, zero JS |
| Oversized variable typography | Yes | `next/font` variable fonts, `clamp()` fluid scale |
| Shared-element PLP→PDP morph | Yes, signature interaction | React `<ViewTransition name>` (stable in React 19.3) |
| Cart drawer + quick-add + optimistic count | Yes | Base UI Drawer, `useOptimistic`, Server Actions |
| Sticky buy bar on mobile PDP | Yes, slim and quiet | `position: sticky` + IntersectionObserver on the main CTA |
| Search-first navigation / command palette | Yes | cmdk-style dialog; full results page remains primary |
| Scroll-driven storytelling | Only on campaign/CMS pages | CSS `animation-timeline: view()`; never scroll-jack |
| Conversational shopping assistant | Opt-in, discovery only | Side drawer; human escalation for order issues |
| Shoppable video | Phase 2 | Poster-first, click-to-play, captions |
| 3D / AR | Per-product opt-in | `<model-viewer>` lazy-loaded; not global R3F |

---

## 2. Evidence: what actually converts

### 2.1 Headline numbers [V]

- **Speed.** Shopify's analysis of its own stores (published 27 Apr 2026): conversion is ~3.5% lower per extra 100 ms of LCP; stores at 2.5 s LCP convert ~30% lower than at 1.5 s; ~1.5% lower per extra 32 ms of INP; no comparable CLS signal. Correlational, vendor data.
- **Core Web Vitals "good"**: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 at p75 (web.dev).
- **Cart abandonment** averages 70.22% across 50 studies (Baymard, updated 28 Oct 2026). Top fixable reasons: extra costs 40%, slow delivery 20%, card-trust 19%, forced account 18%, long/complex checkout 17%, errors/crashes 17%. Average US checkout shows 23.48 form elements; ideal is 12–14. Baymard estimates a 35.26% conversion gain from checkout fixes on an average large site.
- **PDP** (Baymard, updated 18 Mar 2026): 62% of mobile sites are "mediocre or worse". 57% hide sizes in drop-downs; 67% show no total-cost estimate near the buy box; 44% omit returns info; 89% make "save for later" hard or login-gated; 37% lack in-scale images.
- **PLP** (Baymard, updated 9 Sep 2025): 78% of mobile sites poor-to-mediocre. 80% show fewer than 3 thumbnails per item; 42% list variants as separate items; 51% miss essential filters; 69% miss essential sorts; 66% of mobile sites show applied filters only inside the filter panel.
- **Checkout** (Baymard, updated 3 Nov 2026): 56% push account creation inside checkout; 72% don't collapse completed steps into summaries; 48% show delivery speed instead of a date; 95% have a poor quantity control; 47% require a phone number without saying why; 93% use generic validation errors (mobile benchmark, updated 14 Jul 2026).
- **Carousels** (Baymard, updated 3 Apr 2025): ~46% of homepage carousels have UX issues; never auto-rotate on mobile; static sections test as well.
- **Scroll-jacking** (NN/g, 6 Aug 2023): disorients users, worst on mobile and when text is tied to altered scroll speed; "can do more harm than good".
- **AI** (Baymard survey of 2,273 US shoppers, published 27 Oct 2026): 63% prefer a chatbot for feature comparison, 59% for stock checks, 56% for recommendations; 66–69% want a human for order problems; 60% say AI-generated product images reduce purchase confidence.

### 2.2 Do / Don't

**Do**
1. Button-style variant selectors with visible out-of-stock states (Magento configurable options map 1:1).
2. Show delivery **date**, returns summary and an estimated total next to Add to Cart.
3. Merge colour variants into one PLP card with swatches; ≥3 images per card (swipe on mobile, hover-cycle on desktop).
4. Applied-filter chips above the grid; multi-select within a filter; price, rating, colour, size, brand filters; sort by price, rating, best-selling, newest.
5. Guest checkout first; offer account creation on the success page. Collapse completed steps into editable summaries.
6. Stepper quantity control (− 1 +), inline specific validation, correct `inputmode`/`autocomplete`, address autocomplete.
7. Guest wishlist (local, merged on login).
8. Search field with a visible submit button, typo-tolerant autocomplete.
9. Real photography for primary product media; AI imagery only for secondary content, labelled.
10. Thumbnails for the PDP gallery on desktop (94% of sites do); swipe + clear indicator on mobile.

**Don't**
1. Scroll-jack, change scroll direction, or put key content inside a pinned sequence.
2. Auto-rotating hero carousels on mobile; pre-loaders/intro animations before LCP.
3. Custom cursors, hover-only disclosure of price or CTA, "jiggly" primary buttons.
4. Text baked into images; low-contrast text over video.
5. Hide the price, variant or CTA below a long story on mobile.
6. Infinite scroll without a reachable footer and restorable position (use "Load more" + URL state).
7. Gate cart, wishlist or checkout behind login.
8. Global smooth-scroll hijacking as a default.

---

## 3. Toolkit (versions as of 2026-11-19)

| Layer | Choice | Version / status [V] | Notes |
|---|---|---|---|
| Framework | Next.js | 16.4.6 (16.4 released 6 Oct 2026) | Cache Components recommended for all apps and default in `create-next-app`; `cacheComponents: true`, `partialPrefetching: true` |
| UI runtime | React | 19.3.1 | `<ViewTransition>` and Fragment Refs **stable** in 19.3 |
| CSS | Tailwind CSS | 4.3.5 (6 Nov 2026) | CSS-first `@theme`, default palette in OKLCH; 4.3.4 added `@tailwindcss/turbopack` |
| Component source | shadcn CLI | 4.23.0 | **Base UI is the default base since Jul 2026**; `-b radix` or `--base aria` to choose otherwise; Radix "not deprecated" |
| Primitives | `@base-ui/react` | 1.9.0, MIT | Recommended. Radix (`radix-ui` 1.8.1) still supported |
| Alt primitives | `react-aria-components` | 1.22.1, Apache-2.0 | First-class shadcn base since Jul 2026; strongest i18n/date/RTL story |
| Drawer | shadcn Drawer on Base UI | — | shadcn docs: "now uses Base UI instead of Vaul". **Vaul 1.1.2 (Dec 2024) README says "This repo is unmaintained"** — do not adopt |
| Command palette | `cmdk` | 1.1.1 (Aug 2025), MIT | Stable but slow-moving; fine behind shadcn `Command` |
| Motion (JS) | `motion` | 14.14.0 (13 Nov 2026), MIT; **14.0.0 major on 2 Oct 2026** | Use for springs, gestures, layout; pin minor |
| Timeline animation | `gsap` | 3.15.1; "Standard no-charge" licence, effective 30 Apr 2025 | Free for commercial sites incl. former Club plugins; not OSS; Webflow can revise terms; banned for competing no-code animation builders |
| Smooth scroll | `lenis` | 1.3.27, MIT | See below — not a default |
| Carousel | `embla-carousel-react` | 8.6.0, MIT | Default for galleries; `swiper` 14.4.0 is the heavier alternative |
| 3D | `@google/model-viewer` | 4.4.0, Apache-2.0 (peer `three ^0.183.0`) | AR via Scene Viewer / Quick Look |
| 3D (custom) | `@react-three/fiber` | 9.8.2 (peer `react >=19 <19.4`), drei 10.7.9, three 0.187.0 | Only for a bespoke hero; note the three peer mismatch with model-viewer |
| Toasts / OTP / URL state | `sonner` 2.0.8, `input-otp` 1.5.0, `nuqs` 2.10.3 | — | nuqs for filter/sort state in the URL |

### Native platform features — what is safe today [V]

| Feature | Baseline status | Use |
|---|---|---|
| Container queries (size) | Widely available (since Aug 2025) | Product card, bento tiles |
| Container style queries | Newly available 19 May 2026 (Firefox 151) | Theme variants |
| Popover API | Newly available Jan 2025 | Tooltips, mega-menu, filters |
| `@starting-style` | Newly available Aug 2024 | Enter animations without JS |
| Same-document View Transitions + `view-transition-class` | Newly available 14 Oct 2025 (Firefox 144) | Navigation morphs |
| Scroll-driven animations | **Newly available 27 Oct 2026 (Firefox 159)**; Safari 26, Chrome 115 | Reveal/parallax; wrap in `@supports (animation-timeline: view())` for older browsers |
| Anchor positioning | **Not Baseline**: full in Safari 27; partial in Chrome 125+ and Firefox 147+ (caniuse) | Progressive enhancement only; keep JS positioning from Base UI |
| Cross-document view transitions, `interpolate-size`, scroll-triggered animations | Limited (no Firefox / Chromium-only) | Enhancement only |

### View Transitions in Next.js — the gotchas that matter [V]

- Docs (updated 18 Nov 2026): works in the App Router "with no configuration"; `import { ViewTransition } from 'react'`; `<Link transitionTypes={['nav-forward']}>`.
- **The morph only plays when the destination renders in the same commit as the navigation (prefetched/cached).** If the PDP suspends into a fallback first, no pair forms. Design consequence: the PDP image + title must live in the cached/prefetched shell (`'use cache'`), with price/stock streaming behind Suspense.
- **Browser Back/Forward and `router.back()` do not animate** (React skips them to preserve scroll restoration).
- Add `::view-transition { pointer-events: none; }`, use `default="none"` on named elements, keep names unique per page, anchor the header with its own `viewTransitionName`.
- Reduced-motion override is manual (CSS media query zeroing durations).

### Lenis verdict [I, facts V]

Lenis wraps native scroll (sticky still works) and respects reduced motion by default, but has no CSS scroll-snap support, stops over iframes (payment/3-D Secure/video embeds), and caps at 60 fps in Safari (30 in low-power mode). It also adds main-thread work to every scroll frame. Recommendation: **off globally**; allow it only on self-contained campaign pages, never on PLP, cart or checkout.

### GSAP vs Motion vs CSS [I]

Order of preference: CSS (transitions, `@starting-style`, scroll-driven, View Transitions) → Motion for interactive springs/drag/layout in client islands → GSAP only for authored campaign timelines (SplitText, ScrollTrigger), loaded dynamically on those pages.

---

## 4. Performance and accessibility guardrails

### Budgets (p75 mobile, field data) [I, thresholds V]

| Metric | Google "good" | Our budget |
|---|---|---|
| LCP | ≤ 2.5 s | ≤ 2.0 s (PDP/PLP), ≤ 1.8 s (home) |
| INP | ≤ 200 ms | ≤ 150 ms |
| CLS | ≤ 0.1 | ≤ 0.05 |
| First-load JS per route (gzip) | — | ≤ 130 kB PLP/PDP, ≤ 170 kB checkout |

Rules: LCP element is always a server-rendered `next/image` with `priority` and explicit aspect ratio; fonts via `next/font` (self-hosted at build, automatic fallback metric adjustment, max 2 families + optional mono); no animation library in the root layout; animate only `transform`/`opacity`; 3D, video, chat, reviews and carousels load on interaction or visibility; use `export const ensureStatic` on catalogue/CMS layouts to stop accidental dynamic rendering (Next.js 16.4) **[V for the API]**.

### Motion rules [I]

Durations 150–400 ms (Next.js guide uses 150 ms exit / 210 ms enter / 400 ms move); a single easing token set; `prefers-reduced-motion` keeps opacity fades and removes translation, parallax, auto-play and 3D spin; no auto-playing video with sound; pause control on anything moving longer than 5 s (WCAG 2.2.2).

### Legal baseline [V unless marked]

- The European Accessibility Act covers e-commerce services (European Commission). Obligations apply since 28 June 2025; micro-enterprises providing services are exempt; penalties are national **[U — from law-firm and vendor summaries; primary legal text not fetched]**.
- **EN 301 549 v4.1.1 was published 2 Sep 2026 and aligns with WCAG 2.2 AA**, but is not yet cited in the Official Journal; Deque's tracking moved the expected citation to 22 Jan 2027, so it does not yet carry presumption of conformity. Build to WCAG 2.2 AA now.
- WCAG 2.2 additions that hit storefronts: 2.4.11 Focus Not Obscured (sticky header/buy bar must not cover focus), 2.5.7 Dragging Movements (carousels, price sliders, drawers need button alternatives), 2.5.8 Target Size ≥ 24×24 CSS px (swatches, quantity steppers, pagination), 3.3.7 Redundant Entry (billing = shipping), 3.3.8 Accessible Authentication (allow paste/password managers, no puzzle-only CAPTCHA), 3.2.6 Consistent Help.

### Implementation checks [I]

- Drawers/modals: Base UI handles focus trap, return focus, `Esc`, scroll lock and `inert`; announce cart changes via an `aria-live="polite"` region; the drawer must be dismissible without a drag gesture.
- Colour: define tokens in OKLCH and enforce contrast in CI (4.5:1 text, 3:1 UI/focus). Bold accents are used as **surfaces with dark text** or as large display type, never as small text on white. Focus ring: 2 px, offset, token `--ring`, visible on every surface.
- Touch targets 44 px on primary controls; 24 px hard minimum.
- Publish an accessibility statement page (CMS-managed) per store view.
- CI: axe + Lighthouse CI + Playwright keyboard walkthrough of add-to-cart → checkout.

---

## 5. Design-system approach

### Tokens and theming [I]

Three tiers in CSS, exposed to Tailwind with `@theme inline`:

1. **Primitive** — OKLCH ramps (`--brand-50…950`, `--neutral-*`), type scale, spacing, radii, durations, easings.
2. **Semantic** — `--background`, `--foreground`, `--surface`, `--muted`, `--accent`, `--accent-foreground`, `--border`, `--ring`, `--success`, `--warning`, `--destructive`, `--sale`.
3. **Component** — `--card-radius`, `--button-height`, `--pdp-gallery-ratio`, `--header-height`.

Theming per Magento store view / brand: the server resolves the store code and sets `<html data-theme="brand-x" data-mode="dark">`; each theme is one CSS file overriding tiers 1–2 only. Theme files can live in a shared package and be `@import`ed (Tailwind docs pattern **[V]**). Dark mode is a semantic-tier swap; product imagery sits on a fixed neutral "stage" token so photos never invert.

### Loading states that match streaming [I]

Rule: the **static shell is the skeleton**. Everything knowable at build/cache time (layout, image box with aspect ratio, title, breadcrumbs, description) renders in the cached shell; only personalised or volatile regions get Suspense fallbacks sized to their final dimensions: price/stock/delivery promise, cart count, customer greeting, recommendations, reviews. Skeletons use the `--muted` token, no shimmer under reduced motion, and reveal with the `enter="slide-up"` ViewTransition pattern from the Next.js guide.

### Optimistic micro-interactions [I]

Add to cart (button morphs to "Added", count bumps, drawer opens with the line already present), quantity stepper, wishlist heart, filter chips, coupon apply, newsletter signup — all via `useOptimistic` + Server Actions with rollback toast (`sonner`).

### Page templates

Home; CMS page; CMS landing/campaign; Category (PLP) with layered navigation; Search results; Brand/attribute landing; PDP for simple, configurable, bundle, grouped, downloadable, virtual and gift-card products; Compare; Wishlist (guest + account); Cart page; Cart drawer; Checkout (contact, shipping address, shipping method, payment, review); Order success; Guest order lookup; Auth (login, register, forgot/reset, email confirmation); Account (dashboard, orders, order detail, invoices/shipments, returns, addresses, profile, stored payment methods, downloadable products, reviews, newsletter preferences); Store locator; Contact; Blog index/article (if used); Accessibility statement; legal pages; 404; 500; maintenance; offline.

### Component inventory

- **Shell:** announcement bar, header, mega-menu, mobile nav drawer, search overlay/command palette, store/language/currency switcher, footer, cookie consent, breadcrumb, skip links.
- **Catalogue:** product card (media, swatches, badges, price, rating, quick-add), product grid, filter sidebar / filter sheet, applied-filter chips, sort select, pagination / load-more, category hero, empty state.
- **PDP:** media gallery (Embla + thumbnails + zoom/lightbox + video + 3D slot), variant selectors (swatch, button, select fallback), bundle/grouped configurators, price block (tier, special, tax labels), stock/delivery promise, add-to-cart, sticky buy bar, wishlist/compare/share, accordion details, size guide dialog, reviews (summary, list, form, media carousel), related/upsell/cross-sell rails, recently viewed.
- **Cart/checkout:** line item, quantity stepper, coupon, gift options, totals, shipping estimator, free-shipping progress, address form + autocomplete, shipping method list, payment method list, order summary, step summary cards, express-pay row.
- **Primitives:** button, input, select, combobox, checkbox, radio, switch, slider, dialog, drawer, sheet, popover, tooltip, tabs, accordion, toast, badge, skeleton, price, rating, rich-text renderer, CMS block renderer.

---

## 6. Three design directions

### A. "Editorial Index" — recommended default

- **Mood:** an independent magazine that happens to sell things. Calm, confident, content-led.
- **Type (all OFL on Google Fonts, variable unless noted) [V axes]:** display **Fraunces** (axes `opsz` 9–144, `wght`, `SOFT`, `WONK`) used large with optical sizing; UI/body **Instrument Sans** (`wght` 400–700, `wdth` 75–100); numerals/specs **Geist Mono** (`wght` 100–900). Lighter alternative display: Instrument Serif (static, single weight).
- **Colour:** warm paper `oklch(0.975 0.01 85)`, ink `oklch(0.2 0.01 60)`, one saturated accent per store view (e.g. vermilion `oklch(0.65 0.22 30)`) used on surfaces and large type; dark mode = ink background, paper text.
- **Layout:** 12-column grid with deliberate asymmetry; bento editorial tiles on home and category heroes; hairline rules; generous image crops in two fixed ratios (4:5 product, 3:2 editorial); PLP stays a strict, scannable grid.
- **Signature interactions:** product image morphs from card to PDP gallery (ViewTransition); headline weight/optical-size shifts on scroll via CSS scroll-driven animation; cart drawer slides with step summaries; "index" search overlay with keyboard navigation.
- **Suits:** fashion, home and living, beauty, books, specialty food, multi-brand lifestyle.

### B. "Spec Sheet"

- **Mood:** precision instrument / technical catalogue. Dense, fast, trustworthy.
- **Type:** headings **Archivo** (`wdth` 62–125, `wght` 100–900) set condensed and uppercase; UI **Geist**; data **JetBrains Mono**.
- **Colour:** cool neutral greys, near-black, one signal colour (safety orange or electric lime) reserved for CTA and status; dark mode first-class.
- **Layout:** visible grid lines, tabular spec blocks, compact cards with key attributes on the card, sticky comparison tray, filter sidebar always open on desktop.
- **Signature interactions:** command-palette search (`⌘K`) with SKU lookup; instant filter updates with optimistic chips; spec diff view in Compare; number tick-up on price/stock changes.
- **Suits:** electronics, tools, auto/bike parts, outdoor gear, B2B and large catalogues (typical Magento territory).

### C. "Soft Pop"

- **Mood:** playful, tactile, sticker-book optimism.
- **Type:** display **Bricolage Grotesque** (`opsz` 12–96, `wdth` 75–100, `wght` 200–800); body **Figtree** (`wght` 300–900).
- **Colour:** 3–4 saturated OKLCH hues at matched lightness used as full-bleed section backgrounds with dark text; large radii; soft shadows.
- **Layout:** chunky cards, rotated badges, oversized product cut-outs, horizontal snap rails.
- **Signature interactions:** spring add-to-cart (Motion), colour-shifting background per product, drag-to-explore rails with button alternatives, optional `<model-viewer>` hero.
- **Suits:** food and drink, kids, pets, gifting, cosmetics, DTC single-brand with a small catalogue.

### Why A as the default [I]

1. **It is fast by construction.** The distinctiveness comes from typography, layout and one native transition — all server-rendered or CSS. No 3D, no GSAP, no smooth-scroll in the critical path, so it fits the LCP/INP budgets and the static-shell model of Cache Components.
2. **It is CMS-shaped.** Editorial tiles are exactly what a block-based CMS produces; merchandisers can make the site look different every week without developer work.
3. **It stays usable.** Conventional header, strict PLP grid, standard PDP anatomy and a conventional checkout follow Baymard guidance; the "cool" lives in the transitions between conventional states, not in replacing them.
4. **It is re-skinnable.** B and C are token and font swaps plus a handful of component variants on the same system, so a second store view or brand can ship a different direction without forking components.
5. **It is accessible with bold colour.** Accent hues are used on large type and surfaces; body text stays ink-on-paper well above 4.5:1.

---

## Sources

| Source | Date | URL |
|---|---|---|
| Next.js 16.4 release post | 6 Oct 2026 | https://nextjs.org/blog/next-16-4 |
| Next.js guide "Designing view transitions" | updated 18 Nov 2026 | https://nextjs.org/docs/app/guides/view-transitions |
| Next.js Font module reference | updated 18 Nov 2026 | https://nextjs.org/docs/app/api-reference/components/font |
| React 19.3 announcement | 9 Sep 2026 | https://react.dev/blog/2026/09/09/react-19-3 |
| Tailwind CSS releases (v4.3.5) | 6 Nov 2026 | https://github.com/tailwindlabs/tailwindcss/releases |
| Tailwind theme variables docs | read 19 Nov 2026 | https://tailwindcss.com/docs/theme |
| shadcn/ui changelog | read 19 Nov 2026 | https://ui.shadcn.com/docs/changelog |
| shadcn "Base UI as the default" | Jul 2026 | https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default |
| shadcn "React Aria" base | Jul 2026 | https://ui.shadcn.com/docs/changelog/2026-07-react-aria |
| shadcn Drawer (Base UI, migrating from Vaul) | read 19 Nov 2026 | https://ui.shadcn.com/docs/components/base/drawer |
| Vaul repository ("unmaintained") | read 19 Nov 2026 | https://github.com/emilkowalski/vaul |
| Motion changelog (14.14.0; 14.0.0 on 2 Oct 2026) | 13 Nov 2026 | https://motion.dev/changelog |
| GSAP standard licence | effective 30 Apr 2025 | https://gsap.com/community/standard-license/ |
| Lenis README (1.3.27) | read 19 Nov 2026 | https://github.com/darkroomengineering/lenis |
| npm registry (all package versions/licences/peers) | read 19 Nov 2026 | https://registry.npmjs.org/ |
| Web Platform Status API (Baseline data) | read 19 Nov 2026 | https://api.webstatus.dev/v1/features/scroll-driven-animations |
| web-features explorer: scroll-driven animations | read 19 Nov 2026 | https://web-platform-dx.github.io/web-features-explorer/features/scroll-driven-animations |
| caniuse data: CSS anchor positioning | read 19 Nov 2026 | https://caniuse.com/css-anchor-positioning |
| web.dev Web Vitals | updated 31 Oct 2024 | https://web.dev/articles/vitals |
| Shopify store speed vs conversion | 27 Apr 2026 | https://www.shopify.com/enterprise/blog/store-speed-conversion |
| Baymard cart abandonment statistics | updated 28 Oct 2026 | https://baymard.com/blog/cart-abandonment-rate-statistics |
| Baymard product page UX | updated 18 Mar 2026 | https://baymard.com/research-articles/current-state-ecommerce-product-page-ux |
| Baymard product list and filtering UX | updated 9 Sep 2025 | https://baymard.com/research-articles/current-state-product-list-and-filtering |
| Baymard mobile ecommerce UX | updated 14 Jul 2026 | https://baymard.com/research-articles/mobile-ux-ecommerce |
| Baymard checkout UX | updated 3 Nov 2026 | https://baymard.com/blog/current-state-of-checkout-ux |
| Baymard homepage carousels | updated 3 Apr 2025 | https://baymard.com/blog/homepage-carousel |
| Baymard image-gallery thumbnails | updated 10 Nov 2026 | https://baymard.com/blog/always-use-thumbnails-additional-images |
| Baymard AI engagement survey | 27 Oct 2026 | https://baymard.com/research-articles/ai-engagement-quantitative-ux-insights-2026 |
| NN/g Scrolljacking 101 | 6 Aug 2023 | https://www.nngroup.com/articles/scrolljacking-101/ |
| W3C "What's new in WCAG 2.2" | updated 5 Oct 2023 | https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ |
| European Commission: European Accessibility Act | read 19 Nov 2026 | https://commission.europa.eu/strategy-and-policy/policies/justice-and-fundamental-rights/disability/union-equality-strategy-rights-persons-disabilities-2021-2030/european-accessibility-act_en |
| Deque: EN 301 549 v4.1.1 is final | 8 Sep 2026 | https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/ |
| Awwwards e-commerce winners list | read 19 Nov 2026 | https://www.awwwards.com/websites/winner_category_ecommerce/ |
| Awwwards: Serotoninn / Bucks Sauce / Aardvark Book Club / Oura Ring | 2025–2026 | https://www.awwwards.com/sites/serotoninn · https://www.awwwards.com/sites/bucks-sauce · https://www.awwwards.com/sites/aardvark-book-club · https://www.awwwards.com/sites/oura-ring |
| Shopify changelog: Hydrogen 2026-10 GA | 14 Oct 2026 | https://shopify.dev/changelog/blog/hydrogen-2026-10-is-now-available |
| Vercel Shop repository and docs | read 19 Nov 2026 | https://github.com/vercel/shop · https://vercel.shop/docs |
| BigCommerce Catalyst repository | read 19 Nov 2026 | https://github.com/bigcommerce/catalyst |
| Google Fonts metadata (font axes) | read 19 Nov 2026 | https://fonts.google.com/metadata/fonts |

Not verified on a primary source: EAA enforcement and fine figures, micro-enterprise thresholds (law-firm page returned HTTP 403); Godly and Land-book contents; whether shadcn's `Command` on the Base UI base still wraps `cmdk`; Motion 14 breaking changes; any Baymard finding specific to sticky add-to-cart bars (third-party A/B results are mixed).
