#!/usr/bin/env bash
# Pre-flight readiness check for the AI Engineer Sydney 2026 workshop.
# Runs with zero dependencies (even before Node.js or npm is installed) so you
# can see what is missing and prepare ahead of time.
#
# Usage:
#   ./scripts/preflight.sh           # pre-workshop check (tools, deps, fixtures, Phoenix image)
#   ./scripts/preflight.sh --live    # workshop-day check (also checks API key + live Phoenix)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

MIN_NODE_MAJOR=22
MIN_NODE_MINOR=18
PHOENIX_COMPOSE="$ROOT_DIR/part-3-running-evals/docker-compose.yml"
PHOENIX_URL="${PHOENIX_BASE_URL:-http://localhost:6006}"

LIVE_MODE=0
for arg in "$@"; do
  case "$arg" in
    --live|--day-of)
      LIVE_MODE=1
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/preflight.sh [options]

Checks whether your machine is ready for all three parts of the workshop:
  Part 1: part-1-find-or-remember
  Part 2: part-2-cve-fixtures
  Part 3: part-3-running-evals

Options:
  --live, --day-of   Also verify your Gemini API key answers and Phoenix is running
  -h, --help         Show this help message
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help for usage)" >&2
      exit 2
      ;;
  esac
done

# ── Formatting ──────────────────────────────────────────────────────────────

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'
  C_RED=$'\033[31m'
  C_CYAN=$'\033[36m'
else
  C_RESET=""
  C_BOLD=""
  C_DIM=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
  C_CYAN=""
fi

REQUIRED_FAILURES=0
WARNINGS=0

section() {
  printf "\n%s%s%s\n" "$C_BOLD" "$1" "$C_RESET"
}

ok() {
  printf "  %s[OK]  %s %s\n" "$C_GREEN" "$C_RESET" "$1"
}

warn() {
  printf "  %s[WARN]%s %s\n" "$C_YELLOW" "$C_RESET" "$1"
  if [ -n "${2:-}" ]; then
    printf "         %sFix: %s%s\n" "$C_DIM" "$2" "$C_RESET"
  fi
  WARNINGS=$((WARNINGS + 1))
}

info() {
  printf "  %s[INFO]%s %s\n" "$C_CYAN" "$C_RESET" "$1"
  if [ -n "${2:-}" ]; then
    printf "         %s%s%s\n" "$C_DIM" "$2" "$C_RESET"
  fi
}

fail() {
  printf "  %s[FAIL]%s %s\n" "$C_RED" "$C_RESET" "$1"
  if [ -n "${2:-}" ]; then
    printf "         %sFix: %s%s\n" "$C_DIM" "$2" "$C_RESET"
  fi
  REQUIRED_FAILURES=$((REQUIRED_FAILURES + 1))
}

# Read a KEY=value entry from a .env file (strips quotes and whitespace).
read_env_value() {
  local file="$1"
  local key="$2"
  [ -f "$file" ] || return 1
  awk -v k="$key" '
    /^[[:space:]]*#/ || /^[[:space:]]*$/ { next }
    {
      line = $0
      sub(/^[[:space:]]*export[[:space:]]+/, "", line)
      idx = index(line, "=")
      if (idx == 0) next
      name = substr(line, 1, idx - 1)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", name)
      if (name == k) {
        val = substr(line, idx + 1)
        sub(/[[:space:]]+#.*$/, "", val)
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", val)
        gsub(/^["'\'']|["'\'']$/, "", val)
        result = val
      }
    }
    END {
      if (length(result) > 0) print result
    }
  ' "$file"
}

# Extract the Phoenix image tag from docker-compose.yml so we never drift.
phoenix_image_name() {
  if [ -f "$PHOENIX_COMPOSE" ]; then
    awk '/^[[:space:]]*image:[[:space:]]*/ { sub(/^[[:space:]]*image:[[:space:]]*/, ""); gsub(/["'\'']/, ""); print; exit }' "$PHOENIX_COMPOSE"
  else
    echo "arizephoenix/phoenix:version-22.1.0"
  fi
}

# ── Banner ──────────────────────────────────────────────────────────────────

printf "%sAI Engineer Sydney 2026 — Workshop Pre-flight Check%s\n" "$C_BOLD" "$C_RESET"
if [ "$LIVE_MODE" -eq 1 ]; then
  printf "%sMode: workshop day (--live)%s\n" "$C_DIM" "$C_RESET"
else
  printf "%sMode: pre-workshop preparation (run with --live on the day)%s\n" "$C_DIM" "$C_RESET"
