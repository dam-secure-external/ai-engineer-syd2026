#!/usr/bin/env bash
# Interactive pre-workshop setup for AI Engineer Sydney 2026.
# Shows a checklist so you choose exactly what gets installed or downloaded
# (press Enter to accept the recommended defaults, or Space to toggle items).
#
# Usage:
#   ./scripts/setup.sh                    # interactive checklist (defaults: deps + .env + Phoenix)
#   ./scripts/setup.sh --yes              # non-interactive with recommended defaults
#   ./scripts/setup.sh --all --yes        # non-interactive, including all 12 Part 2 reference repos
#   ./scripts/setup.sh --with-fixtures    # pre-select the 12 Part 2 reference CVE repos
#   ./scripts/setup.sh --skip-docker      # deselect pulling the ~1.5 GB Phoenix Docker image
#   ./scripts/setup.sh --api-key <key>    # also write GOOGLE_GENERATIVE_AI_API_KEY to all .env files
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

MIN_NODE_MAJOR=22
MIN_NODE_MINOR=18

# Recommended defaults: install deps, create .env files, pull Phoenix; keep the 12
# third-party Part 2 reference repos opt-in (the interactive guide doesn't need them).
DO_DEPS=1
DO_ENV=1
DO_DOCKER=1
DO_FIXTURES=0
FORCE_FIXTURES=0
NON_INTERACTIVE=0
API_KEY=""

