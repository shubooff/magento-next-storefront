### 2026-12-10 — #444 One image preload on a product URL with a colour chosen

A product URL with a colour chosen in its query sent two image preloads, against spec 03 section 1's one: the shell's high-priority preload of the gallery's first image, and a second, without priority, that React's server renderer added in the request-time render for the chosen variant's image (eager, outside a `<picture>`; `pushImg`). Reproduced first: on the fixture-origin build of `main` (`59f6d5ca`), `/linen-wrap-dress?color=4` had 2 `link[rel="preload"][as="image"]` in the document, the second for `…black-front…`; the static-shell tests passed, since the extra one is after the shell.

The gallery's main image is now inside a `<picture>` (no `<source>`, the `<img>` unchanged), as D-149 does for the product card, at every position so the element stays the same when the shown image changes. The page's preloaded image keeps the hint its own `preload()` sends. Spec 03 sections 1 and 4 say so. No new decision: this applies D-149.

New test in `tests/e2e/shell/static-shell.spec.ts`, "a product URL with a colour chosen sends one image preload": the whole document of `/linen-wrap-dress?color=4` has one image preload, with high priority and not the variant's image, and the variant's image is the gallery's main image, eager and not high priority; its static shell keeps the gallery's first image as the one preloaded.

**Verified:** against the fixture origin (`test:e2e --origin=fixtures`, one worker): the new test failed on `main`'s gallery (2 preloads, expected 1) and passes with the change; with it, all of `static-shell.spec.ts` and `product-configurable.spec.ts` pass (25). `check:local --commit` passed.

**Measured** (throwaway spec, not committed, #395's method): the fixture-origin build of `main`'s gallery, `/linen-wrap-dress?color=4`, local Chromium, alternating cold loads, a proxy in front of `next start` gzipping text responses and serving the product images from local JPEGs, with React's extra hint kept or stripped from the HTML (stripped is the HTML this change produces; the `<picture>` itself changes no loading). The chosen variant's image is the LCP element in every run. Medians:

| | LCP, round 1 (7 runs) | LCP, round 2 (9 runs) | Variant image starts / ends (round 2) |
|---|---|---|---|
| Desktop (1440 px, 40 ms, 10 Mbps), hint | 548 ms | 548 ms | 67 / 535 ms |
| Desktop, no hint | 548 ms | 548 ms | 66 / 535 ms |
| Mobile (390 px, Lighthouse's throttling), hint | 1908 ms | 1932 ms | 281 / 1924 ms |
| Mobile, no hint | 1932 ms | 1920 ms | 287 / 1912 ms |

The hint starts the image about 6 ms earlier on mobile; the two rounds disagree on which is faster by 12–24 ms, so there is no measurable difference. Round 2 also tried no hint with `fetchPriority="high"` on the variant's image: 548 ms desktop, 1916 ms mobile, no better, so the image keeps its plain eager loading. No other build or browser test was running during the runs; P5-10's session was active with local Magento's containers up (load average about 5–7), so these are back-to-back comparisons, not lab budgets.

Seen on the way, not changed: on such a URL the shell's high-priority preload is the image with nothing chosen (sand), which the selection then replaces, so both images download and the one shown is not the preloaded one (mobile LCP about 1.9 s against the variant image's start at 0.3 s). That follows from the shell holding the gallery with nothing chosen (spec 03 section 4); whether to change it was not measured here. It is #453.
