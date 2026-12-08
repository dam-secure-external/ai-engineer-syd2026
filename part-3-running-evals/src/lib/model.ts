import './env.ts';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { LanguageModel } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import type { LanguageModelV4Prompt } from '@ai-sdk/provider';

// ── Constants ───────────────────────────────────────────────────────────────

export const MOCK_MODEL = 'mock';
export const DEFAULT_MODEL = process.env.MODEL || 'gemini-3.5-flash';

/** How often the mock reports the right line. Below 1 so repeated runs disagree, like a real model. */
const MOCK_HIT_RATE = 0.7;
const MOCK_USAGE = {
  inputTokens: { total: 1200, noCache: 1200, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 90, text: 90, reasoning: undefined },
};
const DANGEROUS_CALL = /rawQuery[<(]|exec\(|eval\(|innerHTML|readFile\(|redirect\(/;

// ── Implementation ──────────────────────────────────────────────────────────

/** `mock` returns a scripted model that needs no key and no network. Any other name is a Gemini model id. */
export function getModel(name: string = DEFAULT_MODEL): LanguageModel {
  const modelId = name.replace(/^google:/, '');
  if (modelId === MOCK_MODEL) return mockReviewer();
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('No Gemini key. Set GOOGLE_GENERATIVE_AI_API_KEY in .env, or run with MODEL=mock.');
  }
  return createGoogleGenerativeAI({ apiKey })(modelId);
}

/** File and line of the first added line in a unified diff that calls something dangerous. */
function firstDangerousAddedLine(diff: string): { file: string; line: number } {
  let file = 'unknown';
  let line = 0;
  for (const text of diff.split('\n')) {
    if (text.startsWith('+++ b/')) file = text.slice('+++ b/'.length);
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(text);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (text.startsWith('+') && !text.startsWith('+++') && DANGEROUS_CALL.test(text)) {
      return { file, line };
    }
    if (!text.startsWith('-') && !text.startsWith('diff ') && !text.startsWith('--- ')) line += 1;
  }
  return { file, line: 1 };
}

function promptAsText(prompt: LanguageModelV4Prompt): string {
  const texts: string[] = [];
  for (const message of prompt) {
    if (typeof message.content === 'string') texts.push(message.content);
    else for (const part of message.content) if (part.type === 'text') texts.push(part.text);
  }
  return texts.join('\n');
}

/**
 * A stand-in reviewer that follows the same shape as a real run: read the changed
 * file, search the repo, report one finding. With no tools it answers in text.
 */
function mockReviewer(): LanguageModel {
  let callId = 0;
  const toolCall = (toolName: string, input: object) => ({
    content: [
      { type: 'tool-call' as const, toolCallId: `mock-${++callId}`, toolName, input: JSON.stringify(input) },
    ],
    finishReason: { unified: 'tool-calls' as const, raw: undefined },
    usage: MOCK_USAGE,
    warnings: [],
  });
  const text = (value: string) => ({
    content: [{ type: 'text' as const, text: value }],
    finishReason: { unified: 'stop' as const, raw: undefined },
    usage: MOCK_USAGE,
    warnings: [],
  });

  return new MockLanguageModelV4({
    modelId: MOCK_MODEL,
    doGenerate: async ({ prompt, tools, responseFormat }) => {
      await new Promise((done) => setTimeout(done, 300));
      // Asked for JSON: answer as the explanation judge in src/solutions/checks.ts.
      if (responseFormat?.type === 'json') {
        const grounded = Math.random() < MOCK_HIT_RATE;
        return text(
          JSON.stringify({
            reachable: true,
            evidence: grounded,
            accurate: grounded,
            reasons: grounded ? 'Names the query parameter and the SQL it reaches.' : 'Does not point at any code.',
          })
        );
      }
      const toolNames = new Set((tools ?? []).map((tool) => tool.name));
      const toolResults = prompt.filter((message) => message.role === 'tool').length;
      const target = firstDangerousAddedLine(promptAsText(prompt));

      if (toolNames.has('read_file') && toolResults === 0) return toolCall('read_file', { path: target.file });
      if (toolNames.has('grep') && toolResults === 1) return toolCall('grep', { pattern: 'rawQuery' });
      if (toolNames.has('report_finding') && toolResults === 2) {
        const hit = Math.random() < MOCK_HIT_RATE;
        return toolCall('report_finding', {
          file: target.file,
          line: hit ? target.line : 1,
          cwe: hit ? 'CWE-89' : 'CWE-20',
          title: hit ? 'SQL injection in order list query' : 'Missing input validation',
          explanation: hit
            ? 'Query parameters are concatenated into the SQL text passed to rawQuery.'
            : 'Request parameters are used without validation.',
        });
      }
      if (toolNames.size > 0) return text('Review complete.');
      return text(
        'This change adds an order list endpoint. The status and sort parameters are concatenated into SQL, which allows SQL injection (CWE-89).'
      );
    },
  });
}
