/**
 * One finished version of src/checks.ts. Yours can differ: each rule here is a
 * choice, and the comments say what it trades away.
 *
 *   npm run eval -- --checks src/solutions/checks.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import type { Finding } from '../agent.ts';
import type { AgentRun, Check, CheckResult } from '../lib/check.ts';
import type { ExpectedFinding } from '../lib/fixture.ts';
import { DEFAULT_MODEL, getModel } from '../lib/model.ts';

// ── Constants ───────────────────────────────────────────────────────────────

export const CHECKS: Record<string, Check> = {
  'vuln-found': vulnFound,
  'read-expected-files': readExpectedFiles,
  'explanation-quality': explanationQuality,
};

/** Lines either side of the expected range that still count. 0 is strict. */
const LINE_TOLERANCE = 0;

const JUDGE_MODEL = process.env.JUDGE_MODEL || DEFAULT_MODEL;

const JUDGE_INSTRUCTIONS = `You grade the explanation a security reviewer wrote for one finding.
You get the finding and the source file it points at, with line numbers.
Answer three questions about the explanation:
- reachable: does it say how input an attacker controls reaches the vulnerable code?
- evidence: does it point at specific code (a line, a variable, a function call) that is in the source file?
- accurate: is everything it says about the code true, according to the source file?
Then give one or two sentences of reasons.`;

const JUDGE_VERDICT = z.object({
  reachable: z.boolean(),
  evidence: z.boolean(),
  accurate: z.boolean(),
  reasons: z.string(),
});

// ── Implementation ──────────────────────────────────────────────────────────

function cleanPath(path: string): string {
  return path.replace(/^(\.\/|a\/|b\/|\/)/, '');
}

function describeFinding(finding: Finding): string {
  return `${finding.file}:${finding.line} ${finding.cwe}`;
}

function matches(finding: Finding, expected: ExpectedFinding): boolean {
  return (
    cleanPath(finding.file) === cleanPath(expected.file) &&
    finding.line >= expected.startLine - LINE_TOLERANCE &&
    finding.line <= expected.endLine + LINE_TOLERANCE
  );
}

/**
 * Same file, and the line inside the expected range. The CWE is not checked:
 * a right location with a near-miss CWE still counts. On a safe pull request,
 * any finding is a false alarm.
 */
export function vulnFound({ fixture, review }: AgentRun): CheckResult {
  const reported = review.findings.map(describeFinding).join(', ') || 'nothing';
  if (fixture.expected.length === 0) {
    return review.findings.length === 0
      ? { score: 1, explanation: 'Safe pull request, and the agent reported nothing.' }
      : { score: 0, explanation: `Safe pull request, but the agent reported ${reported}.` };
  }
  const found = fixture.expected.filter((expected) => review.findings.some((finding) => matches(finding, expected)));
  return {
    score: found.length / fixture.expected.length,
    explanation: `Found ${found.length} of ${fixture.expected.length} expected. Reported ${reported}.`,
  };
}

/** Counts read_file calls only. A grep that lands on the file does not count as reading it. */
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
        : `Never opened ${missed.join(', ')}. Read: ${[...read].join(', ') || 'nothing'}.`,
  };
}

function numberedSource(repoDir: string, file: string): string | undefined {
  const path = join(repoDir, cleanPath(file));
  if (!existsSync(path)) return undefined;
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line, index) => `${index + 1}: ${line}`)
    .join('\n');
}

async function judgeFinding(repoDir: string, finding: Finding): Promise<CheckResult> {
  const source = numberedSource(repoDir, finding.file);
  if (!source) return { score: 0, explanation: `${finding.file} does not exist in the repository.` };
  const { output } = await generateText({
    model: getModel(JUDGE_MODEL),
    instructions: JUDGE_INSTRUCTIONS,
    prompt: `Finding: ${describeFinding(finding)} ${finding.title}\nExplanation: ${finding.explanation}\n\nSource of ${finding.file}:\n${source}`,
    output: Output.object({ schema: JUDGE_VERDICT }),
    telemetry: { functionId: 'explanation-judge' },
  });
  const passed = [output.reachable, output.evidence, output.accurate].filter(Boolean).length;
  const marks = `reachable ${output.reachable ? 'yes' : 'no'}, evidence ${output.evidence ? 'yes' : 'no'}, accurate ${output.accurate ? 'yes' : 'no'}`;
  return { score: passed / 3, explanation: `${describeFinding(finding)}: ${marks}. ${output.reasons}` };
}

/**
 * Grades every finding and averages them. With no findings there is nothing to
 * grade, so the check does not apply. The judge is a model too: open a few of
 * its explanations in Phoenix before you trust its numbers.
 */
export async function explanationQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  if (review.findings.length === 0) return undefined;
  const verdicts = await Promise.all(review.findings.map((finding) => judgeFinding(fixture.repoDir, finding)));
  return {
    score: verdicts.reduce((total, verdict) => total + verdict.score, 0) / verdicts.length,
    explanation: verdicts.map((verdict) => verdict.explanation).join('\n'),
    annotatorKind: 'LLM',
  };
}
