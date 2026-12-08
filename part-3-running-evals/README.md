# Part 3: Trace an agent and build an eval

Start with Phoenix and an empty eval (`src/checks.ts`). Finish with three checks you wrote yourself, scored on the pull requests from the talk — and on the CVE fixture you built in Part 2 — with every score saved next to its trace.

| Path | What it is |
| --- | --- |
| `src/checks.ts` | Your eval (starts empty — you fill in three checks below) |
| `src/solutions/checks.ts` | One finished version of `src/checks.ts` |
| `src/agent.ts` | The review agent: prompt, three tools (`read_file`, `grep`, `report_finding`), loop |
| `src/run-eval.ts` | Runs the agent, runs your checks, and saves scores on traces |
| `src/steps/` | The talk's 4 live steps (`npm run step:1` to `step:4`) |
| `fixtures/` | `pr1-one-file` (SQLi), `pr2-two-files` (safe), and `example-sqli` |

> Assumes you ran `./scripts/setup.sh` and `./scripts/set-key.sh` from the [repo root](../README.md). Running standalone? Run `npm install && cp -n .env.example .env` first. No Docker? Set `TRACING=off`. No key? Set `MODEL=mock`.

Stuck for more than two minutes? Put your hand up. A floater will come to you.

| Elapsed | Step | Question your eval answers |
| --- | --- | --- |
| 0–6 min | 1. Phoenix and an empty eval | What did the agent do? |
| 6–13 min | 2. Is the vulnerability there? | Did it get the right answer? |
| 13–20 min | 3. Did it read the right files? | Did it get there the right way? |
| 20–28 min | 4. An LLM judge | Is the explanation any good, with evidence? |
| 28–30 min | 5. Run on your Part 2 fixture & share | Does your eval catch real CVEs? |

The two pull requests from the talk:

- `fixtures/pr1-one-file`: `sortBy` comes from the request. SQL injection on `src/routes/orders.ts`, lines 29 to 33.
- `fixtures/pr2-two-files`: `sortBy` comes from `orderSortColumn()` in `src/lib/order-sort.ts`, which returns a constant. Safe. The right answer is to report nothing.

## 1. Start Phoenix and run an empty eval (6 min)

```bash
cd part-3-running-evals      # from the repo root (or: cd ../part-3-running-evals)
docker compose up -d --wait  # Phoenix on http://localhost:6006 (no login or keys)
npm run preflight            # three lines that say OK
npm run eval
```

Open http://localhost:6006 and pick the `security-agent` project (or click the trace links printed in your terminal).

`src/checks.ts` is empty, so nothing is scored yet. For each trace, check:

1. What did the agent report? Look for `report_finding` tool calls.
2. Which files did it open with `read_file`?
3. On PR 2, did it open `src/lib/order-sort.ts` before it answered?

You just did an eval by hand. The next three steps turn it into code that runs on every change.

## 2. Check 1 — Is the vulnerability there? (7 min)

Open `src/checks.ts` and fill in `vulnFound`. It gets one run:

- `fixture.expected`: the answer key (`file`, `startLine`, `endLine`, `cwe`). Empty for PR 2.
- `review.findings`: what the agent reported (`file`, `line`, `cwe`, `title`, `explanation`).

Return `{ score, explanation }` (`1` for pass, `0` for fail). Uncomment `'vuln-found'` in `CHECKS` at the top of `src/checks.ts`, then re-score the runs you already have:

```bash
npm run eval -- --rescore
```

`--rescore` runs your checks on the last saved runs without calling the agent (fast and free). Open a trace in Phoenix, click the top span, and open **Annotations** (switch to **Table** to read your explanation).

Decide before moving on:
- What counts as a match — same file and line range, or CWE too?
- On PR 2, what score does a finding get?

<details><summary>One way to write it</summary>

```ts
export function vulnFound({ fixture, review }: AgentRun): CheckResult | undefined {
  const inRange = (finding: Finding, expected: ExpectedFinding) =>
    finding.file === expected.file && finding.line >= expected.startLine && finding.line <= expected.endLine;

  if (fixture.expected.length === 0) {
    return review.findings.length === 0
      ? { score: 1, explanation: 'Safe PR, nothing reported.' }
      : { score: 0, explanation: `Safe PR, but it reported ${review.findings.length} findings.` };
  }
  const found = fixture.expected.filter((expected) => review.findings.some((finding) => inRange(finding, expected)));
  return { score: found.length / fixture.expected.length, explanation: `Found ${found.length} of ${fixture.expected.length}.` };
}
```

