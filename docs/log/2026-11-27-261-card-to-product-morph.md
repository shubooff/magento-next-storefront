### 2026-11-27 — #261 The card-to-product image morph

Built the card-to-product view transition as the owner approved it on 2026-11-22 (spec 11 section 1.1), with React's `<ViewTransition>` (React 19.3 in Next.js 16.4, read in the installed `view-transitions.md` guide and in react-dom's code). The decision is D-134. Reworked after the independent review of #405.

- **Only the clicked pair is named:**
  - **The card's side** (`components/listing/image-morph-source.tsx`): once the shopper points at a card, focuses or touches it, a copy of its image is laid over the original, inside a `<ViewTransition>` with an automatic name and no class. React starts a view transition for every navigation that mounts one, so it mounts in that event, never in a navigation.
  - **The arming:** the card's link (`product-card-link.tsx`) arms it in the click, with `flushSync`.
  - **The gallery's side** (`product-gallery.tsx`): it renders its `<ViewTransition>` only for that navigation, through a provider in the shop layout (`image-morph-context.tsx`).
- **Only when prefetched:**
  - The Link wrapper (`components/ui/link.tsx`) calls `onPrefetchedNavigate` only when Resource Timing shows a successful response for the product page's `_rsc` request. Next.js 16.4 has no public API for a prefetch's completion.
  - The gallery joins only if it renders within 100 ms of the click.
  - Otherwise no view transition starts at all.
- **The motion:** 240 ms by transform and opacity. The card's `onShare` replaces the browser's `width`, `height` and `backdrop-filter` keyframes, and ends every animation if anything is missing. Nothing starts under reduced motion (checked in JS). The page's root is never captured.
- **Numbers that tick (spec 07 section 1):** decided as no animation. The figures are already tabular, and the opacity change is not built.
- **Docs:** spec 07 sections 1 and 8, spec 11 sections 1.1, 5.3, 5.7 and 18, and spec 02 section 7 (`onPrefetchedNavigate`).

**How it was verified:**
- **The fixture origin, in the Docker browser:**
  - The `product-morph` interaction (`tests/design/interactions/morph.ts`) on "Product · desktop" and "Product · mobile" passes, with motion and under reduced motion. It covers prefetched and not-prefetched cases, by mouse and by keyboard, and asserts that no view transition starts when not prefetched.
  - The Product, Product-mobile and Search boards in full: 383 pass, 16 fail as expected, as on `main`.
  - The lab budgets of category and product, and the route bytes of home, category, product and search, on `main` (`a1b4b8c7`) and on the branch, all passing: JavaScript 259.4 → 261.3 KB (home 248.4 → 250.1), CSS 22.2 → 22.3 KB, LCP 1092 → 1068 and 996 → 1000 ms, TBT 41 → 38 and 31 → 30 ms. Spec 11 section 18 has the details.
- **The fixture origin, in the e2e Chromium:** `placeholders`, `reveal`, `product` and `link-prefetch` (28 passed), and throwaway timing and debugging specs, not committed.
- **Per commit:** `check:local --commit` (1533 unit tests, with `image-morph.test.ts`).
- **Not done:** the pull request check (`check:local` with no flag) waits for the coordinator's go. Local Magento was not used, and Safari and Firefox were not tried. Without view-transition support a browser navigates plainly.
