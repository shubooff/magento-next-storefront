# Shared helpers for magento/cli/*. Source it; do not run it.
# shellcheck shell=bash

MAGENTO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="$MAGENTO_DIR/.env"

info() { printf '\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33mwarning:\033[0m %s\n' "$*" >&2; }
die() {
    printf '\033[31merror:\033[0m %s\n' "$*" >&2
    exit 1
}

# STACK in .env: "local" (the default), or a server: "staging" or "production", each of which adds its own
# compose.<stack>.yaml (the TLS front, restarts, sizes).
stack() {
    local value
    value="$(env_value STACK)"
    case "${value:-local}" in
        local | staging | production) printf '%s' "${value:-local}" ;;
        *) die "STACK in .env must be local, staging or production, not '$value'." ;;
    esac
}

compose() {
    local files=(-f "$MAGENTO_DIR/compose.yaml") current
    current="$(stack)" || exit 1
    if [ "$current" != local ]; then files+=(-f "$MAGENTO_DIR/compose.$current.yaml"); fi
    docker compose --project-directory "$MAGENTO_DIR" "${files[@]}" --env-file "$ENV_FILE" "$@"
}

# SHOP_CONTENT in .env: "demo" (the demo catalogue and content) or "none" (a real shop's own, empty shop).
# Unset, it is demo locally and on staging, and none in production.
shop_content() {
    local value current
    value="$(env_value SHOP_CONTENT)"
    current="$(stack)" || exit 1
    if [ -z "$value" ]; then
        if [ "$current" = production ]; then value=none; else value=demo; fi
    fi
    case "$value" in
        demo | none) printf '%s' "$value" ;;
        *) die "SHOP_CONTENT in .env must be demo or none, not '$value'." ;;
    esac
}

# The modules that not every shop has, and those of them this stack leaves disabled, one per line: a shop
# without demo content has none of the three; production never has the browser-test fixtures (#557).
OPTIONAL_MODULES=(Shubo_SampleCatalog Shubo_DemoContent Shubo_E2eFixtures)
disabled_modules() {
    local content current
    content="$(shop_content)" || exit 1
    current="$(stack)" || exit 1
    if [ "$content" = none ]; then
        printf '%s\n' "${OPTIONAL_MODULES[@]}"
    elif [ "$current" = production ]; then
        printf '%s\n' Shubo_E2eFixtures
    fi
}

# -T when not attached to a terminal, so wrappers work in scripts and pipes. Decided here, once:
# inside $(...) stdout is the substitution's pipe, so a test there never sees the terminal.
if [ -t 0 ] && [ -t 1 ]; then TTY_FLAG=(); else TTY_FLAG=(-T); fi

php_exec() {
    compose exec ${TTY_FLAG[@]+"${TTY_FLAG[@]}"} php "$@"
}

# Restarts Varnish when it runs another VCL than docker/varnish/default.vcl. It compiles the file at start, and
# after a git update its single-file bind mount still shows the old one; `compose up` sees no change and leaves
# it running (#175). A restart mounts the new file, and empties the cache.
reload_varnish_vcl() {
    local running
    running="$(compose exec -T varnish varnishadm vcl.show boot 2>/dev/null)" || true
    [ "$running" = "$(cat "$MAGENTO_DIR/docker/varnish/default.vcl")" ] && return 0
    info "Restarting Varnish with the changed docker/varnish/default.vcl"
    compose restart varnish >/dev/null
}

# Recreates web and edge when the config they run differs from the file on disk. Both configs are
# single-file bind mounts (compose.yaml). For web we compare the rendered /etc/nginx/conf.d/default.conf
# (envsubst leaves our template's nginx variables untouched, so it equals the template when in sync),
# so an in-place edit is noticed as well as a git update. A running container keeps the inode such a
# mount was bound to at start, so a file replaced under the same name (as `git` does on a deploy) is
# not seen until the container starts afresh: `compose up -d` with no change does not restart it, and
# `nginx -s reload` only rereads the same file, so we --force-recreate (which, like a restart,
# re-binds the path). When the running file cannot be read, recreate rather than skip. Addresses are
# fixed (compose.yaml), so a recreated container keeps its address and its neighbours reconnect.
renew_nginx_config() {
    local svc path file running changed=()
    for pair in \
        "web:/etc/nginx/conf.d/default.conf:docker/web/default.conf.template" \
        "edge:/etc/nginx/conf.d/default.conf:docker/edge/default.conf"; do
        IFS=: read -r svc path file <<<"$pair"
        [ -f "$MAGENTO_DIR/$file" ] || continue
        if running="$(compose exec -T "$svc" cat "$path" 2>/dev/null)" &&
            [ "$running" = "$(cat "$MAGENTO_DIR/$file")" ]; then
            continue
        fi
        changed+=("$svc")
    done
    [ "${#changed[@]}" -eq 0 ] && return 0
    info "Renewing the web server's rules"
    compose up -d --wait --force-recreate "${changed[@]}" >/dev/null
}

# Reads a value from .env without sourcing it.
env_value() {
    local line
    line="$(grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1)" || true
    printf '%s' "${line#*=}"
}

# Exports COMPOSER_AUTH for the container from the host's COMPOSER_AUTH or ~/.composer/auth.json.
# It must hold the repo.magento.com keys and a GitHub token that can read the private demo-catalogue package
# (shubooff/magento2-sample-catalog, D-047). They are never printed, written to disk or passed on a command line.
load_composer_auth() {
    if [ -z "${COMPOSER_AUTH:-}" ]; then
        local file="${COMPOSER_HOME:-$HOME/.composer}/auth.json"
        [ -r "$file" ] || die "No repo.magento.com keys: set COMPOSER_AUTH or create $file (see magento/README.md)."
        COMPOSER_AUTH="$(cat "$file")"
    fi
    case "$COMPOSER_AUTH" in
        *'"repo.magento.com"'*) ;;
        *) die "The Composer credentials have no repo.magento.com entry (see magento/README.md)." ;;
    esac
    case "$COMPOSER_AUTH" in
        *'"github-oauth"'*'"github.com"'*) ;;
        *) die "The Composer credentials have no GitHub token for the private package shubo/module-sample-catalog.
Run once, from magento/:  gh auth token | cli/github-token
(or paste a fine-grained token with read-only Contents on shubooff/magento2-sample-catalog; see magento/README.md)." ;;
    esac
    export COMPOSER_AUTH
}

composer_exec() {
    load_composer_auth
    compose exec ${TTY_FLAG[@]+"${TTY_FLAG[@]}"} -e COMPOSER_AUTH php composer "$@"
}
