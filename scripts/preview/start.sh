#!/bin/bash
# shellcheck disable=SC2329 # step runs functions by name
# openFerment on a person's own machine, in one command: "Start openFerment.command" runs this.
#
# In order: the tools, the packages, the build, the database, both schemas' migrations, the service (which serves the
# app too), a real request for the projects, then the browser. Each step that has nothing to do is passed over, so a
# second start takes seconds. Any step that fails ends the start with what happened, one thing to do, and the log.
#
# What it keeps, and where:
#   $HOME_DIR/tools, python     Node, pnpm, uv and Python, where this machine has none that fit; asked for first
#   $HOME_DIR/settings          the port, and which Docker volume holds the projects
#   $HOME_DIR/cache, data, logs what was downloaded, what the service fetches, and the logs
#   the Docker volume           every project. Nothing here removes a volume.
#   .cache/preview in the folder   what the packages and the build were made from
#
# A database that core/.env or the environment names is used as it stands, and core/.env is only ever read. No model key
# is needed or asked for. Written for the bash 3.2 that macOS has.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)" || exit 1
CORE="$ROOT/core"
OS="$(uname -s)"
HOST=127.0.0.1
START="$ROOT/Start openFerment.command"

NODE_VERSION=22.24.0
UV_VERSION=0.11.32
ZIG_VERSION=0.17.1
PNPM_VERSION="$(sed -n 's/.*"packageManager": *"pnpm@\([0-9.]*\)".*/\1/p' "$ROOT/package.json")"
PYTHON_VERSION=3.12
IMAGE="$(sed -n 's/^ *image: *//p' "$ROOT/scripts/preview/compose.yaml")"
DOCKER_DOWNLOAD="https://desktop.docker.com/mac/main/arm64/Docker.dmg"
DOCKER_HELP="https://docs.docker.com/desktop/setup/install/mac-install/"
OWN_VOLUME=openferment-preview-db

# What each download must hash to (nodejs.org's SHASUMS256.txt, uv's release, npm's registry, PyPI).
sha_of() {
  case "$1" in
    node-darwin-arm64) echo 3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b ;;
    node-linux-arm64) echo c43161714546e5d65752727747aa2cec49248b03429bc26d406a8c1b097cee85 ;;
    node-linux-x64) echo 041b90ba23e6cdf953295aa9eb437e4eba1e161eb492d52b63c1860ae428a463 ;;
    uv-aarch64-apple-darwin) echo ed336d0ba49db8ef89b2b41fffa372ce63bd032f22a56f001c265891aec32829 ;;
    uv-aarch64-unknown-linux-gnu) echo 4d4fa08d95b06642e5800df6a22bd71455f23f988269e18da2847971d8c0bf31 ;;
    uv-x86_64-unknown-linux-gnu) echo aab924fd522efd06f1c5f3b93a243864fc453132c94b2dc49f1371b528a4b967 ;;
    zig-aarch64-apple-darwin) echo 09953b6af7f64168b915180a42774f520f92d86ef6331b28e33915c7e1f0bb23 ;;
    zig-aarch64-unknown-linux-gnu) echo b7c5f02fccd40f89b999ee16a1f5ddced56e6182370f8affe494bcf8a28cf07e ;;
    zig-x86_64-unknown-linux-gnu) echo ea6cc5d87b033cf0aedfbc8f9549a908cae6c50ac31f1698188fa48a74524b54 ;;
    pnpm-10.33.0) echo bfcc1bcbad279b13a516c446a75b3c58b6904b45d57a1951411015e50b751a80 ;;
  esac
}

if [ "$OS" = Darwin ]; then
  HOME_DIR="${OPENFERMENT_PREVIEW_HOME:-$HOME/Library/Application Support/openFerment Preview}"
else
  HOME_DIR="${OPENFERMENT_PREVIEW_HOME:-${XDG_DATA_HOME:-$HOME/.local/share}/openferment-preview}"
fi
LOGS="$HOME_DIR/logs"
SETTINGS="$HOME_DIR/settings"
LOCK="$HOME_DIR/lock"
RUNNING="$HOME_DIR/running"
MADE="$ROOT/.cache/preview"
LOG=/dev/null

# ── what a person reads ──────────────────────────────────────────────────

usage() {
  cat <<EOF
openFerment on this computer.

  bash "Start openFerment.command"      start it, or open it when it is running

  --stop              stop it; the projects stay
  --status            say whether it runs, and where the projects are kept
  --yes               agree beforehand to the downloads a first start needs
  --no-open           leave the browser alone
  --port N            answer on this port from now on
  --database VOLUME   keep the projects in this Docker volume from now on
  --new-database      begin with an empty one where other openFerment databases exist
  --shortcut          put "openFerment.command" on the Desktop, which starts this version
EOF
}
say() { printf '\n%s\n' "$*"; }
note() { printf '  %s\n' "$*"; }
# What went wrong, then the one thing to do about it.
fail() {
  printf '\n✗ %s\n' "$1" >&2
  [ -z "${2:-}" ] || printf '\n  What to do: %s\n' "$2" >&2
  if [ -s "$LOG" ]; then printf '\n  The log: %s\n' "$LOG" >&2; fi
  exit 1
}
again() { printf 'then start openFerment again:\n    bash "%s"' "$START"; }
# A question whose answer is yes or no. Without a person at the keyboard it is no.
agrees() {
  local answer=""
  [ -t 0 ] || return 1
  printf '\n%s [y/n] ' "$1"
  read -r answer || return 1
  case "$answer" in y | Y | yes | Yes | YES) return 0 ;; *) return 1 ;; esac
}

