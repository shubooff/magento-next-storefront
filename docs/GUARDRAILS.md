# Guardrails

Where a session's own authority ends, and what holds it there. `docs/WORKFLOW.md` says how work runs; this file says what a session cannot do by itself. D-159 records it.

Sessions act on GitHub as `shubooff`, the repository's owner and admin. So no rule here can rest on who a session is. Each one rests on what GitHub is set to refuse, or on what a cloud session's GitHub access refuses to carry, and where neither holds a rule, this file says so.

The owner's settings are his steps in #472, each one a command of `tools/enforce-guardrails.sh`. **Until a step is done, its rule below is a working rule: sessions keep it, and nothing else does.** `tools/enforce-guardrails.sh status` shows what is set.

## 1. Guarded paths

A pull request that changes one of these needs the owner's approval on GitHub before it merges. `.github/CODEOWNERS` is the list GitHub reads; change it and this table together.

| Path | Why it is guarded |
|---|---|
| `.github/` | Workflows and actions decide what a merge must pass, and the jobs that run on `main` hold the environments' secrets (the staging deploy key, the Composer keys, the token that pushes recordings). `CODEOWNERS` itself is here. |
| `.claude/` | The sessions' own skills, settings and workflows. |
| `.gitleaks.toml`, `.gitleaksignore` | The secret scan's whole allowlist (spec 10, section 1). |
| `CLAUDE.md`, `storefront/CLAUDE.md` | The rules every session follows. |
| `docs/GUARDRAILS.md` | This file. |
| `tools/enforce-guardrails.sh` | The owner runs it with admin rights. |

- **The approver is `nshubitidze`,** the owner's other account. GitHub lets nobody approve their own pull request, and sessions open theirs as `shubooff`. That account is never connected to Claude: its approval counts only while a session cannot give it.
- **How a guarded change goes.** The session opens the pull request as usual, merges `main` in, gets CI green and puts the pull request on the owner's list. The owner approves it on GitHub, and it merges. A push after the approval drops the approval ("Update branch" is such a push), so the approval comes last.
- **Not guarded, on purpose:**
  - `docs/WORKFLOW.md` and `docs/COMMANDS.md` are procedure and reference, and change in most batches. `docs/WORKFLOW.md` changed in 7 of the 22 pull requests merged from 2026-12-08 to 2026-12-12.
  - `magento/`: everything under it runs on the staging server through `cli/setup` anyway, so guarding one part of it would protect little. Staging shares no credential with production.

## 2. What a merge needs

| Rule | Held by | Owner's step (#472) |
|---|---|---|
| A pull request; merge commits only; no force push to `main`; `static`, `test`, `browser` and `design` green on the head; the head up to date with `main`; every review thread resolved | The ruleset `main` | Set since 2026-12-08 |
| The same for an admin, so for a session | The ruleset's bypass list, empty | 1 |
| The owner's approval of the latest push, on a guarded path | The ruleset's "Require review from Code Owners" and "Dismiss stale approvals", with `CODEOWNERS` | 2 and 4 |
| A review took place | The job `review` (D-160) as a required check | 7 |

With the bypass list empty, nothing merges while Actions is down: `check:local --ci-fallback` (D-141) can show what CI would have, and cannot merge. The owner's `restore-bypass` is the way out.

## 3. What only the owner can change

A cloud session's GitHub access refuses these whatever the session intends: on 2026-12-12 a ruleset write, a commit status, the collaborators and the environments each answered 403 there.

- The ruleset on `main`, and the collaborators.
- The Actions secrets, variables and environments. The staging and Magento secrets sit in environments that admit `main` alone (`magento/README.md`, "Magento on GitHub Actions"), so only a job of a merged workflow reaches them. That is why `.github/` is guarded.
- The repository's other settings.

A session on the owner's Mac uses the owner's own `gh`, which can do all of this. There it stays a rule: only the owner changes a repository's settings (`docs/WORKFLOW.md`, section 1).

## 4. What stays a working rule

Nothing but the session holds these. A session that breaks one says so in its pull request.

- **Review threads.** The ruleset wants every thread resolved, and the session that wrote the code can resolve one. It resolves a thread only when the finding is fixed or answered.
- **Checks outside the guarded paths.** Lint's configuration, the `check-*` scripts, the rule fixtures, the design manifest's waivers and the tests themselves can be weakened by an ordinary pull request. One that loosens a check names it in its description, under "Loosened checks".
- **The review's token.** `CLAUDE_CODE_OAUTH_TOKEN` is a repository secret, because the review runs on pull requests, so a workflow on any branch of this repository can read it. It is the one secret outside the `main`-only environments. Renewing it (`docs/COMMANDS.md`, "Pull requests") makes an exposed copy worthless.
- **The Magento check, the batch check before a staging release, and the limits on what a batch touches** (`docs/WORKFLOW.md`, sections 2 and 3).
