# Adobe's security patches for Magento Open Source (D-125). Source after common.sh; cli/setup and
# cli/patches use it.
#
# Adobe ships 2.4.9's security fixes as isolated patch files, not as Composer versions, so
# `composer install` never applies them. They are committed in magento/patches/ and applied here, in
# the order of patches/series, to the code Composer installed (paths are relative to the Magento root,
# as Adobe's `patch -p1` expects). Each patch is applied with `git apply` in the php container, which
# checks every hunk before it writes.
#
# What is applied is recorded in vendor/.shubo-security-patches:
#   lock <sha256 of composer.lock>
#   touches <package>          every package a patch changes, written before that patch is applied
#   applying <file> <sha256>   written before `git apply`, replaced by
#   patch <file> <sha256>      once it is applied
# A run whose lock and patch lines match the series does nothing; a series that grew applies only the
# new patches; an `applying` line left by an interrupted run is settled by checking that patch in both
# directions; anything else (composer.lock changed, a patch changed or was removed, the series
# emptied, an unknown state) reinstalls from Composer every package the series or the record touches,
# then applies the whole series. vendor/ belongs to Composer, so deleting it deletes the record too.
# shellcheck shell=bash

PATCH_DIR="$MAGENTO_DIR/patches"
PATCH_RECORD=vendor/.shubo-security-patches
PATCHES_CHANGED=0
EMPTY_SHA256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855

# compose exec without a TTY: its output is captured, or a patch is piped to it.
patch_exec() { compose exec -T php "$@"; }

patch_sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi | awk '{ print $1 }'
}

# Every function below runs commands in the php container; without it they would read empty output.
patch_require_php() {
    compose ps --status running --services 2>/dev/null | grep -qx php ||
        die "The php container is not running: start the stack with cli/setup (or docker compose up -d php)."
}

# The patch files of the series, in order.
patch_series() {
    [ -f "$PATCH_DIR/series" ] || return 0
    grep -vE '^[[:space:]]*(#|$)' "$PATCH_DIR/series" | awk '{ print $1 }'
}

# The Composer packages a patch file changes: vendor/<vendor>/<package>/… is that package; files
# outside vendor/ (nginx.conf.sample, pub/errors/, lib/web/) are deployed by magento/magento2-base;
# vendor/bin/patch-status is Adobe's status tool, which the patches create.
patch_packages() {
    local path rest owner
    grep -E '^diff --git a/' "$1" | awk '{ print substr($3, 3) }' | while read -r path; do
        case "$path" in
            vendor/bin/*) ;;
            vendor/*/*/*)
                rest="${path#vendor/}"
                owner="${rest%%/*}"
                rest="${rest#*/}"
                printf '%s/%s\n' "$owner" "${rest%%/*}"
                ;;
            *) printf 'magento/magento2-base\n' ;;
        esac
    done | sort -u
}

# The lock and patch lines a fully patched vendor/ has; nothing for an empty series.
patch_record_wanted() {
    local file lock
    [ -n "$(patch_series)" ] || return 0
    lock="$(patch_exec cat composer.lock | patch_sha256)"
    if [ -z "$lock" ] || [ "$lock" = "$EMPTY_SHA256" ]; then
        die "Could not read composer.lock in the php container."
    fi
    printf 'lock %s\n' "$lock"
    while read -r file; do
        [ -f "$PATCH_DIR/$file" ] || die "magento/patches/series names $file, which is not in magento/patches/."
        printf 'patch %s %s\n' "$file" "$(patch_sha256 <"$PATCH_DIR/$file")"
    done < <(patch_series)
}

patch_record_raw() {
    patch_exec sh -c "cat $PATCH_RECORD 2>/dev/null" || true
}

# The record's lock and patch lines, the part compared with the series.
patch_record_current() {
    patch_record_raw | grep -E '^(lock|patch) ' || true
}

patch_record_add() {
    printf '%s\n' "$1" | patch_exec sh -c "cat >> $PATCH_RECORD"
}

