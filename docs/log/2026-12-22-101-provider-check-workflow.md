### 2026-12-22 — #101 The payment provider's check as a workflow

**Done.** `.github/workflows/magento-provider-check.yml` (P6-14, part 1): on a runner's Magento 2.4.9 it says whether both Stripe test keys are in the environment `magento-record` (yes or no), installs `stripe/stripe-payments` with the project's Composer keys, upgrades the database and compiles. With a branch it then runs that branch's `tools/provider-check/run.sh`, the throwaway code of #101, with the two keys. Same refusals as the Magento check's; no artifact, no cache, no push. A guarded path. Named in `magento/README.md`, `docs/GUARDRAILS.md`, `docs/WORKFLOW.md` and `docs/COMMANDS.md`.

**Verified.** The key step's script by hand with made-up values: both present, one missing, a line break after a key, live keys (refused with and without a branch, no value printed); the output filter on made-up values.

**Not verified:** the workflow itself. It runs only from `main`, so its first run is after the merge; whether the module installs is what that run answers.
