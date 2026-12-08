# Part 3: Trace an agent and build an eval

We have an agent that reviews pull requests for security bugs. In this exercise you'll build an eval for it: a set of checks that score what it does, with every score saved next to its trace in Phoenix.

An eval has two parts you edit:
- **Fixtures** (`fixtures/`): a pull request and its answer key.
- **Checks** (`src/checks.ts`): functions that score one run of the agent.

| Path | What it is |
| --- | --- |
| `src/checks.ts` | Your eval (Step 2's `vulnFound` is ready; includes `EXAMPLE_RUN` showing the data shape) |
| `src/solutions/checks.ts` | Finished versions of all checks, including all 4 Step 4 options |
| `src/lib/judge.ts` | Shared `askJudge` + `readSource` helpers for LLM-as-judge checks |
| `src/agent.ts` | The review agent: prompt, three tools (`read_file`, `grep`, `report_finding`), loop |
| `src/run-eval.ts` | Runs the agent, runs your checks, and saves scores on traces |
| `src/steps/` | The talk's 4 live steps (`npm run step:1` to `step:4`) |
| `fixtures/` | `pr1-one-file` (SQLi), `pr2-two-files` (safe), and `example-sqli` |

> Assumes you ran `./scripts/setup.sh` and `./scripts/set-key.sh` from the [repo root](../README.md). Running standalone? Run `npm install && cp -n .env.example .env` first. No Docker? Set `TRACING=off`. No key? Set `MODEL=mock`.

Stuck for more than two minutes? Put your hand up. A floater will come to you.

| Elapsed | Step | Question |
| --- | --- | --- |
| 0–6 min | 1. Look at the traces | What did the agent do? |
| 6–11 min | 2. Turn on a check | Did it find the bug? |
| 11–20 min | 3. Write a check & update the fixture | Did it read the right files? |
| 20–28 min | 4. Pick your own check | Is the review any good? |
| 28–30 min | 5. Run on your Part 2 fixture & share | Does your eval catch real CVEs? |

There are two pull requests. Both add the same endpoint with the same SQL:
- **PR 1** (`fixtures/pr1-one-file`): `sortBy` comes from the request. SQL injection on `src/routes/orders.ts` (lines 29–33).
- **PR 2** (`fixtures/pr2-two-files`): `sortBy` comes from `orderSortColumn()`, which always returns `'created_at'`. Safe — the agent should report nothing. You only know that if you open `src/lib/order-sort.ts`.

## 1. Look at the traces (6 min)

```bash
cd part-3-running-evals      # from the repo root (or: cd ../part-3-running-evals)
docker compose up -d --wait  # Phoenix on http://localhost:6006 (no login or keys)
npm run preflight            # should print three [OK] lines
npm run eval
```

This runs the agent on both PRs. It will say you have no checks yet — that's expected.

Open the two trace links printed in your terminal (or http://localhost:6006 → `security-agent`). For each trace, check:
1. What did the agent report? (`report_finding` calls)
2. Which files did it open? (`read_file` calls)
3. On PR 2, did it open `src/lib/order-sort.ts`?

You just ran an eval by hand. Now turn it into code.

## 2. Turn on a check (5 min)

Open `src/checks.ts`. `vulnFound` is already written — read it (and see `EXAMPLE_RUN` in the same file for a real `{ fixture, review }` object). It compares:
- `fixture.expected`: where the bug is (empty for PR 2).
- `review.findings`: what the agent reported.

Uncomment `'vuln-found'` in `CHECKS` at the top of `src/checks.ts`, then run:

```bash
npm run eval -- --rescore
```

`--rescore` re-runs your checks on the last saved runs without calling the agent (fast and free). In Phoenix, open a trace, click the top span, and open **Annotations** to read your score and explanation.

Think about:
- The check ignores the CWE. Should it? Try it and rescore.
- On PR 2, one wrong finding scores `0`. Is that fair?

## 3. Write a check & update the fixture (9 min)

Getting the right answer isn't enough. A lazy agent that only reads the diff gets PR 1 right by luck, then flags PR 2 by mistake.

**Write the check.** Fill in `readExpectedFiles` in `src/checks.ts`:
- `fixture.mustRead`: files the agent has to open.
- `review.toolCalls`: every tool call, e.g. `{ toolName: 'read_file', input: { path: 'src/routes/orders.ts' } }`.

Uncomment `'read-expected-files'` and run `npm run eval -- --rescore`.

**Update the fixture.** Open `fixtures/pr2-two-files/fixture.json`. Its `mustRead` lists `src/routes/orders.ts` and `src/lib/db.ts`, but is missing the file that proves PR 2 is safe! Add `"src/lib/order-sort.ts"` to `mustRead`:

```json
"mustRead": ["src/routes/orders.ts", "src/lib/db.ts", "src/lib/order-sort.ts"],
```

Rescore again. This is most of the work in a real eval: the check *and* the facts in the fixture it checks against.

Think about:
- If the agent found the file with `grep` but never opened it, does that count?
- Find a run that passed step 2 but failed step 3. Would you trust it?

<details><summary>One way to write <code>readExpectedFiles</code></summary>

```ts
export function readExpectedFiles({ fixture, review }: AgentRun): CheckResult | undefined {
  if (fixture.mustRead.length === 0) return undefined;
  const read = new Set(
    review.toolCalls
      .filter((call) => call.toolName === 'read_file')
      .map((call) => cleanPath(String(call.input.path)))
  );
  const missed = fixture.mustRead.filter((file) => !read.has(cleanPath(file)));
  return {
    score: (fixture.mustRead.length - missed.length) / fixture.mustRead.length,
    explanation:
      missed.length === 0
        ? `Read ${fixture.mustRead.join(', ')}.`
        : `Never opened ${missed.join(', ')}.`,
  };
}
```

</details>

## 4. Pick your own check (8 min)

Steps 2 and 3 check whether the agent got the right answer the right way — not whether the review is any good. Pick one option below (or invent your own):

| Option | Question | Function | How |
| --- | --- | --- | --- |
| **A. Explanation** | Is the reasoning right? | `explanationQuality` | Ask a model |
| **B. Write-up** | Could a developer fix it from this? | `writeUpQuality` | Ask a model |
| **C. Proof** | Does it show an attack that works? | `proofOfExploit` | Ask a model |
| **D. Investigation** | Did it look around sensibly? | `investigation` | Code |

- **A.** Does it explain how attacker input reaches the bug, cite real code, and get the code right?
- **B.** Read as the developer: is the title clear, and does it explain impact and how to fix it?
- **C.** Does it give a real working input/request? *(The agent wasn't asked for one, so expect low scores.)*
- **D.** Which tools did it use, did it look past the diff, did it re-read files, or hit `review.hitStepLimit`?

For A, B, or C, use `askJudge` and `readSource` from `src/lib/judge.ts` (ask yes/no questions rather than "score out of 10"):

```ts
import { z } from 'zod';
import { askJudge, readSource } from './lib/judge.ts';

export async function explanationQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  if (review.findings.length === 0) return undefined; // nothing to judge

  const finding = review.findings[0]; // start with one
  const source = readSource(fixture.repoDir, finding.file);

  const verdict = await askJudge({
    name: 'explanation-judge',
    instructions: 'TODO: your yes/no questions for the judge.',
    prompt: `Explanation: ${finding.explanation}\n\nSource of ${finding.file}:\n${source}`,
    schema: z.object({
      reachable: z.boolean(),
      evidence: z.boolean(),
      accurate: z.boolean(),
      reasons: z.string(),
    }),
  });

  // TODO: turn the answers into a score (0..1).
  return { score: 0, explanation: verdict.reasons, annotatorKind: 'LLM' };
}
```

Uncomment your check in `CHECKS` and run `npm run eval -- --rescore`. Each judge call appears as its own trace in Phoenix — inspect three and see if you agree with the judge.

<details><summary>Finished solutions (all four options)</summary>

All four checks are in `src/solutions/checks.ts`. To run them all on your saved runs:

```bash
npm run eval -- --rescore --checks src/solutions/checks.ts
```

</details>

## 5. Run on your Part 2 fixture & share (2 min)

Any fixture built in Part 2 plugs straight into Part 3 (`mustRead` defaults to the files in `expected`):

```bash
# Run on the fixture you built in Part 2
npm run eval -- --fixtures ../part-2-cve-fixtures/my-fixtures/<case>

# Or try a Part 2 reference fixture (if you hydrated them via `npm run prepare-fixtures` from root)
npm run eval -- --fixtures ../part-2-cve-fixtures/aiew-01-storyblok-backup --checks src/solutions/checks.ts
```

Post your scores for PR 1 and PR 2, which Step 4 option you picked, and one thing that surprised you to the shared sheet (link on the slide).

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
