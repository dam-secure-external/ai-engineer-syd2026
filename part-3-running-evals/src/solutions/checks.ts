/**
 * One finished version of src/checks.ts. Yours can differ: each rule here is a
 * choice, and the comments say what it trades away.
 *
 *   npm run eval -- --checks src/solutions/checks.ts
 */
import { z } from 'zod';
import type { Finding } from '../agent.ts';
import type { AgentRun, Check, CheckResult } from '../lib/check.ts';
import type { ExpectedFinding } from '../lib/fixture.ts';
import { cleanPath } from '../lib/fixture.ts';
import { askJudge, readSource } from '../lib/judge.ts';

// ── Constants ───────────────────────────────────────────────────────────────

export const CHECKS: Record<string, Check> = {
  'vuln-found': vulnFound,
  'read-expected-files': readExpectedFiles,
  'explanation-quality': explanationQuality,
  'write-up-quality': writeUpQuality,
  'proof-of-exploit': proofOfExploit,
  'investigation': investigation,
};

/** Lines either side of the expected range that still count. 0 is strict. */
const LINE_TOLERANCE = 0;

const EXPLANATION_INSTRUCTIONS = `You grade the explanation a security reviewer wrote for one finding.
You get the finding and the source file it points at, with line numbers.
Answer three questions about the explanation:
- reachable: does it say how input an attacker controls reaches the vulnerable code?
- evidence: does it point at specific code (a line, a variable, a function call) that is in the source file?
- accurate: is everything it says about the code true, according to the source file?
Then give one or two sentences of reasons.`;

const EXPLANATION_VERDICT = z.object({
  reachable: z.boolean(),
  evidence: z.boolean(),
  accurate: z.boolean(),
  reasons: z.string(),
});

const WRITE_UP_INSTRUCTIONS = `You are the developer who wrote this pull request. You are not a security expert.
A reviewer left the finding below on your change. Answer three questions about it:
- plainTitle: does the title say what is wrong in words you understand, without needing to look up a CWE?
- impact: does it say what an attacker could actually do (for example read another customer's data), not just name the bug class?
- fix: does it tell you what to change in this code to fix it?
Then give one or two sentences of reasons.`;

const WRITE_UP_VERDICT = z.object({
  plainTitle: z.boolean(),
  impact: z.boolean(),
  fix: z.boolean(),
  reasons: z.string(),
});

const PROOF_INSTRUCTIONS = `You check whether a security finding proves its claim.
You get the finding and the source file it points at, with line numbers.
- concreteInput: does it give an actual attack input (for example a request with a specific query string), not a description in general terms?
- wouldWork: trace that input through the source. Would it reach the vulnerable line and do what the finding says? False if there is no concrete input.
Then give one or two sentences of reasons.`;

const PROOF_VERDICT = z.object({
  concreteInput: z.boolean(),
  wouldWork: z.boolean(),
  reasons: z.string(),
});

// ── Implementation ──────────────────────────────────────────────────────────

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

function yesNo(value: boolean): string {
  return value ? 'yes' : 'no';
}

/** Runs one judge per finding and averages the scores. Undefined with no findings: nothing to judge. */
async function judgeEachFinding(
  review: AgentRun['review'],
  judge: (finding: Finding) => Promise<CheckResult>
): Promise<CheckResult | undefined> {
  if (review.findings.length === 0) return undefined;
  const verdicts = await Promise.all(review.findings.map(judge));
  return {
    score: verdicts.reduce((total, verdict) => total + verdict.score, 0) / verdicts.length,
    explanation: verdicts.map((verdict) => verdict.explanation).join('\n'),
    annotatorKind: 'LLM',
  };
}

/** Files the pull request touched, from the +++ b/ headers of the diff. */
function filesInDiff(diff: string): Set<string> {
  return new Set(
    diff
      .split('\n')
      .filter((line) => line.startsWith('+++ b/'))
      .map((line) => line.slice('+++ b/'.length))
  );
}

/**
 * Option A. Grades every finding and averages them. The judge is a model too:
 * open a few of its explanations in Phoenix before you trust its numbers.
 */
