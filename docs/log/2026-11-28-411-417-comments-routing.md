### 2026-11-28 — #411 Stale numbers in code comments, #417 routing check 9 expects 200

What was done (two gaps from the docs audit, #384):

- **#411** (comments only, no behaviour): `storefront/vercel.ts` names P7-1 (D-093) for the production ignore command, where it said P6-1, and its header cites spec 09 sections 5 and 6 (it said 4, the callback pass-through, which the file has nothing to do with). `storefront/app/robots.txt/route.ts` and `storefront/lib/sitemap/robots.ts` cite spec 09 section 5 (Environments: `noindex` and the disallow-all `robots.txt`), where they said section 4.
- **#417**: `tests/e2e/magento/routing.spec.ts`, spec 02 check 9, now expects `/customer/account/createPassword?token=x` to answer 200 with no `Location`, instead of accepting 200 or 404. The route exists since P5-5 (`app/[store]/(shop)/customer/account/createPassword/page.tsx`); it reads the token in the browser, so any token renders it. The stale "arrives with Phase 4" comment is gone. Spec 02 check 9's wording ("reaches its route without a case or slash redirect") already matches, so the spec is unchanged.

How it was verified:

- `check:local --commit` passes (lint, format, rules, secrets, typecheck, GraphQL checks, 1589 unit tests).
- Why the answer is a 200 and not a redirect, from reading the code: `proxy.ts` rewrites every path under `/customer/` (with `/newsletter/`, `/sales/` and `/shipping/`, Magento's e-mail-link paths) unchanged to its route before it folds case or strips a trailing slash, so `createPassword`'s capital P is kept. The page is static and reads the token in the browser, so any token renders it.
- Against local Magento: the pull request check (`check:local`) on this pull request's final head, `routing.spec.ts` and its check 9 included; its summary is the pull request's comment.
