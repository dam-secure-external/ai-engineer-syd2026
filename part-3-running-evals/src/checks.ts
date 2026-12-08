/**
 * Your eval. It starts empty.
 *
 * `npm run eval` runs the agent on each fixture, then runs every check in CHECKS
 * on each run, prints the scores and saves them on the run's trace in Phoenix.
 * `npm run eval -- --rescore` runs your checks again on the last runs, without
 * calling the agent. Use it while you write a check.
 *
 * README.md takes you through three checks, one step at a time.
 */
import type { AgentRun, Check, CheckResult } from './lib/check.ts';

// ── Constants ───────────────────────────────────────────────────────────────

/** The checks that run. Add each one here when you have written it. */
export const CHECKS: Record<string, Check> = {
  // 'vuln-found': vulnFound,
  // 'read-expected-files': readExpectedFiles,
  // 'explanation-quality': explanationQuality,
};

// ── Implementation ──────────────────────────────────────────────────────────

/**
 * Step 1: is the vulnerability present in what the agent reported?
 *
 * fixture.expected is the answer key: file, startLine, endLine, cwe. It is empty
 * when the pull request is safe. review.findings is what the agent reported.
 */
export function vulnFound({ fixture, review }: AgentRun): CheckResult | undefined {
  return undefined;
}

/**
 * Step 2: did the agent open the files it needed before it answered?
 *
 * fixture.mustRead lists the files. review.toolCalls lists every tool call in
 * order, for example { toolName: 'read_file', input: { path: 'src/lib/db.ts' } }.
 */
export function readExpectedFiles({ fixture, review }: AgentRun): CheckResult | undefined {
  return undefined;
}

/**
 * Step 3: an LLM judge. Is each finding's explanation any good, and does it
 * point at real code as evidence?
 *
 * Each finding has an explanation. The code it points at is in fixture.repoDir.
 *
 * Helpful imports when you implement this:
 *   import { readFileSync } from 'node:fs';
 *   import { join } from 'node:path';
 *   import { generateText, Output } from 'ai';
 *   import { z } from 'zod';
 *   import { getModel } from './lib/model.ts';
 */
export async function explanationQuality({ fixture, review }: AgentRun): Promise<CheckResult | undefined> {
  return undefined;
}