# step "what it does" command...: its output goes to the log, and a person sees the seconds pass.
step() {
  local what="$1" began=$SECONDS pid code shown=0
  shift
  printf '\n── %s\n' "$what" >> "$LOG"
  "$@" >> "$LOG" 2>&1 < /dev/null &
  pid=$!
  CHILD=$pid
  printf '  %s' "$what"
  while kill -0 "$pid" 2>/dev/null; do
    sleep 1
    if [ -t 1 ]; then
      printf '\r  %s  %ss' "$what" $((SECONDS - began))
    elif [ $((SECONDS - began)) -ge $((shown + 15)) ]; then
      shown=$((SECONDS - began))
      printf ' %ss' "$shown"
    fi
  done
  wait "$pid"
  code=$?
  CHILD=""
  if [ "$code" = 0 ]; then
    if [ -t 1 ]; then printf '\r'; else printf '\n'; fi
    printf '  ✓ %s  %ss\n' "$what" $((SECONDS - began))
  else
    printf '\n'
  fi
  return "$code"
}

# ── settings ─────────────────────────────────────────────────────────────

setting() { [ -f "$SETTINGS" ] && sed -n "s/^$1=//p" "$SETTINGS" | tail -1; }
keep() {
  local old=""
  [ ! -f "$SETTINGS" ] || old="$(grep -v "^$1=" "$SETTINGS")"
  { [ -z "$old" ] || printf '%s\n' "$old"; printf '%s=%s\n' "$1" "$2"; } > "$SETTINGS.new" && mv "$SETTINGS.new" "$SETTINGS"
}
# A setting as the service would read it: the environment, else core/.env. The value is never printed.
configured() {
  local value
  eval "value=\${$1:-}"
  if [ -z "$value" ] && [ -f "$CORE/.env" ]; then
    value="$(sed -n "s/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}$1[[:space:]]*=[[:space:]]*//p" "$CORE/.env" | tail -1 | tr -d '\r')"
    value="${value%"${value##*[![:space:]]}"}"
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
      \'*\') value="${value#\'}"; value="${value%\'}" ;;
    esac
  fi
  printf '%s' "$value"
}
noted() { [ -f "$RUNNING" ] && sed -n "s/^$1=//p" "$RUNNING" | tail -1; }

# Taken when something accepts a connection on it.
port_taken() { (exec 3<> "/dev/tcp/$HOST/$1") 2>/dev/null; }
free_port() {
  local p="$1"
  while port_taken "$p"; do p=$((p + 1)); done
  echo "$p"
}
who_has() {
  local pid=""
  command -v lsof > /dev/null && pid="$(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1)"
  if [ -n "$pid" ]; then printf '%s (process %s)' "$(basename "$(ps -o comm= -p "$pid")")" "$pid"; else printf 'another program'; fi
}
get() { curl -fsS --noproxy '*' -m "${2:-5}" "http://$HOST:$1" 2>/dev/null; }

# ── one at a time ────────────────────────────────────────────────────────

is_ours() {
  # $1 a process, $2 a word of its command line
  [ -n "$1" ] && kill -0 "$1" 2>/dev/null && ps -o command= -p "$1" 2>/dev/null | grep "$2" > /dev/null
}
holder() {
  local pid=""
  [ -f "$LOCK/pid" ] && pid="$(cat "$LOCK/pid" 2>/dev/null)"
  is_ours "$pid" "preview/start.sh" && echo "$pid"
}
stop_running() {
  local pid i
  pid="$(holder)"
  if [ -n "$pid" ]; then
    kill -TERM "$pid" 2>/dev/null
    for i in $(seq 1 60); do
      [ -n "$(holder)" ] || return 0
      sleep 0.5
    done
    return 1
  fi
  end_orphan
}
# A launcher that was killed outright leaves its service behind; this ends that one process.
end_orphan() {
  local pid i
  pid="$(noted SERVICE)"
  if is_ours "$pid" "openferment_core.api:app"; then
    kill -TERM "$pid" 2>/dev/null
    for i in $(seq 1 30); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
  fi
  rm -f "$RUNNING"
  return 0
}
open_browser() {
  [ "$OPEN" = yes ] || return 0
  if [ "$OS" = Darwin ]; then
    open "$1" 2>/dev/null
  elif command -v xdg-open > /dev/null; then
    xdg-open "$1" > /dev/null 2>&1 &
  fi
  return 0
}

