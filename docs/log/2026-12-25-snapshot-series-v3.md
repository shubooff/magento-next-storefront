### 2026-12-25 — The runners' Magento snapshot starts a new series

- **Why** (the coordinator's account; the run's logs are deleted, so not checked here): a measuring run, 51803663153, printed two values of the Magento that GitHub's runners install from the snapshot: its GraphQL cache salt and part of its own encryption key (both in `app/etc/env.php`), not `STACK_SNAPSHOT_KEY`, which encrypts the snapshot. Both were made for the runners' own throwaway Magento: no real data, and nothing of staging, Stripe or Composer. Every run that starts from that snapshot has the same two values, so it is retired.
- **What:** the series in `.github/actions/magento-stack/action.yml` goes from `magento-stack-v2-` to `magento-stack-v3-`, the only place that names it. No older snapshot matches the new name, so the next batch check installs cold, with new values, and saves the first snapshot of the new series. A comment there and a line in `magento/README.md` say that raising the number retires a snapshot without touching a key.
- **What it costs:** until that batch check has saved it, every batch check, recording run and Magento check installs cold. On 2026-12-11 the stack step took 42 minutes (batch check 48793632868) and 43 (recording run 48784887779) that way, against 3.3 to 4.7 now, so a Magento check takes about 50 to 55 minutes instead of 10 to 16. The jobs' limits are 180 minutes and the batch check's 240.
- **Does a cold install still get what it needs?** Read, not run:
  - the secrets and the variable of the README's list are the ones today's runs use;
  - `composer.lock` takes its packages from `repo.magento.com` and `api.github.com` alone, the two hosts `COMPOSER_AUTH` has keys for; Stripe's packages, which came after the last cold install found (2026-12-11), are on those two as well and have been installed on the runners since;
  - `cli/setup` makes `.env` and Magento's keys itself when there are none.

**Not verified:** no cold install ran for this change. The action is taken from `main`, so a branch cannot try it, and a cloud session has no keys. The next batch check is the first.

**Also: Magento's own keys are masked now.** `.github/actions/magento-stack/env_php.py` reads the encryption keys (each line of a rotated one) and the GraphQL cache salt from `app/etc/env.php` and has GitHub mask them in the job's log: as soon as a snapshot's files are unpacked, and again after `cli/setup`, which makes them on a cold install. `step_logs.py` removes the same values from the public artifact. A file without an encryption key stops the run; one without a salt is a warning. During a cold `cli/setup` itself nothing can be masked yet, and GitHub masks whole values only, so a part of one, printed alone, would still show.

**Verified:** `tools/test_env_php.py` on a made-up `env.php` and `tools/test_step_logs.py`. Not run on a runner, so the layout of a real `env.php` there is not checked.
