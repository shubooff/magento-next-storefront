### 2026-12-24 — The admin at `/admin`, and staging may sign in without the second step

**Asked for by the owner** the same day (D-226 has the words).

**Done.** `ADMIN_FRONTNAME` is `admin` by default and applied by every `cli/setup`. `ADMIN_TWO_FACTOR=off` is taken on staging too and still refused in production. The two-factor modules are now switched off before the compile. The public deploy log keeps the word `admin` readable and hides the hosts, and another path, as before; so do the runners' logs.

**Verified** on a GitHub runner with staging's own set-up (`STACK=staging`, compiled, production mode, an empty shop; throwaway #697, run 51557088181; the first version in run 51553646788), signing in with user and password alone:

| `.env` | Ends at |
|---|---|
| A secret path, two-factor on (as staging is) | The second step |
| `ADMIN_FRONTNAME=admin`, `ADMIN_TWO_FACTOR=off`, then `cli/setup` as a deploy runs it | The dashboard, at `/admin`; a wrong password stays at the sign-in page |
| `cli/setup` again with nothing changed, as every later deploy | The dashboard |
| `ADMIN_TWO_FACTOR` taken out, `cli/setup` again | The second step |
| `STACK=production` with it off | Refused |

`config.php` was as committed after each, 16 compiled files named the two-factor module before and none while it was off, and Magento logged no critical error. The old path leads to the storefront. Both runs are red on purpose: the throwaway code ends the job after its report, "PROOF PASSED" in the second.

**After the reviews of #698:** the two-factor modules come back on only in maintenance, right before `setup:upgrade`, no longer some seconds before it; the path cannot be `graphql`, `rest`, `soap`, `static` or `media` (tried with made-up values, after the second run); `cli/patches` no longer offers a `setup:upgrade` by hand, which would write the switched-off modules into `config.php`.

The deploy script, run on a stand-in server with a stand-in `cli/setup`: with a secret path, with the change from one, and with `admin`, the hosts, the address and the secret path are hidden and the rest is readable.

**Not verified.** Staging itself: nothing was run there.