take_turn() {
  local pid port root i
  for i in 1 2 3; do
    if mkdir "$LOCK" 2>/dev/null; then
      echo $$ > "$LOCK/pid"
      MINE=yes
      # A service whose launcher was killed outright still has the port.
      if [ -f "$RUNNING" ]; then end_orphan; fi
      return 0
    fi
    pid="$(holder)"
    if [ -z "$pid" ]; then
      sleep 1 # another start may be between making the folder and signing it
      [ -n "$(holder)" ] || rm -rf "$LOCK"
      continue
    fi
    port="$(noted PORT)" root="$(noted ROOT)"
    if [ -z "$port" ]; then
      fail "openFerment is already starting in another window." "wait for that window, or stop it: bash \"$START\" --stop"
    fi
    if [ "$root" = "$ROOT" ] && [ "$(noted SOURCES)" = "$(sources)" ]; then
      get "$port/api/projects" 10 > /dev/null || fail "openFerment is running on port $port and its projects do not answer." "stop it with: bash \"$START\" --stop
    $(again)"
      say "openFerment is running already: http://$HOST:$port/"
      open_browser "http://$HOST:$port/"
      exit 0
    fi
    if agrees "Another version of openFerment is running, from
  $root
Stop it and start this one? The projects are the same."; then
      stop_running || fail "The other version did not stop." "close its Terminal window, $(again)"
    else
      fail "Another version of openFerment is running, from $root." "stop it with: bash \"$START\" --stop
    $(again)"
    fi
  done
  fail "openFerment could not take its turn to start ($LOCK)." "wait a minute, $(again)"
}

# A step's command and everything it started: a background job is deaf to Ctrl-C.
end_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do end_tree "$child"; done
  kill -TERM "$1" 2>/dev/null
}

CHILD="" SERVICE="" DB_STARTED="" MINE="" STOPPING=""
# Ends what this start began: its service, and its database's container when it started it. The storage stays.
finish() {
  local code=$? i
  [ -z "$STOPPING" ] || return
  STOPPING=yes
  trap '' INT TERM HUP
  [ -z "$CHILD" ] || end_tree "$CHILD"
  if [ -n "$SERVICE" ]; then
    printf '\nStopping openFerment.\n' 2>/dev/null
    kill -TERM "$SERVICE" 2>/dev/null
    for i in $(seq 1 40); do
      kill -0 "$SERVICE" 2>/dev/null || break
      sleep 0.5
    done
    kill -KILL "$SERVICE" 2>/dev/null
  fi
  [ -z "$DB_STARTED" ] || docker stop "$DB_STARTED" >> "$LOG" 2>&1
  if [ -n "$MINE" ]; then
    rm -f "$RUNNING"
    rm -rf "$LOCK"
  fi
  [ -z "$SERVICE" ] || printf 'Stopped. Your projects are kept. To open them again:\n    bash "%s"\n' "$START" 2>/dev/null
  exit "$code"
}

# ── the tools ────────────────────────────────────────────────────────────

# macOS on Apple Silicon is what the packages are built for; Linux serves the tests of this file.
machine() {
  local major
  case "$OS" in
    Darwin)
      if [ "$(uname -m)" != arm64 ]; then
        if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then
          # This Terminal runs under Rosetta, which would fetch the Intel tools.
          exec arch -arm64 /bin/bash "$ROOT/scripts/preview/start.sh" ${ARGS[@]+"${ARGS[@]}"}
        fi
        fail "This preview needs a Mac with Apple Silicon (M1 or later); some of its packages have no Intel build."
      fi
      major="$(sw_vers -productVersion | cut -d. -f1)"
      [ "$major" -ge 14 ] || fail "This Mac runs macOS $(sw_vers -productVersion), and the preview needs macOS 14 or later." "update macOS in System Settings, General, Software Update"
      NODE_ARCH=darwin-arm64 UV_ARCH=aarch64-apple-darwin
      ;;
    Linux)
      case "$(uname -m)" in
        x86_64) NODE_ARCH=linux-x64 UV_ARCH=x86_64-unknown-linux-gnu ;;
        aarch64 | arm64) NODE_ARCH=linux-arm64 UV_ARCH=aarch64-unknown-linux-gnu ;;
        *) fail "No tools are known for this machine ($(uname -m))." ;;
      esac
      ;;
    *) fail "This starts openFerment on macOS; $OS is unknown to it." ;;
  esac
}

sha256() { if command -v shasum > /dev/null; then shasum -a 256; else sha256sum; fi | cut -d' ' -f1; }

# fetch NAME ADDRESS FOLDER: checked against its hash, unpacked (a .tar.gz without its top folder, a wheel whole).
fetch() {
  local file="$HOME_DIR/tools/$1" want got
  want="$(sha_of "$1")"
  [ -n "$want" ] || { echo "no hash is known for $1"; return 1; }
  mkdir -p "$HOME_DIR/tools"
  curl -fL --retry 3 --connect-timeout 20 -sS -o "$file.part" "$2" || return 1
  got="$(sha256 < "$file.part")"
  if [ "$got" != "$want" ]; then
    rm -f "$file.part"
    echo "$2 hashed to $got where $want was expected; it was thrown away"
    return 1
  fi
  rm -rf "$3.new"
  mkdir -p "$3.new" || return 1
  case "$2" in
    *.whl) unzip -q "$file.part" -d "$3.new" ;;
    *) tar -xzf "$file.part" -C "$3.new" --strip-components 1 ;;
  esac && rm -rf "$3" && mv "$3.new" "$3" && rm -f "$file.part"
}

node_fits() {
  local v
  v="$("$1" -p 'process.versions.node' 2>/dev/null)" || return 1
  # Vite 5 and Playwright want 20 or later, and an odd release ends early.
  case "$v" in 20.* | 22.* | 24.*) return 0 ;; *) return 1 ;; esac
}
uv_fits() { "$1" --version 2>/dev/null | awk '{ split($2, v, "."); exit !(v[1] > 0 || v[2] >= 9) }'; }

