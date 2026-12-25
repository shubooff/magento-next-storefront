### 2026-12-25 — #79 P7-5 Alerts: a new issue in Sentry each day

**Done** (D-228): the day (UTC) is part of an alert's group. Sentry's default rule, "Send a notification for high priority issues", then writes once a day for each kind of problem, also when one comes back after weeks, and the owner has no e-mail rule to set. The runbook's section 7 says so and keeps the uptime check, with one added trigger in the same rule: Sentry reopens the check's one issue instead of making a new one (its documentation; found in the review).

**Why:** the first alert from staging, a refused webhook, reached the owner by e-mail within seconds through that rule (2026-12-24, told by the coordinator). By Sentry's documentation its trigger "A new issue is created" runs once per issue; which triggers the default rule holds is not documented, so that it stays silent for an open issue is inferred, not tried.

**Verified:** unit test (`tests/unit/alerts.test.ts`): the same problem twice on one day, just after midnight, and three weeks later. Not verified: a second e-mail for the same problem on another day, on staging.