while [ $# -gt 0 ]; do
  case "$1" in
    -y|--yes)
      NON_INTERACTIVE=1
      shift
      ;;
    --all)
      DO_DEPS=1
      DO_ENV=1
      DO_DOCKER=1
      DO_FIXTURES=1
      shift
      ;;
    --with-fixtures)
      DO_FIXTURES=1
      shift
      ;;
    --skip-fixtures)
      DO_FIXTURES=0
      shift
      ;;
    --force-fixtures)
      DO_FIXTURES=1
      FORCE_FIXTURES=1
      shift
      ;;
    --skip-docker)
      DO_DOCKER=0
      shift
      ;;
    --skip-deps)
      DO_DEPS=0
      shift
      ;;
    --api-key)
      if [ $# -lt 2 ]; then
        echo "Error: --api-key requires a value." >&2
        exit 2
      fi
      API_KEY="$2"
      shift 2
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./scripts/setup.sh [options]

Interactive setup for the AI Engineer Sydney 2026 workshop.
On a terminal, lets you toggle items with Space and press Enter to run.

Default selections:
  [x] Install npm dependencies for Parts 1, 2, and 3
  [x] Create .env files from .env.example (never overwrites existing .env)
  [x] Pull Arize Phoenix Docker image for Part 3 (~1.5 GB, skipped if no Docker)
  [ ] Download 12 Part 2 reference CVE repos (optional — Part 2 guide doesn't need these)

Options:
  -y, --yes          Accept selections without interactive prompt
  --all              Select all items (including the 12 Part 2 reference repos)
  --with-fixtures    Select downloading the 12 Part 2 reference repos
  --skip-fixtures    Deselect downloading the 12 Part 2 reference repos (default)
  --force-fixtures   Re-download Part 2 reference repos even if already present
  --skip-docker      Deselect pulling the Phoenix Docker image
  --skip-deps        Deselect npm dependency installation
  --api-key <key>    Write GOOGLE_GENERATIVE_AI_API_KEY into all three .env files
  -h, --help         Show this help message
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (use --help for usage)" >&2
      exit 2
      ;;
  esac
done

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

step() {
  printf "\n%s==> %s%s\n" "$C_BOLD" "$1" "$C_RESET"
}

# ── Interactive Spacebar checklist (bash 3.2+ compatible) ──────────────────

run_checklist() {
  local labels=(
    "Install npm dependencies (Parts 1, 2 & 3)"
    "Create .env files from .env.example"
    "Pull Arize Phoenix Docker image (Part 3)"
    "Download 12 Part 2 reference CVE repos"
  )
  local hints=(
    "required · ~69 packages"
    "required · never overwrites existing"
    "recommended · ~1.5 GB (skip if no Docker)"
    "optional · 12 GitHub tarballs (guide doesn't need these)"
  )
  local selected=("$DO_DEPS" "$DO_ENV" "$DO_DOCKER" "$DO_FIXTURES")
  local count=4
  local cursor=0
  local rendered=0

  # Ensure cursor is restored even on Ctrl+C
  trap 'printf "\033[?25h\n"; exit 130' INT TERM

  printf "%sAI Engineer Sydney 2026 — Workshop Setup%s\n" "$C_BOLD" "$C_RESET"
  printf "%sChoose what to install/download (press Enter for the recommended defaults):%s\n" "$C_DIM" "$C_RESET"
  printf "%sControls: ↑/↓ move · Space toggle · a toggle all · Enter run · q quit%s\n\n" "$C_DIM" "$C_RESET"

  printf "\033[?25l" # hide cursor

  render_menu() {
    if [ "$rendered" -eq 1 ]; then
      printf "\033[%dA" "$count"
    fi
    local i=0
    while [ "$i" -lt "$count" ]; do
      local pointer=" "
      local box="[ ]"
      local label_color=""
      if [ "${selected[$i]}" -eq 1 ]; then
        box="${C_GREEN}[x]${C_RESET}"
      else
        box="${C_DIM}[ ]${C_RESET}"
      fi
      if [ "$i" -eq "$cursor" ]; then
        pointer="${C_CYAN}❯${C_RESET}"
        label_color="$C_BOLD"
      fi
      printf "\r\033[2K  %s %s %s%-44s%s %s%s%s\n" \
        "$pointer" "$box" "$label_color" "${labels[$i]}" "$C_RESET" "$C_DIM" "${hints[$i]}" "$C_RESET"
      i=$((i + 1))
    done
    rendered=1
  }

  render_menu

  while true; do
    local key=""
    IFS= read -rsn1 key || break

    case "$key" in
      "")
        # Enter pressed
        break
        ;;
      " ")
        if [ "${selected[$cursor]}" -eq 1 ]; then
          selected[$cursor]=0
        else
          selected[$cursor]=1
        fi
        ;;
      "k"|"K")
        cursor=$(((cursor - 1 + count) % count))
        ;;
      "j"|"J")
        cursor=$(((cursor + 1) % count))
        ;;
      "1"|"2"|"3"|"4")
        local idx=$((key - 1))
        if [ "${selected[$idx]}" -eq 1 ]; then
          selected[$idx]=0
        else
          selected[$idx]=1
        fi
        cursor=$idx
        ;;
      "a"|"A")
        local all_on=1
        local j=0
        while [ "$j" -lt "$count" ]; do
          if [ "${selected[$j]}" -eq 0 ]; then
            all_on=0
            break
          fi
          j=$((j + 1))
        done
        local target=$((1 - all_on))
        j=0
        while [ "$j" -lt "$count" ]; do
          selected[$j]=$target
          j=$((j + 1))
        done
        ;;
      "q"|"Q")
        printf "\033[?25h\nCancelled — nothing was changed.\n"
        exit 0
        ;;
      $'\x1b')
        # Arrow key escape sequence (ESC [ A / ESC [ B)
        local k1="" k2=""
        IFS= read -rsn1 -t 1 k1 || true
        if [ "$k1" = "[" ]; then
          IFS= read -rsn1 -t 1 k2 || true
          case "$k2" in
            "A") cursor=$(((cursor - 1 + count) % count)) ;;
            "B") cursor=$(((cursor + 1) % count)) ;;
          esac
        fi
        ;;
    esac
    render_menu
  done

  printf "\033[?25h" # restore cursor
  trap - INT TERM

  DO_DEPS="${selected[0]}"
  DO_ENV="${selected[1]}"
  DO_DOCKER="${selected[2]}"
  DO_FIXTURES="${selected[3]}"
}

if [ "$NON_INTERACTIVE" -eq 0 ] && [ -t 0 ] && [ -t 1 ]; then
  run_checklist
fi

# ── 1. Check required tools early ──────────────────────────────────────────

step "Checking required tools"

MISSING_TOOL=0
if [ "$DO_DEPS" -eq 1 ] || [ "$DO_FIXTURES" -eq 1 ]; then
  if ! command -v node >/dev/null 2>&1; then
    printf "%sMissing Node.js.%s Install Node.js >= %d.%d (e.g. 'nvm install 22', 'brew install node@22', or https://nodejs.org/).\n" \
      "$C_RED" "$C_RESET" "$MIN_NODE_MAJOR" "$MIN_NODE_MINOR" >&2
    MISSING_TOOL=1
  else
    NODE_RAW="$(node -v)"
    NODE_VER="${NODE_RAW#v}"
    NODE_MAJOR="${NODE_VER%%.*}"
    NODE_REST="${NODE_VER#*.}"
    NODE_MINOR="${NODE_REST%%.*}"
    if [ "$NODE_MAJOR" -lt "$MIN_NODE_MAJOR" ] || { [ "$NODE_MAJOR" -eq "$MIN_NODE_MAJOR" ] && [ "$NODE_MINOR" -lt "$MIN_NODE_MINOR" ]; }; then
      printf "%sNode.js %s is too old.%s Parts 1 & 2 require Node.js >= %d.%d for native TypeScript.\n" \
        "$C_RED" "$NODE_RAW" "$C_RESET" "$MIN_NODE_MAJOR" "$MIN_NODE_MINOR" >&2
      MISSING_TOOL=1
    else
      printf "  Node.js %s\n" "$NODE_RAW"
    fi
  fi
