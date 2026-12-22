# Stripe's keys and webhook (#64, D-222; spec 06 sections 5.4 and 6). Source it after common.sh; do not run it.
# shellcheck shell=bash

# The module's own webhook set-up: only on for the moment it registers an endpoint.
STRIPE_AUTOMATIC=payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration

# Dies unless the two values are a pair of keys this stack may hold, without printing either: test keys
# only, everywhere but in production, where a shop's live keys are allowed (both live or both test).
check_stripe_keys() {
    local publishable="$1" secret="$2" mode=test
    if [ "$(stack)" = production ] && [[ "$publishable" == pk_live_* ]]; then mode=live; fi
    [[ "$publishable" =~ ^pk_${mode}_[A-Za-z0-9]+$ ]] ||
        die "STRIPE_PUBLISHABLE_KEY is not a pk_test_ key$([ "$(stack)" != production ] || echo " or a pk_live_ one")."
    [[ "$secret" =~ ^sk_${mode}_[A-Za-z0-9]+$ ]] ||
        die "STRIPE_SECRET_KEY is not an sk_${mode}_ key, as its publishable key asks for."
}

# Called at the start of cli/setup, before maintenance: a wrong pair of keys in .env stops it with nothing changed.
check_stripe_env() {
    local publishable secret
    publishable="$(env_value STRIPE_PUBLISHABLE_KEY)"
    secret="$(env_value STRIPE_SECRET_KEY)"
    [ -z "$publishable$secret" ] || check_stripe_keys "$publishable" "$secret"
}

# One configuration value, as `bin/magento config:set` saves it. It reaches the command through the
# environment (cli/lib/config-set.php): every user of the host can read a process's command line.
stripe_config() {
    local out
    if ! out="$(VALUE="$2" compose exec -T -e VALUE php \
        php -d memory_limit=-1 cli/lib/config-set.php "$1" 2>&1 >/dev/null)"; then
        # The module's own errors can name the Stripe account; the staging deploy's log is public.
        warn "could not save $1 ($(printf '%s\n' "$out" | wc -l | tr -d ' ') lines of error, not shown: run it by hand)."
        return 1
    fi
}

# The endpoint this Magento registered at Stripe, brought to the storefront's address. Status 3: none yet.
stripe_webhook() {
    php_exec php -d memory_limit=-1 cli/lib/stripe-webhook.php "$1" "$2"
}

# Saves the keys of .env and registers the webhook. Without keys it does nothing, and Stripe's module
# offers no payment method. $1: the storefront's URL, $2: the API's, both with their trailing slash.
# Stripe being down must not leave a shop in maintenance or without cron, so this never stops cli/setup: it
# tries three times, then returns 1, and cli/setup finishes everything else and ends with an error.
stripe_setup() {
    local try
    if [ -z "$(env_value STRIPE_PUBLISHABLE_KEY)$(env_value STRIPE_SECRET_KEY)" ]; then
        info "Card payments (Stripe): no keys in .env, so none are offered"
        return 0
    fi
    info "Card payments (Stripe): keys and webhook"
    for try in 1 2 3; do
        [ "$try" = 1 ] || sleep "${STRIPE_RETRY_SECONDS:-20}"
        if stripe_apply "$1" "$2"; then return 0; fi
        warn "Stripe's set-up did not succeed (try $try of 3)."
    done
    # A try can end while the module's own set-up is on. Left on, its hourly job would move the endpoint to
    # the API's address, and cron starts next.
    if ! { stripe_config "$STRIPE_AUTOMATIC" 0 && magento cache:flush >/dev/null; }; then
        warn "Stripe's automatic webhook set-up may still be on: $STRIPE_AUTOMATIC must be 0."
    fi
    return 1
}

# Every step says `|| return 1`: called from an `if`, bash's `set -e` does not stop it.
stripe_apply() {
    local publishable secret mode=test status=0
    publishable="$(env_value STRIPE_PUBLISHABLE_KEY)"
    secret="$(env_value STRIPE_SECRET_KEY)"
    if [[ "$secret" == sk_live_* ]]; then mode=live; fi
    # Off first: left on, the module registers its endpoint at the API's address by itself, where edge
    # refuses Stripe, and could move ours back.
    stripe_config "$STRIPE_AUTOMATIC" 0 || return 1
    stripe_config payment/stripe_payments_basic/stripe_mode "$mode" || return 1
    stripe_config "payment/stripe_payments_basic/stripe_${mode}_pk" "$publishable" || return 1
    stripe_config "payment/stripe_payments_basic/stripe_${mode}_sk" "$secret" || return 1
    magento cache:flush >/dev/null || return 1
    stripe_webhook "$1" "$2" || status=$?
    if [ "$status" = 3 ]; then
        # Only the module can register one: it keeps the signing secret, which Stripe shows once.
        stripe_config "$STRIPE_AUTOMATIC" 1 || return 1
        magento cache:flush >/dev/null || return 1
        magento stripe:webhooks:configure >/dev/null 2>&1 || true # its text names the account; checked below
        stripe_config "$STRIPE_AUTOMATIC" 0 || return 1
        magento cache:flush >/dev/null || return 1
        status=0
        stripe_webhook "$1" "$2" || status=$?
    fi
    [ "$status" = 0 ]
}