find_tools() {
  local dir missing="" uv_dir="" node_dir=""
  # Where the usual installers put things that a plain zsh session has no path to. This start's PATH alone changes.
  for dir in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin" "$HOME/.cargo/bin" "$HOME/.docker/bin" "$HOME/.orbstack/bin" \
    /Applications/Docker.app/Contents/Resources/bin "$HOME/Applications/Docker.app/Contents/Resources/bin"; do
    if [ -d "$dir" ]; then PATH="$PATH:$dir"; fi
  done
  node_dir="$HOME_DIR/tools/node-$NODE_VERSION"
  uv_dir="$HOME_DIR/tools/uv-$UV_VERSION"
  PNPM="$HOME_DIR/tools/pnpm-$PNPM_VERSION/bin/pnpm.cjs"
  NODE="$(command -v node || true)" UV="$(command -v uv || true)"
  if ! { [ -n "$NODE" ] && node_fits "$NODE"; }; then
    NODE="$node_dir/bin/node"
    node_fits "$NODE" || missing="$missing Node"
  fi
  if ! { [ -n "$UV" ] && uv_fits "$UV"; }; then
    UV="$uv_dir/uv"
    uv_fits "$UV" || missing="$missing uv"
  fi
  [ -f "$PNPM" ] || missing="$missing pnpm"
  if [ -n "$missing" ] && [ "$YES" != yes ]; then
    agrees "openFerment needs a few tools this computer does not have:$missing.
They go in a folder of their own, and nothing else on the computer changes:
  $HOME_DIR
With Python, the packages and the database, the first start downloads about 1 GB and
takes five to fifteen minutes. Get them now?" ||
      fail "The tools were not downloaded, so nothing was started." "when you are ready, start openFerment again and answer y, or agree beforehand:
    bash \"$START\" --yes"
  fi
  case "$missing" in *Node*)
    step "Getting Node $NODE_VERSION" fetch "node-$NODE_ARCH" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-$NODE_ARCH.tar.gz" "$node_dir" || no_download "Node" ;;
  esac
  case "$missing" in *uv*)
    step "Getting uv $UV_VERSION" fetch "uv-$UV_ARCH" "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/uv-$UV_ARCH.tar.gz" "$uv_dir" || no_download "uv" ;;
  esac
  case "$missing" in *pnpm*)
    step "Getting pnpm $PNPM_VERSION" fetch "pnpm-$PNPM_VERSION" "https://registry.npmjs.org/pnpm/-/pnpm-$PNPM_VERSION.tgz" "$HOME_DIR/tools/pnpm-$PNPM_VERSION" || no_download "pnpm" ;;
  esac
  PATH="$(dirname "$NODE"):$(dirname "$UV"):$PATH"
  export PATH
}
no_download() { fail "$1 could not be downloaded." "check the internet connection, $(again)
  What has arrived is kept."; }

# ── Docker ───────────────────────────────────────────────────────────────

docker_answers() { docker info > /dev/null 2>&1; }

# Asked early, so a person without Docker hears of it before anything is downloaded.
want_docker() {
  if ! command -v docker > /dev/null; then
    if [ "$OS" = Darwin ] && { [ -d /Applications/Docker.app ] || [ -d "$HOME/Applications/Docker.app" ]; }; then
      open -a Docker 2>/dev/null
      fail "Docker Desktop is here and has not finished setting itself up." "finish its first screens (its window is opening), $(again)"
    fi
    if [ "$OS" = Darwin ]; then
      if agrees "openFerment keeps its projects in a database that runs in Docker Desktop, and Docker Desktop is missing.
Open its official download for Apple Silicon in the browser?"; then
        open "$DOCKER_DOWNLOAD"
      fi
      fail "Docker Desktop is needed and is not installed." "install Docker Desktop for Apple Silicon, drag it to Applications and open it once:
    $DOCKER_DOWNLOAD
    ($DOCKER_HELP)
  $(again)"
    fi
    fail "Docker is needed and is not installed." "install Docker, $(again)"
  fi
  docker compose version > /dev/null 2>&1 || fail "This Docker has no Compose." "update Docker Desktop, $(again)"
  docker_answers || open_docker || fail "Docker is installed and does not answer." "start Docker, $(again)"
}
open_docker() {
  [ "$OS" = Darwin ] && { [ -d /Applications/Docker.app ] || [ -d "$HOME/Applications/Docker.app" ]; } || return 1
  note "Docker Desktop is not running; opening it."
  open -a Docker 2>/dev/null
  return 0
}
wait_for_docker() {
  docker_answers && return 0
  local seconds="${OPENFERMENT_PREVIEW_DOCKER_WAIT:-180}"
  # shellcheck disable=SC2016
  step "Waiting for Docker Desktop" /bin/bash -c 'for i in $(seq 1 "$0"); do docker info > /dev/null 2>&1 && exit 0; sleep 1; done; docker info; exit 1' "$seconds" ||
    fail "Docker Desktop has not come up in $seconds seconds." "look at its window (it may be asking you something), $(again)"
}

# ── the database ─────────────────────────────────────────────────────────

compose() { OPENFERMENT_PREVIEW_DB_VOLUME="$VOLUME" OPENFERMENT_PREVIEW_DB_PORT="$DB_PORT" docker compose -f "$ROOT/scripts/preview/compose.yaml" "$@"; }
volume_exists() { docker volume inspect "$1" > /dev/null 2>&1; }
# Every storage an openFerment made: this preview's, and the one Compose names after each folder it ran in.
volumes() {
  { docker volume ls -q --filter label=com.docker.compose.volume=openferment-db
    docker volume ls -q | grep -E '(^|_)openferment-db$'
    docker volume ls -q --filter label=openferment.preview; } 2>/dev/null | sort -u
}
list_volumes() {
  local v
  volumes | while read -r v; do
    printf '    %s   (made %s)\n' "$v" "$(docker volume inspect -f '{{.CreatedAt}}' "$v" | cut -c1-10)"
  done
}

choose_volume() {
  local found count answer n v
  VOLUME="$(setting VOLUME)"
  if [ -n "$ASKED_VOLUME" ]; then
    volume_exists "$ASKED_VOLUME" || fail "Docker holds no volume named $ASKED_VOLUME." "choose one of these:
$(list_volumes)"
    VOLUME="$ASKED_VOLUME"
  elif [ "$NEW_DATABASE" = yes ]; then
    VOLUME="$OWN_VOLUME" n=2
    while volume_exists "$VOLUME"; do VOLUME="$OWN_VOLUME-$n" n=$((n + 1)); done
  elif [ -n "$VOLUME" ]; then
    # Beginning again with an empty database here would look like lost work.
    volume_exists "$VOLUME" || fail "The storage that held your projects, the Docker volume $VOLUME, is missing from this Docker." "if you moved to another Docker or reset it, go back to the earlier one. To begin with an empty database:
    bash \"$START\" --new-database"
    return 0
  else
    found="$(volumes)"
    count="$(printf '%s' "$found" | grep -c .)"
    if [ "$count" = 0 ]; then
      VOLUME="$OWN_VOLUME"
    elif [ "$count" = 1 ] && [ "$found" = "$OWN_VOLUME" ]; then
      VOLUME="$OWN_VOLUME"
    else
      say "This Docker holds openFerment databases from before:"
      list_volumes
      if [ ! -t 0 ]; then
        fail "Which database holds your projects is yours to say." "name it, or begin with an empty one:
    bash \"$START\" --database NAME
    bash \"$START\" --new-database"
      fi
      printf '\nType the name of the one to open, or n for a new empty one: '
      read -r answer
      case "$answer" in
        n | N) NEW_DATABASE=yes; choose_volume; return ;;
        *) v="$(printf '%s\n' "$found" | grep -Fx -- "$answer")"
          [ -n "$v" ] || fail "None of them is named ${answer:-that}, and nothing was changed." "$(again)"
          VOLUME="$v" ;;
      esac
    fi
  fi
  if ! volume_exists "$VOLUME"; then
    docker volume create --label openferment.preview=1 "$VOLUME" >> "$LOG" 2>&1 || fail "Docker could not make the storage for the projects." "look at Docker Desktop's window, $(again)"
    note "New storage for your projects: the Docker volume $VOLUME"
  fi
  keep VOLUME "$VOLUME"
}

