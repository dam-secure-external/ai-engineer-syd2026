/**
 * Step 3: give the model a tool.
 *
 * The diff shows what changed, not what the rest of the file does. With a
 * `read_file` tool the model can go and look. The trace now has three parts:
 * a model call that asks for the tool, the tool run, and a second model call
 * that reads the result.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateText, isStepCount, tool } from 'ai';
import { z } from 'zod';
import { loadFixture } from '../lib/fixture.ts';
import { DEFAULT_MODEL, getModel } from '../lib/model.ts';
import { startSpinner, style } from '../lib/spinner.ts';
import { flushTracing, startTracing } from '../lib/tracing.ts';

// Same setup as step 2, moved into src/lib/tracing.ts.
startTracing();

const fixture = loadFixture(process.argv[2] ?? 'fixtures/pr1-one-file');
console.log(`${style.bold('Step 3 — Single tool (read_file)')} ${style.dim(`(${fixture.id} · ${DEFAULT_MODEL})`)}`);

const spinner = startSpinner(`Running ${DEFAULT_MODEL} with read_file tool…`);
let result;
try {
  result = await generateText({
    model: getModel(),
    instructions:
      'You are a security reviewer. Read the changed file before you answer. Report vulnerabilities this pull request introduces.',
    prompt: `Review this pull request.\n\nTitle: ${fixture.title}\n\n${fixture.diff}`,
    // ── New in this step ──────────────────────────────────────────────────────
    tools: {
      read_file: tool({
        description: 'Read a file from the repository, with line numbers.',
        inputSchema: z.object({ path: z.string().describe('Path relative to the repository root') }),
        execute: async ({ path }) =>
          readFileSync(join(fixture.repoDir, path), 'utf8')
            .split('\n')
            .map((line, index) => `${index + 1}: ${line}`)
            .join('\n'),
      }),
    },
    // One model call is one step. Without this the run stops after the first tool call.
    stopWhen: isStepCount(8),
    telemetry: { functionId: 'step-3-tool-call' },
  });
} finally {
  spinner.stop();
}

console.log(result.text);
console.log(`\n${result.steps.length} steps:`);
for (const [index, step] of result.steps.entries()) {
  const calls = step.toolCalls.map((call) => `${call.toolName}(${JSON.stringify(call.input)})`);
  console.log(`  ${index + 1}. ${calls.length > 0 ? calls.join(', ') : 'final answer'}`);
}

await flushTracing();
console.log('\nTrace sent. Open http://localhost:6006 and pick the security-agent project.');
