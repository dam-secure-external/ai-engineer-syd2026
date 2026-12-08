/**
 * Step 1: one LLM call.
 *
 * We send a pull request diff and ask for a security review.
 * Everything we know about what happened is what we print at the end.
 */
import { generateText } from 'ai';
import { loadFixture } from '../lib/fixture.ts';
import { DEFAULT_MODEL, getModel } from '../lib/model.ts';
import { startSpinner, style } from '../lib/spinner.ts';

const fixture = loadFixture(process.argv[2] ?? 'fixtures/pr1-one-file');
console.log(`${style.bold('Step 1 — Single LLM call')} ${style.dim(`(${fixture.id} · ${DEFAULT_MODEL}, no tools, no tracing)`)}`);

const started = Date.now();
const spinner = startSpinner(`Waiting for ${DEFAULT_MODEL}…`);
let result;
try {
  result = await generateText({
    model: getModel(),
    instructions: 'You are a security reviewer. Report vulnerabilities this pull request introduces.',
    prompt: `Review this pull request.\n\nTitle: ${fixture.title}\n\n${fixture.diff}`,
  });
} finally {
  spinner.stop();
}

console.log(result.text);
console.log(
  `\n${DEFAULT_MODEL} · ${Date.now() - started} ms · ${result.usage.inputTokens} tokens in · ${result.usage.outputTokens} tokens out`
);