fi

if [ "$DO_DEPS" -eq 1 ] && ! command -v npm >/dev/null 2>&1; then
  printf "%sMissing required tool: npm%s\n" "$C_RED" "$C_RESET" >&2
  MISSING_TOOL=1
fi

if [ "$DO_FIXTURES" -eq 1 ]; then
  for tool in curl tar; do
    if ! command -v "$tool" >/dev/null 2>&1; then
      printf "%sMissing required tool for fixture hydration: %s%s\n" "$C_RED" "$tool" "$C_RESET" >&2
      MISSING_TOOL=1
    fi
  done
fi

if [ "$MISSING_TOOL" -ne 0 ]; then
  echo ""
  echo "Install the missing tools above, then re-run ./scripts/setup.sh (or run ./scripts/preflight.sh to inspect everything)." >&2
  exit 1
fi

# ── 2. Install npm dependencies for each part ──────────────────────────────

if [ "$DO_DEPS" -eq 1 ]; then
  for part_rel in "part-1-find-or-remember" "part-2-cve-fixtures" "part-3-running-evals"; do
    part_dir="$ROOT_DIR/$part_rel"
    step "Installing dependencies in $part_rel"
    if [ -f "$part_dir/package-lock.json" ]; then
      npm --prefix "$part_dir" ci --no-audit --no-fund
    else
      npm --prefix "$part_dir" install --no-audit --no-fund
    fi
  done
else
  step "Skipping npm dependency installation"
fi

# ── 3. Prepare .env files (never overwrite existing ones) ──────────────────

if [ "$DO_ENV" -eq 1 ]; then
  step "Preparing .env files"
  for part_rel in "part-1-find-or-remember" "part-2-cve-fixtures" "part-3-running-evals"; do
    part_dir="$ROOT_DIR/$part_rel"
    if [ -f "$part_dir/.env" ]; then
      printf "  [keep]   %s/.env (already exists)\n" "$part_rel"
    elif [ -f "$part_dir/.env.example" ]; then
      cp "$part_dir/.env.example" "$part_dir/.env"
      printf "  [create] %s/.env (from .env.example)\n" "$part_rel"
    fi
  done
else
  step "Skipping .env file creation"
fi

if [ -n "$API_KEY" ]; then
  step "Setting GOOGLE_GENERATIVE_AI_API_KEY across all 3 parts"
  "$SCRIPT_DIR/set-key.sh" "$API_KEY"
fi

# ── 4. Pull Arize Phoenix Docker image for Part 3 ──────────────────────────

if [ "$DO_DOCKER" -eq 1 ]; then
  step "Pulling Arize Phoenix Docker image for Part 3 (~1.5 GB on first pull)"
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    docker compose -f "$ROOT_DIR/part-3-running-evals/docker-compose.yml" pull
    printf "  %sPhoenix image is cached locally.%s\n" "$C_GREEN" "$C_RESET"
  else
    printf "  %s[WARN] Docker is not installed or the daemon is not running — skipping Phoenix pull.%s\n" "$C_YELLOW" "$C_RESET"
    printf "  %sYou can pull it later with 'npm run phoenix:pull', or run Part 3 without Docker by setting TRACING=off.%s\n" "$C_DIM" "$C_RESET"
  fi
else
  step "Skipping Phoenix Docker image pull"
fi

# ── 5. Hydrate Part 2 reference fixtures (opt-in) ──────────────────────────

if [ "$DO_FIXTURES" -eq 1 ]; then
  step "Hydrating 12 Part 2 reference CVE fixtures"
  if [ "$FORCE_FIXTURES" -eq 1 ]; then
    "$ROOT_DIR/part-2-cve-fixtures/scripts/prepare-fixtures.sh" --force
  else
    "$ROOT_DIR/part-2-cve-fixtures/scripts/prepare-fixtures.sh"
  fi
else
  step "Skipping optional Part 2 reference CVE repos (run 'npm run prepare-fixtures' anytime if you want them)"
fi

# ── 6. Run pre-flight check ────────────────────────────────────────────────

echo ""
"$SCRIPT_DIR/preflight.sh"
