#!/usr/bin/env bash
# THROWAWAY (#706): where a first address lookup spends its time. Never merged.
set -uo pipefail
cd "$(dirname "$0")/../../magento"
val() { grep "^$1=" .env | cut -d= -f2-; }
secret="$(val ORIGIN_SECRET)"
api="http://$(val API_HOST):$(val API_PORT)/graphql"
dc() { cli/docker/compose "$@"; }
vk() { dc exec -T cache valkey-cli "$@"; }
n=0
# One lookup Varnish has never seen (a new alias each time); prints seconds and the status.
one() {
  n=$((n + 1))
  curl -s -m 60 -G -o /tmp/answer -w '%{time_starttransfer} (%{http_code})' -H "X-Origin-Secret: $secret" -H 'Store: default' \
    --data-urlencode "query=query Route(\$url:String!){route(url:\$url){__typename type a$n:relative_url redirect_code ... on ProductInterface{uid sku url_key} ... on CategoryTree{uid url_key url_path} ... on CmsPage{identifier page_id}}}" \
    --data-urlencode "variables={\"url\":\"$1\"}" "$api"
}
healthy() { for _ in $(seq 90); do case "$(one new-in)" in *'(200)') return;; esac; sleep 1; done; echo "NOT HEALTHY"; }
settle() { sleep "${1:-14}"; }   # the probe runs every 2 s and warms its own share, as on a quiet server
urls=(new-in straight-leg-jeans)
measure() { echo "  $1: new-in $(one new-in) | again $(one new-in) | product $(one straight-leg-jeans) | again $(one straight-leg-jeans)"; }
scenario() { # name, command…
  local name="$1"; shift
  for r in 1 2 3; do healthy; one new-in >/dev/null; one straight-leg-jeans >/dev/null; "$@" >/dev/null 2>&1; settle; measure "$name #$r"; done
}
keys() { vk -n 0 eval 'local r={} for _,k in ipairs(redis.call("keys","*")) do local t=redis.call("ttl",k) local s=redis.call("memory","usage",k) r[#r+1]=t.." "..s.." "..redis.call("type",k).ok.." "..k end return r' 0; }

echo "== host"; nproc; free -m; swapon --show; docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'
echo "== vendor: default cache lifetimes"
grep -rnE "LIFETIME|lifetime" vendor/magento/framework/App/Cache/Frontend/Factory.php vendor/magento/framework/Cache/Core.php vendor/magento/framework/Cache/Frontend/Adapter/Symfony*.php 2>/dev/null | cut -c1-200 | head -60
ls vendor/magento/framework/Cache/Frontend/Adapter vendor/magento/framework/Cache/Backend | head -60
sed -n '1,200p' pub/health_check.php
echo "== env.php cache section (hosts only)"
python3 -c "
import re;t=open('app/etc/env.php').read();i=t.find(\"'cache' =>\");print(re.sub(r\"('(?:password|id_prefix)' => )'[^']*'\",r\"\1'…'\",t[i:i+1400]))"
echo "== production mode, as the servers"
dc stop cron varnish web >/dev/null 2>&1
cli/docker/magento setup:di:compile --no-interaction | tail -2
cli/docker/magento deploy:mode:set production --skip-compilation | tail -1
cli/docker/magento cache:flush >/dev/null
dc start web varnish cron >/dev/null 2>&1
healthy; for _ in 1 2 3; do measure warm; done
echo "== the cache's entries by time to live (rounded to 100 s): count, bytes"
keys | tee /tmp/keys0 | awk '{t=($1<0)?$1:int(($1+99)/100)*100; c[t]++; b[t]+=$2} END{for(t in c) print t, c[t], b[t]}' | sort -n
echo "== the largest"; sort -k2 -rn /tmp/keys0 | head -25
php=$(dc ps -q php); db=$(dc ps -q db); cache=$(dc ps -q cache)
reclaim() { for c in "$@"; do pid=$(docker inspect -f '{{.State.Pid}}' "$c"); cg=/sys/fs/cgroup$(sudo cut -d: -f3 "/proc/$pid/cgroup"); echo 4G | sudo tee "$cg/memory.reclaim"; done; }
expired() { vk -n 0 flushdb; }
expired_ttl() { vk -n 0 eval 'local c=0 for _,k in ipairs(redis.call("keys","*")) do if redis.call("ttl",k)>0 then redis.call("del",k) c=c+1 end end return c' 0; }
disk() { sync; echo 3 | sudo tee /proc/sys/vm/drop_caches; }
workers() { dc exec -T php sh -c 'pkill -f "php-fpm: pool"'; }
opcache() { dc restart php; }
dbcold() { dc restart db; }
swapped() { reclaim "$php" "$db" "$cache"; }
all() { dbcold; expired; opcache; disk; }
nothing() { :; }
run_all() {
  scenario "nothing" nothing
  scenario "Magento's cache expired (all of db 0)" expired
  scenario "Magento's cache expired (entries with a TTL)" expired_ttl
  scenario "new PHP workers, OPcache kept" workers
  scenario "OPcache empty" opcache
  scenario "file cache dropped" disk
  scenario "database restarted" dbcold
  scenario "php, db, cache memory reclaimed to swap" swapped
  scenario "all of them" all
}
echo "== first lookup after, unlimited CPUs"; run_all
echo "== what a quiet wait leaves: the probe's own share after an expiry"
expired >/dev/null; settle; keys > /tmp/k1; one new-in; echo; keys > /tmp/k2; wc -l /tmp/k1 /tmp/k2
echo "written by the lookup, largest:"; awk 'NR==FNR{a[$4]=1;next} !($4 in a)' /tmp/k1 /tmp/k2 | sort -k2 -rn | head -40
echo "== a page's requests at once after an expiry: 4 lookups together"
for r in 1 2 3; do healthy; expired >/dev/null; settle; for u in new-in straight-leg-jeans new-in straight-leg-jeans; do n=$((n+10)); (echo "  $u $(one $u)") & done; wait; done
echo "== with 1 CPU for php (a small server)"; docker update --cpus 1 "$php" >/dev/null; run_all
echo "== the time inside one lookup after an expiry (valkey commands)"
expired >/dev/null; settle; vk -n 0 config resetstat >/dev/null; one new-in; echo; vk info commandstats | head -20
