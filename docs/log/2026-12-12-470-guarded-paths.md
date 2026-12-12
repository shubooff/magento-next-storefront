### 2026-12-12 — #470 Guarded paths: CODEOWNERS, docs/GUARDRAILS.md, the owner's script

- **`.github/CODEOWNERS`** (new): `.github/`, `.claude/`, `.gitleaks.toml`, `.gitleaksignore`, both `CLAUDE.md` files, `docs/GUARDRAILS.md` and `tools/enforce-guardrails.sh`, each owned by `nshubitidze`.
- **`docs/GUARDRAILS.md`** (new, D-159): the guarded paths and why, what a merge needs and what holds each rule, what only the owner can change, and what stays a working rule.
- **`tools/enforce-guardrails.sh`** (new): the owner's steps of #472 on the ruleset `main` and the collaborators (`status`, `bypass`, `approver`, `codeowners`, `review-check`, `restore-bypass`, `restore <file>`). Each write saves the ruleset first.
- **`docs/COMMANDS.md`** (new): the "Commands" section of the root `CLAUDE.md`, moved verbatim in its own commit (30,875 characters, compared before and after). `CLAUDE.md` imports it. `README.md`, `docs/WORKFLOW.md` sections 1, 2 and 5 and `CLAUDE.md`'s layout point to the new files.

**How it was verified**

- `tools/enforce-guardrails.sh`, from a cloud session against the live repository: `status` reads the ruleset (the bypass list holds the admin role; code owner review off; four required checks). `DRY_RUN=1 … bypass` and `restore-bypass` print the ruleset they would send, built from the live one. `codeowners` refuses ("No CODEOWNERS file on main yet") and `review-check` refuses (the review workflow on `main` does not run on later pushes yet). **The write steps were not run:** a cloud session's GitHub access refuses them, and they are the owner's.
- The import: a cloud session on this branch had `docs/COMMANDS.md` in its context beside `CLAUDE.md`, loaded through the `@docs/COMMANDS.md` line. Not checked in the desktop app or in the review action.
- `CODEOWNERS`: GitHub's own check (`GET /repos/…/codeowners/errors`) answers only for the default branch, so it is read after the merge; `nshubitidze` must be a collaborator by then, or GitHub reports the lines as errors and ignores them (#472, step 2).
- **Not verified, and not verifiable before the owner's steps:** that GitHub holds a guarded pull request without the approval (D-159's known limits).
