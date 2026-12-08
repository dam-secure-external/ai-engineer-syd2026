import './env.ts';
import { OpenTelemetry } from '@ai-sdk/otel';
import { context, trace, type Span } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { registerTelemetry } from 'ai';

// ── Types ───────────────────────────────────────────────────────────────────

interface PendingScore {
  traceId: string;
  /** The trace's root span. Phoenix lists span scores, with their explanations, in the span's Annotations panel. */
  rootSpanId?: string;
  name: string;
  value: number;
  explanation?: string;
  /** CODE for a rule you wrote, LLM for a judge. Phoenix shows it next to the score. */
  annotatorKind: AnnotatorKind;
}

export type AnnotatorKind = 'CODE' | 'LLM';

// ── Constants ───────────────────────────────────────────────────────────────

const PHOENIX_BASE_URL = process.env.PHOENIX_BASE_URL || 'http://localhost:6006';
const PHOENIX_PROJECT = process.env.PHOENIX_PROJECT || 'security-agent';

export const TRACING_ENABLED = process.env.TRACING !== 'off';

// ── Implementation ──────────────────────────────────────────────────────────

let provider: NodeTracerProvider | undefined;
const pendingScores: PendingScore[] = [];

/**
 * Sends every AI SDK call to Phoenix as OpenTelemetry spans.
 * Phoenix is only the viewer: any OTLP endpoint (Langfuse, LangSmith, Jaeger) takes the same spans.
 */
export function startTracing(): void {
  if (!TRACING_ENABLED || provider) return;
  provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      'service.name': 'security-review-agent',
      'openinference.project.name': PHOENIX_PROJECT,
    }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${PHOENIX_BASE_URL}/v1/traces` }))],
  });
  provider.register();
  registerTelemetry(new OpenTelemetry());
}

/**
 * Spans are sent in batches. A script that exits without flushing loses its last trace.
 * Scores go after the spans, so a score never arrives for a trace Phoenix has not seen.
 */
export async function flushTracing(): Promise<void> {
  if (!TRACING_ENABLED) return;
  try {
    await provider?.forceFlush();
    const scores = pendingScores.splice(0);
    if (scores.length === 0) return;
    // Trace scores show in the trace header. Root span scores show in the Annotations panel, with the
    // explanation. A second score with the same name on the same trace or span replaces the first.
    await postAnnotations(
      'trace_annotations',
      scores.map((score) => ({ trace_id: score.traceId, ...annotation(score) }))
    );
    await postAnnotations(
      'span_annotations',
      scores.filter((score) => score.rootSpanId).map((score) => ({ span_id: score.rootSpanId, ...annotation(score) }))
    );
  } catch (error) {
    // A viewer that is down must not fail a run: the terminal output is still correct.
    console.warn(`\nTraces were not saved to ${PHOENIX_BASE_URL} (${describe(error)}). Is Phoenix running?`);
  }
}

function annotation({ name, value, explanation, annotatorKind }: PendingScore) {
  return { name, annotator_kind: annotatorKind, result: { score: value, explanation } };
}

async function postAnnotations(kind: 'trace_annotations' | 'span_annotations', data: object[]): Promise<void> {
  if (data.length === 0) return;
  const response = await fetch(`${PHOENIX_BASE_URL}/v1/${kind}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  if (!response.ok) throw new Error(`scores were rejected with HTTP ${response.status}`);
}

/**
 * Runs `work` inside one named trace, so every model call and tool call made
 * inside it lands in the same tree. `attributes` become filters in the viewer,
 * and what `work` returns becomes the output shown on the trace.
 */
export async function withTrace<T>(
  name: string,
  attributes: {
    input?: string;
    sessionId?: string;
    tags?: string[];
    metadata?: Record<string, string | number>;
  },
  work: (traceId: string | undefined, rootSpanId: string | undefined) => Promise<T>
): Promise<T> {
  if (!TRACING_ENABLED) return work(undefined, undefined);
  const tracer = trace.getTracer('workshop');
  return tracer.startActiveSpan(name, async (span: Span) => {
    span.setAttribute('openinference.span.kind', 'CHAIN');
    if (attributes.sessionId) span.setAttribute('session.id', attributes.sessionId);
    if (attributes.tags) span.setAttribute('tag.tags', attributes.tags);
    if (attributes.metadata) span.setAttribute('metadata', JSON.stringify(attributes.metadata));
    if (attributes.input) span.setAttribute('input.value', attributes.input);
    try {
      const result = await context.with(trace.setSpan(context.active(), span), () =>
        work(span.spanContext().traceId, span.spanContext().spanId)
      );
      if (result !== undefined) span.setAttribute('output.value', JSON.stringify(result));
      return result;
    } finally {
      span.end();
    }
  });
}

/** Attaches a score to a trace, so it shows next to the run that produced it. Sent by flushTracing. */
export function scoreTrace(
  traceId: string | undefined,
  rootSpanId: string | undefined,
  name: string,
  value: number,
  explanation?: string,
  annotatorKind: AnnotatorKind = 'CODE'
): void {
  if (!TRACING_ENABLED || !traceId) return;
  pendingScores.push({ traceId, rootSpanId, name, value, explanation, annotatorKind });
}

function describe(error: unknown): string {
  const first = Array.isArray(error) ? error[0] : error;
  const message = first instanceof Error ? first.message : String(first);
  return message || 'no answer from the viewer';
}

export function sessionUrl(sessionId: string): string | undefined {
  if (!TRACING_ENABLED) return undefined;
  return `${PHOENIX_BASE_URL}/redirects/sessions/${sessionId}`;
}

export function traceUrl(traceId: string | undefined): string | undefined {
  if (!TRACING_ENABLED || !traceId) return undefined;
  return `${PHOENIX_BASE_URL}/redirects/traces/${traceId}`;
}
