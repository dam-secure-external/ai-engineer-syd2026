/**
 * Step 2: the same call, traced.
 *
 * The call itself does not change. We add an OpenTelemetry exporter that points
 * at Phoenix, and tell the AI SDK to emit spans. Open http://localhost:6006 to
 * see the prompt, the answer, the tokens and the latency without printing any of it.
 */
import { OpenTelemetry } from '@ai-sdk/otel';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { generateText, registerTelemetry } from 'ai';
import { loadFixture } from '../lib/fixture.ts';
import { DEFAULT_MODEL, getModel } from '../lib/model.ts';
import { startSpinner, style } from '../lib/spinner.ts';

// ── New in this step: where spans go ────────────────────────────────────────

const tracingEnabled = process.env.TRACING !== 'off';

const tracerProvider = new NodeTracerProvider({
  resource: resourceFromAttributes({ 'openinference.project.name': 'security-agent' }),
  spanProcessors: tracingEnabled
    ? [new BatchSpanProcessor(new OTLPTraceExporter({ url: 'http://localhost:6006/v1/traces' }))]
    : [],
});
if (tracingEnabled) {
  tracerProvider.register();
  registerTelemetry(new OpenTelemetry());
}

// ── Unchanged from step 1 ───────────────────────────────────────────────────

const fixture = loadFixture(process.argv[2] ?? 'fixtures/pr1-one-file');
console.log(`${style.bold('Step 2 — Single LLM call + Phoenix tracing')} ${style.dim(`(${fixture.id} · ${DEFAULT_MODEL})`)}`);

const spinner = startSpinner(`Waiting for ${DEFAULT_MODEL}…`);
let result;
try {
  result = await generateText({
    model: getModel(),
    instructions: 'You are a security reviewer. Report vulnerabilities this pull request introduces.',
    prompt: `Review this pull request.\n\nTitle: ${fixture.title}\n\n${fixture.diff}`,
    telemetry: { functionId: 'step-2-single-call' },
  });
} finally {
  spinner.stop();
}

console.log(result.text);

// ── New in this step: send the spans before the script exits ────────────────

if (!tracingEnabled) {
  console.log('\nTracing is off (TRACING=off).');
} else {
  try {
    await tracerProvider.forceFlush();
    console.log('\nTrace sent. Open http://localhost:6006 and pick the security-agent project.');
  } catch {
    console.warn('\nTrace was not sent to http://localhost:6006. Is Phoenix running? (Or set TRACING=off.)');
  }
}
