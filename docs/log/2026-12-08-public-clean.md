### 2026-12-08 — Clean the tree for a public repository

The owner decided (2026-12-08) to publish the project as a new public repository with fresh history, so GitHub Actions is free again and the pull request checks move off the Mac. This private repository stays as the archive. This change is the first step: the tree holds no real infrastructure and carries a licence.

**Done:**

- **Infrastructure out of the tree.** The staging server's address, its `sslip.io` hosts, the SSH alias, the provider and plan, the Vercel project names, a throwaway project's name and another local project's name are replaced by placeholders: `<staging-ssh>`, `<dashed IPv4>`, `<server IPv4>`, `<vercel project>`, `<project>.vercel.app`, `<reference store>`. This covers `CLAUDE.md`, `storefront/CLAUDE.md`, `magento/README.md`, `magento/cli/staging/vercel-env`, `magento/compose.staging.yaml`, the specs, `DECISIONS.md`, `ROADMAP.md`, `STATUS.md`, `STATUS-LOG.md`, two research notes and one unit test's fixture paths. The real values live in `CLAUDE.local.md` at the root. It is git-ignored with `docs/local/` and Claude Code reads it beside `CLAUDE.md`.
- **Accepted decisions were edited in place, for names only.** D-003, D-014, D-036, D-063, D-069 and D-111 name the reference store, the provider, the server, its hosts or the Vercel project. That is a redaction, not a new decision: each still says what it decided, with the names replaced, so no superseding entry was added.
- Rule 9 now covers "a local reference store, if `CLAUDE.local.md` names one". The root `CLAUDE.md`'s machine notes and `magento/README.md`'s staging **Access** block point to the local notes.
- **Licence.**
  - `LICENSE`: all rights reserved, with the source viewable.
  - `THIRD_PARTY_NOTICES.md`: the fonts (OFL 1.1, texts in `licenses/`), the design runtime, Adobe's patches and the package managers' dependencies.
  - A root `README.md`.
- The local dev hosts and ports (`shop.test`, `api.shop.test:8180`, Mailpit, the kv) stay, as the owner chose.

- **The review's findings (#427):**
  - `magento/docker/varnish/default.vcl` is listed as derived from Magento's VCL (OSL-3.0).
  - The README's issue-number note no longer names a boundary number.
  - The README no longer points to a storefront README that does not exist.
  - The log's mention of the owner's other Vercel project is unnamed.
  - Placeholder examples that repeated their template are dropped.
  - The reference store's host is `<reference store>.test`.
  - D-069 again says the provider's reverse-DNS domain is not on the Public Suffix List either.

**Verified:**

- A grep of the tree for the server's address in both forms, the hosts, the SSH alias, the Vercel names, the provider, the other local projects, home-directory paths and the owner's name and address finds nothing. The only e-mail addresses left are third-party package authors in `magento/composer.lock`.
- No IPv4 address outside the reserved and documentation ranges is left.
- `check:local --commit` is green, including `check:secrets` (gitleaks over the history and the tree) and 1607/1607 unit tests.
