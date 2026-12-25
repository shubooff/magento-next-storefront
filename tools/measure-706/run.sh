#!/usr/bin/env bash
# THROWAWAY (#706): the first address lookup after Magento's cache has expired, without and with the warm-up. Never merged.
# Prints times and counts only.
set -uo pipefail
cd "$(dirname "$0")/../../magento"
val() { grep "^$1=" .env | cut -d= -f2-; }
secret="$(val ORIGIN_SECRET)"
[ -n "$secret" ] || { echo "no origin secret"; exit 1; }
printf '::add-mask::%s\n' "$secret"
api="http://$(val API_HOST):$(val API_PORT)/graphql"
dc() { cli/docker/compose "$@"; }
n=0
gql() { # a query Varnish has never seen, by a new alias
  n=$((n + 1))
  curl -s -m 20 -G -o "/tmp/a$BASHPID" -w '%{time_starttransfer} (%{http_code})' -H "X-Origin-Secret: $secret" -H 'Store: default' \
    --data-urlencode "query=${1//ALIAS/x$RANDOM$n:}" "$api"
}
one() { gql "{route(url:\"$1\"){__typename type ALIAS relative_url redirect_code ... on ProductInterface{uid sku url_key} ... on CategoryTree{uid url_key url_path} ... on CmsPage{identifier page_id}}}"; }
expire() { dc exec -T cache valkey-cli -n 0 flushdb >/dev/null; }
quiet="-d display_errors=0 -d log_errors=0 -d zend.exception_ignore_args=1"
warm() { dc exec -T php php $quiet docker/php/warm-up.php 2>/dev/null | own; }
# Only the warm-up's own line leaves; anything else is counted.
own() { awk '/^[0-9T:+-]+ warm-up: Magento does not answer GraphQL$/ {print "    " $0; next} {n++} END {if (n) print "    other lines: " n}'; }
up() { for _ in $(seq 20); do case "$(one new-in)" in *'(200)') return ;; esac; sleep 2; done; echo "NOT ANSWERING"; exit 1; }
php=$(dc ps -q php)

dc stop cron varnish web >/dev/null 2>&1
cli/docker/magento setup:di:compile --no-interaction >/dev/null 2>&1; echo "compile: $?"
cli/docker/magento deploy:mode:set production --skip-compilation >/dev/null 2>&1; echo "production mode: $?"
cli/docker/magento cache:flush >/dev/null
dc start web varnish >/dev/null 2>&1 # no cron: nothing but the probe asks Magento, as in a quiet minute
sleep 6; up

for cpus in 4 0.3; do
  docker update --cpus "$cpus" "$php" >/dev/null
  echo "== PHP with $cpus CPUs"
  up; one straight-leg-jeans >/dev/null
  echo "  warm: $(one new-in) $(one straight-leg-jeans)"
  for r in 1 2 3; do
    expire; sleep 8
    echo "  expired, no warm-up #$r: first $(one new-in), next $(one straight-leg-jeans)"
  done
  for r in 1 2 3; do
    expire; sleep 8
    s=$(date +%s.%N); warm; e=$(date +%s.%N)
    echo "  expired, warm-up #$r ($(echo "$e - $s" | bc) s): first $(one new-in), next $(one straight-leg-jeans)"
  done
  s=$(date +%s.%N); warm; e=$(date +%s.%N); echo "  the warm-up when all is warm: $(echo "$e - $s" | bc) s"
done
docker update --cpus 4 "$php" >/dev/null

echo "== what else a page asks, after an expiry and the warm-up: first, then again"
expire; sleep 8; warm
while IFS='|' read -r name query; do echo "  $name: $(gql "$query") then $(gql "$query")"; done <<'Q'
config|{storeConfig{ALIAS store_name locale base_currency_code}}
menu|{categories(filters:{}){items{ALIAS name children{name url_path}}}}
listing|{products(filter:{},pageSize:24,sort:{position:ASC}){total_count aggregations{attribute_code options{label value count}} items{ALIAS name sku price_range{minimum_price{final_price{value}}} small_image{url}}}}
search|{products(search:"jeans",pageSize:24){total_count items{ALIAS name}}}
home|{cmsPage(identifier:"home"){ALIAS title}}
Q

echo "== four visitors at once after an expiry, PHP with 0.3 CPUs, no warm-up"
docker update --cpus 0.3 "$php" >/dev/null; up; expire; sleep 8
for u in new-in straight-leg-jeans new-in straight-leg-jeans; do n=$((n + 10)); (echo "  $u $(one $u)") & done; wait

echo "== the servers' loop"
docker update --cpus 4 "$php" >/dev/null; up
dc exec -d php sh -c 'while true; do php '"$quiet"' docker/php/warm-up.php >> var/log/warm-up.log 2>&1; sleep 15; done'
sleep 3
for r in 1 2 3; do expire; sleep 20; echo "  20 s after an expiry #$r: $(one new-in)"; done
dc stop web >/dev/null 2>&1; sleep 34; dc start web >/dev/null 2>&1; sleep 25
echo "  its log:"; own < var/log/warm-up.log; echo "  lines in it: $(wc -l < var/log/warm-up.log)"
