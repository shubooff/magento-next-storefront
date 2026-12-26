### 2026-12-26 — Admin-host API hardening: the test, after staging had the fix

Follows the admin-host hardening of #770 (merged, and on staging since 09:42 UTC). The fix was pushed with neutral wording and no cases; now that staging has it, this adds the test and the generator behind it.

**What it is.** The admin host is published without the API host's origin-secret check, so the web listener refuses GraphQL, REST and SOAP there. #770 made that robust across every way an address can be dressed up (dot segments, misplaced or glued `index.php`, a store code, a fragment). This adds:
- `storefront/tests/e2e/magento/admin-host.spec.ts` — against the stack's admin listener: 22 refused forms answer 403 or 400 and never reach Magento; plain admin-shaped addresses still reach Magento (it answers them, never nginx's 403); `/media/` and `/static/` stay public. It never uses the admin front name, so nothing secret reaches the public job log.
- `storefront/tests/unit/admin-host-rules.test.ts` — the generator as a unit test: it mirrors the listener's guards as regexes and fuzzes 40,000 addresses against an over-approximating model of how Magento picks the area; it asserts no address that could reach an API gets through, and that the model is sensitive (dropping the fragment guard finds holes).

**Also here:** `magento/cli/lib/common.sh` `renew_nginx_config` refinements (#770 review): compare web's rendered config (so an in-place edit is noticed too), recreate when the running file cannot be read, and a corrected comment.

**How it was verified.** Lint, typecheck, format, `check:rules` and the unit test pass locally. The e2e spec runs against the runner's Magento in the Magento check (linked on the PR). The guard logic was also checked against a 120,000-address generator that finds holes in every earlier version of the rule and none in this one (session work, kept out of the public history).

**Later / to flag:** a `docker compose restart` does not recreate a container, so a single-file bind mount keeps the inode it was bound to at create. `reload_varnish_vcl` (#175) uses `compose restart` for a changed VCL, which may not pick up a VCL replaced by a git update (new inode) on a staging deploy — the same class of issue this change fixes for web and edge with `--force-recreate`. Worth a separate check; not changed here.
