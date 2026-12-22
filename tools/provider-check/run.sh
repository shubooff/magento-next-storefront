#!/usr/bin/env bash
# THROWAWAY (#101, P6-14): the check of Stripe's Magento module. Never merged.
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
TAX="$ROOT/magento/vendor/stripe/module-tax"
# Out of the environment: only the commands below that need a key are given it.
pk="$STRIPE_TEST_PUBLISHABLE_KEY"
sk="$STRIPE_TEST_SECRET_KEY"
unset STRIPE_TEST_PUBLISHABLE_KEY STRIPE_TEST_SECRET_KEY
[[ "$pk" =~ ^pk_test_[A-Za-z0-9]+$ && "$sk" =~ ^sk_test_[A-Za-z0-9]+$ ]] || { echo "not test keys: refused"; exit 1; }

cd "$ROOT/magento"
# "without": the module installed and nothing set. Uses no key: both are dropped here.
if [ "$(cat "$HERE/stage")" = without ]; then
  unset pk sk
  export ORIGIN_SECRET="$(grep '^ORIGIN_SECRET=' .env | cut -d= -f2-)"
  status=0
  # The storefront's own specs against this Magento, first, while nothing has been changed.
  (cd "$ROOT/storefront" && timeout 2400 pnpm test:e2e --trace off tests/e2e/magento/checkout.spec.ts tests/e2e/magento/placement.spec.ts tests/e2e/magento/guest-order.spec.ts tests/e2e/magento/cart.spec.ts --workers=1 2>&1 | tail -n 60) || status=1
  timeout 1500 node "$HERE/baseline.mjs" || status=1
  exit "$status"
fi
echo "::group::Inventory of the module (names only)"
python3 -I "$HERE/inventory.py" "$PAYMENTS" "$RUNNER_TEMP/provider-paths.json"
echo; echo "The tax module, which comes with it:"
python3 -I "$HERE/inventory.py" "$TAX" "$RUNNER_TEMP/tax-paths-unused.json"
cli/docker/magento list --raw | grep -i '^stripe' || echo "no stripe commands"
echo "::endgroup::"

echo "::group::Before the module is configured"
cli/docker/magento stripe:cron:cancel-abandoned-payments --help | grep -vE "^ *(-h|-q|-V|-n|-v|--ansi|--silent)" || true
db() { cli/docker/db -N -e "$1"; }
db "select path from core_config_data where path like '%stripe%'" | sed 's/^/config row: /'
db "select job_code, status, count(*) from cron_schedule where job_code like '%stripe%' group by 1,2" | sed 's/^/cron: /'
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

cd "$ROOT/storefront"
status=0
CHECK_SK="$sk" ORIGIN_SECRET="$(grep '^ORIGIN_SECRET=' ../magento/.env | cut -d= -f2-)" \
  timeout 2700 node "$HERE/check.mjs" || status=$?

cd "$ROOT/magento"
echo "::group::What the module and Magento logged (cut short)"
for f in var/log/*stripe* var/log/exception.log var/log/system.log; do
  [ -f "$f" ] || continue
  echo "$f: $(wc -l < "$f") lines"
  grep -iE 'stripe' "$f" | grep -vE '^#[0-9]+ ' | tail -n 12 | cut -c1-260 || true
done
echo "::endgroup::"
exit "$status"