# True when vendor/ has every patch of the series and nothing else (and no interrupted patch).
security_patches_current() {
    patch_require_php
    ! patch_record_raw | grep -q '^applying ' &&
        [ "$(patch_record_current)" = "$(patch_record_wanted)" ]
}

# Puts back Composer's code in every package the series or the record touches, and drops the record.
patch_restore() {
    local packages=() package file log
    local record recorded=()
    record="$(patch_record_raw)"
    # A record from before the touches lines (#388's first head) names its patches only: their files
    # give the packages. A named file that is gone cannot, so stop rather than leave its hunks in place.
    if ! printf '%s\n' "$record" | grep -q '^touches '; then
        while read -r file; do
            [ -n "$file" ] || continue
            [ -f "$PATCH_DIR/$file" ] ||
                die "The patch record names $file, which is no longer in magento/patches/, and lists no packages. Start from Composer's code: rm -rf vendor && cli/setup."
            recorded+=("$file")
        done < <(printf '%s\n' "$record" | awk '$1 == "patch" || $1 == "applying" { print $2 }')
    fi
    while read -r package; do [ -n "$package" ] && packages+=("$package"); done < <(
        {
            while read -r file; do patch_packages "$PATCH_DIR/$file"; done < <(patch_series)
            for file in ${recorded[@]+"${recorded[@]}"}; do patch_packages "$PATCH_DIR/$file"; done
            printf '%s\n' "$record" | awk '$1 == "touches" { print $2 }'
        } | sort -u
    )
    patch_exec rm -f vendor/bin/patch-status
    if [ "${#packages[@]}" -gt 0 ]; then
        info "Reinstalling the ${#packages[@]} patched packages from Composer"
        log="$(mktemp)"
        if ! composer_exec reinstall --no-interaction --no-progress "${packages[@]}" >"$log" 2>&1; then
            tail -n 30 "$log" >&2
            rm -f "$log"
            die "composer reinstall failed (output above); the record is kept, so the next run tries again."
        fi
        rm -f "$log"
    fi
    patch_exec rm -f "$PATCH_RECORD"
    PATCHES_CHANGED=1
}

# Removes every patch (cli/patches remove: the rollback in magento/README.md).
security_patches_remove() {
    patch_require_php
    if [ -z "$(patch_record_raw)" ]; then
        patch_exec rm -f vendor/bin/patch-status
        return 0
    fi
    patch_restore
}

# Settles an `applying` line an interrupted run left: the patch is fully in (recorded as applied),
# fully out (the line is dropped), or partly in or since changed (the caller restores). Returns 1 then.
patch_settle_interrupted() {
    local name sha
    read -r name sha < <(patch_record_raw | awk '$1 == "applying" { print $2, $3 }' | tail -n 1) || return 1
    [ -n "$name" ] && [ -f "$PATCH_DIR/$name" ] || return 1
    # Settle only against the file that was being applied: a file replaced under the same name since
    # could check cleanly over a half-applied old one.
    if [ "$(patch_sha256 <"$PATCH_DIR/$name")" != "$sha" ]; then
        warn "An earlier run was interrupted while applying $name, which has changed since."
        return 1
    fi
    if patch_exec git apply --reverse --check - <"$PATCH_DIR/$name" >/dev/null 2>&1; then
        warn "An earlier run was interrupted after applying $name; recording it."
        patch_exec sed -i "s/^applying \\($name .*\\)/patch \\1/" "$PATCH_RECORD"
    elif patch_exec git apply --check - <"$PATCH_DIR/$name" >/dev/null 2>&1; then
        warn "An earlier run was interrupted before applying $name; applying it again."
        patch_exec sed -i "/^applying $name /d" "$PATCH_RECORD"
    else
        warn "An earlier run was interrupted while applying $name."
        return 1
    fi
}

