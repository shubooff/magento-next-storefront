#!/bin/sh
# Writes the origin-secret map from ORIGIN_SECRET (and ORIGIN_SECRET_PREVIOUS during a rotation).
# Refuses to start without a strong current secret: an empty entry would match requests that send no header.
set -eu

valid() {
    printf '%s' "$1" | grep -Eq '^[0-9a-f]{64,128}$'
}

if ! valid "${ORIGIN_SECRET:-}"; then
    echo "edge: ORIGIN_SECRET must be 64 to 128 lowercase hex characters" >&2
    exit 1
fi

map=/etc/nginx/origin-secret.map
umask 077
{
    echo 'map "$origin_public:$http_x_origin_secret" $origin_denied {'
    echo '    default 1;'
    echo '    "~^1:" 0;'
    echo "    \"0:${ORIGIN_SECRET}\" 0;"
    if [ -n "${ORIGIN_SECRET_PREVIOUS:-}" ]; then
        if ! valid "${ORIGIN_SECRET_PREVIOUS}"; then
            echo "edge: ORIGIN_SECRET_PREVIOUS must be empty or 64 to 128 lowercase hex characters" >&2
            exit 1
        fi
        echo "    \"0:${ORIGIN_SECRET_PREVIOUS}\" 0;"
    fi
    echo '}'
} > "$map"
chmod 644 "$map"
