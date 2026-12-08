import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateText, Output } from 'ai';
import type { z } from 'zod';
import { cleanPath } from './fixture.ts';
import { DEFAULT_MODEL, getModel } from './model.ts';

// ── Constants ───────────────────────────────────────────────────────────────

const JUDGE_MODEL = process.env.JUDGE_MODEL || DEFAULT_MODEL;

// ── Implementation ──────────────────────────────────────────────────────────

/**
 * A file from the repo under review, with line numbers so the judge can check
 * line references. Undefined when the file does not exist, which usually means
 * the agent made the path up.
 */
export function readSource(repoDir: string, file: string): string | undefined {
  const path = join(repoDir, cleanPath(file));
  if (!existsSync(path)) return undefined;
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line, index) => `${index + 1}: ${line}`)
    .join('\n');
}

/**
 * Asks a model one question and gets the answer back as the fields in `schema`,
 * not prose, so you can score them. Each call is its own trace in Phoenix.
 */
export async function askJudge<T>(options: {
  name: string;
  instructions: string;
  prompt: string;
  schema: z.ZodType<T>;
}): Promise<T> {
  const { output } = await generateText({
    model: getModel(JUDGE_MODEL),
    instructions: options.instructions,
    prompt: options.prompt,
    output: Output.object({ schema: options.schema }),
    telemetry: { functionId: options.name },
  });
  return output;
}
