# Build and Evaluate a Security Agent

**AI Engineer Sydney 2026 Workshop**

Three self-contained parts — each has its own `package.json`, `.env`, and instructions:

| Part | Folder | What you do |
| --- | --- | --- |
| **Part 1** | [`part-1-find-or-remember/`](./part-1-find-or-remember/README.md) | Test whether an LLM reasons about a bug or remembers it from training data |
| **Part 2** | [`part-2-cve-fixtures/`](./part-2-cve-fixtures/README.md) | Build a pull-request eval fixture from a post-cutoff CVE (+ 10 reference fixtures & 2 clean controls) |
| **Part 3** | [`part-3-running-evals/`](./part-3-running-evals/README.md) | Trace a tool-calling security agent in Arize Phoenix and build a 3-check eval |

## Prerequisites

| Tool | Required? | Used in | Notes |
| --- | --- | --- | --- |
| **Node.js >= 22.18** + `npm` | Required | Parts 1–3 | Native TypeScript (`nvm install 22`, `brew install node@22`, or [nodejs.org](https://nodejs.org/)) |
| **git**, **curl**, **tar** | Required | Parts 1–2 | Usually pre-installed on macOS/Linux/WSL |
| **Docker** (`docker compose`) | Recommended | Part 3 | Runs local Phoenix trace viewer (~1.5 GB, no login). **No Docker?** Set `TRACING=off` in `part-3-running-evals/.env`. |

## Before the workshop (run on good Wi-Fi)

```bash
git clone https://github.com/dam-secure-external/ai-engineer-syd2026.git
cd ai-engineer-syd2026

./scripts/preflight.sh    # check what's missing (plain bash, works before Node/Docker)
./scripts/setup.sh        # interactive checklist: Space to toggle, Enter for recommended defaults
```

*Defaults install npm packages for all 3 parts, create `.env` files, and pull the Phoenix Docker image; the 12 optional Part 2 reference repos stay off unless you toggle them on (`--yes` accepts defaults non-interactively; `--skip-docker` skips Phoenix; on Windows run `.sh` scripts in Git Bash or WSL).*

## On the day

Once we share the workshop Gemini API key in the room (also available in the [AI Engineer API Keys doc](https://docs.google.com/document/d/12ojn0IZPVfXfCnKZcrLr3Ah7kle0aqQdwIMtEOVCnlM)):

```bash
./scripts/set-key.sh           # writes GOOGLE_GENERATIVE_AI_API_KEY to all 3 .env files (hidden prompt)
npm run phoenix:up             # starts Phoenix at http://localhost:6006 (skip if TRACING=off)
./scripts/preflight.sh --live  # verifies your key answers and Phoenix is reachable

cd part-1-find-or-remember     # move into Part 1 to begin
```

**Start here → [Part 1: Find or remember?](./part-1-find-or-remember/README.md)** (then continue to [Part 2](./part-2-cve-fixtures/README.md) and [Part 3](./part-3-running-evals/README.md)).

## Root shortcuts & fallbacks

- **Shortcuts:** `npm run setup`, `npm run preflight`, `npm run preflight:live`, `npm run set-key`, `npm run prepare-fixtures`, `npm run phoenix:pull`, `npm run phoenix:up`, `npm run phoenix:down`.
- **No Docker / no key:** Set `TRACING=off` and/or `MODEL=mock` in `part-3-running-evals/.env`. Part 2 runs offline except step 2 (`recognise`).
- **Bring your own keys:** Parts 1 & 2 also accept `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` in `.env`.