start_preview_database() {
  local other="" id owner
  wait_for_docker
  choose_volume
  # Two servers on one storage would harm it: a container that has it already is the one that is used.
  for id in $(docker ps -aq --filter volume="$VOLUME"); do
    owner="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$id")"
    if [ "$owner" != openferment-launcher ]; then
      other="$id"
      [ "$(docker inspect -f '{{.State.Running}}' "$id")" != true ] || break
    fi
  done
  if [ -n "$other" ]; then
    if [ "$(docker inspect -f '{{.State.Running}}' "$other")" != true ]; then
      step "Starting the database" docker start "$other" || fail "The database's container did not start." "another program may have its port. Look at Docker Desktop's window, $(again)"
      DB_STARTED="$other"
    fi
    DB_PORT="$(docker port "$other" 5432/tcp | sed -n 's/.*:\([0-9]*\)$/\1/p' | head -1)"
    [ -n "$DB_PORT" ] || fail "The container that uses $VOLUME has no port on this computer."
  else
    if ! docker image inspect "$IMAGE" > /dev/null 2>&1; then
      step "Getting the database (PostgreSQL with pgvector)" docker pull "$IMAGE" || no_download "The database's image"
    fi
    DB_PORT="$(setting DB_PORT)"
    id="$(compose_id)"
    if [ -n "$id" ] && [ "$(docker inspect -f '{{.State.Running}}' "$id")" = true ] && docker inspect -f '{{range .Mounts}}{{.Name}} {{end}}' "$id" | grep -w -- "$VOLUME" > /dev/null; then
      DB_PORT="$(docker port "$id" 5432/tcp | sed -n 's/.*:\([0-9]*\)$/\1/p' | head -1)"
    else
      DB_PORT="$(free_port "${DB_PORT:-54329}")"
      DB_STARTED=starting
      step "Starting the database" compose up -d --wait db || { DB_STARTED="$(compose_id)"; fail "The database did not start." "look at Docker Desktop's window, $(again)"; }
      DB_STARTED="$(compose_id)"
    fi
    keep DB_PORT "$DB_PORT"
  fi
  OPENFERMENT_DATABASE_URL="postgresql://openferment:openferment@127.0.0.1:$DB_PORT/openferment_dev"
  export OPENFERMENT_DATABASE_URL
  KEPT="the Docker volume $VOLUME"
}
compose_id() { docker ps -aq --filter label=com.docker.compose.project=openferment-launcher --filter label=com.docker.compose.service=db | head -1; }

