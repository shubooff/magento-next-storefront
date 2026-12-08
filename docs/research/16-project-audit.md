# 16 — Project audit: improvement suggestions

2026-11-27, on `main` at `fdab7c7f`, completed after merging `67e0b7c6` (#369, #374). It covers the storefront's bundles and data layer, the session and webhook code, the rule checks, the CMS editor's save path, the Magento modules' entry points, the local checks and CI, and the repository. The overall picture is good: the security-sensitive code (cookie sealing, the webhook, the editor's signed REST calls, editor sessions, uploads, the E2E control routes) is carefully built, and no bug in running code was found. The suggestions are about performance headroom, guard rails that have gaps, and operations.

How to read "verified": *measured* means numbers from an existing build or recorded run; *read* means the code path was read; *probed* means a small fixture was run through the real check. Nothing here was verified by a new build, a browser run or local Magento.

## Top 10: do next

1. **Slim the global error page: about 12 KB of JavaScript less on every page.** `app/global-error.tsx` pulls the whole message catalogue and the designed error views into a 13.2 KB chunk that every page loads. Category, product and search are at 277 of 280 KB and the cart is over (#375); this one change would probably put all of them under. (F1)
2. **Stop sending the whole message catalogue to every page.** It ships twice per page, and over half of it is editor text shop pages never show. A second language would add its whole catalogue to every page too. (F2)
3. **Close the holes in `check:rules` before checkout adds its Server Actions.** An action exported as `wrap(namedFunction)` skips the strict-Zod check; direct `cacheTag()` calls are not counted against the 128-tag budget; `require()` skips the `next/headers` and `next/cache` import rules. Today's code uses none of these, but the checks are what stand between a model's code and production while reviews are light. (F14)
4. **Turn on Dependabot alerts** (a repository setting, free, uses no Actions minutes) and add `pnpm audit` and `composer audit` to the release check. Every version is pinned and nothing tells you when a security patch is out. (F3)
5. **Keep the test and demo modules out of a real shop's Magento.** `Shubo_E2eFixtures` (17 control routes, one of which creates an admin user) and `Shubo_DemoContent` are enabled in the committed `app/etc/config.php` and installed by `cli/setup` on every stack, staging included; the specs say test environments only. P7-1 needs a production mode that disables them. (F15)
6. **Plan CI for the Actions reset around the real numbers.** The 2,000 free minutes went in about 3 days last time; at 18 pull requests a day the trimmed workflow of #257 still runs out in roughly 10 days. Run only the 15-second static level per push and the browser suites nightly on `main`. (F4)
7. **Halve the design tests' time.** The interaction check is 73 % of design test time and still loads each page twice per region; the design tests are 68 % of the release check. (F5)
8. **Make the cart badge cheaper.** Every full page load by every visitor posts a Server Action for the badge, and Next.js runs actions one at a time, so an early "Add to cart" waits behind it. Skip the read when the visitor has no cart and move the shop's two reads to GET route handlers. (F6, F7)
9. **Decide how a migrating shop keeps its old `.html` URLs.** The proxy answers 404 for any path with a file extension without asking Magento, so Magento's redirects for old URLs can never work. (F8)
10. **Small fixes:** shorten the one-minute stock test (F9), the wrong task number in `vercel.ts` (F10), deleting 144 merged remote branches (F11), dead cookie compatibility code (F12).

## Measurements

**JavaScript per route** (lab run of 2026-11-27 04:39 on the #348 branch, whose tree equals `fdab7c7f`; Docker Chromium, bytes only): home 266.0 KB; category, product, search 277.0; forgot-password 269.1; sign-in 284.6 (budget 290); cart 284.5 (budget 280, expected-fail #375). CSS 22.0 of 25 KB everywhere.

**What the home page loads** (gzip sizes of the kept build `.next-e2e-reuse/fixtures/build`, built from `654bb257`, the same tree): 20 script tags; 249 KB without the `nomodule` polyfill. Framework 130.4 KB; the global error chunk 13.2 KB; the root layout's chunk with the catalogue 7.6 KB; about 100 KB of shop chrome (cart provider, search form, menus, Base UI, icons). Over home: category +4.8, product +11.2, search +6.8, cart +7.2, sign-in +18.9 KB.

**Local checks** (medians in the main checkout's `.local-checks/timings.json`): per-commit level 13–15 s (Vitest 6.3 s for 1,426 tests; type-check 0.7 s). Fixture-origin browser specs 245 s for 46 files. Local-Magento specs 376 s for 55 files. Design boards 2,093 s for 72 board-and-scheme runs (Category 77 s per scheme). Magento integration tests 122 s. Together about 51 minutes before the lab timing budgets.

**Repository:** 869 commits and 147 merged pull requests in 8 days; 20.9 MB on GitHub; `design/reference` is 31.9 MB of the working tree; 154 remote branches, 144 already merged.

**Staging** (read-only GETs): the storefront answers with `X-Robots-Tag: noindex` and HSTS; no Content-Security-Policy, `X-Frame-Options` or `X-Content-Type-Options` yet (P7-4 is scheduled). Staging Magento answers 403 without the origin secret on `/graphql`, `/rest/` and `/`; the admin host answers 302 to its sign-in page from the internet.

## Findings

### F1. The global error boundary costs 13.2 KB on every page
- **Where:** `storefront/app/global-error.tsx:1-8` imports `translator` (`lib/i18n/messages.ts`, so all of `messages/en.ts`), `ErrorView`, `UnavailableView` and `tokens.css`.
- **Evidence (measured):** its chunk is 35 KB raw, 13.2 KB gzip, holds catalogue strings ("Your cart is empty", "Reset your password"), and is a `<script async>` in every prerendered page's HTML.
- **Why it matters:** three routes have 3 KB of headroom, the cart is over its budget, and Phases 5 and 6 add account pages, the wishlist and checkout.
- **Fix:** give `global-error.tsx` no imports beyond React: its four English strings inline and plain markup with class names (a comment saying why it skips the primitives). Estimated saving about 12 KB per route; **not measured by a build**.
- **Effort** S. **Risk** low: the page shows only when the root layout fails; its board check (DS-10) covers `ErrorView`, not this file.
- **Issue:** none; it would likely close #375.

### F2. The whole message catalogue ships to every page, twice
- **Where:** `storefront/lib/i18n/messages.ts:1,20` (every catalogue imported into one module), `components/shell/locale-provider.tsx:6`, `app/global-error.tsx:8`.
- **Evidence (measured):** 543 strings, 7.1 KB gzip; in the root layout's chunk and again in the global error chunk. By namespace: `editor` 35 %, `blocks` 18 %, `account` 13 %, `product` 10 %.
- **Why it matters:** bytes on every route grow with every string of Phases 5 and 6, and a second locale would double them.
- **Fix:** split the catalogue by area and give client components only their namespaces (the layout passes a picked subset, or each area imports its own module); load the editor's strings only under `(editor)`. Decide it together with #350.
- **Effort** M. **Risk** medium: touches every `useTranslator()` caller.
- **Issue:** #350 covers plurals and the library choice, not the bundle cost.

### F3. Nothing reports vulnerable dependencies
- **Evidence (read-only `gh api`):** "Dependabot alerts are disabled for this repository"; no `dependabot.yml`; no `pnpm audit` or `composer audit` in scripts, CI or docs. `PLAN.md` section 4 budgets a monthly Next.js patch upgrade by hand.
- **Fix:** the owner enables Dependabot alerts; add both audits to `check:local --release`.
- **Effort** S. **Risk** low. **Issue:** none.

### F4. The free Actions minutes cannot carry the current pace
- **Evidence (measured, `gh run list`):** CI ran 179 times on 2026-11-21 alone, the review workflow 252 times in three days; every run since 2026-11-22 fails at start. The browser suite CI runs has since grown to about 4 minutes locally plus a build.
- **Fix (for #257):** per push only the per-commit level (about 1 billed minute); the fixture-origin suite nightly on `main` and on request; the review only when a pull request opens. Estimate: about 1,500 minutes a month.
- **Effort** S. **Risk** low. **Issue:** #257 (add these numbers).

### F5. The design tests' interaction check takes 73 % of their time
- **Where:** `storefront/tests/design/boards.spec.ts`, `interaction()`: two fresh contexts and two page loads per region and scheme.
- **Evidence (measured, the run of 2026-11-27):** interaction 80 tests, 216 of 297 s (2.7 s each); visual 0.29 s, axe 0.25 s, layout 0.02 s each.
- **Fix:** the part of #289's plan that #297 left out: one loaded state per board, scheme and motion setting, reset between regions, with the same checks and assertions (the owner's condition on #289). Needs a before-and-after run on one head.
- **Effort** M. **Risk** medium: interaction checks change the page, so the reset must be exact.
- **Issue:** #289 is closed; a new one is needed.

### F6. Every full page load posts a Server Action for the cart badge
- **Where:** `components/cart/cart-provider.tsx` (the `useEffect` that calls `loadSummary(load)`), `app/[store]/(shop)/layout.tsx` (`summary={loadCartSummary}`), `lib/cart/action.ts` (`loadCartSummary`). D-112 chose this knowingly.
- **Why it matters:** `sf_cart` is `HttpOnly`, so the browser asks even when there is no cart: one function run and one proxy run per landing, for anonymous visitors and crawlers too, on pages that are otherwise served from the CDN.
- **Fix:** read the summary only when the visitor may have a cart. D-123 (#374) added `sf_cart_lines`, a browser-readable hint the browser writes; extend it (or add a data-free sibling) so the server also sets it whenever it writes `sf_cart` and clears it with `sf_cart`, then skip the read when it is absent. Spec 05 section 2 records it.
- **Effort** S. **Risk** low: a missing hint only shows a 0 badge until the next cart action. Fits P5-3 (#55). **Issue:** none.

### F7. Reads done as Server Actions queue behind each other
- **Where:** `loadCartSummary` (`lib/cart/action.ts`), `loadAccountSummary` (`lib/customer/action.ts`), `readRevision` (`lib/cms/action.ts`).
- **Evidence (read):** the installed docs, `node_modules/next/dist/docs/01-app/02-guides/server-actions.md:28-30`: actions are dispatched one at a time per client, and a Route Handler is advised for non-mutation requests.
- **Scenario:** a shopper clicks "Add to cart" before the badge's read returns (a cold function): the add waits behind it.
- **Fix:** GET handlers under `/api/` for the two shop reads (`no-store`, session re-read); they also skip the proxy. Rule 13's list of named handlers changes, so it needs a decision entry.
- **Effort** M. **Risk** medium. **Issue:** none.

### F8. Old URLs with a file extension can never be redirected
- **Where:** `storefront/proxy.ts:66-68, 184-190` (D-072).
- **Scenario:** a shop moving from Luma, whose default URLs end in `.html`, creates redirects in Magento; `/old-product.html` still answers 404 because the proxy never asks Magento.
- **Fix:** a per-deployment list of legacy suffixes: the proxy answers 301 to the path without the suffix, which then resolves normally (no extra Magento request, no new cache entries).
- **Effort** S. **Risk** low. Matters when the first existing shop is onboarded, not for the demo. **Issue:** none.

### F9. `stock.spec.ts` waits the real stock lifetime
- **Evidence (measured):** 62.5 s of the fixture-origin suite's 245 s; 66 s against local Magento.
- **Fix:** a test-only override of the `stock` profile in the browser-test build, as `ROUTE_CACHE_FRESH_SECONDS` does for the route cache; the unit test keeps pinning the real numbers.
- **Effort** S. **Risk** low. **Issue:** none.

### F10. `vercel.ts` names the wrong task
- **Where:** `storefront/vercel.ts:9-12`: production builds are skipped "until … (P6-1). P6-1 removes this line." Since D-093, P6-1 is the Georgia pack's Flitt check; production is P7-1 and P7-2, and neither roadmap line mentions `ignoreCommand`.
- **Fix:** correct the comment and add the removal to P7-2's line. **Effort** S. **Issue:** none.

### F11. Branches and local clutter
- 144 of 154 remote branches are merged; "Automatically delete head branches" is a repository setting for the owner. The main checkout's pack is 185 MiB against 21 MB on GitHub: `git gc` reclaims it.

### F12. Dead compatibility code in the cart cookie
- **Where:** `storefront/lib/session/cookies.ts`, the cart cookie's `website` and missing `writtenAt` fallbacks for cookies "written before P5-1". The cart actions arrived with P5-1 (`6b73aa86`), so no such cookie was ever written. **Effort** S.

### F13. Low: a percent-encoded spelling serves a second URL
- **Where:** `storefront/proxy.ts:192-198`. `/%77omen` decodes to `/women` and is served with 200, not redirected (checked: `NextRequest` keeps `%77`). The canonical link covers search engines.

### F14. `check:rules` has gaps that ordinary code can fall into
Probed: each case below was written as a small fixture and run through `node scripts/check-rules.mjs <dir> --partial` and through oxlint with `scripts/fixtures.oxlintrc.json`. Each passed both. None of these patterns occurs in today's code (grep).
- **Rule 13, the strict-Zod parse:** `export const addToCart = withBotCheck(addToCartImpl)` with `addToCartImpl` a named function whose parameter is used unparsed passes. `wrappedExportedFunctions` (`scripts/check-rules.mjs:1749-1768`) only follows a wrapped argument that is a function literal, not an identifier. So do `export const removeLine = removeLineImpl` (an alias of an imported function) and `export { removeLineImpl as removeLineAgain }` (a re-export without `from`, which spec 00 forbids). Spec 00 rule 13 says "an action exported as a call that wraps a function is checked through the wrapped function". This is the gap that matters most: every Server Action is a public endpoint, and checkout adds many.
- **Rule 4, the 128-tag budget:** a cached function that calls one tag helper and then `cacheTag(...)` directly in a loop passes; the budget counts only tag helpers (`TAG_HELPERS`, line 35). Spec 01 section 4 says cached functions never call `cacheTag` directly; the check should fail any direct `cacheTag` outside `lib/cache/tags.ts`.
- **Rules 2 and 3:** `require("next/headers")` in a route handler and `require("next/cache")` in `components/cart/` pass; lint's `no-restricted-imports` does not see `require()`, and the script leaves those rules to lint. Rule 12's script already follows `require()`; do the same here.
- **Rule 5:** `export const loadRecommendations = cache(async (token: any, store) => …)` in a `server.ts` passes: an exported const is not checked for the `get*` name or the store-first parameter.
- **Rule 1:** a `get*` taking a `Cart` and a `Customer` passes, because both are "types exported from a `types.ts`" (spec 00 rule 1's own wording). Exclude the types of `lib/cart/`, `lib/customer/` and `lib/checkout/`.
- **Smaller:** rule 9 checks only `dangerouslySetInnerHTML`, not `innerHTML =`, `outerHTML` or `insertAdjacentHTML` (a payment embed is where this would appear); rules 18 and 19 miss `redirect` under an alias, `permanentRedirect`, and a helper in another file; rule 14 scans module-level `let` only in `lib/`, not route handlers under `app/`; rule 22 misses named colours (`"red"`) and does not scan `app/`.
- **Fix:** one pull request with a failing fixture per gap under `tests/fixtures/rules/`, rule 13 first. **Effort** M. **Risk** low (the fixtures prove each new check, `allowed/` guards false positives). **Issue:** none; #344 is the frontend half.

### F15. The test and demo modules are enabled on every stack
- **Where:** `magento/app/etc/config.php:372,376` (`Shubo_DemoContent` and `Shubo_E2eFixtures` => 1), `magento/cli/setup:333-342` (installs the fixtures and their control token on any `STACK`, staging included).
- **Spec:** spec 10 section 1 "present only where the module is enabled"; section 2 "enabled only in test environments"; spec 08, `Shubo_DemoContent`'s paragraph (line 295): "A real shop never runs it: there the module stays disabled, like `Shubo_E2eFixtures`".
- **Evidence (read):** the guard is sound (`E2eFixtures/Model/Guard.php`: a token of at least 32 characters, `hash_equals`, 404 while unset), and the customer-token route is limited to fixture customers. But the routes include creating a restricted admin user (`test-editor`), editor entry codes and switching a GraphQL fault on. Behind the origin secret and the token that is acceptable for local and staging; a production install made with today's `cli/setup` would have them too.
- **Fix:** with P7-1, a `STACK=production` path in `cli/setup` that runs `module:disable Shubo_E2eFixtures Shubo_DemoContent` (the demo's own production may keep `DemoContent`, D-042) and never writes `E2E_CONTROL_TOKEN`; a check in `cli/setup` that refuses to finish when either is enabled on production.
- **Effort** S. **Risk** low. **Issue:** none; add it to P7-1's line (#75).

### F16. Low: smaller Magento notes
- **Decrypt helper copied three times:** the "an encrypted-looking config value is decrypted here" code is in `Content/Model/Auth/Authenticator.php` (`secret()`), `E2eFixtures/Model/Guard.php` (`token()`) and `NextCache/Model/Config.php:93`. A shared helper keeps a future fix in one place. Effort S.
- **Uploads keep their metadata:** `Content/Model/MediaUpload.php` stores images unchanged (by design, content-addressed), so a phone photo's GPS position and camera data stay in a public file. Strip metadata on upload, or say so in the editor's upload help. Effort S.
- **The admin host is public:** staging's admin answers from the internet (302 to sign-in; two-factor is on). For production, consider an IP allowlist or the origin secret on the admin host in P7-1.

### F17. Low: the editor session ends without warning
- **Where:** `magento/app/code/Shubo/Content/Model/Auth/EditorSessions.php` (`SESSION_LIFETIME = 8 * 3600`, fixed from entry, not sliding); `components/editor/editor-workspace.tsx` (on "expired" the editor stops).
- **Scenario:** an editor working past eight hours loses the edits made since the last autosave (normally under 2 s, more if saves were failing) and must reopen from the admin.
- **Fix:** warn ten minutes before the end and offer "Continue" (a new entry from the admin in a new tab), or keep the unsaved tree in `sessionStorage` and offer it after re-entry. **Effort** S–M. **Issue:** none.

## Read and found sound

- **Session cookies** (`lib/session/seal.ts`, `cookies.ts`): AES-GCM, a key per cookie name, expiry inside the sealed payload, clears with the cookie's path.
- **The revalidation webhook** (`lib/cache/webhook.ts`, `app/api/revalidate/route.ts`): the eight steps of spec 01 section 5, equal-length timing-safe compare, replay recorded only after success.
- **The editor's signed REST calls** (`Content/Model/Auth/RequestSignature.php`, `Authenticator.php`): method, canonical path and body signed, a 60 s window, `hash_equals`, a minimum secret length, and on every call a live session of an active, unlocked admin.
- **Editor sessions and entry codes** (`EditorSessions.php`): 256-bit random tokens stored as SHA-256, entry codes single-use (taken by delete count) and valid 60 s, expired rows purged by cron.
- **Uploads:** the storefront route checks `Origin` and the session before reading the body; Magento sniffs the content (never the name), caps size, sides and pixels, decodes with GD, and names files by their hash.
- **Draft saves and publish:** `DocumentService` writes drafts with `UPDATE … WHERE lock_version = ?` and publishes under `SELECT … FOR UPDATE`; the editor sends every command through one queue, so autosave, save, publish, discard and restore cannot interleave, and "Overwrite" re-runs the stopped command with Magento's lock version.
- **The cache bridge worker:** one worker at a time under Magento's lock manager, backoff capped at 30 minutes; the long-outage delay is already with the owner ("Waiting on the owner").
- **The E2E control routes' guard:** see F15.

## Not covered

Accessibility of the shop components, a dead-code and duplication sweep of `components/`, the `blocks/` renderers one by one, the GraphQL resolvers of `ContentGraphQl` and `HeadlessGraphQl` (cache identities), the Docker stack's configuration, and a per-module test-coverage table. Six parallel reviews planned for these stopped at the usage limit and were not rerun, to keep this pass small.
