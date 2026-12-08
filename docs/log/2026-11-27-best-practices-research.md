# 2026-11-27 — Best-practices research

**What was done.** `docs/research/17-best-practices-2026.md`: current practice compared with the project for Next.js 16.4, React 19.3 and the React Compiler, forms, Tailwind and `cva`, headless Magento 2.4.9 (security patches, GraphQL cache control, cart pitfalls, customer tokens), Vercel, Puck, Core Web Vitals, security (CSRF on Server Actions, rate limiting on Hobby, PCI scope with an embedded payment form), testing, accessibility and the i18n choice of #350, with a top-10 list and a table of the recommendations that would change a decision. Docs only; no code changed. The work ran in two parts: the first was stopped by the account's usage limit, the second filled sections 5, 9, 10 and 11.

**Main findings.**
- Magento is pinned at 2.4.9 as released in May. Adobe has since published critical security fixes for it as separate patch files (APSB26-146, a code-execution flaw that needs no login and that Adobe reports exploited; APSB26-138). The project neither applies nor tracks them.
- The whole message catalogue is in the client bundle, and every added language would be too.
- PCI DSS 4.0.1's SAQ A now requires the shop to show its checkout page is protected against script attacks; P7-4's script policy has to be designed for `/checkout` before P6-7.
- Google's Core Web Vitals are to count in-app navigations from May 2027.
- Forms (D-121), `cva` (D-120), cookie sealing (D-048) and customer-token handling (D-116) already match current practice.

**How it was verified.** Not by any build or test. Facts were read from the installed Next.js docs, vendors' and standards bodies' pages (through fetch agents and search summaries, marked [V] or [S] in the file), the npm registry, Packagist, bundlephobia, this repository's code, and `curl -I` on five staging URLs. `corepack pnpm check:local --commit` ran on the final head; its result is the pull request's comment.

**Docs updated with it** (the owner's request): research 17 in `PLAN.md`'s research index; `STATUS.md`'s "Next" points to its top 10 and "Waiting on the owner" lists #385's staging step and the proposals of its section 14; a one-line note at the top of research 01, 05, 06, 09 and 12 points to the section of 17 that supersedes part of it (research files are otherwise never edited, `PLAN.md` section 1). No spec or decision changed.

**Follow-ups opened:** #385 (Magento's security patches on local and staging, before the next staging release; Kind Task, Area Magento, Todo) and #386 (the message catalogue in every client bundle; Kind Task, Area Storefront, Backlog). Folded into existing tasks, no issue: `/checkout`'s script policy for PCI (P7-4), a per-account sign-in limit (P7-3), a field-monitoring tool that counts in-app navigations (P7-9).
