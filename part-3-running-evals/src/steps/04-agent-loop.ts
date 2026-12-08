/**
 * Step 4: the full agent loop.
 *
 * Three tools (read_file, grep, report_finding), a step limit, and a prompt
 * that asks for structured findings. The agent lives in src/agent.ts.
 * In the trace, read top to bottom: what did it look at before it decided?
 */
import { reviewPullRequest } from '../agent.ts';
import { loadFixture } from '../lib/fixture.ts';
import { DEFAULT_MODEL } from '../lib/model.ts';
import { startSpinner, style } from '../lib/spinner.ts';
import { flushTracing, startTracing, traceUrl, withTrace } from '../lib/tracing.ts';

startTracing();

const fixture = loadFixture(process.argv[2] ?? 'fixtures/pr1-one-file');
console.log(`${style.bold('Step 4 — Full security review agent')} ${style.dim(`(${fixture.id} · ${DEFAULT_MODEL} · read_file, grep, report_finding)`)}`);

// One named trace per review, so every model call and tool call lands in one tree.
await withTrace(`review ${fixture.id}`, { input: fixture.title, tags: ['step-4'] }, async (traceId) => {
  const spinner = startSpinner(`Agent reviewing ${fixture.id}…`);
  let review;
  try {
    review = await reviewPullRequest(fixture);
  } finally {
    spinner.stop();
  }

  console.log(`${review.steps} model calls · ${review.durationMs} ms · ${review.inputTokens} tokens in`);
  console.log(review.findings.length > 0 ? review.findings : 'No findings reported.');
  console.log(`\nTrace: ${traceUrl(traceId) ?? 'tracing is off'}`);
});

await flushTracing();