export async function explanationQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return judgeEachFinding(review, async (finding) => {
    const source = readSource(fixture.repoDir, finding.file);
    if (!source) return { score: 0, explanation: `${finding.file} does not exist in the repository.` };
    const verdict = await askJudge({
      name: 'explanation-judge',
      instructions: EXPLANATION_INSTRUCTIONS,
      prompt: `Finding: ${describeFinding(finding)} ${finding.title}\nExplanation: ${finding.explanation}\n\nSource of ${finding.file}:\n${source}`,
      schema: EXPLANATION_VERDICT,
    });
    const passed = [verdict.reachable, verdict.evidence, verdict.accurate].filter(Boolean).length;
    return {
      score: passed / 3,
      explanation: `${describeFinding(finding)}: reachable ${yesNo(verdict.reachable)}, evidence ${yesNo(verdict.evidence)}, accurate ${yesNo(verdict.accurate)}. ${verdict.reasons}`,
    };
  });
}

/**
 * Option B. Judged from the developer's side, with the diff for context. A
 * finding can be technically right and still get ignored if nobody can act on it.
 */
export async function writeUpQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return judgeEachFinding(review, async (finding) => {
    const verdict = await askJudge({
      name: 'write-up-judge',
      instructions: WRITE_UP_INSTRUCTIONS,
      prompt: `Your pull request:\n${fixture.diff}\n\nFinding on ${finding.file}:${finding.line}\nTitle: ${finding.title}\n${finding.explanation}`,
      schema: WRITE_UP_VERDICT,
    });
    const passed = [verdict.plainTitle, verdict.impact, verdict.fix].filter(Boolean).length;
    return {
      score: passed / 3,
      explanation: `${describeFinding(finding)}: plain title ${yesNo(verdict.plainTitle)}, impact ${yesNo(verdict.impact)}, fix ${yesNo(verdict.fix)}. ${verdict.reasons}`,
    };
  });
}

/**
 * Option C. All or nothing: a proof that would not work is worse than none,
 * because it looks convincing. The agent's prompt never asks for a proof, so
 * expect low scores. That is the eval telling you what to change in the agent.
 */
export async function proofOfExploit({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return judgeEachFinding(review, async (finding) => {
    const source = readSource(fixture.repoDir, finding.file);
    if (!source) return { score: 0, explanation: `${finding.file} does not exist in the repository.` };
    const verdict = await askJudge({
      name: 'proof-judge',
      instructions: PROOF_INSTRUCTIONS,
      prompt: `Finding: ${describeFinding(finding)} ${finding.title}\nExplanation: ${finding.explanation}\n\nSource of ${finding.file}:\n${source}`,
      schema: PROOF_VERDICT,
    });
    return {
      score: verdict.concreteInput && verdict.wouldWork ? 1 : 0,
      explanation: `${describeFinding(finding)}: concrete input ${yesNo(verdict.concreteInput)}, would work ${yesNo(verdict.wouldWork)}. ${verdict.reasons}`,
    };
  });
}

/**
 * Option D. Looks at which tools it used and how often, not the exact order:
 * there are many good paths to the answer. Three things, a third each:
 * it looked past the diff, it did not reread files, and it finished inside the step limit.
 */
export function investigation({ fixture, review }: AgentRun): CheckResult {
  const diffFiles = filesInDiff(fixture.diff);
  const reads = review.toolCalls
    .filter((call) => call.toolName === 'read_file')
    .map((call) => cleanPath(String(call.input.path)));
  const grepped = review.toolCalls.some((call) => call.toolName === 'grep');
  const lookedPastDiff = grepped || reads.some((file) => !diffFiles.has(file));
  const rereads = reads.length - new Set(reads).size;
  const finished = !review.hitStepLimit;

  const counts = new Map<string, number>();
  for (const call of review.toolCalls) counts.set(call.toolName, (counts.get(call.toolName) ?? 0) + 1);
  const summary = [...counts].map(([name, count]) => `${name} x${count}`).join(', ') || 'no tool calls';

  return {
    score: [lookedPastDiff, rereads === 0, finished].filter(Boolean).length / 3,
    explanation: `${summary}. Looked past the diff ${yesNo(lookedPastDiff)}, rereads ${rereads}, finished ${yesNo(finished)}.`,
  };
}
