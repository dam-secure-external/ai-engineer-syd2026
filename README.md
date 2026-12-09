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
| **git**, **curl**, **tar** | Required | Parts 1–2 | Usually pre-installed on macOS/Linux; on Windows, Git for Windows includes all three ([see Windows](#windows)) |
| **Docker** (`docker compose`) | Recommended | Part 3 | Runs local Phoenix trace viewer (~1.5 GB, no login). **No Docker?** Set `TRACING=off` in `part-3-running-evals/.env`. |

### Windows

You don't need WSL. Use **Git Bash**, which comes with [Git for Windows](https://git-scm.com/downloads/win) and includes bash, curl and tar.

1. Install Git for Windows, Node.js 22.18+ (the Windows installer from [nodejs.org](https://nodejs.org/)) and, optionally, [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Open **Git Bash** from the Start menu and run the setup commands below there, including `./scripts/*.sh`. If the setup checklist doesn't respond to the keyboard, run `./scripts/setup.sh --yes` to accept the defaults.
3. Run the scripts themselves, not their `npm run` shortcuts. On Windows, npm runs scripts through `cmd.exe`, which can't run `.sh` files, so `npm run setup`, `preflight`, `preflight:live`, `set-key` and `prepare-fixtures` fail in every shell. The `phoenix:*` shortcuts, and every `npm run` command inside the part folders (`npm run review`, `npm run guide`, `npm run step:1`, …), work in Git Bash, PowerShell or cmd.
4. In Part 2, let `npm run guide` build the fixture for you. If you follow the manual git commands in the Part 2 README instead, run them in Git Bash, not PowerShell. Windows PowerShell saves `git show … > pr.diff` as UTF-16 and corrupts the bytes piped in `git archive … | tar -x …`.

If a script fails with `$'\r': command not found`, your checkout has Windows line endings. Delete the folder and clone again.

## Before the workshop (run on good Wi-Fi)

```bash
git clone https://github.com/dam-secure-external/ai-engineer-syd2026.git
cd ai-engineer-syd2026

./scripts/preflight.sh    # check what's missing (plain bash, works before Node/Docker)
./scripts/setup.sh        # interactive checklist: Space to toggle, Enter for recommended defaults
```

*Defaults install npm packages for all 3 parts, create `.env` files, and pull the Phoenix Docker image; the 12 optional Part 2 reference repos stay off unless you toggle them on (`--yes` accepts defaults non-interactively; `--skip-docker` skips Phoenix; on Windows, run the `.sh` scripts in Git Bash, [see Windows](#windows)).*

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