fi

# ── 1. System prerequisites ────────────────────────────────────────────────

section "1. System prerequisites"

NODE_OK=0
if command -v node >/dev/null 2>&1; then
  NODE_RAW="$(node -v 2>/dev/null || echo "")"
  NODE_VER="${NODE_RAW#v}"
  NODE_MAJOR="${NODE_VER%%.*}"
  NODE_REST="${NODE_VER#*.}"
  NODE_MINOR="${NODE_REST%%.*}"
  if [[ "$NODE_MAJOR" =~ ^[0-9]+$ ]] && [[ "$NODE_MINOR" =~ ^[0-9]+$ ]]; then
    if [ "$NODE_MAJOR" -gt "$MIN_NODE_MAJOR" ] || { [ "$NODE_MAJOR" -eq "$MIN_NODE_MAJOR" ] && [ "$NODE_MINOR" -ge "$MIN_NODE_MINOR" ]; }; then
      ok "Node.js $NODE_RAW (requires >= v${MIN_NODE_MAJOR}.${MIN_NODE_MINOR})"
      NODE_OK=1
    else
      fail "Node.js $NODE_RAW is too old (Parts 1 & 2 require >= v${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} for native TypeScript)" \
        "Upgrade Node.js to 22.18+ (e.g. 'nvm install 22', 'brew install node@22', or https://nodejs.org/)"
    fi
  else
    fail "Could not parse Node.js version ('$NODE_RAW')" \
      "Install Node.js >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} from https://nodejs.org/"
  fi
else
  fail "Node.js is not installed" \
    "Install Node.js >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} (e.g. 'nvm install 22', 'brew install node@22', or https://nodejs.org/)"
fi

NPM_OK=0
if command -v npm >/dev/null 2>&1; then
  ok "npm $(npm -v 2>/dev/null || echo 'found')"
  NPM_OK=1
else
  fail "npm is not installed" "Install Node.js >= ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} (includes npm) from https://nodejs.org/"
fi

GIT_OK=0
if command -v git >/dev/null 2>&1; then
  ok "$(git --version 2>/dev/null || echo 'git found')"
  GIT_OK=1
else
  fail "git is not installed (required for Part 2)" "Install git (macOS: 'xcode-select --install'; https://git-scm.com/downloads)"
fi

CURL_OK=0
if command -v curl >/dev/null 2>&1; then
  ok "curl available"
  CURL_OK=1
else
  fail "curl is not installed (required to download fixtures and Part 1 files)" "Install curl via your OS package manager"
fi

TAR_OK=0
if command -v tar >/dev/null 2>&1; then
  ok "tar available"
  TAR_OK=1
else
  fail "tar is not installed (required to extract Part 2 fixtures)" "Install tar via your OS package manager"
fi

# ── 2. Docker & Arize Phoenix (Part 3 trace viewer) ────────────────────────

section "2. Docker & Arize Phoenix trace viewer (Part 3 — recommended)"

PHOENIX_IMAGE="$(phoenix_image_name)"
DOCKER_BIN_OK=0
DOCKER_COMPOSE_OK=0
DOCKER_DAEMON_OK=0
PHOENIX_IMAGE_OK=0
PHOENIX_RUNNING=0

if command -v docker >/dev/null 2>&1; then
  ok "$(docker --version 2>/dev/null | head -n 1)"
  DOCKER_BIN_OK=1
else
  warn "Docker is not installed (optional: needed only for the Part 3 Phoenix trace viewer)" \
    "Install Docker Desktop (https://www.docker.com/products/docker-desktop/) or OrbStack/Colima. Without Docker, you can still run Part 3 with TRACING=off."
fi

if [ "$DOCKER_BIN_OK" -eq 1 ]; then
  if docker compose version >/dev/null 2>&1; then
    ok "$(docker compose version 2>/dev/null | head -n 1)"
    DOCKER_COMPOSE_OK=1
  else
    warn "Docker Compose v2 ('docker compose') is not available" \
      "Update Docker Desktop or install the docker-compose-plugin."
  fi

  if docker info >/dev/null 2>&1; then
    ok "Docker daemon is running"
    DOCKER_DAEMON_OK=1
  else
    warn "Docker is installed, but the Docker daemon is not running" \
      "Start Docker Desktop (or OrbStack/Colima), then run './scripts/setup.sh' or 'npm run phoenix:pull'."
  fi

  if [ "$DOCKER_DAEMON_OK" -eq 1 ]; then
    if docker image inspect "$PHOENIX_IMAGE" >/dev/null 2>&1; then
      ok "Phoenix image already pulled locally ($PHOENIX_IMAGE)"
      PHOENIX_IMAGE_OK=1
    else
      warn "Phoenix image not pulled yet ($PHOENIX_IMAGE, ~1.5 GB — pull before the workshop!)" \
        "Run 'npm run phoenix:pull' (or './scripts/setup.sh') on good Wi-Fi before the event."
    fi
  fi