core_python() { (cd "$CORE" && PYTHONPATH="$CORE" exec "$CORE/.venv/bin/python" "$@"); }
# Its answer in words, for a message.
ask_database() { core_python "$ROOT/scripts/preview/database.py" "$@" 2>> "$LOG" | tail -1; return "${PIPESTATUS[0]}"; }

use_named_database() {
  local name why id
  OPENFERMENT_DATABASE_URL="$NAMED"
  export OPENFERMENT_DATABASE_URL
  name="$(ask_database name)" || fail "OPENFERMENT_DATABASE_URL names no PostgreSQL database that can be read." "correct its line in core/.env, or take the line out to use the preview's own database"
  if [ "$name" = openferment ]; then
    fail "core/.env or the environment names the always-on host's database, openferment, which this preview leaves alone." "start the preview from a freshly extracted folder"
  fi
  if ! why="$(ask_database wait 3)"; then
    # The developer's own database, made by this folder's compose.yaml, may only be stopped, and Docker closed with it, as
    # both are after the Mac restarts. The role in the address says that it is that database.
    id=""
    case "$NAMED" in *://openferment:openferment@127.0.0.1:* | *://openferment:openferment@localhost:*)
      if command -v docker > /dev/null && ! docker_answers && open_docker; then wait_for_docker; fi ;;
    esac
    if command -v docker > /dev/null && docker_answers; then id="$(cd "$ROOT" && docker compose ps -aq db 2>/dev/null | head -1)"; fi
    if [ -n "$id" ]; then
      if [ "$(docker inspect -f '{{.State.Running}}' "$id")" != true ]; then
        step "Starting this folder's database" docker start "$id" || fail "This folder's database did not start." "look at Docker Desktop's window (another program may have its port), $(again)"
        DB_STARTED="$id"
      fi
      why="$(ask_database wait 60)" && id=started
    fi
    [ "$id" = started ] || fail "The database this folder is set to use is unavailable: $why." "start that database, or take the OPENFERMENT_DATABASE_URL line out of core/.env (or the environment) to use the preview's own"
  fi
  KEPT="the database $name that core/.env or the environment names"
}

# ── the packages and the build ───────────────────────────────────────────

# made NAME: what NAME was last made from; made NAME VALUE keeps it.
made() { if [ $# = 2 ]; then mkdir -p "$MADE" && printf '%s\n' "$2" > "$MADE/$1"; else cat "$MADE/$1" 2>/dev/null; fi; }
hash_files() { (cd "$ROOT" && find "$@" -type f ! -name .DS_Store -print0 | LC_ALL=C sort -z 2>/dev/null | xargs -0 cat | sha256); }
sources() { hash_files src index.html package.json pnpm-lock.yaml tsconfig.json vite.config.ts tailwind.config.js postcss.config.js core/pyproject.toml core/uv.lock core/openferment_core/api.py scripts/preview; }

pnpm_run() { (cd "$ROOT" && npm_config_store_dir="$HOME_DIR/cache/pnpm" npm_config_cache_dir="$HOME_DIR/cache/pnpm-index" npm_config_state_dir="$HOME_DIR/cache/pnpm-state" PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 "$NODE" "$PNPM" "$@"); }

# One of BioSTEAM's packages, numpoly, is C code with no build for Apple Silicon, so three small files are compiled here.
# On macOS, running `cc` without Apple's tools opens an installer, so it is asked otherwise.
compiles() {
  if [ "${OPENFERMENT_PREVIEW_NO_COMPILER:-}" = 1 ]; then return 1; fi
  if [ "$OS" = Darwin ]; then xcode-select -p > /dev/null 2>&1; else command -v cc > /dev/null; fi
}
# Without Apple's tools, Zig's C compiler does it: one file in this preview's own folder, with nothing to install.
own_compiler() {
  local at="$HOME_DIR/tools/zig-$ZIG_VERSION" file
  case "$UV_ARCH" in
    aarch64-apple-darwin) file=ea/e1/4a9a97324fcf2d292c14a2e0121ea0df86c01d0c307ea24fa35aebaccd15/ziglang-$ZIG_VERSION-py3-none-macosx_13_0_arm64.whl ;;
    aarch64-unknown-linux-gnu) file=91/72/bb7c4f098ba3e535fa2ebefd9f26327ba63fb0672562959255cb5dd37aff/ziglang-$ZIG_VERSION-py3-none-manylinux_2_17_aarch64.manylinux2014_aarch64.musllinux_1_1_aarch64.whl ;;
    *) file=59/e3/2a34676370a11c36b7cd04ffb2439c1089c0530cf4b01408c77cf7f8d9c3/ziglang-$ZIG_VERSION-py3-none-manylinux_2_12_x86_64.manylinux2010_x86_64.musllinux_1_1_x86_64.whl ;;
  esac
  if [ ! -f "$at/ziglang/zig" ]; then
    step "Getting a C compiler (Zig $ZIG_VERSION)" fetch "zig-$UV_ARCH" "https://files.pythonhosted.org/packages/$file" "$at" || no_download "The C compiler"
    chmod +x "$at/ziglang/zig"
  fi
  export OPENFERMENT_PREVIEW_ZIG="$at/ziglang/zig" ZIG_GLOBAL_CACHE_DIR="$at/cache" ZIG_LOCAL_CACHE_DIR="$at/cache"
  local cc="$HOME_DIR/tools/cc"
  cp "$ROOT/scripts/preview/cc.sh" "$cc" || fail "$cc could not be written."
  chmod +x "$cc"
  # Quoted within: the build splits these at spaces, and "Application Support" has one.
  export CC="'$cc'" LDSHARED="'$cc' -shared"
  [ "$OS" != Darwin ] || LDSHARED="$LDSHARED -undefined dynamic_lookup"
}
sync_python() {
  export UV_PYTHON_INSTALL_DIR="$HOME_DIR/python" UV_CACHE_DIR="$HOME_DIR/cache/uv"
  (
    cd "$CORE" || exit 1
    unset VIRTUAL_ENV
    if ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
      export UV_PYTHON="$PYTHON_VERSION" UV_PYTHON_PREFERENCE=only-managed
    fi
    "$UV" sync --frozen --all-extras
  ) || return 1
  [ ! -f "$CORE/engines.local" ] || OPENFERMENT_UV="$UV" /bin/bash "$ROOT/scripts/engines-local.sh"
}

