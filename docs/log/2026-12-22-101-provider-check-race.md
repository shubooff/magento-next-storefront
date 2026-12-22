### 2026-12-22 — #101 The provider check's install step no longer races with Magento's own requests

**What was wrong.** Two of the first thirteen runs of `magento-provider-check.yml` died in its install step, before any check: once `setup:di:compile` could not delete `generated/code/Magento` ("Directory not empty"), once a console command's interceptor "does not exist". In developer mode every request writes classes into `generated/`, and Varnish's probe asks Magento every 2 s (D-220).

**Done.** `web` and `varnish` are stopped with `cron` from the Composer step until the compile has ended. The last step's wrong second error line ("One is missing" after a refused key) is gone too.

**Verified:** the steps' syntax. **Not verified:** that the race is gone; the cause is read from the two messages, not reproduced, and the workflow runs only from `main`, so its next runs show it.