# Applies what the series lacks. Sets PATCHES_CHANGED=1 when it changed any code.
security_patches_apply() {
    local wanted current series=() file start=0 have i err line package
    patch_require_php
    while read -r file; do series+=("$file"); done < <(patch_series)
    if patch_record_raw | grep -q '^applying '; then
        patch_settle_interrupted || patch_restore
    fi
    wanted="$(patch_record_wanted)"
    current="$(patch_record_current)"
    [ "$current" != "$wanted" ] || return 0

    if [ "${#series[@]}" -eq 0 ]; then
        info "magento/patches/series is empty: putting back Composer's code"
        patch_restore
        return 0
    fi

    if [ -z "$current" ]; then
        # No record: a vendor/ Composer has just made, or one from before D-125, so unpatched,
        # unless the first patch says otherwise.
        if ! patch_exec git apply --check - <"$PATCH_DIR/${series[0]}" >/dev/null 2>&1; then
            warn "vendor/ has no patch record and the first patch does not apply to it."
            patch_restore
        fi
    else
        have="$(printf '%s\n' "$current" | wc -l | tr -d ' ')"
        if [ "$current" = "$(printf '%s\n' "$wanted" | head -n "$have")" ]; then
            start=$((have - 1)) # the series grew: apply the new patches only
        else
            info "The patch record differs from magento/patches/series; applying the series from the start"
            patch_restore
        fi
    fi

    PATCHES_CHANGED=1
    [ "$start" -gt 0 ] || patch_exec sh -c "printf '%s\n' '$(printf '%s\n' "$wanted" | head -n 1)' > $PATCH_RECORD"
    for ((i = start; i < ${#series[@]}; i++)); do
        file="${series[$i]}"
        line="$(printf '%s\n' "$wanted" | sed -n "$((i + 2))p")" # "patch <file> <sha256>"
        if ! err="$(patch_exec git apply --check - <"$PATCH_DIR/$file" 2>&1)"; then
            printf '%s\n' "$err" | head -n 20 >&2
            die "$file does not apply (above). The patches before it are applied and recorded in $PATCH_RECORD."
        fi
        while read -r package; do patch_record_add "touches $package"; done < <(patch_packages "$PATCH_DIR/$file")
        patch_record_add "applying ${line#patch }"
        patch_exec git apply - <"$PATCH_DIR/$file"
        patch_exec sed -i "s/^applying \\($file .*\\)/patch \\1/" "$PATCH_RECORD"
        info "Applied magento/patches/$file"
    done
}

# One line: Adobe's patch level from its status tool (which the July 2026 patch adds; it reads Adobe's
# registry of patches and CVEs over the network, from a local cache when that fails), or what is recorded.
# A missing patch or a CVE neither protected nor not applicable is named in capitals.
security_patches_level() {
    local json level count
    count="$(patch_record_current | grep -c '^patch ' || true)"
    if json="$(patch_exec php vendor/bin/patch-status 2>/dev/null)" &&
        level="$(printf '%s' "$json" | patch_exec php -r '
            $d = json_decode(stream_get_contents(STDIN), true);
            if (!is_array($d)) exit(1);
            $count = []; $open = [];
            foreach ($d["vulnerability_status"] ?? [] as $cve => $v) {
                $status = strtolower($v["status"] ?? "unknown");
                $count[$status] = ($count[$status] ?? 0) + 1;
                if (!in_array($status, ["protected", "not_applicable"], true)) $open[] = $cve;
            }
            ksort($count);
            $cves = [];
            foreach ($count as $status => $n) $cves[] = "$n $status";
            $missing = $d["missing_patches"] ?? [];
            echo ($d["base_version"] ?? "?"), " with ", implode(", ", $d["applied_patches"] ?? []) ?: "no patches";
            echo "; ", $missing ? "MISSING: " . implode(", ", $missing) : "none missing";
            echo "; CVEs: ", implode(", ", $cves) ?: "none listed";
            if ($open) echo "; NOT PROTECTED: ", implode(", ", $open);
        ')"; then
        printf '%s (%s files from magento/patches)\n' "$level" "$count"
    else
        printf '%s files from magento/patches; vendor/bin/patch-status gave no answer\n' "$count"
    fi
}
