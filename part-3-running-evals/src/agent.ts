/**
 * The security review agent: a model, a prompt, three tools and a loop.
 * This is the "harness" the rest of the workshop measures.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { generateText, isStepCount, tool } from 'ai';
import { z } from 'zod';
import type { Fixture } from './lib/fixture.ts';
import { getModel } from './lib/model.ts';

// ── Types ───────────────────────────────────────────────────────────────────

/** One vulnerability the agent reported. */
export interface Finding {
  file: string;
  line: number;
  cwe: string;
  title: string;
  explanation: string;
}

/** One tool call the agent made, in the order it made them. */
export interface ToolCallRecord {
  toolName: string;
  input: Record<string, unknown>;
}

export interface ReviewResult {
  findings: Finding[];
  toolCalls: ToolCallRecord[];
  /** Number of model calls the loop made. */
  steps: number;
  /** True when the step limit ended the run before the model said it was done. */
  hitStepLimit: boolean;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

// ── Constants ───────────────────────────────────────────────────────────────

const MAX_STEPS = 12;
const MAX_GREP_MATCHES = 40;
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'build', 'vendor']);
/** Larger files are skipped by grep: they are almost always bundles or data, and slow every search. */
const MAX_GREP_FILE_BYTES = 500_000;

const INSTRUCTIONS = `You are a security reviewer for pull requests.

Find vulnerabilities that this pull request introduces. Ignore style and pre-existing issues.
Use read_file and grep to check how the changed code is used before you decide.
Call report_finding once for each vulnerability, with the exact file and line where it happens.
When you have reported everything, reply with the single word DONE.`;

// ── Implementation ──────────────────────────────────────────────────────────

/** Resolves a model-supplied path and refuses anything outside the repository. */
function pathInsideRepo(repoDir: string, path: string): string {
  const root = resolve(repoDir);
  const target = resolve(root, path);
  if (target !== root && !target.startsWith(root + sep)) {
    throw new Error(`Path is outside the repository: ${path}`);
  }
  return target;
}

function listFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    if (SKIPPED_DIRECTORIES.has(name)) return [];
    const path = join(directory, name);
    const stats = statSync(path);
    if (stats.isDirectory()) return listFiles(path);
    return stats.size <= MAX_GREP_FILE_BYTES ? [path] : [];
  });
}

function reviewTools(repoDir: string, findings: Finding[]) {
  return {
    read_file: tool({
      description: 'Read a file from the repository, with line numbers.',
      inputSchema: z.object({ path: z.string().describe('Path relative to the repository root') }),
      execute: async ({ path }) =>
        readFileSync(pathInsideRepo(repoDir, path), 'utf8')
          .split('\n')
          .map((line, index) => `${index + 1}: ${line}`)
          .join('\n'),
    }),
    grep: tool({
      description: 'Search every file in the repository for a regular expression.',
      inputSchema: z.object({ pattern: z.string().describe('JavaScript regular expression') }),
      execute: async ({ pattern }) => {
        const expression = new RegExp(pattern);
        const matches: string[] = [];
        for (const file of listFiles(repoDir)) {
          for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries()) {
            if (expression.test(line)) matches.push(`${relative(repoDir, file)}:${index + 1}: ${line.trim()}`);
          }
        }
        return matches.length > 0 ? matches.slice(0, MAX_GREP_MATCHES).join('\n') : 'No matches.';
      },
    }),
    report_finding: tool({
      description: 'Report one vulnerability introduced by the pull request.',
      inputSchema: z.object({
        file: z.string().describe('Path relative to the repository root'),
        line: z.number().int().describe('Line number in the new version of the file'),
        cwe: z.string().describe('CWE identifier, for example CWE-79'),
        title: z.string(),
        explanation: z.string().describe('How an attacker reaches and exploits it'),
      }),
      execute: async (finding) => {
        findings.push(finding);
        return 'Recorded.';
      },
    }),
  };
}

/** Runs the agent once on one fixture and returns what it reported. */
export async function reviewPullRequest(fixture: Fixture, modelName?: string): Promise<ReviewResult> {
  const findings: Finding[] = [];
  const started = Date.now();
  const result = await generateText({
    model: getModel(modelName),
    instructions: INSTRUCTIONS,
    prompt: `Review this pull request.\n\nTitle: ${fixture.title}\n${fixture.description}\n\n${fixture.diff}`,
    tools: reviewTools(fixture.repoDir, findings),
    stopWhen: isStepCount(MAX_STEPS),
    telemetry: { functionId: 'security-review' },
  });
  return {
    findings,
    toolCalls: result.steps.flatMap((step) =>
      step.toolCalls.map((call) => ({ toolName: call.toolName, input: call.input as Record<string, unknown> }))
    ),
    steps: result.steps.length,
    hitStepLimit: result.stoppedBy === 'stop-condition',
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
    durationMs: Date.now() - started,
  };
}