fi

if [ "$CURL_OK" -eq 1 ] && curl -fsS --max-time 2 "${PHOENIX_URL}/healthz" >/dev/null 2>&1; then
  ok "Phoenix trace viewer is running at $PHOENIX_URL"
  PHOENIX_RUNNING=1
elif [ "$LIVE_MODE" -eq 1 ]; then
  if [ "$DOCKER_DAEMON_OK" -eq 1 ] && [ "$DOCKER_COMPOSE_OK" -eq 1 ]; then
    warn "Phoenix is not running at $PHOENIX_URL" \
      "Start it with 'npm run phoenix:up' (or set TRACING=off in part-3-running-evals/.env)."
  else
    info "Phoenix is not running (Docker unavailable)" \
      "Set TRACING=off in part-3-running-evals/.env to run Part 3 without Phoenix."
  fi
else
  info "Phoenix is not running yet (that's fine ahead of time)" \
    "On the day, start it with 'npm run phoenix:up' -> $PHOENIX_URL"
fi

# ── 3. Workshop dependencies, .env files & fixtures ────────────────────────

section "3. Workshop dependencies, config & fixtures"

PART1_DIR="$ROOT_DIR/part-1-find-or-remember"
PART2_DIR="$ROOT_DIR/part-2-cve-fixtures"
PART3_DIR="$ROOT_DIR/part-3-running-evals"

PART1_DEPS_OK=0
PART2_DEPS_OK=0
PART3_DEPS_OK=0

if [ -d "$PART1_DIR/node_modules" ] && [ -d "$PART1_DIR/node_modules/ai" ]; then
  ok "Part 1 dependencies installed (part-1-find-or-remember/node_modules)"
  PART1_DEPS_OK=1
else
  fail "Part 1 dependencies not installed" "Run './scripts/setup.sh' (or 'npm --prefix part-1-find-or-remember ci')"
fi

if [ -d "$PART2_DIR/node_modules" ] && [ -d "$PART2_DIR/node_modules/ai" ]; then
  ok "Part 2 dependencies installed (part-2-cve-fixtures/node_modules)"
  PART2_DEPS_OK=1
else
  fail "Part 2 dependencies not installed" "Run './scripts/setup.sh' (or 'npm --prefix part-2-cve-fixtures ci')"
fi

if [ -d "$PART3_DIR/node_modules" ] && [ -d "$PART3_DIR/node_modules/ai" ]; then
  ok "Part 3 dependencies installed (part-3-running-evals/node_modules)"
  PART3_DEPS_OK=1
else
  fail "Part 3 dependencies not installed" "Run './scripts/setup.sh' (or 'npm --prefix part-3-running-evals ci')"
fi

ENV_MISSING=0
for part_rel in "part-1-find-or-remember" "part-2-cve-fixtures" "part-3-running-evals"; do
  if [ ! -f "$ROOT_DIR/$part_rel/.env" ]; then
    ENV_MISSING=$((ENV_MISSING + 1))
  fi
done
if [ "$ENV_MISSING" -eq 0 ]; then
  ok ".env files created for Parts 1, 2, and 3"
else
  warn "$ENV_MISSING of 3 parts are missing a .env file" \
    "Run './scripts/setup.sh' to copy .env.example -> .env in each part."
fi

# Check Part 2 reference fixtures hydration against fixtures.manifest.json
FIXTURES_TOTAL=0
FIXTURES_HYDRATED=0
FIXTURES_MISSING_LIST=""

if [ "$NODE_OK" -eq 1 ] && [ -f "$PART2_DIR/fixtures.manifest.json" ]; then
  while IFS=$'\t' read -r fid fdir; do
    [ -z "$fid" ] && continue
    FIXTURES_TOTAL=$((FIXTURES_TOTAL + 1))
    if [ -d "$PART2_DIR/$fdir/repo" ] && [ -n "$(ls -A "$PART2_DIR/$fdir/repo" 2>/dev/null)" ]; then
      FIXTURES_HYDRATED=$((FIXTURES_HYDRATED + 1))
    else
      FIXTURES_MISSING_LIST="${FIXTURES_MISSING_LIST}${FIXTURES_MISSING_LIST:+, }$fid"
    fi
  done <<EOF
