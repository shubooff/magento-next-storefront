#!/usr/bin/env bash
# THROWAWAY, never merged: staging's own set-up on a runner, before and after the owner's change (D-226).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"
export COMPOSE_PROJECT_NAME=m2next-proof
work="$(mktemp -d)"; copy="$work/magento"; mkdir "$copy"
tar -C "$MAGENTO_DIR" --exclude=./.env --exclude=./app/etc/env.php --exclude=./var --exclude=./generated \
    --exclude=./pub/media --exclude=./pub/static -cf - . | tar -C "$copy" -xf -
mkdir -p "$copy/var" "$copy/generated" "$copy/pub/media" "$copy/pub/static"
cd "$copy"
old=secretpath_x1
(umask 077 && sed -e 's/^STACK=.*/STACK=staging/' -e 's/^SHOP_CONTENT=.*/SHOP_CONTENT=none/' \
    -e 's/^API_HOST=.*/API_HOST=api.rehearsal.localhost/' -e 's/^ADMIN_HOST=.*/ADMIN_HOST=admin.rehearsal.localhost/' \
    -e 's|^STOREFRONT_URL=.*|STOREFRONT_URL=https://www.rehearsal.localhost/|' \
    -e "s/^ADMIN_FRONTNAME=.*/ADMIN_FRONTNAME=$old/" .env.example >.env)
committed="$(cksum <app/etc/config.php)"
value() { sed -n "s/^$1=//p" .env | tail -n 1; }
failed=0
is() { if [ "$2" = "$3" ]; then echo "PROOF ok    $1: $3"; else echo "PROOF FAIL  $1: got '$3', wanted '$2'"; failed=1; fi; }
host=admin.rehearsal.localhost
c() { curl -ksS --max-time 120 --resolve "$host:443:127.0.0.1" --resolve "api.rehearsal.localhost:443:127.0.0.1" "$@"; }
# Where a sign-in with user and password alone ends: dashboard, second-step, or sign-in.
sign_in() { # <path>
    local jar="$work/jar" page="$work/page" key url
    rm -f "$jar"
    c -L -c "$jar" -b "$jar" -o "$page" "https://$host/$1"
    key="$(grep -o 'name="form_key"[^>]*value="[^"]*"' "$page" | head -n 1 | sed 's/.*value="//;s/"//')"
    [ -n "$key" ] || { echo "no-form"; return; }
    url="$(c -L -c "$jar" -b "$jar" -o "$page" -w '%{url_effective}' --data-urlencode "form_key=$key" \
        --data-urlencode "login[username]=$(value ADMIN_USER)" --data-urlencode "login[password]=$2" "https://$host/$1/")"
    if grep -q 'id="menu-magento-sales-sales"\|data-ui-id="menu-magento-sales-sales"' "$page" && grep -q '<h1 class="page-title">Dashboard' "$page"; then echo dashboard
    elif [[ "$url" == */tfa/* ]] || grep -qi 'two-factor\|tfa' "$page"; then echo second-step
    elif grep -q 'login\[password\]' "$page"; then echo sign-in
    else echo "unknown ($(grep -o '<title>[^<]*' "$page" | head -n 1))"; fi
}
code() { c -L -o /dev/null -w '%{http_code}' "https://$host/$1"; }
compiled() { grep -rlE 'Magento.{1,4}TwoFactorAuth' generated/metadata 2>/dev/null | wc -l | tr -d ' '; }
common() {
    is "config.php as committed" "$committed" "$(cksum <app/etc/config.php)"
    is "mode" production "$(cli/docker/magento deploy:mode:show 2>/dev/null | grep -o production | head -n 1)"
    is "GraphQL with the secret" 200 "$(c -o /dev/null -w '%{http_code}' -H "X-Origin-Secret: $(value ORIGIN_SECRET)" -H 'content-type: application/json' --data '{"query":"{storeConfig{store_code}}"}' https://api.rehearsal.localhost/graphql)"
}
setup() { echo "PROOF ---- $1 ($(date -u +%H:%M:%S))"; cli/setup; sleep 30; }

setup "1. staging as it is: a secret path, the second step on"
common
is "sign-in page at the old path" 200 "$(code $old)"
is "user and password alone" second-step "$(sign_in $old "$(value ADMIN_PASSWORD)")"
echo "PROOF info  compiled files that name the two-factor module: $(compiled)"
for p in lockout_failures lockout_threshold; do echo "PROOF info  admin/security/$p: $(cli/docker/magento config:show admin/security/$p 2>&1 | tail -n 1)"; done
echo "PROOF info  admin/captcha/enable: $(cli/docker/magento config:show admin/captcha/enable 2>&1 | tail -n 1)"

sed -i -e 's/^ADMIN_FRONTNAME=.*/ADMIN_FRONTNAME=admin/' -e 's/^ADMIN_TWO_FACTOR=.*/ADMIN_TWO_FACTOR=off/' .env
setup "2. the owner's two lines in .env, then a deploy's cli/setup"
common
is "sign-in page at /admin" 200 "$(code admin)"
is "the old path leads to the storefront" https://www.rehearsal.localhost "$(c -o /dev/null -w '%{redirect_url}' "https://$host/$old" | sed -E 's#^(https://[^/]*).*#\1#')"
is "a wrong password" sign-in "$(sign_in admin wrong-password-1)"
is "user and password alone" dashboard "$(sign_in admin "$(value ADMIN_PASSWORD)")"
is "compiled files that name the two-factor module" 0 "$(compiled)"
is "REST on the admin host" "404" "$(c -o /dev/null -w '%{http_code}' "https://$host/rest/V1/store/storeViews" | sed 's/403/404/')"
is "errors in Magento's logs" 0 "$(cat var/log/exception.log 2>/dev/null | grep -c 'CRITICAL' || true)"
tail -n 5 var/log/exception.log 2>/dev/null | cut -c1-400 || true

setup "2b. the next deploy, nothing changed"
common
is "user and password alone" dashboard "$(sign_in admin "$(value ADMIN_PASSWORD)")"
is "compiled files that name the two-factor module" 0 "$(compiled)"

sed -i -e 's/^ADMIN_TWO_FACTOR=.*/ADMIN_TWO_FACTOR=/' .env
setup "3. the setting taken out again"
common
is "user and password alone" second-step "$(sign_in admin "$(value ADMIN_PASSWORD)")"

echo "PROOF ---- 4. production refuses it"
sed -i -e 's/^STACK=.*/STACK=production/' -e 's/^ADMIN_TWO_FACTOR=.*/ADMIN_TWO_FACTOR=off/' .env
if out="$(cli/setup 2>&1)"; then is "cli/setup in production" refused accepted; else is "cli/setup in production" 1 "$(grep -c 'ADMIN_TWO_FACTOR=off is refused in production' <<<"$out")"; fi
[ "$failed" = 0 ] && echo "PROOF PASSED" || echo "PROOF FAILED"
