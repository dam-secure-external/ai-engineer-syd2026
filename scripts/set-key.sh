#!/usr/bin/env bash
# Writes GOOGLE_GENERATIVE_AI_API_KEY into all three workshop .env files
# (creating .env from .env.example first if needed).
#
# Usage:
#   ./scripts/set-key.sh              # prompts securely without echoing the key
#   ./scripts/set-key.sh <api-key>    # sets the key non-interactively
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  cat <<'EOF'
Usage: ./scripts/set-key.sh [GEMINI_API_KEY]

Sets GOOGLE_GENERATIVE_AI_API_KEY in:
  - part-1-find-or-remember/.env
  - part-2-cve-fixtures/.env
  - part-3-running-evals/.env

If no argument is passed, prompts interactively without echoing the key.
EOF
  exit 0
fi

KEY="${1:-}"
if [ -z "$KEY" ]; then
  printf "Paste the workshop Gemini API key (input hidden): "
  read -r -s KEY
  echo ""
fi

# Trim leading/trailing whitespace
KEY="$(printf '%s' "$KEY" | awk '{ gsub(/^[[:space:]]+|[[:space:]]+$/, ""); print }')"
if [ -z "$KEY" ]; then
  echo "Error: API key cannot be empty." >&2
  exit 1
fi

set_env_var() {
  local file="$1"
  local var_name="$2"
  local tmp_file
  tmp_file="$(mktemp "${file}.XXXXXX")"

  NEW_KEY_VALUE="$KEY" awk -v k="$var_name" '
    BEGIN { updated = 0 }
    $0 ~ "^[[:space:]]*" k "=" {
      print k "=" ENVIRON["NEW_KEY_VALUE"]
      updated = 1
      next
    }
    { print }
    END {
      if (!updated) print k "=" ENVIRON["NEW_KEY_VALUE"]
    }
  ' "$file" > "$tmp_file"

  mv "$tmp_file" "$file"
}

for part_rel in "part-1-find-or-remember" "part-2-cve-fixtures" "part-3-running-evals"; do
  part_dir="$ROOT_DIR/$part_rel"
  env_file="$part_dir/.env"
  if [ ! -f "$env_file" ]; then
    if [ -f "$part_dir/.env.example" ]; then
      cp "$part_dir/.env.example" "$env_file"
    else
      : > "$env_file"
    fi
  fi
  set_env_var "$env_file" "GOOGLE_GENERATIVE_AI_API_KEY"
  echo "[ok] Updated $part_rel/.env"
done

KEY_LEN="${#KEY}"
if [ "$KEY_LEN" -ge 8 ]; then
  MASKED="${KEY:0:4}...${KEY:KEY_LEN-4:4}"
else
  MASKED="****"
fi
echo ""
echo "Saved GOOGLE_GENERATIVE_AI_API_KEY ($MASKED) to all 3 parts."
echo "Next: run 'npm run phoenix:up' (for Part 3), './scripts/preflight.sh --live', then start Part 1:"
echo "  cd part-1-find-or-remember  (see part-1-find-or-remember/README.md)"
