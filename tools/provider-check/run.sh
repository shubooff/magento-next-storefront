#!/usr/bin/env bash
# THROWAWAY (#74): card payments' edge cases beside Stripe's module. Never merged.
# Run by .github/workflows/magento-provider-check.yml, whose log is public: nothing here prints a key,
# a client secret, a signing secret or a line of the module's code; nothing is uploaded, nothing goes
# into the run's summary, and no process is left behind.
set -euo pipefail
# Everything below runs inside this filter: the module's own texts name the Stripe account and its IDs.
if [ -z "${CHECK_FILTERED:-}" ]; then
  CHECK_FILTERED=1 bash "${BASH_SOURCE[0]}" 2>&1 |
    sed -u -E 's/for account .*/for account [hidden]/; s/(acct|we|cus|evt|pm|pi|ch|py|req|seti)_[A-Za-z0-9]{8,}/\1_[hidden]/g'
  exit # with the inner run's status (pipefail)
fi
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
# stripe/stripe-payments is a metapackage with no folder: its code is these two modules.
PAYMENTS="$ROOT/magento/vendor/stripe/module-payments"
# Out of the environment: only the commands below that need a key are given it.
pk="$STRIPE_TEST_PUBLISHABLE_KEY"
sk="$STRIPE_TEST_SECRET_KEY"
unset STRIPE_TEST_PUBLISHABLE_KEY STRIPE_TEST_SECRET_KEY
[[ "$pk" =~ ^pk_test_[A-Za-z0-9]+$ && "$sk" =~ ^sk_test_[A-Za-z0-9]+$ ]] || { echo "not test keys: refused"; exit 1; }

cd "$ROOT/magento"
echo "::group::Inventory of the module (names only)"
python3 -I "$HERE/inventory.py" "$PAYMENTS" "$RUNNER_TEMP/provider-paths.json"
echo "::endgroup::"


# On every way out: the module's cron stopped, then the endpoints this run made in the owner's Stripe
# test account deleted.
cleanup() {
  local status=$?
  trap - EXIT
  cd "$ROOT/magento"
  cli/docker/compose stop cron >/dev/null 2>&1 || true
  CHECK_SK="$sk" node "$HERE/endpoints.mjs" after "$RUNNER_TEMP/endpoints.json" || { echo "webhook endpoints NOT cleaned up"; status=1; }
  echo "Left in the Stripe test account: this run's test payments, and the customers the module made."
  exit "$status"
}
CHECK_SK="$sk" node "$HERE/endpoints.mjs" before "$RUNNER_TEMP/endpoints.json"
trap cleanup EXIT
echo "::group::Configure: test mode, the two test keys"
# The paths as the module's own system.xml names them. The value reaches the container through its
# environment, never through a printed command.
path() { python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2],""))' "$RUNNER_TEMP/provider-paths.json" "$1"; }
set_config() {
  [ -n "$1" ] || { echo "a configuration path was not found in system.xml: see the inventory"; exit 1; }
  VALUE="$2" cli/docker/compose exec -T -e VALUE php sh -c 'exec php bin/magento config:set "$1" "$VALUE" >/dev/null' sh "$1"
  echo "set $1"
}
set_config "$(path mode)" test
set_config "$(path pk)" "$pk"
set_config "$(path sk)" "$sk"
if [ -n "$(path active)" ]; then set_config "$(path active)" 1; else echo "no \"active\" setting found: left at its default"; fi
cli/docker/magento cache:flush >/dev/null
echo "::endgroup::"

# Staging's webhook is on the same Stripe test account and hears of this run's payments. Its orders are
# numbered from 1: this run's start at 900001, so none of them names an order of staging.
cli/docker/db -e "alter table sequence_order_1 auto_increment = 900001"
echo "order numbers of this run start at $(cli/docker/db -N -e "select auto_increment from information_schema.tables where table_schema = database() and table_name = 'sequence_order_1'")"

cd "$ROOT/storefront"
status=0
CHECK_SK="$sk" SK_PATH="$(path sk)" ORIGIN_SECRET="$(grep '^ORIGIN_SECRET=' ../magento/.env | cut -d= -f2-)" \
  timeout 1500 node "$HERE/check.mjs" || status=$?

# The shop's own checkout, with Stripe's real script. No key is in its environment: the storefront asks
# Magento for the publishable one. The build and the server write their log to a file, not to the run's.
echo
echo "== The shop's checkout with real test cards"
since=$(($(date +%s) - 5))
timeout 1500 node scripts/e2e.mjs --trace off --retries 0 --reporter=list real-card.spec.ts > "$RUNNER_TEMP/form.log" 2>&1 || status=1
grep -E '^ +[✓✘-] |^ +[0-9]+ (passed|failed|did not run)|^REAL |^  (fields|the card|our policy|STRIPE|SHOPPER)|^ +(Error|Expected|Received|Locator|Timeout)|check:bundles' "$RUNNER_TEMP/form.log" | cut -c1-420 || true
CHECK_SK="$sk" node "$HERE/orders.mjs" "$RUNNER_TEMP/form.log" "$since" || status=1

cd "$ROOT/magento"
echo "::group::What the module and Magento logged (cut short)"
for f in var/log/*stripe* var/log/exception.log var/log/system.log; do
  [ -f "$f" ] || continue
  echo "$f: $(wc -l < "$f") lines"
  grep -iE 'stripe' "$f" | grep -vE '^#[0-9]+ ' | tail -n 12 | cut -c1-260 || true
done
echo "::endgroup::"
exit "$status"
