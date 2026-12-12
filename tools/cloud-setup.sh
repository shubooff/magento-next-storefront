#!/usr/bin/env bash
# Makes a fresh cloud session (claude.ai/code) able to run the per-commit check (#471):
#
#   tools/cloud-setup.sh && cd storefront && corepack pnpm check:local --commit
#
# A cloud container starts with Node 22, one commit of history and no .env.local. This script
# 1. installs the Node line storefront/package.json asks for, from nodejs.org, under ~/.local, and
#    links node, npm, npx and corepack into ~/.local/bin, which is on PATH before the image's Node;
# 2. fetches the history (check:secrets refuses a shallow clone) and origin/main (check:local
#    compares the branch with it);
# 3. starts the key-value store the unit tests use, on port 6380 (redis-server is in the image);
# 4. writes storefront/.env.local with CI's variables (ci.yml) when there is none, so `typecheck`
#    has its build-time variables. No Magento is behind them: they name the fixture origin;
# 5. installs the storefront's dependencies.
#
# Safe to run again: a step that is already done is skipped. A step that cannot run says so and
# the others still run; the exit status is 1 when one failed.
#
# Only for a cloud session (CLAUDE_CODE_REMOTE=true); elsewhere it refuses. On the Mac, Node comes
# from nvm, the kv from the Docker stack and .env.local from local Magento (CLAUDE.md,
# "Environment notes"). Not set up here, because a cloud session's network does not serve them:
# Playwright's browsers and the Docker images. The browser and design tests stay CI's.
set -uo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != true ]; then
  echo "cloud-setup: this is not a cloud session (CLAUDE_CODE_REMOTE is not true); nothing done." >&2
  exit 2
fi

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
APP="$ROOT/storefront"
BIN="$HOME/.local/bin"
failed=0

step() { echo "cloud-setup: $*"; }
problem() {
  echo "cloud-setup: FAILED: $*" >&2
  failed=1
}

# 1. Node, the line `engines.node` names ("24.x" is 24).
node_line() {
  sed -n 's/^ *"node": *"\([0-9][0-9]*\)\..*/\1/p' "$APP/package.json" | head -n 1
}
install_node() {
  local major index version arch name dir
  major=$(node_line)
  [ -n "$major" ] || { problem "no engines.node in storefront/package.json"; return; }
  if [ "$(node -v 2> /dev/null | sed 's/^v\([0-9]*\)\..*/\1/')" = "$major" ]; then
    step "Node $(node -v) is already first on PATH"
    return
  fi
  case "$(uname -m)" in
    x86_64) arch=x64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) problem "no Node build for $(uname -m)"; return ;;
  esac
  # The newest release of the line: the first "version" of that major in the index. The index is
  # read whole first: a reader that stopped at the first match would leave curl writing to a closed
  # pipe, and its error would read like a failed download.
  index=$(curl -fsSL https://nodejs.org/dist/index.json) ||
    { problem "nodejs.org's index of releases did not download"; return; }
  version=$(grep -o "\"version\":\"v$major\.[0-9.]*\"" <<< "$index" | sed -n 1p | cut -d'"' -f4)
  [ -n "$version" ] || { problem "nodejs.org lists no Node $major"; return; }
  name="node-$version-linux-$arch"
  dir="$HOME/.local/share/$name"
  if [ ! -x "$dir/bin/node" ]; then
    step "installing Node $version"
    local temp
    temp=$(mktemp -d)
    if ! (cd "$temp" &&
      curl -fsSLO "https://nodejs.org/dist/$version/$name.tar.xz" &&
      curl -fsSL "https://nodejs.org/dist/$version/SHASUMS256.txt" | grep " $name.tar.xz\$" | sha256sum -c --quiet -); then
      rm -rf "$temp"
      problem "Node $version did not download, or its checksum is wrong"
      return
    fi
    # Its own message: this fails for other reasons than the download (no xz for tar, a full disk).
    # What a failed unpack left behind goes, so the next run does not take it for an installed Node.
    if ! { mkdir -p "$HOME/.local/share" && tar -xJf "$temp/$name.tar.xz" -C "$HOME/.local/share"; }; then
      rm -rf "$temp" "$dir"
      problem "Node $version did not unpack into $HOME/.local/share (tar needs xz, and room on the disk)"
      return
    fi
    rm -rf "$temp"
  fi
  mkdir -p "$BIN"
  local tool
  for tool in node npm npx corepack; do ln -sf "$dir/bin/$tool" "$BIN/$tool"; done
  hash -r
  if [ "$(node -v 2> /dev/null)" = "$version" ]; then
    step "Node $version is first on PATH (through $BIN)"
  else
    problem "Node $version is in $dir, but PATH finds $(command -v node || echo no node) first; put $BIN first on PATH"
  fi
}

