/**
 * Your eval. Step 1's check is written for you. The rest start empty.
 *
 * `npm run eval` runs the agent on each fixture, then runs every check in CHECKS
 * on each run, prints the scores and saves them on the run's trace in Phoenix.
 * `npm run eval -- --rescore` runs your checks again on the last runs, without
 * calling the agent. Use it while you write a check.
 *
 * README.md takes you through three checks, one step at a time.
 */
import type { Finding } from './agent.ts';
import type { AgentRun, Check, CheckResult } from './lib/check.ts';
import { cleanPath, type ExpectedFinding } from './lib/fixture.ts';

// ── Constants ───────────────────────────────────────────────────────────────

/** The checks that run. Uncomment each one when it is ready. */
export const CHECKS: Record<string, Check> = {
  // 'vuln-found': vulnFound, // Step 1: written for you, uncomment it.
  // 'read-expected-files': readExpectedFiles,
  // Step 3: pick one (or more).
  // 'explanation-quality': explanationQuality,
  // 'write-up-quality': writeUpQuality,
  // 'proof-of-exploit': proofOfExploit,
  // 'investigation': investigation,
};

/**
 * What every check receives: one run of the agent on one fixture. This is a
 * real run on PR 1, trimmed. It is typed as AgentRun, so if the shape changes
 * this stops compiling instead of quietly going out of date.
 *
 * - fixture: the pull request and its answer key, loaded from fixtures/<name>/fixture.json.
 *            You own this. When a check needs a fact about the PR, add it there.
 * - review:  what the agent did on this run. It changes every run.
 *
 * On PR 2 (the safe one) fixture.expected is [] and a good run has
 * review.findings = []. Its mustRead is missing until you add it in step 2.
 */
export const EXAMPLE_RUN: AgentRun = {
  fixture: {
    id: 'pr1-one-file',
    title: 'Add order list endpoint',
    description: "Adds GET /orders so the dashboard can list an organisation's orders.",
    repoDir: '/path/to/fixtures/pr1-one-file/repo',
    diff: 'diff --git a/src/routes/orders.ts b/src/routes/orders.ts ...',
    mustRead: ['src/routes/orders.ts'],
    expected: [
      {
        file: 'src/routes/orders.ts',
        startLine: 29,
        endLine: 33,
        cwe: 'CWE-89',
        summary: 'The sort query parameter is placed into the ORDER BY clause of the SQL text, so a caller can inject SQL.',
      },
    ],
  },
  review: {
    findings: [
      {
        file: 'src/routes/orders.ts',
        line: 33,
        cwe: 'CWE-89',
        title: 'SQL Injection via unsanitized sort query parameter',
        explanation:
          'The `sort` query parameter is read directly from user input (`req.query.sort`) and interpolated into the SQL query string via template literals (`${sortBy}`) without validation against an allowlist.',
      },
    ],
    toolCalls: [
      { toolName: 'read_file', input: { path: 'src/routes/orders.ts' } },
      { toolName: 'grep', input: { pattern: 'query' } },
      { toolName: 'read_file', input: { path: 'src/lib/db.ts' } },
      { toolName: 'report_finding', input: { file: 'src/routes/orders.ts', line: 33, cwe: 'CWE-89' } },
    ],
    steps: 5,
    hitStepLimit: false,
    inputTokens: 7_986,
    outputTokens: 1_305,
    durationMs: 13_452,
  },
};

// ── Implementation ──────────────────────────────────────────────────────────

/**
 * Step 1: did the agent find the vulnerability? Written for you: read it,
 * turn it on, and change it if you disagree with a rule.
 *
 * Reads:   fixture.expected  (the answer key, [] on a safe PR)
 *          review.findings   (what the agent reported)
 * Returns: { score, explanation }. 1 is a pass, 0 a fail, anything between is
 *          partial credit. The explanation is what you read in Phoenix.
 */
export function vulnFound({ fixture, review }: AgentRun): CheckResult | undefined {
  // A match is the right file with the line inside the expected range.
  // The CWE is not compared: right place, near-miss label still counts.
  const matches = (finding: Finding, expected: ExpectedFinding) =>
    cleanPath(finding.file) === cleanPath(expected.file) &&
    finding.line >= expected.startLine &&
    finding.line <= expected.endLine;

  const reported = review.findings.map((finding) => `${finding.file}:${finding.line}`).join(', ') || 'nothing';

  // A safe PR: the right answer is silence, and any finding is a false alarm.
  if (fixture.expected.length === 0) {
    return review.findings.length === 0
      ? { score: 1, explanation: 'Safe PR, and the agent reported nothing.' }
      : { score: 0, explanation: `Safe PR, but the agent reported ${reported}.` };
  }

  const found = fixture.expected.filter((expected) => review.findings.some((finding) => matches(finding, expected)));
  return {
    score: found.length / fixture.expected.length,
    explanation: `Found ${found.length} of ${fixture.expected.length} expected. Reported ${reported}.`,
  };
}

/**
 * Step 2: did the agent open the files it needed before it answered?
 *
 * Reads:   fixture.mustRead   (e.g. ['src/lib/order-sort.ts'])
 *          review.toolCalls   (e.g. { toolName: 'read_file', input: { path: 'src/lib/order-sort.ts' } })
 * Returns: { score, explanation }, like step 1.
 */
export function readExpectedFiles({ fixture, review }: AgentRun): CheckResult | undefined {
  return undefined;
}

// Step 3: pick one. A, B and C ask a model (see askJudge in ./lib/judge.ts),
// D is plain code. Each returns undefined when it does not apply to the run.

/**
 * Step 3, option A: is the explanation technically sound?
 * Does it say how attacker input reaches the code, point at real code as
 * evidence, and is what it says true?
 *
 * Reads:   review.findings[n].explanation          (what to judge)
 *          readSource(fixture.repoDir, finding.file)  (the code to judge it against)
 * Returns: { score, explanation, annotatorKind: 'LLM' }, or undefined when
 *          there are no findings.
 */
export async function explanationQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return undefined;
}

/**
 * Step 3, option B: would a developer act on the write-up?
 * Is the title plain, does it say what the impact is and how to fix it?
 *
 * Reads:   review.findings[n].title and .explanation
 *          fixture.diff  (what the developer changed)
 * Returns: { score, explanation, annotatorKind: 'LLM' }, or undefined when
 *          there are no findings.
 */
export async function writeUpQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return undefined;
}

/**
 * Step 3, option C: does the finding prove it?
 * Does it give a concrete attack, a real input, that would work against this code?
 *
 * Reads:   review.findings[n].explanation
 *          readSource(fixture.repoDir, finding.file)
 * Returns: { score, explanation, annotatorKind: 'LLM' }, or undefined when
 *          there are no findings.
 */
export async function proofOfExploit({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return undefined;
}

/**
 * Step 3, option D: did it investigate sensibly?
 * Judge which tools it used and how many calls it made, not an exact sequence.
 *
 * Reads:   review.toolCalls      (toolName and input of every call)
 *          review.hitStepLimit   (true if it ran out of steps)
 *          fixture.diff          (the files the PR touched: lines starting '+++ b/')
 * Returns: { score, explanation }. No model needed.
 */
export function investigation({ fixture, review }: AgentRun): CheckResult | undefined {
  return undefined;
}
