### 2026-12-11 — The batch check on GitHub: an ops token for the runner's storefront

The second batch check on GitHub (run 48793632868, `main` at `c502ec83`, after #465) installed Magento in 43 minutes and passed every step but `test:e2e` against local Magento: 304 passed, 3 failed, 2 did not run. Two of the failures, `editor-workflow.spec.ts` (check 1, 3 and 7) and `cms-live-content.spec.ts` (check 4), stopped at `requiredTestEnv("OPS_TOKEN")`. They post the tag to `/api/revalidate/manual` as the cache bridge would, and `.github/actions/magento-stack` wrote no `OPS_TOKEN` into `storefront/.env.local`. On the Mac a developer's `.env.local` has one. The action now generates one for the run, like the session secret, and masks it.

The third failure, `cms-html-images.spec.ts` at 1440×900 (`/lookbook`, #335), failed again when re-run. Its error is only in the run's artifact `batch-check`, which this session could not download. It is not fixed here.

**How it was verified:** not run. The action runs only in `magento-batch.yml` and `magento-record.yml` from `main`, so the next batch check after this merges is the check.