prepare() {
  local want
  want="$ROOT $NODE_VERSION $(hash_files package.json pnpm-lock.yaml)"
  if [ "$(made packages)" != "$want" ] || [ ! -d "$ROOT/node_modules/vite" ]; then
    step "Getting the app's packages" pnpm_run install --frozen-lockfile --config.confirm-modules-purge=false ||
      fail "The app's packages could not be installed." "check the internet connection, $(again)
  What has arrived is kept."
    made packages "$want"
  fi
  want="$ROOT $(hash_files core/pyproject.toml core/uv.lock)"
  if [ "$(made python)" != "$want" ] || ! "$CORE/.venv/bin/python" -c 'import uvicorn, asyncpg, numpoly' 2>/dev/null; then
    compiles || own_compiler
    if ! step "Getting Python and BioSTEAM (the longest step)" sync_python; then
      if tail -60 "$LOG" | grep -i "build.*numpoly\|numpoly.*build" > /dev/null && [ "$OS" = Darwin ]; then
        fail "One of BioSTEAM's packages, numpoly, could not be compiled." "install Apple's command line tools (a window asks you to agree), wait until they are in:
    xcode-select --install
  $(again)"
      fi
      fail "Python and its packages could not be installed." "check the internet connection, $(again)
  What has arrived is kept."
    fi
    made python "$want"
  fi
  want="$ROOT $(hash_files src index.html package.json pnpm-lock.yaml tsconfig.json vite.config.ts tailwind.config.js postcss.config.js)"
  if [ "$(made app)" != "$want" ] || [ ! -f "$ROOT/dist/index.html" ]; then
    rm -f "$MADE/app"
    step "Building the app" pnpm_run build || fail "The app could not be built." "$(again)
  If it stops here again, send the log named below"
    made app "$want"
  fi
}

# ── the schemas and the service ──────────────────────────────────────────

migrate() {
  local why
  if ! step "Bringing the database up to date" core_python -m openferment_core.migrations migrate; then
    why="$(tail -40 "$LOG" | grep -E '^(refused:|FAILED:)|Error: |Can.t locate revision' | tail -1 | cut -c1-300)"
    case "$why" in
      *"locate revision"*) fail "The projects were last opened by a newer version of openFerment, and this older one cannot read them. Nothing was changed." "start the newer version" ;;
      *) fail "The database could not be brought up to date${why:+: $why}. openFerment was not started." "send the log named below; your projects are as they were before this step" ;;
    esac
  fi
  why="$(ask_database head)" || fail "The database is not at this version's schemas: $why. openFerment was not started." "$(again)"
}

serve() {
  local i body
  PORT="${ASKED_PORT:-$(setting PORT)}"
  if [ -z "$PORT" ]; then
    PORT="$(free_port 8000)"
  elif port_taken "$PORT"; then
    # The browser keeps drafts and the reviewer's name by address, so a kept port is changed by the person alone.
    fail "Port $PORT, where openFerment answers, is in use by $(who_has "$PORT")." "close that program, $(again)
  or choose another port (unsent drafts stay with the old one):
    bash \"$START\" --port $(free_port $((PORT + 1)))"
  fi
  keep PORT "$PORT"
  local data model
  data="$(configured OPENFERMENT_DATA_DIR)" model="$(configured FASTEMBED_CACHE_PATH)"
  (
    cd "$CORE" || exit 1
    export PYTHONPATH="$CORE" OPENFERMENT_DIST_DIR="$ROOT/dist" OPENFERMENT_DATA_DIR="${data:-$HOME_DIR/data}" OPENFERMENT_POLL_HOST="$HOST" OPENFERMENT_PORT="$PORT"
    export FASTEMBED_CACHE_PATH="${model:-$HOME_DIR/cache/fastembed}"
    exec .venv/bin/python -m uvicorn openferment_core.api:app --host "$HOST" --port "$PORT" --log-level warning --timeout-graceful-shutdown 5
  ) >> "$LOG" 2>&1 < /dev/null &
  SERVICE=$!
  printf '  Starting openFerment'
  for i in $(seq 1 240); do
    kill -0 "$SERVICE" 2>/dev/null || { SERVICE=""; printf '\n'; fail "openFerment stopped while it was starting." "$(again)
  If it stops here again, send the log named below"; }
    body="$(get "$PORT/api/health" 2)" && case "$body" in *openferment-core*) break ;; esac
    body=""
    sleep 0.5
    [ $((i % 10)) != 0 ] || printf '.'
  done
  printf '\n'
  [ -n "$body" ] || fail "openFerment did not answer within two minutes." "$(again)"
  # Health alone says that a process runs. The list of projects comes from the database.
  body="$(get "$PORT/api/projects" 20)" || fail "openFerment runs and cannot read its projects." "$(again)"
  case "$body" in \[*) ;; *) fail "openFerment answered its list of projects with something else." "$(again)" ;; esac
  get "$PORT/" 10 | grep 'id="root"' > /dev/null || fail "openFerment runs and its pages are missing." "$(again)"
  note "✓ openFerment answers, and its projects are read"
}

