### 2026-12-25 — #600 The two promotion links are the text link

The mega menu's promotion link (`components/header/mega-promo.tsx`) and the Promo block's link (`blocks/Promo/view.tsx`) wrote their own classes, with the underline 2 px below the text. Both are now `textLinkVariants()`: 3 px, as the Header board draws them (`wf-link`), with the 2 px hover line the owner chose for every text link (#537). No board, reference, manifest entry or waiver changed. `cms-unchanged.html` changes only in the Promo link's classes, three times.

**Verified:** `cms-content.spec.ts` reads the menu link's offset and its hover line in the browser, on the fixture-origin build; it fails without the change. `check:local --commit`. The design boards are CI's.

**Later:** the link in a notice (`blocks/Notice/view.tsx`: the announcement bar, the delivery note) also has its own classes, with a 2 px offset and no hover line. No board draws a notice with a link, so which look it takes is a design question.
