### 2026-12-22 — #175 Varnish's health probe outlasts Magento's configuration rebuild

**What it was.** Varnish asks Magento's `health_check.php` every few seconds and gave it 2 s. While Magento rebuilds its configuration after a cache clean the check can take longer, so Varnish marked a working Magento sick and answered every miss and POST with 503. Reproduced on a runner in developer mode in two runs: sick after 67 and 71 s of cleans under load, 6 and 89 requests with 503. This is most likely the stray 503 of #662's first measuring run; that run's Varnish log was never read.

**Changed (D-220).**
- The probe in `magento/docker/varnish/default.vcl`: 8 s timeout, 2 s interval, sick after four failures in the last five. The values are the coordinator's choice from the measurements.
- `cli/setup` restarts Varnish when the VCL that runs differs from the file. Without it a staging deploy would have left Varnish on the old VCL: `git merge` replaces the file and the container's mount keeps the old one. **A staging release needs nothing more than the ordinary deploy.**
- `docs/STATUS.md` and `docs/V1.md`: #175 in v1, and the owner's answers of 2026-12-22.

**Verified, on GitHub runners' Magento,** with a temporary spec that is gone:
- Production mode with staging's four PHP workers: no 503 through cleans and flushes every 10 s under 8 parallel clients, slowest health check 1.2 s. The old probe had none there either; the gain is room for a slower server.
- A hung PHP is sick after 39 s (before: 41 s).
- `compose up` left the old VCL running, `reload_varnish_vcl` loaded the new one, and a second call did nothing. The restart gave two 502s within 0.4 s.

**Not fixed:** in developer mode, cleaning without a pause under that load still gives 503s; no probe tried avoided it. Sending fetches through a backend without a probe did avoid it, and was not chosen (runs, numbers and reasons in D-220).

**Not verified:** staging, whose server is smaller than the runner. Its own number is an open step in `docs/RUNBOOK.md`. Refused connections (PHP gone, nginx answering 502) should be seen in about 8 s, by calculation only.

**Later:** a cloud session cannot download a run's artifact (its storage host is outside the environment's network), and `check:local` prints only the last 60 lines of a failing step.