shortcut() {
  local at="$HOME/Desktop/openFerment.command"
  if [ -e "$at" ] && ! grep -q "openFerment shortcut" "$at"; then fail "$at is there already and was made by something else."; fi
  printf '#!/bin/bash\n# openFerment shortcut\nexec /bin/bash %q\n' "$START" > "$at" || fail "The Desktop could not be written to."
  chmod +x "$at"
  say "openFerment.command is on the Desktop. It starts the version in
  $ROOT"
}

# ── from here on ─────────────────────────────────────────────────────────

ARGS=("$@")
YES=no OPEN=yes ASKED_PORT="" ASKED_VOLUME="" NEW_DATABASE=no DO=start
while [ $# -gt 0 ]; do
  case "$1" in
    --yes | -y) YES=yes ;;
    --no-open) OPEN=no ;;
    --new-database) NEW_DATABASE=yes ;;
    --stop) DO=stop ;;
    --status) DO=status ;;
    --shortcut) DO=shortcut ;;
    --help | -h) usage; exit 0 ;;
    --port)
      ASKED_PORT="${2:-}"
      case "$ASKED_PORT" in "" | *[!0-9]*) fail "--port takes a number, such as 8001." ;; esac
      if [ "$ASKED_PORT" -lt 1024 ] || [ "$ASKED_PORT" -gt 65535 ]; then fail "--port takes a number from 1024 to 65535."; fi
      shift ;;
    --database) ASKED_VOLUME="${2:-}"; [ -n "$ASKED_VOLUME" ] || fail "--database takes the name of a Docker volume."; shift ;;
    *) usage; fail "$1 is no option of this command." ;;
  esac
  shift
done

mkdir -p "$LOGS" || fail "$HOME_DIR could not be made."
case "$DO" in
  shortcut) shortcut; exit 0 ;;
  stop)
    if [ -z "$(holder)" ] && [ ! -f "$RUNNING" ]; then say "openFerment is not running."; exit 0; fi
    stop_running || fail "openFerment did not stop within 30 seconds." "close its Terminal window"
    say "openFerment is stopped. Your projects are kept."
    exit 0 ;;
  status)
    if [ -n "$(holder)" ] && [ -n "$(noted PORT)" ]; then say "Running: http://$HOST:$(noted PORT)/, from $(noted ROOT)"
    elif [ -n "$(holder)" ]; then say "Starting."
    else say "Stopped."; fi
    [ -z "$(setting VOLUME)" ] || note "Projects: the Docker volume $(setting VOLUME)"
    note "Logs: $LOGS"
    exit 0 ;;
esac

printf 'openFerment\n'
machine
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
take_turn
# The last ten logs stay.
# shellcheck disable=SC2012
ls -t "$LOGS"/start-*.log 2>/dev/null | tail -n +10 | while read -r old; do rm -f "$old"; done
LOG="$LOGS/start-$(date +%Y%m%d-%H%M%S).log"
(umask 077 && : > "$LOG")

NAMED="$(configured OPENFERMENT_DATABASE_URL)"
PATH_BEFORE="$PATH"
if [ -z "$NAMED" ]; then
  # find_tools adds these too; Docker is asked for first.
  PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:$HOME/.docker/bin:$HOME/.orbstack/bin:/Applications/Docker.app/Contents/Resources/bin:$HOME/Applications/Docker.app/Contents/Resources/bin"
  want_docker
  PATH="$PATH_BEFORE"
fi
free="$(df -Pk "$ROOT" | awk 'NR == 2 { print int($4 / 1048576) }')"
if [ -n "$free" ] && [ "$free" -lt 5 ] && [ -z "$(made app)" ]; then fail "This disk has $free GB free, and the first start needs about 5 GB." "free some space, $(again)"; fi

find_tools
prepare
if [ -n "$NAMED" ]; then
  use_named_database
else
  start_preview_database
  why="$(ask_database wait 60)" || fail "The database was started and is unavailable: $why." "$(again)"
fi
migrate
serve
printf 'PORT=%s\nROOT=%s\nSERVICE=%s\nSOURCES=%s\n' "$PORT" "$ROOT" "$SERVICE" "$(sources)" > "$RUNNING"

URL="http://$HOST:$PORT/"
cat <<EOF

openFerment is ready:  $URL

  Stop it        Ctrl-C here, or close this window
  Open it again  bash "$START"
  Projects       $KEPT
  Log            $LOG

A project's first plant run takes a minute or two, while BioSTEAM loads. Leave this window open while you work.
EOF
open_browser "$URL"
while kill -0 "$SERVICE" 2>/dev/null; do sleep 1; done
SERVICE=""
fail "openFerment stopped by itself." "$(again)"
