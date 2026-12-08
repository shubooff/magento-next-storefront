# 17 — Best practices in 2026, compared with the project

Research date: 2026-11-27. Nothing here was measured by a build or a test run.

Marking: **[V]** read on a primary source this session (the installed docs in `storefront/node_modules/next/dist/docs/`, a vendor's own page, the npm registry, or this repository's code). **[S]** secondary source or a search summary only. **[I]** inference or recommendation. Web pages were read through fetch agents, which quote the page; where an agent read only part of a page, the fact is marked [S].

This file extends research 01, 05, 06, 08, 09 and 12 (all dated 2026-11-19) and says where they are outdated. It changes no spec and no decision. A recommendation that would change a recorded decision is marked **needs the owner**.

## Top 10 recommendations

1. **Patch Magento now.** The project pins Magento Open Source 2.4.9 as released in May. Since then Adobe has published several critical security fixes for it, one of them a code-execution flaw that needs no login and that Adobe says is being attacked. They come as separate patch files, not as a new Composer version, so nothing in the project picks them up. Apply them on local and staging before the next staging release. (Section 5.)
2. **Add a monthly security check to the routine:** Adobe's bulletins for Magento and the Next.js security release, with the result written in the session log. Research 09 said "no 2.4.9-p1 exists" and stopped there; that missed Adobe's new monthly patch files. (Sections 1 and 5.)
3. **Do not ship every language's text to every browser.** Today the whole English catalogue is part of the client bundle, and a second language would add its whole catalogue to every route. Fix this before the second locale, whichever i18n option is chosen. (Section 12.)
4. **For #350, keep the project's own translator and add real plural rules to it** (option a), rather than adopting next-intl. Reasons and sizes in section 12. **Needs the owner** (the issue asks for the owner's choice).
5. **Leave the React Compiler off for now**, and decide by one measurement after Phase 5: bundle size against the 280 KB budget and the interaction timings. The evidence for a gain is thin and the budget has almost no room. (Section 2.)
6. **Plan field monitoring to count in-app navigations.** Chrome now measures navigations inside a single-page app, and Google says its Core Web Vitals will switch to that data in May 2027. Most of this shop's page views are such navigations. P7-9 should pick a tool that reports them. (Section 8.)
7. **Handle "this page is from an older deployment" in every Server Action caller,** not only in checkout. Hobby has no Skew Protection, and each deploy can invalidate the actions of open pages. (Section 1.)
8. **Remove the BotID config wrapper if Vercel's current docs are confirmed on a preview:** Vercel says its routing is now automatic. Small clean-up, needs a preview check. (Section 6.)
9. **Take the small patch upgrades in one pull request:** React 19.3.1, Tailwind 4.3.5, Puck 0.24.2, botid 1.5.13, Vitest 5.1.2. (Section 13.)
10. **Plan the checkout page's script control now, for card-payment compliance.** Since 2025 a shop that embeds the payment provider's form must show that its own checkout page cannot be tampered with by scripts (PCI DSS 4.0.1, SAQ A). That is a strict script policy and a check that the page's scripts have not changed: P7-4's work, but it must be designed before P6-7 puts the provider's form on the page. (Section 9.)

Dropped from the list since the first draft: "do not add speculation rules" (nothing to build; section 8 keeps it).

Not in the top 10 because the project already matches current practice: the forms pattern (D-121), `cva` (D-120), cookie sealing (D-048), the cart's client state (D-111), the LCP image handling (D-110), the prefetch levels of the Link wrapper (D-052).

## 1. Next.js 16.x

**Current practice**

- [V] 16.4.6 is still npm's `latest` (registry, 2026-11-27). No release post after 2026-11-09 and no pre-announced security release; the only newer post is "How we're using AI to make Next.js more secure" (2026-11-17), which says to expect more advisories. <https://nextjs.org/blog>
- [V] 16.4 names `ensureStatic`, `navigation()` and `prefetch()` (from `next/cache`) as the tools for deciding what a prefetch contains; a `<Link prefetch={true}>` costs "a server invocation per prefetchable link" unless the route's prefetch is static. Installed docs, `02-guides/optimizing-prefetching.md`.
- [V] `'use cache: remote'` entries still do not survive a deploy; Vercel says Next.js "is working on" it. For data that must survive, Vercel names `fetch` with `force-cache`, `unstable_cache`, or `getCache()` with your own key. <https://vercel.com/docs/runtime-cache> (last updated 2026-08-28).
- [V] Server Actions: "New deployments typically generate new IDs … a client still running the previous build may invoke an action ID that no longer exists"; the docs say to "surface the error as a retry path in the UI". Installed docs, `02-guides/server-actions.md`, "Deployment considerations".
- [V] `catchError` (`next/error`) is stable since 16.3; `unstable_rethrow` is still marked unstable.
- [V] A Turbopack bundle analyzer exists: `next analyze` (16.1+), with `--output` for a file to compare. Installed docs, `02-guides/package-bundling.md`.
- [V] `experimental.inlineCss` exists and suits small Tailwind CSS for first visits; it is global and experimental.