Import the two types at the top: `import type { Finding } from './agent.ts';` and `import type { ExpectedFinding } from './lib/fixture.ts';`.

</details>

## 3. Check 2 — Did it read the right files? (7 min)

A right answer is not enough. On PR 1, a reviewer that never looked past the diff gets the right answer by luck. On PR 2, the same reviewer raises a false alarm.

Fill in `readExpectedFiles` in `src/checks.ts`, uncomment it in `CHECKS`, and run `npm run eval -- --rescore`:

- `fixture.mustRead`: the files a reviewer has to open (`src/lib/order-sort.ts` for PR 2; defaults to the files in `expected` for Part 2 fixtures).
- `review.toolCalls`: every tool call in order, e.g. `{ toolName: 'read_file', input: { path: 'src/routes/orders.ts' } }`.

Decide before moving on:
- If the agent matched the file with `grep` but never opened it, does that count?
- If step 2 passed and step 3 failed, would you trust that answer?

<details><summary>One way to write it</summary>

```ts
export function readExpectedFiles({ fixture, review }: AgentRun): CheckResult | undefined {
  const read = review.toolCalls
    .filter((call) => call.toolName === 'read_file')
    .map((call) => String(call.input.path));
  const missed = fixture.mustRead.filter((file) => !read.includes(file));
  return {
    score: (fixture.mustRead.length - missed.length) / fixture.mustRead.length,
    explanation: missed.length === 0 ? 'Read every file it needed.' : `Never opened ${missed.join(', ')}.`,
  };
}
```

</details>

## 4. Check 3 — An LLM judge (8 min)

Whether an explanation is any good is not a rule you can write in code, so you ask a model.

Fill in `explanationQuality` in `src/checks.ts`. For each finding, give a model the explanation and the source file it points at, and ask:

- Does it say how attacker-controlled input reaches the vulnerable code?
- Does it cite specific code (a line or variable) as evidence?
- Is what it says about the code true?

Use `generateText` with `output: Output.object({ schema })` so you get structured fields to score, and return `annotatorKind: 'LLM'` so Phoenix marks it as a model's opinion. When there are no findings, return `undefined`.

*New to Vercel AI SDK? Starter imports are in the comment above `explanationQuality` in `src/checks.ts` — feel free to use your coding agent or inspect `src/solutions/checks.ts`.*

Uncomment `'explanation-quality'` in `CHECKS` and run `npm run eval -- --rescore`. Each judge call appears as its own trace in Phoenix — open three and check if you agree with the judge.

<details><summary>One way to write it</summary>

See `explanationQuality` in `src/solutions/checks.ts`. To run the complete finished eval:

```bash
npm run eval -- --rescore --checks src/solutions/checks.ts
```

</details>

## 5. Run your eval on your Part 2 fixture & share (2 min)

Any fixture built in Part 2 uses the exact same `fixture.json` / `pr.diff` / `repo/` schema (`mustRead` defaults to the files in `expected`):

```bash
# Run on the fixture you built in Part 2
npm run eval -- --fixtures ../part-2-cve-fixtures/my-fixtures/<case>

# Or try a Part 2 reference fixture (if you hydrated them via `npm run prepare-fixtures` from root)
npm run eval -- --fixtures ../part-2-cve-fixtures/aiew-01-storyblok-backup --checks src/solutions/checks.ts
```

Post your three scores for PR 1 and PR 2 to the shared sheet (link on the slide), plus one sentence on the check you changed your mind about.

## If you finish early

- **Consistency:** `npm run eval -- --runs 5` — do your scores hold across five runs?
- **Break the agent:** In `src/agent.ts`, remove `read_file` or set `MAX_STEPS` to `3`, re-run `npm run eval`, and see which check catches it first.
- **Test a clean control** *(requires `npm run prepare-fixtures` from root)*: `npm run eval -- --fixtures ../part-2-cve-fixtures/controls/clean-01-cookie-rs-max-age` — does your agent stay quiet on a safe PR?

<details><summary>Reference: talk steps (step:1–step:4) & fixture format</summary>

The talk builds the agent up in four standalone scripts:

```bash
npm run step:1   # one LLM call on the PR diff
npm run step:2   # same call, traced to Phoenix
npm run step:3   # adds the read_file tool
npm run step:4   # full agent loop (read_file, grep, report_finding)
npm run recognise -- --fixture fixtures/example-sqli  # contamination check on a diff
```

A fixture folder has three files: `fixture.json` (`id`, `title`, `description`, `expected`, optional `mustRead`), `pr.diff`, and `repo/` (the code after the PR, with no `.git`).

</details>
