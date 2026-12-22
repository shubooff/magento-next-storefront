#!/usr/bin/env bash
# THROWAWAY (#64), never merged. Run by magento-provider-check.yml; its log is public.
# 1. The lock file's and config.php's difference, which only a run with the Composer keys can make.
# 2. cli/stripe-keys and cli/setup with the test keys, twice: one endpoint, at the storefront's address.
set -euo pipefail
if [ -z "${CHECK_FILTERED:-}" ]; then
  CHECK_FILTERED=1 bash "${BASH_SOURCE[0]}" 2>&1 |
    sed -u -E 's/for account .*/for account [hidden]/; s/(acct|we|cus|evt|pm|pi|ch|py|req|seti)_[A-Za-z0-9]{8,}/\1_[hidden]/g'
  exit
fi
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
pk="$STRIPE_TEST_PUBLISHABLE_KEY"
sk="$STRIPE_TEST_SECRET_KEY"
unset STRIPE_TEST_PUBLISHABLE_KEY STRIPE_TEST_SECRET_KEY
[[ "$pk" =~ ^pk_test_[A-Za-z0-9]+$ && "$sk" =~ ^sk_test_[A-Za-z0-9]+$ ]] || { echo "not test keys: refused"; exit 1; }
cd "$ROOT/magento"

# After Magento's cron is stopped, whatever happens: the endpoints this run made at Stripe are deleted.
cleanup() {
  local status=$?
  trap - EXIT
  cd "$ROOT/magento"
  cli/docker/compose stop cron >/dev/null 2>&1 || true
  CHECK_SK="$sk" node "$HERE/endpoints.mjs" after "$RUNNER_TEMP/endpoints.json" || { echo "webhook endpoints NOT cleaned up"; status=1; }
  exit "$status"
}
CHECK_SK="$sk" node "$HERE/endpoints.mjs" before "$RUNNER_TEMP/endpoints.json"
trap cleanup EXIT

rows() { cli/docker/db -N -e "select count(*), sum(active) from stripe_webhooks"; }
automatic() { cli/docker/magento config:show payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration; }
printf '%s\n%s\n' "$pk" "$sk" | cli/stripe-keys
# cli/setup with its output kept out of the log until both keys were looked for in it.
setup() {
  SECONDS=0
  # The Composer packages are installed already; the keys for them are not in this step.
  local status=0
  COMPOSER_AUTH='{"http-basic":{"repo.magento.com":{"username":"x","password":"x"}},"github-oauth":{"github.com":"x"}}' \
    cli/setup > "$RUNNER_TEMP/setup.log" 2>&1 || status=$?
  if grep -qF -e "$sk" -e "$pk" "$RUNNER_TEMP/setup.log"; then echo "A KEY IS IN cli/setup's OUTPUT"; exit 1; fi
  echo "  cli/setup exits $status after ${SECONDS}s"
  grep -iE 'stripe|error' "$RUNNER_TEMP/setup.log" || true
  return "$status"
}
for n in 1 2; do
  echo "== cli/setup, run $n"
  setup || { tail -n 25 "$RUNNER_TEMP/setup.log"; exit 1; }
  echo "  automatic set-up: $(automatic); rows in stripe_webhooks (count, active): $(rows)"
  CHECK_SK="$sk" node "$HERE/endpoints.mjs" list
done

echo "== The path with and without its slash (a wrong signature: the module's own controller answers 400)"
secret="$(grep '^ORIGIN_SECRET=' .env | cut -d= -f2-)"
for p in stripe/webhooks stripe/webhooks/ stripe/no-such-thing/; do
  code="$(curl -s -o /dev/null -w '%{http_code} redirect:%{redirect_url}' --max-time 60 -X POST -H "X-Origin-Secret: $secret" \
    -H 'content-type: application/json' -H 'Stripe-Signature: t=1,v1=00' --data '{"id":"evt_x","type":"charge.succeeded"}' "http://api.shop.test:8180/$p")"
  echo "  /$p: $code"
done
echo "== The module's hourly jobs, then the endpoints again"
cli/docker/compose exec -T php php -r 'require "app/bootstrap.php"; $om = \Magento\Framework\App\Bootstrap::create(BP, $_SERVER)->getObjectManager(); $om->get(\Magento\Framework\App\State::class)->setAreaCode("crontab"); foreach ($om->get(\Magento\Cron\Model\ConfigInterface::class)->getJobs() as $jobs) foreach ($jobs as $n => $j) if (in_array($n, ["stripe_webhooks_configure", "stripe_webhooks_ping"])) { $om->create($j["instance"])->{$j["method"]}(); echo $n, " ran\n"; }' || echo "the jobs FAILED"
CHECK_SK="$sk" node "$HERE/endpoints.mjs" list
echo "== A key Stripe refuses: Magento must be up all the same, and cli/setup must fail"
sed -i -E 's/^STRIPE_SECRET_KEY=.*/STRIPE_SECRET_KEY=sk_test_0000000000000000/' .env
if STRIPE_RETRY_SECONDS=2 setup; then echo "  WRONG: cli/setup passed"; exit 1; fi
for i in $(seq 60); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -H "X-Origin-Secret: $secret" -H 'content-type: application/json' --data '{"query":"{ storeConfig { store_code } }"}' http://api.shop.test:8180/graphql || true)"
  [ "$code" = 200 ] && break; sleep 2
done
echo "  GraphQL answers $code; maintenance: $(cli/docker/magento maintenance:status | head -1); cron: $(cli/docker/compose ps --status running --services | grep -c '^cron$') running"
echo "== Without keys: nothing happens"
sed -i -E 's/^(STRIPE_[A-Z]+_KEY)=.*/\1=/' .env
( source cli/lib/common.sh; source cli/lib/stripe.sh; magento() { :; }; stripe_setup http://shop.test:3000/ http://api.shop.test:8180/ )