$(node -e '
const fs = require("node:fs");
const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
for (const f of m.fixtures) console.log(`${f.id}\t${f.dir}`);
' "$PART2_DIR/fixtures.manifest.json")
EOF
else
  # Fallback when Node isn't installed yet: count fixture.json files under part-2-cve-fixtures
  for fj in "$PART2_DIR"/aiew-*/fixture.json "$PART2_DIR"/controls/*/fixture.json; do
    [ -f "$fj" ] || continue
    fdir="$(dirname "$fj")"
    fid="$(basename "$fdir")"
    FIXTURES_TOTAL=$((FIXTURES_TOTAL + 1))
    if [ -d "$fdir/repo" ] && [ -n "$(ls -A "$fdir/repo" 2>/dev/null)" ]; then
      FIXTURES_HYDRATED=$((FIXTURES_HYDRATED + 1))
    else
      FIXTURES_MISSING_LIST="${FIXTURES_MISSING_LIST}${FIXTURES_MISSING_LIST:+, }$fid"
    fi
  done
fi

FIXTURES_OK=0
if [ "$FIXTURES_TOTAL" -gt 0 ] && [ "$FIXTURES_HYDRATED" -eq "$FIXTURES_TOTAL" ]; then
  ok "Part 2 reference fixtures hydrated ($FIXTURES_HYDRATED/$FIXTURES_TOTAL, optional)"
  FIXTURES_OK=1
else
  info "Part 2 reference fixtures: $FIXTURES_HYDRATED/$FIXTURES_TOTAL hydrated (optional — npm run guide doesn't need these)" \
    "Want them locally? Run 'npm run prepare-fixtures' or toggle them on in './scripts/setup.sh'."
fi

# ── 4. Workshop day readiness (API key & live checks) ──────────────────────

section "4. Workshop day readiness (API key & live checks)"

KEYS_IN_ENV_FILES=0
SHELL_KEY="${GOOGLE_GENERATIVE_AI_API_KEY:-}"
for part_rel in "part-1-find-or-remember" "part-2-cve-fixtures" "part-3-running-evals"; do
  val="$(read_env_value "$ROOT_DIR/$part_rel/.env" "GOOGLE_GENERATIVE_AI_API_KEY" || true)"
  if [ -n "$val" ]; then
    KEYS_IN_ENV_FILES=$((KEYS_IN_ENV_FILES + 1))
  fi
done

KEYS_CONFIGURED=0
if [ "$KEYS_IN_ENV_FILES" -eq 3 ]; then
  ok "Gemini API key configured in .env for all 3 parts"
  KEYS_CONFIGURED=1
elif [ -n "$SHELL_KEY" ]; then
  ok "Gemini API key set in shell environment (GOOGLE_GENERATIVE_AI_API_KEY)"
  KEYS_CONFIGURED=1
elif [ "$KEYS_IN_ENV_FILES" -gt 0 ]; then
  warn "Gemini API key configured in $KEYS_IN_ENV_FILES/3 .env files" \
    "Run './scripts/set-key.sh' to apply the same key to all 3 parts."
elif [ -n "${GEMINI_API_KEY:-}" ]; then
  warn "GEMINI_API_KEY is set in your shell, but Parts 1 & 2 expect GOOGLE_GENERATIVE_AI_API_KEY" \
    "Run './scripts/set-key.sh \"\$GEMINI_API_KEY\"' or export GOOGLE_GENERATIVE_AI_API_KEY."
else
  if [ "$LIVE_MODE" -eq 1 ]; then
    fail "Gemini API key is not set in .env files (or GOOGLE_GENERATIVE_AI_API_KEY)" \
      "Run './scripts/set-key.sh' with the workshop Gemini key (or set MODEL=mock in part-3-running-evals/.env)."
  else
    info "Gemini API key not set yet (we hand out the workshop key on the day)" \
      "On the day, run './scripts/set-key.sh' to configure all 3 parts at once. Part 3 also supports MODEL=mock offline."
  fi
fi

if [ "$LIVE_MODE" -eq 1 ] && [ "$NODE_OK" -eq 1 ] && [ "$PART3_DEPS_OK" -eq 1 ]; then
  echo ""
  printf "  %sRunning Part 3 live check (model + Phoenix)...%s\n" "$C_DIM" "$C_RESET"
  if (cd "$PART3_DIR" && npm run --silent preflight); then
    ok "Part 3 live preflight passed"
  else
    fail "Part 3 live preflight failed (see details above)" \
      "Check your API key ('./scripts/set-key.sh') and Phoenix ('npm run phoenix:up' or TRACING=off)."
  fi
fi

# ── 5. Summary — can you participate on the day? ───────────────────────────

section "5. Summary — can you participate on the day?"

# Part 1 verdict
if [ "$NODE_OK" -eq 1 ] && [ "$NPM_OK" -eq 1 ] && [ "$PART1_DEPS_OK" -eq 1 ]; then
  ok "Part 1 (Find or remember): Ready"
else
  printf "  %s[FAIL]%s Part 1 (Find or remember): Not ready yet\n" "$C_RED" "$C_RESET"
fi

# Part 2 verdict
if [ "$NODE_OK" -eq 1 ] && [ "$NPM_OK" -eq 1 ] && [ "$GIT_OK" -eq 1 ] && [ "$CURL_OK" -eq 1 ] && [ "$TAR_OK" -eq 1 ] && [ "$PART2_DEPS_OK" -eq 1 ]; then
  if [ "$FIXTURES_OK" -eq 1 ]; then
    ok "Part 2 (CVE fixtures): Ready (12/12 optional reference repos also hydrated)"
  else
    ok "Part 2 (CVE fixtures): Ready (npm run guide asks before cloning your chosen case)"
  fi
else
  printf "  %s[FAIL]%s Part 2 (CVE fixtures): Not ready yet\n" "$C_RED" "$C_RESET"
fi

# Part 3 verdict
if [ "$NODE_OK" -eq 1 ] && [ "$NPM_OK" -eq 1 ] && [ "$PART3_DEPS_OK" -eq 1 ]; then
  if [ "$PHOENIX_IMAGE_OK" -eq 1 ] || [ "$PHOENIX_RUNNING" -eq 1 ]; then
    ok "Part 3 (Running evals): Ready (with local Phoenix trace viewer)"
  elif [ "$DOCKER_BIN_OK" -eq 1 ] && [ "$DOCKER_COMPOSE_OK" -eq 1 ]; then
    printf "  %s[WARN]%s Part 3 (Running evals): Ready, but pull Phoenix image ahead of time ('npm run phoenix:pull')\n" "$C_YELLOW" "$C_RESET"
  else
    printf "  %s[WARN]%s Part 3 (Running evals): Can participate without Docker — set TRACING=off in part-3-running-evals/.env\n" "$C_YELLOW" "$C_RESET"
  fi
else
  printf "  %s[FAIL]%s Part 3 (Running evals): Not ready yet\n" "$C_RED" "$C_RESET"
fi

echo ""
if [ "$REQUIRED_FAILURES" -gt 0 ]; then
  printf "%sResult: %d required check(s) failed.%s\n" "$C_RED" "$REQUIRED_FAILURES" "$C_RESET"
  if [ "$NODE_OK" -eq 1 ] && [ "$NPM_OK" -eq 1 ] && { [ "$PART1_DEPS_OK" -eq 0 ] || [ "$PART2_DEPS_OK" -eq 0 ] || [ "$PART3_DEPS_OK" -eq 0 ]; }; then
    printf "Next step: run %s./scripts/setup.sh%s to install dependencies and pull Phoenix.\n" "$C_BOLD" "$C_RESET"
  else
    printf "Fix the [FAIL] items above, then run %s./scripts/setup.sh%s.\n" "$C_BOLD" "$C_RESET"
  fi
  exit 1
elif [ "$WARNINGS" -gt 0 ]; then
  printf "%sResult: Core requirements passed with %d warning(s).%s\n" "$C_YELLOW" "$WARNINGS" "$C_RESET"
  printf "You can participate on the day. Address the [WARN] items above before the workshop for the smoothest experience.\n"
  printf "Start Part 1: %scd part-1-find-or-remember%s (read %spart-1-find-or-remember/README.md%s)\n" \
    "$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET"
  exit 0
else
  printf "%sResult: All checks passed — you are ready for the workshop!%s\n" "$C_GREEN" "$C_RESET"
  if [ "$KEYS_CONFIGURED" -eq 0 ]; then
    printf "On the day: run %s./scripts/set-key.sh%s, then %snpm run phoenix:up%s, then open %spart-1-find-or-remember/README.md%s.\n" \
      "$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET"
  else
    printf "Start Part 1: %scd part-1-find-or-remember%s (read %spart-1-find-or-remember/README.md%s)\n" \
      "$C_BOLD" "$C_RESET" "$C_BOLD" "$C_RESET"
  fi
  exit 0
fi