# 2. The whole history, and origin/main: check:local compares the branch with it, and a clone of
#    one other branch does not have it.
fetch_history() {
  if [ "$(git -C "$ROOT" rev-parse --is-shallow-repository)" = true ]; then
    step "fetching the history"
    git -C "$ROOT" fetch --quiet --unshallow origin || { problem "git fetch --unshallow origin"; return; }
  fi
  if ! git -C "$ROOT" rev-parse --verify --quiet origin/main > /dev/null; then
    git -C "$ROOT" fetch --quiet origin "+refs/heads/main:refs/remotes/origin/main" ||
      { problem "git fetch origin main"; return; }
  fi
  step "the clone holds its history ($(git -C "$ROOT" rev-list --count HEAD) commits) and origin/main"
}

# Whether something answers PING on port 6380. Bash's own socket, because an image can hold
# redis-server without redis-cli.
kv_answers() {
  local reply
  (
    exec 3<> /dev/tcp/127.0.0.1/6380 && printf 'PING\r\n' >&3 &&
      IFS= read -r -t 2 reply <&3 && [[ $reply == +PONG* ]]
  ) 2> /dev/null
}

# 3. The kv, where the unit tests look for it (REDIS_URL's default, redis://127.0.0.1:6380).
start_kv() {
  if kv_answers; then
    step "the kv answers on port 6380"
    return
  fi
  if ! command -v redis-server > /dev/null; then
    problem "no redis-server in this image, so tests/integration/redis.test.ts cannot run"
    return
  fi
  # Nothing is saved: the tests clean up after themselves, and the container is thrown away.
  if redis-server --port 6380 --save '' --appendonly no --daemonize yes > /dev/null &&
    sleep 1 && kv_answers; then
    step "started the kv on port 6380"
  else
    problem "redis-server did not start on port 6380"
  fi
}

# 4. CI's variables, as ci.yml sets them, and CI=true: lib/config/env.ts then takes this for a "ci"
#    deployment, which needs no MAGENTO_ORIGIN and no ORIGIN_SECRET. An existing file is kept.
write_env() {
  local file="$APP/.env.local" lines
  if [ -e "$file" ]; then
    step "storefront/.env.local exists and is kept"
    return
  fi
  lines=$(sed -n 's/^  \(MAGENTO_GRAPHQL_URL\|MAGENTO_MEDIA_ORIGIN\|STORE_CURRENCY\|STOREFRONT_ORIGIN\): *\(.*\)$/\1=\2/p' \
    "$ROOT/.github/workflows/ci.yml")
  if [ "$(printf '%s\n' "$lines" | grep -c .)" != 4 ]; then
    problem "ci.yml no longer sets the four build-time variables this script copies"
    return
  fi
  {
    echo "# Written by tools/cloud-setup.sh for a cloud session: CI's variables (.github/workflows/ci.yml),"
    echo "# so that typecheck has its build-time variables. No Magento is behind them."
    echo "CI=true"
    printf '%s\n' "$lines"
  } > "$file"
  step "wrote storefront/.env.local with CI's variables"
}

# 5. The dependencies, with the pnpm that package.json pins.
install_dependencies() {
  step "installing the storefront's dependencies"
  if (cd "$APP" && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 corepack pnpm install --frozen-lockfile > /dev/null); then
    step "dependencies installed"
  else
    problem "corepack pnpm install --frozen-lockfile (run it in storefront/ to see why)"
  fi
}

install_node
fetch_history
start_kv
write_env
install_dependencies

if [ "$failed" = 0 ]; then
  step "ready. In storefront/: corepack pnpm check:local --commit"
fi
exit "$failed"