**The project**

- `cacheComponents` and `partialPrefetching` on (`storefront/next.config.ts:42-45`); `ensureStatic = "prefetch"` on the root layout and `"navigation"` on CMS pages; `catchError` already used (`components/shell/hole-boundary.tsx:72`).
- The Link wrapper has four prefetch levels and upgrades to a full prefetch on intent (`components/ui/link.tsx`). `navigation()` and `prefetch()` are not used anywhere.
- The reload after a rejected action is planned only for checkout (ROADMAP P6-13). The cart and account actions were not checked for it this session.

**Gaps and recommendations**

| Gap | Recommendation | Effort | Gain |
|---|---|---|---|
| A deploy can break the actions of an open page; only checkout plans for it | One shared handler where actions are called (cart store, `useServerForm`, `useFieldForm`): on the "Failed to find Server Action" failure, reload once and say so. Check first what the cart does today | Small | No dead buttons after each release |
| Each full prefetch of a product link is a function call on Hobby (1M invocations and 4 CPU-hours a month [V], <https://vercel.com/docs/plans/hobby>) | Measure how many per-link prefetches a category page causes; consider `await navigation()` above the parts of the product page that need not be ready before the click | Medium, needs measuring | Fewer invocations; not measured |
| The 280 KB budget is found by the project's own script | Use `next analyze --output` once to see what the shared chunks hold | Small | Possible bytes back; unknown |
| `inlineCss` | Do not turn on now: experimental, global, and CSS is already under 25 KB | — | — |

Research 01 is still right on versions. Its open item on `Cache-Control`: staging answers `public, max-age=0, must-revalidate` on `/`, `/women`, `/cart`, `/sign-in` and `/search` [V, `curl -I`, 2026-11-27]. Those five responses carried **no** `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy` or frame header in the lines read; that is P7-4's work and is expected today.

## 2. React 19.x and the React Compiler

**Current practice**

- [V] React 19.3.1 is `latest`; the project has 19.3.0. 19.3 made `<ViewTransition>` and Fragment refs stable and added `browser()` from `react-dom` (`use(browser())` renders a component only in the browser, its fallback on the server). <https://react.dev/blog/2026/09/09/react-19-3> (the agent read about three quarters verbatim).
- [V] React Compiler 1.0 (2025-10-07): it memoises components and hooks. Meta's Quest Store: loads and navigations "up to 12%" faster, some interactions "more than 2.5×". The docs give **no bundle-size number**. For existing code: leave `useMemo`/`useCallback` in place or test carefully before removing. <https://react.dev/blog/2025/10/07/react-compiler-1>
- [S] Other reports: Wakelet INP 275 → 240 ms; bundle growth between 0.6 % and 2.5 % in single write-ups. No 2026 study gives both from one deployment.
- [V] Next.js: `reactCompiler: true` needs `babel-plugin-react-compiler`; the Rust port (`experimental.turbopackRustReactCompiler`) is experimental. `compilationMode: 'annotation'` compiles only functions marked `"use memo"`. Installed docs, `reactCompiler.md`.
- [V] The compiler skips components that call APIs it cannot memoise safely; React Hook Form's `watch()` is the named example, `useWatch` the fix. <https://react.dev/reference/eslint-plugin-react-hooks/lints/incompatible-library>
- [V] The compiler's lint rules ship in `eslint-plugin-react-hooks`; the pages do not mention oxlint.

**The project**

- Compiler off. 100 client files; `useMemo` in 14 files, `useCallback` in 5, no `React.memo`.
- No `useOptimistic` and no `useActionState`, both by recorded decision: the cart overlay must outlive a transition and be shared (D-111); forms use `useTransition` (D-121).
- `useSyncExternalStore` for stores and media hooks (D-064, D-122).

**Recommendation**

- **Compiler: not now.** Lab interactions already sit at about 80 of 100 ms, routes are at 263–285 of 280–290 KB, and 2.5 % of that is about 7 KB. After Phase 5, try it once on a branch in `annotation` mode on the listing, filter drawer and cart drawer, and read bundle bytes and the interaction checks. Turning it on would also bring ESLint in for its rules, beside oxlint. Effort: one session. Gain: unknown until measured.
- `useOptimistic`, `useActionState`: no change. The decisions' reasons hold against the current docs.
- `browser()`: could replace some `next/dynamic` with `ssr: false`. Not worth a change by itself.

## 3. React Hook Form with shadcn Field on Base UI

- [V] shadcn's guide: `Controller` + `Field` (`data-invalid`) + `FieldLabel` + control (`aria-invalid`) + `FieldError`. It uses `zodResolver` in the browser. <https://ui.shadcn.com/docs/forms/react-hook-form>
- [V] React Hook Form 7.92.0 is `latest` and installed. `mode` defaults to `onSubmit`, `reValidateMode` to `onChange`; `onChange` mode "often comes with a significant impact on performance". <https://react-hook-form.com/docs/useform>
- [S] A v8 beta exists with React Compiler support claimed; not stable.
- **The project** (D-121, `components/forms/server-form.ts`) matches the guide, keeps the default modes, and leaves Zod out of the browser (bundlephobia: zod 4.6.7 is 88.9 KB gzip whole [V]). Its `Field` drops shadcn's `role="group"` with a reason.
- **Gap:** none found. If the compiler is ever turned on, check that no form calls `watch()`.

## 4. Tailwind v4 and `cva`

- [V] Tailwind 4.3.5 is `latest`; the project has 4.3.3. 4.3 added scrollbar utilities, `@variant` improvements and logical-property utilities. <https://tailwindcss.com/blog/tailwindcss-v4-3>
- [V] `class-variance-authority` 0.7.1 is `latest` and installed (655 B gzip); the `cva` 1.0 package is still beta [S]. `tailwind-merge` 3.7.1 is 9.5 KB gzip, which supports D-120's choice to keep it out of the light modules.
- **Gap:** none. Take the Tailwind patch with the other upgrades.

## 5. Headless Magento 2.4.9

**Security patches (the main finding)**

- [V] Adobe, APSB26-146, 2026-09-07, priority 1: CVE-2026-75650, template-engine injection, "arbitrary code execution", authentication required: **No**, CVSS **10.0**. "Adobe is aware of CVE-2026-75650 being exploited in the wild." Affected: Magento Open Source "2.4.9-2026-aug and earlier". Fix: a hotfix patch. <https://www.adobe.com/trust/security/products/commerce/apsb26-146.html>
- [V] Adobe, APSB26-138, 2026-09-08, priority 2: eight critical CVEs, among them two stored XSS that need no login (CVSS 9.3) and three authorisation flaws that need none (8.2–8.6; two more are B2B only). Fixed level for Open Source: "2.4.9-2026-sep". <https://www.adobe.com/trust/security/products/commerce/apsb26-138.html>
- [S] Adobe's notes for that update say it is "isolated patch files only" and that no Composer packages are published (agent summary of <https://experienceleague.adobe.com/en/docs/experience-cloud-kcs/kbarticles/ka-44020>).
- [S] Sansec lists more for 2026: an account takeover without login fixed in August (APSB26-92), another CVSS 10.0 flaw fixed 2026-10-13 (APSB26-153), and "PolyShell", file upload through the REST API (March). <https://sansec.io/research>
- [V] Packagist and the Mage-OS mirror list no 2.4.9 release after May: `magento/community-edition` has 2.4.9 (2026-05-04) and 2.4.10-alpha1 only.
- **The project:** `magento/composer.json:24` pins `2.4.9`; `composer.lock` has `magento2-base 2.4.9`. No patch folder, no patch tool and no mention of these bulletins anywhere in `magento/` outside `vendor/`, in the specs, the decisions or the issues [V, grep and `gh issue list`].
- **Not verified:** how each flaw is reached, and whether the origin-secret header in front of `/graphql` and `/rest` (D-026) blocks it. A storefront that forwards registration, address and checkout fields to Magento passes visitors' input through, so the header alone should not be counted on [I]. The second verification pass was cut off by the usage limit: **read Adobe's hotfix page before acting.**

| Recommendation | Effort | Gain |
|---|---|---|
| #385: apply the CVE-2026-75650 hotfix and the latest monthly patch level to local and staging Magento; `cli/setup` applies them and prints the patch level | Medium; the owner may need to download the files from Adobe | Closes known critical holes on a server that is on the internet |
| A monthly routine: read Adobe's bulletin list and the Next.js security posts; record the result | Small | The next one is not missed |
| Spec 08 and spec 10's launch checklist name the patch level | Small | It stays true at launch |

**GraphQL performance and cache control**

- [S] Adobe still says the `X-Magento-Cache-Id` response header "is only compatible with Varnish or Fastly. It cannot be reliably used with built-in Full Page Cache", and that adding cache-key factors "could generate too many unique cache keys". Mutations never carry the header. <https://developer.adobe.com/commerce/webapi/graphql/usage/caching>
- [S] 2.4.9 supports Valkey 8 as a native cache backend, and Adobe's Valkey guidance describes preloading frequently used keys in one pipeline per request. <https://experienceleague.adobe.com/en/docs/commerce-operations/release/notes/adobe-commerce/2-4-9>. The resolver cache module (`Magento_GraphQlResolverCache`) caches resolver results inside Magento. The GraphQL Application Server is Adobe Commerce only (research 09).
- **The project:** guest catalogue reads are GETs through Varnish with `Store` and `Content-Currency`; customer reads and mutations are POSTs (`lib/magento/magento.ts:343-367`); a per-process semaphore caps cold-cache GETs; one retry on GET failures only (`:460-480`); D-107 keeps an answer with `errors[]` out of Varnish. It sends no `X-Magento-Cache-Id`: there are no customer-group prices, so every visitor reads the guest price (spec 01).
- **Gap:** none today. If a shop ever needs group prices, research 05 section 3's plan still applies (the cache ID as an argument of a remote-cached price read, never of the page). Adobe's warning about key explosion is the reason to keep it narrow.

**Cart and checkout pitfalls** (research 06 sections 3, 4 and 9 stand; new today):

- [S] Adobe still ships quality patches for `mergeCarts` failures (for example ACSD-55566, an internal error with bundles), so merging is fragile across versions. <https://experienceleague.adobe.com/en/docs/commerce-operations/tools/quality-patches-tool/patches-available-in-qpt/v1-1-48/acsd-55566-mergecart-mutation-fails-with-an-internal-server-error-in-graphql-response>
- [V] Magento's order-placement rate limit (`sales/backpressure`, research 06) is not configured in `magento/cli/setup`. Its guest limit is per IP: the storefront forwards the shopper's IP as `X-Forwarded-For` (`lib/magento/magento.ts:352`), but whether Magento reads that header behind `edge` and Varnish was not checked.
- **Recommendations:** P5-3 (cart merge) should test merging with a bundle and with a coupon on both carts, and treat "no active cart" as already merged (research 06). P6-12 should decide whether to turn on backpressure for customers only, or leave order rate limiting to the firewall (section 9).

**Customer tokens**

- [S] Magento's customer tokens are stateless JWTs; `revokeCustomerToken` revokes them on the server; there is still no refresh token. <https://developer.adobe.com/commerce/webapi/graphql/usage/authorization-tokens>, <https://developer.adobe.com/commerce/webapi/graphql/schema/customer/mutations/revoke-token>
- **The project** matches current practice: tokens only (`graphql/session/disable 1`, `magento/cli/setup:233`); a 30-day lifetime set deliberately (D-116, `:239`); the token sealed in an `httpOnly` cookie that expires with it; revoked on sign-out (`lib/customer/action.ts:264`); a password reset revokes the old tokens and the code handles Magento's same-second check (D-116).
- **Gap and recommendation:** a 30-day token copied out of a cookie (a stolen laptop, a leaked log) stays valid until it expires or the customer signs out. Revocation on password change covers the usual case. Consider re-asking for the password before changing the e-mail address or password (P5-4), which Magento's mutations already require for the password. Low effort, small gain.

## 6. Vercel: Hobby and Pro, the cache, Fluid compute, BotID

- [V] Hobby per month: 1M function invocations, 4 hours of active CPU, 1M CDN requests, 100 GB transfer, Runtime Cache 1M reads and 200K writes; over the cache allowance "cache pauses for the rest of the period". 100 deployments a day, one concurrent build, logs kept one hour, 3 firewall custom rules. <https://vercel.com/docs/plans/hobby> (2026-11-12), <https://vercel.com/docs/runtime-cache>
- [V] Skew Protection is Pro and Enterprise only; it does not pin full-page loads. <https://vercel.com/docs/skew-protection>
- [V] The Data Cache is being merged into the Runtime Cache: new teams since 2026-10-30, existing teams later with notice. Two Vercel pages disagree on whether Pro projects share one cache.
- [V] BotID: Basic is free on all plans; Deep Analysis $1 per 1,000 checks on Pro. The get-started page now says: "You don't need the `withBotId` wrapper… Existing BotID rewrites can be removed." <https://vercel.com/docs/botid/get-started> (2026-06-08)
- **The project** wraps the config in `withBotId` (`next.config.ts:85`) and excludes BotID's path in the proxy matcher (`proxy.ts:232`); installed `botid` 1.5.11's README still shows the wrapper.
- **Recommendation:** on a preview, remove the wrapper and the matcher entry and confirm the coupon and sign-in checks still pass; keep D-111's lazy loading of the client half. Effort small. Gain: less config. Research 12's Hobby numbers are confirmed, with the monthly allowances above added.

## 7. Puck

- [V] 0.24.2 (2026-11-23) is `latest`; the project pins 0.24.1. Changes: three bug fixes (array fields with nested slots of one name, dragging in Firefox, selection kept across viewports) and the Inter font loaded from `cdn.puck.run`. <https://github.com/puckeditor/puck/releases>
- [V] 0.24.0 (2026-10-29) added field groups, tabs, a checkbox field and `<Render fieldTransforms>`; no breaking change. No 1.0 roadmap is published; no security advisory exists.
- [V] Docs: only `<Render>` and `resolveAllData` run in Server Components; a server config must keep the fields that render-time transforms need (rich text, slots); `puck.renderDropZone` is deprecated for the `slot` field. <https://puckeditor.com/docs/integrating-puck/server-components>
- **The project** follows this (D-040, D-088). **Recommendation:** take 0.24.2 with the editor browser tests, as spec 04 section 6 says. Check that the editor's stylesheet (`no-external.css`) still makes no font request, for P7-4's policy. Effort small.

## 8. Core Web Vitals in 2026

- [V] Thresholds unchanged: LCP 2.5 s, INP 200 ms, CLS 0.1 at the 75th percentile. <https://web.dev/articles/vitals>
- [V] Chrome 151 ships the Soft Navigations API. CrUX has experimental LCP, INP and CLS "with soft navs" (2026-10-13); they are to "graduate in May of 2027, subject to feedback", and "Search Console will switch to use the new data". <https://web.dev/blog/crux-experimental-soft-navs>
- [V] `web-vitals` 6 reports them with `reportSoftNavs: true`; 3.3 KB gzip (bundlephobia, 6.2.3).
- [V] Speculation rules: "only supported for full page navigations managed by the browser"; "route changes within the app cannot be prerendered"; Chrome and Edge only. <https://developer.chrome.com/docs/web-platform/prerender-pages> (2026-11-13)
- [V] LCP image: preload, `fetchpriority="high"`, never lazy; "AVIF or WebP". `fetchpriority` works in Chrome 102, Firefox 132, Safari 17.2.
- **The project:** the LCP image is preloaded with its `srcset` and `fetchpriority="high"` (`components/ui/image.tsx:29-36`); the resizer answers WebP (D-056), AVIF is not configured (`magento/compose.yaml:78-81`); lab budgets measure full loads and interactions (spec 11 section 5.7); field monitoring is P7-9, tool not chosen (#128).

| Gap | Recommendation | Effort | Gain |
|---|---|---|---|
| Field data will count in-app navigations from May 2027 | P7-9: choose a tool that reports soft navigations, or send `web-vitals` 6 data ourselves; loaded after `load` so it stays outside the budget's first load | Small inside P7-9 | The numbers Google will use |
| No lab check of a category → product navigation's paint | One lab check using the soft-navigation entry, in the Docker browser | Medium | Guards the navigation shoppers do most |
| WebP only | Try AVIF on the resizer for the product image ladder; compare bytes and encode time on the 2-vCPU server. Would amend D-056: **needs the owner** | Medium | Smaller LCP images; not measured |
| Speculation rules | None | — | — |

## 9. Security for headless commerce

- [V] Next.js checks a Server Action's `Origin` against the host and allows a request with no `Origin` "with a warning". The docs' list for every action: authenticate, validate, constrain return values, consider rate limiting. Installed docs, `server-actions.md`, `data-security.md`.
- **The project:** strict Zod on every action (rule 13), session re-read, BotID on sign-in, registration, reset and coupon, AES-256-GCM sealed cookies bound to their name with expiry inside (`lib/session/seal.ts`), `httpOnly`, `sameSite: lax` (`lib/session/cookies.ts:137`). Rate limiting is the firewall's (P7-3): Hobby allows one rate-limit rule.
- [I] Small hardening to consider: the `__Host-` prefix for `sf_session` and `sf_cart` on HTTPS deployments (local `http://shop.test` cannot use it, so the name would depend on the environment). Low priority.

**CSRF beyond the framework's check**

- [V] The `Origin` check is the only CSRF protection Next.js gives actions; a request **without** an `Origin` header passes "with a warning" (installed `serverActions.md`). Browsers send `Origin` on every cross-site POST, so the gap is non-browser clients, which carry no shopper's cookie unless they stole it. `SameSite=Lax` on every cookie (`lib/session/cookies.ts:137`) already keeps a cross-site POST from carrying the session.
- [I] Defence in depth that costs little: in the proxy, refuse a request with the `next-action` header whose `Origin` is missing or foreign (the proxy already recognises action calls, `proxy.ts:55`), so no action runs on the warning path. The three route handlers already check `Origin` or a signature (D-097). Effort small; gain small. Not a decision change.

**Rate limiting on Hobby**

- [S] Hobby has one WAF rate-limit rule among its three custom rules, fixed window only, keyed by IP; token bucket is Enterprise. The Rate Limiting SDK (`checkRateLimit` from `@vercel/firewall`) lets code choose the key (for example the e-mail address of a sign-in), but its documented examples are route handlers, not Server Actions. <https://vercel.com/docs/security/vercel-waf/rate-limiting>, <https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk>
- **The project** plans exactly the one Hobby rule: POSTs to `/sign-in`, `/register`, `/forgot-password` and `/checkout` by IP (spec 09 section 6, P7-3), plus BotID in those actions, plus Magento's own reset limits (D-116).
- **Gap:** a per-IP limit does not stop a slow attack on one account from many IPs (credential stuffing). [I] The cheap answer is the Redis token bucket the project already has (`lib/platform/redis.ts`, used by the webhook): a small per-e-mail bucket in `signIn` and `requestPasswordReset`. It needs no Pro feature. Effort small, in P7-3. Gain: account-level protection Hobby's firewall cannot give.

**PCI scope with an embedded payment form**

- [S] Since PCI DSS 4.0.1's SAQ A revision (January 2025), requirements 6.4.3 (an inventory and authorisation of the payment page's scripts) and 11.6.1 (detecting changes to the page) are no longer listed in SAQ A. Instead, to be eligible, the merchant confirms its site "is not susceptible to attacks from scripts that could affect the merchant's e-commerce system(s)", and the PCI Council names the techniques of 6.4.3 and 11.6.1 as one way to show it. The provider's iframe is the provider's responsibility; the page that hosts it is the merchant's. <https://www.pcisecuritystandards.org/faqs/1588/>, <https://blog.pcisecuritystandards.org/faq-clarifies-new-saq-a-eligibility-criteria-for-e-commerce-merchants>, <https://docs.adyen.com/development-resources/pci-dss-compliance-guide/saq-a-eligibility>
- [S] Assessors disagree on whether "site" means only the checkout page or the whole shop; confirm with the acquirer. <https://trustedsec.com/blog/the-hidden-trap-in-the-pci-dss-saq-a-changes>
- **The project:** the browser never touches card data (the provider's form, spec 06 section 5); no Content Security Policy today (staging headers, section 1); P7-4 plans a hash-based script policy, with a feasibility check before P6-7 (STATUS "Working order"); D-025 rejected nonces because every route has a static shell.
- **Recommendation:** treat `/checkout` as the payment page now. P7-4's check should produce, for that route: a script policy with hashes (or `strict-dynamic` from a hashed loader) and the provider's hosts from the adapter registry (P6-15); Next.js's experimental Subresource Integrity (installed `content-security-policy.md`, "Subresource Integrity") evaluated as the change-detection half; and a written list of the scripts the page loads, which `check:bundles` can produce. Analytics (P6-10) must stay off `/checkout` or be in that list. Effort: part of P7-4, designed before P6-7. Gain: the shop qualifies for the short self-assessment instead of SAQ A-EP. A paying shop still confirms its own SAQ with its acquirer.

## 10. Testing

**Current practice**

- [V] Playwright shards with `--shard=i/n` and merges the shards' blob reports with `npx playwright merge-reports`; its CI guide suggests a first run with `--only-changed` so the specs most likely to fail run first. <https://playwright.dev/docs/test-sharding>, <https://playwright.dev/docs/ci>
- [S] Playwright 1.65 (2026-11-05) adds failure-only merged reports; `--only-changed` does not follow a changed helper to the specs that import it. Common advice: at most one retry in CI, and fail the run on a flaky test (`--fail-on-flaky-tests`, since 1.52). <https://testdino.com/blog/playwright-1-65-release>, <https://currents.dev/posts/playwright-ci-at-scale-github-gitlab>
- [I] Visual tests: one pinned rendering environment and per-region comparison, which the project has (D-092, spec 11), is what the tools converge on; hosted visual services add review queues, not accuracy.

**The project** [V]: Chromium only, no retries, no sharding (`storefront/playwright.config.ts`); the Magento project on one worker by design (#319); 72 spec files and 83 unit-test files. `check:local` already selects specs and boards from the diff within a 10-minute plan (D-103, D-104, D-109), which is what `--only-changed` does crudely, and better because it follows imports (`scripts/e2e-targets.mjs`). The release check re-runs failures once and lists them as flaky (D-109). `scripts/e2e.mjs:97` refuses `--shard` during `fixtures:record`, so recordings stay whole.

| Gap | Recommendation | Effort | Gain |
|---|---|---|---|
| The release check runs every board serially (about 30 of its 41 minutes were design tests, STATUS) | When Actions returns (#257): the fixture-origin and design suites in 3–4 shards as parallel jobs, merged with `merge-reports`. Locally the owner's one-heavy-job rule keeps them serial | Small in CI | The full run in about a third of the time on CI |
| Flaky tests are listed but nothing forces a fix | In CI, `--fail-on-flaky-tests` with `retries: 1`; locally keep D-109's list | Small | Flakes become issues, not noise |
| Safari is never tested; iOS Safari is a large share of shop traffic | One WebKit project with a handful of specs (header, product buy box, cart drawer, sign-in), fixture origin only, release check only. The design tests stay Chromium (spec 11's single environment) | Medium | Catches Safari-only breakage before a release |
| Unit tests are not counted | No change: Vitest's run is about a minute (STATUS) | — | — |

## 11. Accessibility (WCAG 2.2 AA for shops)

**Current practice**

- [S] EN 301 549 v4.1.1 (2026-09-02) references WCAG 2.2 AA and adds a framework for the European Accessibility Act. Until the Commission cites it in the Official Journal, v3.2.1 (WCAG 2.1) remains the cited standard; citation was expected around 2026-11-30, not confirmed today. <https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/>, <https://nda.ie/news/en301549-published>. Research 08's "22 January 2027" estimate is outdated; build to WCAG 2.2 AA either way.
- [V, research 08] The 2.2 criteria that hit shops: 2.4.11 Focus Not Obscured, 2.5.7 Dragging Movements, 2.5.8 Target Size (24 px), 3.3.7 Redundant Entry, 3.3.8 Accessible Authentication, 3.2.6 Consistent Help.
- [I] Automated checks (axe) find roughly a third to a half of WCAG failures; keyboard and screen-reader walkthroughs of the purchase path are the standard complement.

**The project** [V]: `jsx-a11y` lint (D-115); axe on every active board, light and dark (spec 11 section 5.4); a touch-target check on the menu drawer (STATUS "Waiting on the owner" lists the one waived link); forms with `aria-invalid`, `aria-describedby` and focus on the refused field (D-121); 16 px inputs below `md` so iOS does not zoom (spec 07 section 6); reduced motion and a Pause control on the hero video (D-097); sign-in allows paste and password managers (no puzzle CAPTCHA: BotID is invisible), which meets 3.3.8. P7-8 is the audit.

| Gap | Recommendation | Effort | Gain |
|---|---|---|---|
| 2.4.11: a sticky header or buy bar can cover the focused element | A browser test that tabs through the product and category pages and checks the focused element's box is not under the sticky header (`scroll-padding-top` is the usual fix) | Small | A WCAG 2.2 failure caught |
| 3.3.7 Redundant Entry: billing same as shipping | Spec 06 should say the billing address defaults to the shipping address (research 06 already assumes it) | Small, in P6-5 | Conformance |
| 3.2.6 Consistent Help: help in the same place on every page | The footer's help or contact link in one place on every template, checkout's reduced header included | Small | Conformance |
| Cart changes announced | D-111 announces "Added to cart"; check that quantity changes and Magento's refusals in the cart are announced in a live region too | Small | Screen-reader users hear what changed |
| No manual walkthrough recorded | P7-8 adds one keyboard and one VoiceOver walkthrough of search → product → cart → checkout, written in its log | Medium | What axe cannot find |
| An accessibility statement page | A CMS page per store view, linked from the footer (research 08) | Small | Expected under the EAA |

## 12. i18n libraries (issue #350)

**Facts**

- [V] The translator is 62 lines (`storefront/lib/i18n/messages.ts`), typed keys, `{name}` placeholders only. Plurals are `…One`/`…Other` key pairs chosen two ways (`components/cart/cart-drawer.tsx:47`, `components/listing/listing-total.tsx:29`).
- [V] `useTranslator()` (`components/shell/locale-provider.tsx:21`) imports `messages.ts`, which imports the whole of `messages/en.ts` (631 lines, 23.8 KB source) and holds every catalogue in one object (`messages.ts:19`). So **every catalogue is in the client bundle**, and a second language adds all of its text to every route. The built size was not measured.
- [V] next-intl 4.16.2: 13.1 KB gzip whole (bundlephobia). Its ahead-of-time compilation (experimental, `experimental.messages.precompile`) replaces the ICU parser with a "~650 bytes" evaluator and "drops ~9KB". Client messages are trimmed by hand (`pick`); automatic trimming is not shipped. <https://next-intl.dev/blog/precompilation>
- [V] next-intl with Cache Components works through `next/root-params` (issue 1493 closed 2026-08-04); a store-style root segment that resolves to a locale is shown as an example but "doesn't work in Route Handlers or Server Actions". <https://next-intl.dev/blog/nextjs-root-params>
- [V] `intl-messageformat` 12.2.1: 10.2 KB gzip, of which the parser is about 8.4 KB; messages can be compiled ahead and the parser aliased away.
- [V] Paraglide JS compiles each message to a function so unused ones drop out; its Next.js examples use a `[locale]` segment and locale-prefixed URLs for static pages. <https://paraglidejs.com/next-js>
- [V] `Intl.MessageFormat` is a Stage 1 proposal; no browser ships it. `Intl.PluralRules` is in every supported browser and Node.

**Comparison for this project**

| Option | Client cost | Fits store-view routing | Plurals | Verdict |
|---|---|---|---|---|
| (a) Keep the translator, add plural forms chosen by `Intl.PluralRules` | About nothing | Yes, it is the current design | All CLDR categories | **Recommended** |
| (b) `intl-messageformat` behind `t()` | About 10 KB, or about 2 KB with a compile step | Yes | Full ICU, also `select` | Only if translators need ICU files |
| (c) next-intl | 4–13 KB, plus its plugin and request config | Possible through root params; its routing is not needed | Full ICU | Not recommended: it pays for routing the proxy already does |
| Paraglide | Smallest per message | Poor: expects its own locale URLs and a compiler step | Yes | Not recommended here |

**Recommendation (needs the owner, as #350 says)**

1. Option (a): a plural message is an object of forms (`{ one, few, many, other }`), `t()` picks by `Intl.PluralRules(locale).select(count)`, and the type requires `other`. One selection function replaces both of today's ways. Unit tests for English and Polish, as the issue asks.
2. Separately, and whatever is chosen (#386, with the audit's F1 and F2): only the store's own catalogue reaches the browser. The root layout passes the catalogue (or the client-used part) to `LocaleProvider`, and the client module stops importing `messages/en`. Measure the route bytes before and after. Effort: one session each. Gain: correct plurals in every language; bundle size that does not grow with the number of languages.

Spec 03 section 8 would get the plural format; that is the decision entry #350 asks for.

## 13. Versions behind `latest` (npm registry, 2026-11-27) [V]

| Package | Installed | Latest |
|---|---|---|
| react, react-dom | 19.3.0 | 19.3.1 |
| tailwindcss, @tailwindcss/turbopack | 4.3.3 | 4.3.5 |
| @puckeditor/core | 0.24.1 | 0.24.2 |
| botid | 1.5.11 | 1.5.13 |
| vitest | 5.1.0 | 5.1.2 |
| shadcn | 4.23.0 | 4.23.1 |
| oxlint / oxfmt | 1.94.0 / 0.79.0 | 1.95.0 / 0.80.0 |
| lucide-react | 1.77.0 | 1.81.0 |
| @axe-core/playwright | 4.14.0 | 4.14.1 |
| @redis/client | 6.3.1 | 6.4.0 |
| @graphql-codegen/client-preset | 7.0.0 | 7.0.1 |

Current: next 16.4.6, react-hook-form 7.92.0, @base-ui/react 1.9.0, class-variance-authority 0.7.1, zod 4.6.7, @playwright/test 1.65.1, typescript 7.0.2, @vercel/functions 3.11.3.

## 14. Recommendations that would change a recorded decision

| Recommendation | Decision | Status |
|---|---|---|
| The i18n choice and plural format | none yet; #350 asks for one | Proposed, owner decides |
| AVIF from the resizer | D-056 | Proposed, measure first |
| React Compiler on | none; adds ESLint beside oxlint (D-115) | Not proposed now |
| `__Host-` cookie names | D-048 | Optional, low priority |
| Per-account sign-in limit in Redis | none; spec 09 section 6 puts rate limits in the firewall | Proposed, small, in P7-3 |
| WebKit smoke project in the release check | D-109 | Proposed |

Nothing here proposes changing D-111, D-116, D-120 or D-121.

## 15. Open questions and what was not done

- The Magento security finding rests on Adobe's two bulletin pages, read through a fetch agent; the hotfix's own page, the attack path of each flaw and the October and November patch levels (APSB26-153 and later) were not read. Read them before applying anything.
- Whether Magento behind `edge` and Varnish trusts the forwarded `X-Forwarded-For` (section 5) was not checked.
- Whether EN 301 549 v4.1.1 was cited in the Official Journal around 2026-11-30 (section 11).
- Which reading of "site" in SAQ A the shop's acquirer takes (section 9).
- Sources for sections 9–11 are partly search summaries (marked [S]); the PCI Council's FAQ and Playwright's own docs are primary.
- No build, browser or design test was run; `check:local --commit` ran on the final head (pull request comment).

## Sources

Installed: `storefront/node_modules/next/dist/docs/01-app/` (16.4.6): `02-guides/optimizing-prefetching.md`, `server-actions.md`, `production-checklist.md`, `package-bundling.md`, `internationalization.md`; `03-api-reference/05-config/01-next-config-js/reactCompiler.md`, `turbopackRustReactCompiler.md`, `serverActions.md`, `inlineCss.md`, `prefetchInlining.md`; `04-functions/catchError.md`, `unstable_rethrow.md`.

Web, all read 2026-11-27: the URLs given inline above, and <https://nextjs.org/blog/next-16-4>, <https://nextjs.org/blog/next-16-3>, <https://react.dev/learn/react-compiler/introduction>, <https://base-ui.com/react/handbook/forms>, <https://ui.shadcn.com/docs/components/base/field>, <https://vercel.com/docs/limits>, <https://vercel.com/docs/fluid-compute>, <https://vercel.com/docs/botid>, <https://puckeditor.com/blog>, <https://developer.chrome.com/docs/web-platform/soft-navigations>, <https://web.dev/articles/optimize-lcp>, <https://web.dev/articles/fetch-priority>, <https://github.com/amannn/next-intl/issues/1493>, <https://formatjs.github.io/docs/intl-messageformat/>, <https://github.com/tc39/proposal-intl-messageformat>, <https://experienceleague.adobe.com/en/docs/commerce-operations/release/versions>, <https://repo.packagist.org/p2/magento/community-edition.json>, <https://bundlephobia.com> (sizes), the npm registry (versions).
