### 2026-12-10 — #454 Local Magento on GitHub Actions: the batch check and the recording run

Two workflows run local Magento on a GitHub-hosted runner (D-156, superseding D-141's rejection of "Local Magento in CI"): `magento-batch.yml` runs `check:local --batch --since <sha>` on `main`, and `magento-record.yml` runs `fixtures:record` for a branch and pushes the changed recordings to it, so its pull request's CI runs on them. Both start by hand from `main`, in three environments that the owner creates with their secrets, one per job: `magento-batch`, `magento-record` and `recordings-push` (`magento/README.md`, "Magento on GitHub Actions", has the steps). `.github/actions/magento-stack` installs the stack with `magento/cli/setup` unchanged, keeps an encrypted snapshot of the installed stack in the Actions cache, and writes `storefront/.env.local`. WORKFLOW sections 2 to 5 say who starts each run; the root `CLAUDE.md` lines that change are listed in the pull request for the owner.

**Verified** on GitHub's runners, without the owner's secrets:

- The stack action refuses with an error naming the missing secret (none set), a `COMPOSER_AUTH` that is not JSON, and one without the GitHub token; nothing starts after the refusal. The batch check's plan (`check:local --batch --since 59f6d5ca --dry-run`) and the recording run's branch check pass. Run 48598968570 on the scratch branch `claude/454-test`.
- Measurements (D-156 has the table), on `ubuntu-24.04` and `ubuntu-24.04-arm`: a cold `cli/setup` about 4.5 minutes without the demo catalogue, 3.5 from the encrypted snapshot (restored on a pruned Docker, so the PHP image is built again), the snapshot made in 2 s, GraphQL through edge 5 s after `cli/setup`; ARM within about 10 % of x64. Runs 48598877948, 48600953972 and 48602656402 on the scratch branch `claude/454-measure`, and run 48605070226 with `.github/actions/magento-stack` itself, twice (cold: snapshot `none`, saved to the Actions cache, `cli/setup` about 4.4 minutes; then from the cache: snapshot `hit`, loaded in 26 s, `cli/setup` about 3.3 minutes, GraphQL 5 s later), which installs from the public Mage-OS mirror and leaves out the private catalogue, the demo content and `Shubo_E2eFixtures`.

The review of #456 changed three things. The recording run's push is now its own job, which runs none of the branch's code: a fresh checkout of the commit recorded, the recordings' diff applied with git's hooks off and refused unless it holds only plain files under `storefront/tests/fixtures/origin/`, and `RECORDINGS_PUSH_TOKEN` in that job alone. The snapshot is signed (Ed25519) by a key only the batch check has, and every run refuses one that is not; recording runs only restore it. And its cache key carries a fingerprint of the keys, so a rotated key starts a new series instead of failing on the old entry forever. The diff is also kept as an artifact when a spec failed, and never pushed then.

- The signed snapshot: run 48622443817 on `claude/454-measure`, with throwaway test keys committed on that branch alone. A run with the signing key installed cold, signed and saved; another restored it as `hit` (34 s) and saved nothing; a run without the signing key, as a recording run, restored it as `hit` (26 s) and saved nothing. A forged entry signed by another key, saved straight into the cache under the exact key of a later run, was refused there (`none`, a cold install; the save under that key then fails with a warning, as expected) and also when an earlier run found it through the newest-older fallback.
- The push job's checks, locally on a scratch repository: a diff that changes and adds recordings, and one that deletes one, are accepted; one that touches a file outside the recordings, adds a symlink or changes a mode is refused.

The second review of #456 changed five things:

- **One environment per job:** `magento-batch`, `magento-record` and `recordings-push`. The job that runs a branch's code, with `sudo`, enters an environment that holds neither the signing key nor the push token.
- **No pnpm store cache where the secrets are:** `setup-storefront` has a new `cache` input. The batch check installs without the store's cache, and so does the recording run since the third review.
- **Branch checks:** the branch must exist by its exact name, must not be `main` or `staging`, and must have an open pull request from this repository. It is checked out as `refs/heads/<branch>`.
- **The push** goes only onto the commit recorded (`--force-with-lease`).
- **The signature covers the cache key**, so an old signed snapshot saved again under the current key loads as older.

The health check's `curl` now has a time limit, the dump reads `DB_NAME`, and the `PROJECT_TOKEN` comment names both scopes.

- The branch check, run locally against this repository: this pull request's branch passes. `main`, `staging`, a commit SHA, `refs/pull/1/head`, a branch with no pull request and a missing branch are refused.
- The signed cache key: run 48627259882 on `claude/454-measure` repeated run 48622443817's cases on the new manifest, all passing. It added the cold job's signed snapshot saved again under another stack's key, which loaded as `older`, not `hit`, and then made a fresh one; saving it under that taken key failed with a warning, as expected.

The third review of #456 changed four things:

- **Unpacking the snapshot:** files the checkout tracks keep the checkout's copy (`tar --skip-old-files`, then a check that no tracked file changed).
- **Checking and decrypting** the snapshot is a step of its own. The next step, which runs the branch's `compose.yaml` in a recording run, gets neither key.
- **A failed snapshot** (a full disk, a file read while it changed; `cron` is now stopped while the files are read) no longer fails the batch check.
- **Who starts a recording run:** sessions start it only for their own pull request with Auto-fix on (WORKFLOW section 2; the rule 10 line for the owner is in the pull request).

- The stack action after these changes: run 48632545976 on `claude/454-measure` repeated every case and passed: a cold save, a restored `hit` with and without the signing key, a forged entry refused, and a snapshot saved again under another key loaded as `older`. Each restore unpacked over a checkout whose tracked files the test had changed (the mirror's lock), and the check found them unchanged.

**Not verified until the owner adds the secrets:** a full batch check or recording run (the catalogue, the demo content, the fixtures, the specs, the filing, the push job and the owner's real keys), and the catalogue's install time on a runner. `check:local --commit` ran locally on this branch.
