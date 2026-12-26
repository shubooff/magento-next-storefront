# Status

Read this first in every session. Change it only when the plan changes: what is next, the order, or what waits on the owner (D-124); a task's progress lives in its issue, its pull request and its file in `log/`. Keep it short.

## Now

State on 2026-12-25: `main` and the staging storefront are at `ecd45480` (#703), staging Magento at `920780a5` (#702); nothing under `magento/` changed between the two. The work runs in claude.ai/code cloud sessions under the coordinator Duet (D-164): its own record is the issue "Duet state" (#491), and everything that needs the owner is the Owner inbox (#490). Task status is in the issues; progress is in the open milestones (D-229); the open pull requests are `gh api "repos/shubooff/magento-next-storefront/pulls?state=open"`. What this file held before is in git (`docs/STATUS.md` at `ecd45480`, and at `aaf9367` for the time before 2026-12-13) and in the session log.

### What exists

- **Phases 0, 1, 2 and 5 are complete:** the platform core, the catalogue, the cart and the account.
- **v1 is closed** (D-229): 54 of its 61 issues are done, and the seven open ones are in "Production". `docs/V1.md` is its record.
- **Phase 3 — CMS and Phase 4 — Design are built** but for the issues left in their milestones. Phase 4's exit, every board in one run, is the first release check (#379), in "Production".
- **The owner's staging review of 2026-12-13 is done.** Its last point, the audit of our Magento additions (#551), closed on 2026-12-24: all of them stay.
- **Phase 6 — Checkout is built** but for tracking (#73) and the unscheduled wallets (#70), card payments with Stripe included. The owner's test on staging passed on 2026-12-24 (#74): a card order whose browser was closed after the bank's check, its shipment, and an order placed across a release.
- **Phase 7 — Launch** is prepared in the repository as far as it goes without a server and a domain ("Next", below). The Content Security Policy is enforced (#78, D-227), and the shop's alerts reach the owner by e-mail through Sentry (#79, D-228).
- **Card payments** (closed: #61, #101, #64, #69, #74), in Stripe's test mode; live mode was never tried:
  - Stripe's own Magento module, unchanged and part of every install, with `Shubo_StripeCompanion` of ours beside it (#672, #674, #679; D-221, D-222); Magento places the order first, then the shopper passes the bank's check;
  - the card form in the checkout, "Finish your payment", and the confirmation of a card order (#676, #678, #682; D-223);
  - Stripe's events reach Magento through one exact path of the storefront's domain (#680; D-224), shown on staging on 2026-12-23 (#64);
  - a card charged without an order: the shop and the shopper are told by e-mail, and nothing moves the money by itself (#687; D-225);
  - the checkout's edge cases with their tests (#685, #689, #691, #692; the list is on #74).
- **Also since 2026-12-23:**
  - The admin is at `/admin` on every stack, and staging's asks for no second step; production will (D-226).
  - The contract suite's gaps are closed and `pnpm schema:diff` exists (#695, part 1 of #80).
  - The product route's cache-miss log (#317) and the second picture of a chosen colour (#453) were measured and stay as they are (#696). The flaky `search-refine` test (#539) stayed green for a week. All three are closed.
- **Since 2026-12-22:** Varnish's health probe (#665, #175 closed; D-220); what is typed before a page has hydrated is kept (#669; D-218); a category's hover prefetch (#668; D-219); the progress line's flaky test, whose clock was coarser than its bound (#681, #658 closed).
- **What the storefront has:**
  - `proxy.ts` resolves Magento's URL space (D-059); the cache bridge `Shubo_NextCache` sends Magento's tags to `/api/revalidate` (D-054); the session library seals the cookies (D-048).
  - Pages: home and CMS pages (published block trees only, D-114), category (default and refine views), product (every product type's options), search with the command palette, the contact page, sitemap and robots. Every page has its metadata, and product, category and home pages JSON-LD (D-074).
  - The cart (D-111): `/cart`, the drawer that opens on Add to cart, the header's count, coupons. The account (D-116, D-132): `/sign-in`, `/register`, `/forgot-password`, the e-mail link routes, sign-out to `/signed-out`, the account pages, the wishlist (`/account/wishlist`, the heart on the product page, the guest's list merged at sign-in; D-165) and `/account/downloads`, the purchased downloads (D-177, D-178); the session lasts 30 days.
  - The CMS: `Shubo_Content` and `Shubo_ContentGraphQl` in Magento, "Edit visually" in the admin, and the Puck editor at `/editor/<type>/<id>` with 17 blocks, drafts, autosave, publish, revisions and a full-page preview.
  - Images go through imgproxy on the Magento host (D-056) as a server-rendered `<img>` (D-110). Magento's HTML, which remains in category and product descriptions, goes through the sanitiser (D-055).
  - Every hole's loading placeholder is drawn in its content's own layout (D-113, D-123).
  - Cart lines are edited in place (D-197); the home page is the overlay Hero, a brand grid and a large Banner (D-196); sign-in and registration are two pages in one account card (D-195); an order can be cancelled from its detail where the shop allows it (D-182).
  - The checkout: guests and customers place an order by card, bank transfer or cash on delivery, and read it on the confirmation; a guest finds it again, and can cancel it where the shop allows it, at `/sales/guest/view` (D-204 to D-208).
  - Not built: the production deployment (not wanted yet).

### How work runs

`docs/WORKFLOW.md` has the rules (D-140, D-164); `docs/GUARDRAILS.md` says where a session's own authority ends.

- **Since 2026-12-08 this is a public repository with fresh history** (`shubooff/magento-next-storefront`, all rights reserved), so GitHub Actions is free. The earlier history, pull requests and discussions are in the private archive; every issue number up to #429 here is a placeholder for the archive's item, or its open issue recreated (WORKFLOW section 8).
- **Cloud sessions since 2026-12-12** (D-164; Duet's scheduled runs, "Duet run" and "Duet daily digest", are off since 2026-12-15 at the owner's request, until he says to switch them back on, so work starts from the coordinator's chat): the coordinator Duet chooses the work, starts each task session in the project's cloud environment (WORKFLOW section 3), merges, runs the batch check and releases staging; its state is the issue "Duet state" (#491). The owner's delegation in the project's instructions in claude.ai is the authority (session log of 2026-12-12, #476, quotes it). The owner's Mac is the fallback for what a cloud session cannot do (WORKFLOW section 10).
- **A pull request merges on five required checks:** CI's four jobs (`static`, `test`, `browser`, `design`) and `review`, green only when a Claude review took place (D-160, D-171). All five are green on its exact head, `main` is an ancestor of the head, and every review thread is resolved; the ruleset holds everyone to that, the sessions' own account included (#472). It is opened ready for review and never moved back to draft (D-174). The coordinator merges, one at a time.
- **In the current stage (D-229):** the coordinator decides design and wording questions, as recommended, and records each on its issue. Magento core behaviour, budgets, money, accounts, secrets, repository settings, DNS, production, refunds, moving an issue into or out of "Production" or "Unscheduled", and what a task must meet (its "done when") stay the owner's. There is no fixed number of open pull requests or sessions, one per area whose files don't overlap; merges stay one at a time. One session at a time holds `Shubo_E2eFixtures`, `Shubo_HeadlessGraphQl` and `schema.graphql`, and others work under `magento/` only in files their brief names. One open pull request at a time changes the recordings.
- **Guarded paths** (`docs/GUARDRAILS.md`, section 1) wait for no Approve since 2026-12-12 (D-173, D-174): such a pull request gets a second fresh reviewer and its own line in the digest. No check names them; the coordinator runs `tools/guarded_paths.sh <N> [<sha>]` on the exact head it merges.
- **Magento without a Mac:** a Magento-lane pull request runs the Magento check (`magento-pr-check.yml`, D-169) before the merge; recordings come from `magento-record.yml` (D-156) and design references from `design-export.yml` (D-170). After a batch merges, the coordinator runs the batch check on `main` (`magento-batch.yml`, D-141, D-156).
- **Staging follows `main`:** after each batch check passes, the coordinator releases that commit: `staging-deploy.yml` when `magento/` changed, then a push of the commit to `staging` (D-157, D-158). Vercel builds only a push to `staging`; `main` and the task branches build nothing, and a preview of a branch is made on request (D-179, spec 09 section 7), so a pull request without a Vercel status is not a failure.
- **On the Mac:** one session at a time changes local Magento, in the main checkout, because the Docker stack bind-mounts it; at most two heavy local jobs at once, one of them on local Magento.

### Next

**The current stage is "Bug fixes and improvements" (D-229), since 2026-12-25.** The owner: "From this point our next stage is Bug fix and Improvements", "I want also all bugs to be completed and fixed". What is open, on 2026-12-25:

| Milestone | Open | Now |
|---|---|---|
| "Bug fixes and improvements" | 24, 12 of them labelled `bug` | Worked on |
| "Phase 3 — CMS" | 2 (#356, #420) | Worked on, then closed |
| "Phase 4 — Design" | 9, one of them labelled `bug` (#578) | Worked on, then closed |
| "QA agent findings" | 0 on 2026-12-26, when it was made | Worked on; stays open between runs (D-246) |
| "Production" | 10 | Waits: not a priority now |
| "Unscheduled" | 17 | Waits: no date |

The order (`docs/WORKFLOW.md` section 9):

1. **Every bug:** the `bug` issues of the stage. In work on 2026-12-25: #706, #707, #709 and #711.
2. **What is left of CMS and Design,** beside the bugs where the files don't overlap. In work: #356, and #300, which brings the corrected drawings for #300, #512 and #601.
3. **Then the improvements,** first #73 (tracking), #332 (block options) and #322 (the outside audit).
4. **Then new tasks,** which the owner adds to the stage.

**"Production"** holds what v1 left open and what depends on it, when he wants it: the server, the domain and the e-mail provider (#75, with #161, and #76), then #77, #83, #84, #128 and #176. On his Mac: the runbook's procedures on staging (#85) and the release check (#379).

**Also:**

- **Staging releases** follow every batch once its batch check passes (D-157). The release check (#379) no longer gates a staging release; it runs on the owner's go-ahead, and before production.
- **Best-practices research** (`research/17-best-practices-2026.md`, its top 10): Magento's security patches are applied (#385; locally #388, on staging #460), and Adobe's Commerce bulletins are read each month, on the second Tuesday (WORKFLOW section 9); #386 is merged (#394). Its script policy for `/checkout` (PCI SAQ A) is built (P7-4; D-201, D-212, D-227). Its other points fold into their tasks: a per-account sign-in limit into P7-3, a field-monitoring tool that counts in-app navigations into P7-9.
- **CI:** a pull request's `design` job runs at most 15 estimated minutes of boards and never every board; every board runs nightly on `main` and on request (D-142).
- **Risks:**
  - A pull request that breaks a board outside its capped selection merges, and the nightly run of every board finds it within a day (D-142).
  - No release check has run yet. A pull request runs only the checks closest to its diff, so a regression in an area no pull request touched shows at the release. The whole suite last ran in one go on `main` at `7fa12c8` (2026-11-22), and Phase 3's regression at `a53173c` (2026-11-24).
  - The JavaScript budget has little headroom: the cart route was 268.1 KB of 280 when #394 measured it, before P5-3 merged; on 2026-12-24 2.3 KB more broke its budget (#702, taken out again). The account form routes need their 290 KB exception (D-121).
  - Many sessions run at once (D-217), and each merge sends the next pull request through `main` and CI again, so merges are the bottleneck; one session at a time holds the two shared modules, and one pull request at a time changes the recordings.
  - Recordings conflict between parallel pull requests.

### Staging and hosting

- **Now, 2026-12-25:** the staging storefront is at `ecd45480` (#703) and staging Magento at `920780a5` (#702). They differ because #703 changed nothing under `magento/`. The batch check passed on `ecd45480` (run 51742187727: 464 local-Magento tests passed, 1 skipped, none flaky).
- **Staging** (P1-14; D-060, D-063, D-069, D-157): released after every batch; staging Magento is a 4 GB ARM cloud server at `https://api-staging.<dashed IPv4>.sslip.io` (admin `https://admin-staging.<dashed IPv4>.sslip.io`); the staging storefront is `https://<project>.vercel.app`, the `staging` branch of the Vercel project `<vercel project>`, with Upstash's free Redis in `fra1`. How to reach the server and release: `CLAUDE.md`, "Staging"; `magento/README.md`, "Staging server".
- **Vercel's Hobby plan allows 100 deployments a day,** previews included; the limit was reached on 2026-12-12, when every push built a preview. Since D-179 (#521) only a push to `staging` deploys, and a preview is made on request. When a push to `staging` is refused ("Deployment rate limited"), deploy its commit once the limit clears with `vercel api /v13/deployments -X POST` and a `gitSource` of the `staging` ref and SHA (session log, "Staging release #255"); no new push is needed.
- **Hosting:** the demo runs on the owner's personal Vercel Hobby account (D-042), with functions in `fra1`. Previews, made on request only (D-179), sit behind Vercel's login. On Hobby there is no Skew Protection, three custom firewall rules and no log drains (spec 09). Production is P7-1 and P7-2; what needs Pro is the backlog "Production on Vercel Pro pack".
- **Product:** a market-neutral Next.js and Magento 2 storefront, sold per shop, English first (D-036). Georgia (Flitt, Quickshipper, the Georgian locale) and analytics are unscheduled packs (D-037).

## Decided by the owner

| Item | Answer |
|---|---|
| Repository | `shubooff/magento-next-storefront` on GitHub, public since 2026-12-08 (row "GitHub Actions minutes") |
| Task tracking | GitHub issues, one per roadmap task; task definitions stay in `ROADMAP.md` (D-028); the issues are organised in the GitHub Project "M2 Storefront" (D-046) |
| Module namespace | `Shubo_` (D-029) |
| Magento packages | `repo.magento.com` with the owner's access keys, never committed (D-030) |
| Demo catalogue | The project's own fashion and apparel catalogue, `Shubo_SampleCatalog`, in place of Magento's sample data (D-044, superseding D-030's catalogue part). "Fashion & apparel" also answers DS-1's demo-category input |
| Product scope | Market-neutral product; per-shop deployments now, multi-tenant not blocked; English first; Magento built-in methods plus one global payment provider; Georgia is backlog (D-036) |
| Analytics | The GA4 and Meta modules, tracking and consent are a unscheduled pack; P0-2 copies no modules (D-037) |
| CMS approach | Spec 04 with D-011, D-021 and D-040, confirmed after the P0-6 spike: "Merged and confirmed", 2026-11-20 (D-041) |
| Hosting plan | A demo on a personal Vercel Hobby account, not a Pro team; what needs Pro is a unscheduled pack (D-042) |
| Design system inputs (DS-1) | Product name "North Loom" for now (also the demo shop's name, #165); no logo, a wordmark in the heading style; signal colour **vermilion red**, 2026-11-22 |
| Checkout methods (P6-0, partly) | Payment providers P6-14 checks: **Stripe** and **Flitt** (the owner has a Flitt module; see P6-1 and P6-4). The core provider is Stripe (#61, D-221); Flitt stays in the Georgia pack. Built-in offline payments in the demo shop: **bank transfer** and **cash on delivery**. Shipping in the demo shop: **flat rate** and **free shipping above an order total** (the amount is set at P6-6; $100 in the store currency unless the owner says otherwise). 2026-11-22 |
| GitHub Actions minutes, and how work runs | No paid minutes (2026-11-22); then, 2026-12-08: publish as a new public repository with fresh history, all rights reserved, so Actions is free; CI per pull request (`static`, `test`, `browser`, `design`), local Magento once per batch; the coordinator's way of working in `docs/WORKFLOW.md`, a skill and a saved workflow; infrastructure named only in local notes (D-140, D-141) |
| Phase 3 order, staging releases and next steps | The housekeeping pass's plan, accepted 2026-11-22. The project audit reordered it the same day (session log, "Project audit: code, docs, issues and the plan"); merging that pull request was the owner's acceptance. What is left of it is under "Now", "Next" |
| Design to code and performance (D-092, spec 11) | The plan, its tolerance (element boxes ±1 px, exact styles with colours within OKLab 0.004, pixels ≤ 0.1 % per region after masks, exact motion), the performance-first rule (budgets win over boards), the lab budgets of spec 11 section 5.7, and every proposed alternative for the elements with a performance risk (spec 11 section 1.1: the hero video as a poster on phones and a short video on wide screens after load; the 360° video loading only when played; the gallery's code and images only on open; a flat overlay without blur; the BrandStrip transform-only and paused off screen; carousels with native scroll-snap; the view transition only when prefetched; no ticking numbers), approved 2026-11-22. The roadmap's organisation: Phase 3 is CMS only; the design work is Phase 4 — Design, a section of its own that runs alongside Phase 3; every phase has its own number and its tasks' IDs follow it (D-093); the unscheduled packs come last as "Unscheduled — …", 2026-11-22 |
| The error page's status figure (DS-10, #252) | The error board draws "500"; spec 02 section 8 shows no status figure, because an error after streaming started is sent with HTTP 200. The page shows a **neutral label** in the figure's place, the same box and type style ("ERR", hidden from assistive technology), so it claims no status. Spec 11 section 1, item 4's first decided case. 2026-11-22 |
| Search fields on phones (DS-10, #275's review) | Form inputs are 16 px below `md`, because iOS Safari zooms in on focus below 16 px; desktop keeps the boards' 14 px. Spec 07 section 6; the 404 page's field first, waived on the phone board. 2026-11-23 |
| The breadcrumb's "Home" (DS-7, #284) | **Show Home** ("Show Home (Recommended)", option (a) of the coordinator's question): the visible trail starts with a "Home" link, as the boards draw it, on the category and product pages; the JSON-LD `BreadcrumbList` keeps leaving it out. D-101 supersedes D-074's breadcrumb bullet. 2026-11-23 |
| Customer session length | **30 days**: Magento's customer token lives 43200 minutes and `sf_session` as long (D-116), 2026-11-26 |
| Wishlist | The wishlist is in the first version: P5-7 is a full task, not optional, and its boards are part of Phase 5's exit. 2026-11-22 |
| Menu drawer: a child category with children (#271) | **Linked before its children**, as DS-6 built it: usability wins over the board, because otherwise phones cannot reach pages like `/women/clothing`. Decided by the coordinator on the owner's delegation, 2026-11-23 (D-097; spec 07 section 9.1's Shell paragraph, spec 11 section 1, item 4). DS-7 made the manifest's `drawer-list` region enforced, with the parent link left out of its checks; #271 is closed |
| Rule 4's wording in `CLAUDE.md` (#237) | Reworded to name the three route handlers that change state outside Server Actions by recorded design (`/editor/enter`, `/editor/api/upload`, `/api/revalidate`): D-054, D-085, D-089; each validates its input and re-reads the session or verifies its signature, and the upload checks `Origin`. The same sentence is in spec 00 rule 13, `storefront/CLAUDE.md`, `PLAN.md` and spec 05. Decided by the coordinator on the owner's delegation, 2026-11-23 (D-097; closes #237) |
| Speeding up local checks (#280) | **The free route** (no GitHub Pro), 2026-11-23: the full chain once per pull request on its final head, only the suites a change touches in development and review rounds, and one shared build (D-098). The testing levels of 2026-11-25 (next row) replaced the full chain per pull request; the free route and the shared build stand |
| Testing levels (#315) | 2026-11-25: the fixed suites never keep a story waiting. Per commit the static checks and unit tests; one pull request check within 10 minutes, deferring what does not fit; the whole suite only in the release check before each staging release (D-109, `pnpm check:local`; "Now", "How work runs") |
| How much of the design suite a pull request runs (#288) | **Only what the change touched; every board only when asked for**, 2026-11-23, the owner's words: "Full check only should be done like if I request it full pixel perfect check for all pages should be very rare and only when manually requested. otherwise it should test whatever was changed in issue. and optimised." (D-103, supersedes D-098's design part; `check:local --all-design`; spec 11 section 5.8) |
| Where the two videos are stored (#227, DS-8 #250) | **The Hero's background loop:** a short muted MP4 or WebM (6–10 s, under 3.5 MB, the editor's upload limit), uploaded through the editor's upload route into Magento's media like an image; the route accepts `video/mp4` and `video/webm` (built, #305). It plays only from the desktop breakpoint, after the poster (which stays the LCP element), never under `prefers-reduced-motion`, and with a Pause control (WCAG 2.2.2); phones get the poster only. **The 360° product video:** Magento's own product video (a YouTube or Vimeo link, which Magento Open Source supports) as a click-to-play poster, with no player script and no third-party request until play (`youtube-nocookie.com` or `player.vimeo.com`, as the Video block); no custom video storage (#299, open). Decided by the coordinator on the owner's delegation, 2026-11-23 (D-097; spec 04 sections 3.5, 4.4, 4.5 and 6, spec 11 section 1.1) |
| Loading placeholders (DS-12, #339) | Every hole's placeholder is drawn in its content's own layout: the content's own view without the data where its shape is known, a fixed number of the content's items where the count is not; a pulse delayed 300 ms; no general grey loader. 2026-11-26 and 2026-11-27 (D-113, D-123) |
| The CMS admin (P3-12, P3-13) | Visual only: the shop shows a CMS page or block only from its published tree, an HTML-only one is converted by hand ("Convert to visual"), and Magento's admin is laid out for that. 2026-11-26 (D-114) |
| Primitives' variants | Every primitive in `components/ui/` that has variants defines them with `cva`. 2026-11-26 (D-120) |
| Shop forms | shadcn's Field on every form sent to a Server Action; React Hook Form for forms with two or more fields, with 290 KB of JavaScript on those account routes; one-field forms without a form library. 2026-11-26 and 2026-11-27 (D-121) |
| Heavy jobs at once | At most two, and only one of them on local Magento; a timing budget is trusted only from a run with nothing else heavy beside it. 2026-11-26 ("Now", "How work runs") |
| The session log | One file per entry in `docs/log/`; this file changes only when the plan does. 2026-11-27 (D-124) |
| Magento on GitHub | The batch check and the recordings run on GitHub, with the keys in the repository's secrets, once per batch (D-156). 2026-12-10 |
| Staging releases | Staging follows `main`: released after every batch once its batch check passes, with no separate go-ahead (D-157). 2026-12-10 |
| Guardrails for unattended merges (#472) | GitHub holds the rules, not the sessions' goodwill: the ruleset on `main` without a bypass, `review` as a required check, and the guarded paths of `docs/GUARDRAILS.md` (D-159, D-160). **One account:** no second GitHub account as approver; a pull request that changes a guarded path waits for the owner's **Approve on GitHub** (the check `owner approval`, D-161), merged with #478's way round written down. 2026-12-12. The Approve part is superseded by D-173 and D-174 (row "Guarded paths without an Approve") |
| Secrets beside unguarded code (#476) | The batch check's job holds **no token of the owner's**: `PROJECT_TOKEN` is no longer read, and the filed issues' project fields stay the coordinator's. The three keys that remain there are read-only or protect one cache entry, and stay in reach of `main`'s unguarded code, written down in `docs/GUARDRAILS.md`, section 4. The scripts are not made guarded paths. 2026-12-12 (D-163) |
| Guarded paths without an Approve (#505, #508) | "it can work and approve whatever is needed so remove this approval check": a pull request that changes a guarded path merges on the five required checks with a second fresh reviewer and its own digest line; the check `owner approval` and its workflow are gone. 2026-12-12 (D-173, D-174) |
| Vercel deployments (#520) | Previews "deploy far less often and the limit is no longer hit": only a push to `staging` deploys; `main` and the task branches build a preview on request. 2026-12-13 (D-179) |
| v1 in its milestone (#623) | "Properly fix milestones and project in github … we defined v1 but i dont see any progres": every v1 issue is in the milestone "v1", every other issue keeps its phase's or pack's, and the project's Status follows (Todo for v1, Backlog otherwise) through `tools/project_housekeeping.py`. 2026-12-17 (D-200) |
| Design and wording questions of v1's tasks | "for v1 version I want to choose stuff like that as recommended. dont ask me or show me examples. u choose recommended approaches": the coordinator decides them as recommended while v1 is open; core behaviour, budgets, money, accounts, secrets, repository settings, DNS, production, and what is in v1 stay his. 2026-12-21 (D-217) |
| How many sessions | "u can run many sessions as many as need. we need to finalize v1 milestone asap": no fixed number of open pull requests or sessions while v1 is open; merges one at a time. 2026-12-21 (D-217) |
| The sessions' model | "ok change other child sessions to opus 5.6 too. Also use same 5.6 for future agens and sesstions too.": `claude-opus-5-6`, by its exact ID. 2026-12-21 (D-217) |
| Stripe's module in every install (#64) | Yes, although it hooks into Magento's own code: on the condition that its one failing test showed no harm to a real shop; the cause was its tax part, which is switched off. 2026-12-22 (D-222) |
| Customers cancelling a card order (#101) | "ok leave customer cancellation off for now". 2026-12-22 (D-221) |
| A card charged and no order saved (#74) | "Email shop and shopper": no automatic refund. 2026-12-23 (D-225) |
| Our additions to Magento (#551) | All stay: "okay we can do recomended and keep them but I want them to be like packages maybe which can be installed in any magento project.. but we can leave them how they are for now". The packages are #699, later. 2026-12-24 |
| The admin's path and second step | "can we make /admin path of admin of magento 2 always?" and "also turn off 2FA": `/admin` on every stack; the second step may be off on staging, never in production. 2026-12-24 (D-226) |
| Error alerts (#79) | Sentry, on its free plan. 2026-12-24 (D-228) |
| v1 closed, and the milestones | "when it comes to v1, u can close and whatever is open move them to new milestone Production"; "From this point our next stage is Bug fix and Improvements"; the unscheduled packs in one milestone. The coordinator goes on deciding design and wording in this stage. 2026-12-25 (D-229) |

## Waiting on the owner

Everything that needs the owner is in one list, the issue "Owner inbox", #490 (`docs/WORKFLOW.md`, section 10); this file copies what was open on 2026-12-25:

1. a **YouTube or Vimeo link** for the product page's 360° video (#299);
2. on his Mac: the **project board**, `python3 tools/project_housekeeping.py`, then with `--apply`; the 14 **leftover branches**, whose deletion he agreed to (the list is on #704; a cloud session cannot delete one); and the **old deploy key** in the archive repository's settings (#462);
3. yes or no: a **nightly check against staging** (#80; what it would do, and what he would set, is in its comment of 2026-12-23);
4. later, when he wants it: a **production server, a domain and an e-mail provider** (#75, #76), Sentry's one free uptime check with them (#76); and on his Mac the **runbook** on staging (#85) and the **release check** (#379);
5. the word to switch **Duet's scheduled runs** back on, and whether the **review workflow** moves to the newer model.

The project "M2 Storefront" has not been read since the work moved to cloud sessions, which cannot reach it (no GraphQL). From the Mac, `python3 tools/project_housekeeping.py` prints its drift and `--apply` corrects it (D-200; `docs/COMMANDS.md`); what it only lists (closed issues that are not Done, such as #27, #116, #143 and #149, which showed "In review" in 2026-11) is the owner's to fix by hand. One step stays in the web interface: group the "By phase" view by Milestone in reading order ("Bug fixes and improvements", "Phase 3 — CMS", "Phase 4 — Design", "QA agent findings", "Production", "Unscheduled", then the closed ones).

## Known unknowns

- How warm each Vercel region's Runtime Cache stays under real traffic (VP-1 measures again on Pro; spec 09 section 2).
- Stripe in live mode, and an event that arrives days late.
- Whether the enforced Content Security Policy breaks anything on a Vercel deployment, in Firefox or Safari, or with a bank that takes over the whole page. Staging's console was checked while the policy only reported; enforced, it was checked on a runner with Stripe's test cards, in Chromium (#78).
- Whether Sentry writes again when the same problem comes back on another day: a unit test only (#79).

## What has been verified, and how

Each task's session log entry says how it was verified, and against what. CI on every push runs the static checks, the unit tests, the browser tests on the recordings, and only the boards closest to the change. Every board runs in the nightly run (the last one, 51551144454 on `3ba5a267`, passed), and the browser tests on real Magento that a batch's changes select in the batch check (the last one, 51742187727 on `ecd45480`, passed). No release check has run yet (#379).

## Session log

The session log is one file per entry in [log/](log/) (D-124); the entries up to 2026-11-27 are in [STATUS-LOG.md](STATUS-LOG.md), newest first (#264). "Session log, …" in this file names an entry in either place.
