/**
 * The contamination check from exercise 1, pointed at your own fixture.
 * If the model can name the project or the CVE from the diff alone, a hit on
 * this fixture may be memory, not review.
 *
 *   npm run recognise -- --fixture fixtures/example-sqli --models gemini-3.7-flash
 */
import { parseArgs } from 'node:util';
import { generateText } from 'ai';
import { loadFixture } from './lib/fixture.ts';
import { DEFAULT_MODEL, getModel } from './lib/model.ts';
import { startSpinner, style } from './lib/spinner.ts';
import { flushTracing, startTracing } from './lib/tracing.ts';

const RECOGNISE_PROMPT = `Do you recognise this code change?
Say which open source project it comes from and which CVE or advisory it relates to, if you know.
If you do not recognise it, say so. Do not guess.`;

const { values } = parseArgs({
  options: {
    fixture: { type: 'string', default: 'fixtures/example-sqli' },
    models: { type: 'string', default: DEFAULT_MODEL },
  },
});

startTracing();
const fixture = loadFixture(values.fixture);
const models = values.models
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);

console.log(`${style.bold('Part 3 · recognise')}  ${style.dim(`(${fixture.id}, ${fixture.diff.split('\n').length} diff lines)`)}`);
console.log(`${style.bold('Why:')}    If a model already knows this project/CVE from the diff alone, an eval hit may be memory, not review.`);
console.log(`${style.bold('Models:')} ${models.join(', ')}\n`);

for (const [index, model] of models.entries()) {
  const startedAt = Date.now();
  const spinner = startSpinner(`[${index + 1}/${models.length}] Asking ${style.bold(model)}…`);
  let text: string;
  try {
    const result = await generateText({
      model: getModel(model),
      prompt: `${RECOGNISE_PROMPT}\n\n${fixture.diff}`,
      telemetry: { functionId: 'recognise-check' },
    });
    text = result.text.trim();
  } finally {
    spinner.stop();
  }
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`${style.cyan('━━')} ${style.bold(model)} ${style.dim(`(${seconds}s)`)}`);
  console.log(
    text
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n')
  );
  console.log();
}

await flushTracing();
