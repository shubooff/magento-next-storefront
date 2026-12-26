### 2026-12-26 — #459 Magento Analytics off

Magento's Advanced Reporting is off in every shop, at the owner's word (D-249): ten modules are 0 in `app/etc/config.php`, and `cli/setup` removes what they left in a shop installed before (`cli/lib/analytics-remove.php`).

**How it was verified,** all on GitHub's runner (Magento 2.4.9, `magento-pr-check.yml`); nothing on staging yet:

- **An upgrade from the current snapshot:** `cli/setup` passed and removed three settings and one flag. The snapshot holds no integration: a cron job makes it later. It needs no new series, because `cli/setup` cleans the restored database on every run.
- **The integration itself:** with the modules switched on for the moment, the module's own code made it, with its token. It looked as on staging (its name, no endpoint, inactive, token not authorized). The script then removed the integration, consumer, token and role, and a second run found nothing.
- **A cold install and an update in production mode** (`cli/production/rehearse`: `setup:install`, `setup:upgrade`, `setup:di:compile`, static files, `cli/production/check`): passed, with none of the module's settings, flags, jobs or integration in the database.
- **New integration tests:** the modules are off; a fresh install has no analytics cron job; another integration, setting, flag and job stay; a changed integration of the same name and foreign files are kept; the admin's dashboard, two reports, *Integrations* and *Configuration* open.

**What the runs corrected.** The first version knew the cron schedules under the group `default` (2.4.9 has `analytics`), missed one flag, and would have kept the real integration, because core gives every role `Magento_Backend::admin` (found by the review). The probe that read the module's source and rows was a temporary commit, since removed.

**Later** (no issue):

- `Magento_AdminAnalytics` sends how the admin is used to Adobe; the proposal to turn it off is on #459, for the owner.
- `listing-canvas.spec.ts:312` (the announcer, #622) failed once, in the run where the whole stack had just been taken down and up again, and passed in the next. Not investigated.
