# Stripe's keys and webhook (#64, D-222; spec 06 sections 5.4 and 6). Source it after common.sh; do not run it.
# shellcheck shell=bash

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

# One configuration value, given to the container through its environment: not on the host's command line.
stripe_config() {
    local out
    if ! out="$(VALUE="$2" compose exec -T -e VALUE php sh -c \
        'exec php -d memory_limit=-1 bin/magento config:set "$1" "$VALUE"' sh "$1" 2>&1 >/dev/null)"; then
        # The module's own errors can name the Stripe account; the staging deploy's log is public.
        die "could not save $1 ($(printf '%s' "$out" | wc -l) lines of error, not shown: run it by hand)."
    fi
}

# The endpoint this Magento registered at Stripe, brought to the storefront's address. Status 3: none yet.
stripe_webhook() {
    php_exec php -d memory_limit=-1 cli/lib/stripe-webhook.php "$1" "$2"
}

# Saves the keys of .env and registers the webhook. Without keys it does nothing, and Stripe's module
# offers no payment method. $1: the storefront's URL, $2: the API's, both with their trailing slash.
stripe_setup() {
    local publishable secret status=0
    publishable="$(env_value STRIPE_PUBLISHABLE_KEY)"
    secret="$(env_value STRIPE_SECRET_KEY)"
    if [ -z "$publishable$secret" ]; then
        info "Card payments (Stripe): no keys in .env, so none are offered"
        return 0
    fi
    info "Card payments (Stripe): keys and webhook"
    check_stripe_keys "$publishable" "$secret"
    # Off first: left on, the module registers its endpoint at the API's address by itself, where edge
    # refuses Stripe, and could move ours back.
    stripe_config payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration 0
    stripe_config payment/stripe_payments_basic/stripe_mode "$(printf '%s' "$secret" | cut -d_ -f2)"
    if [[ "$secret" == sk_live_* ]]; then
        stripe_config payment/stripe_payments_basic/stripe_live_pk "$publishable"
        stripe_config payment/stripe_payments_basic/stripe_live_sk "$secret"
    else
        stripe_config payment/stripe_payments_basic/stripe_test_pk "$publishable"
        stripe_config payment/stripe_payments_basic/stripe_test_sk "$secret"
    fi
    magento cache:flush >/dev/null
    stripe_webhook "$1" "$2" || status=$?
    if [ "$status" = 3 ]; then
        # Only the module can register one: it keeps the signing secret, which Stripe shows once.
        stripe_config payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration 1
        magento cache:flush >/dev/null
        magento stripe:webhooks:configure >/dev/null 2>&1 || true # its text names the account; checked below
        stripe_config payment/stripe_payments_advanced_configuration/automatic_webhooks_configuration 0
        magento cache:flush >/dev/null
        status=0
        stripe_webhook "$1" "$2" || status=$?
    fi
    [ "$status" = 0 ] || die "Stripe's webhook is not set up (status $status): card orders with 3-D Secure would stay unpaid."
}
