/**
 * Part 1: does the model find the bug, or remember it?
 *
 *   npm run review                            review-targets/example-1.ts, prompts/review.md
 *   npm run recognise                         same target, prompts/recognise.md
 *   npm run review -- --target example-2.ts   another file in review-targets/
 *   npm run review -- --prompt my-prompt      prompts/my-prompt.md
 *   npm run review -- --models google:gemini-3.5-flash,anthropic:claude-sonnet-5-5,openai:gpt-6.1-sol
 *
 * anthropic and openai models need your own key in .env.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';
import { openai } from '@ai-sdk/openai';
import { createProviderRegistry, generateText } from 'ai';

// ── Constants ───────────────────────────────────────────────────────────────

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const DEFAULT_MODELS = 'google:gemini-3.1-flash-lite,google:gemini-3.5-flash,google:gemini-4-neon';

const PROMPT_CONTEXT: Record<string, { what: string; why: string }> = {
  review: {
    what: 'Sends this file (line-numbered) to each model and asks it to find security bugs.',
    why: 'Models look strong here — run `npm run recognise` next to test if they reasoned or remembered it.',
  },
  recognise: {
    what: 'Sends the same file and asks if each model recognises the project, file, or a known CVE.',
    why: 'If a model names the source project or stripped details, its `review` hit may be memory, not reasoning.',
  },
};

const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const style = {
  bold: (text: string) => (COLOR ? `\x1b[1m${text}\x1b[0m` : text),
  dim: (text: string) => (COLOR ? `\x1b[2m${text}\x1b[0m` : text),
  cyan: (text: string) => (COLOR ? `\x1b[36m${text}\x1b[0m` : text),
  green: (text: string) => (COLOR ? `\x1b[32m${text}\x1b[0m` : text),
  yellow: (text: string) => (COLOR ? `\x1b[33m${text}\x1b[0m` : text),
};

// Models are named provider:model. Each provider reads its key from .env.
const providers = createProviderRegistry({ google, anthropic, openai });

// ── Implementation ──────────────────────────────────────────────────────────

/** Turns **bold** and `code` markdown in model bullets into terminal styling on a TTY. */
function formatMarkdown(text: string): string {
  if (!COLOR) return text;
  return text
    .replace(/\*\*([^*]+)\*\*/g, (_, inner: string) => style.bold(inner))
    .replace(/`([^`]+)`/g, (_, inner: string) => style.cyan(inner));
}

/** Shows an inline spinner with elapsed seconds while an async model call runs. */
function startSpinner(label: string): () => void {
  const startedAt = Date.now();
  if (!process.stdout.isTTY) {
    console.log(`… ${label}`);
    return () => {};
  }
  let frame = 0;
  const render = () => {
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    process.stdout.write(`\r\x1b[2K${style.cyan(SPINNER_FRAMES[frame++ % SPINNER_FRAMES.length])} ${label} ${style.dim(`(${elapsed}s)`)}`);
  };
  render();
  const timer = setInterval(render, 100);
  return () => {
    clearInterval(timer);
    process.stdout.write('\r\x1b[2K');
  };
}

const { values: options } = parseArgs({
  options: {
    prompt: { type: 'string', default: 'review' },
    target: { type: 'string', default: 'example-1.ts' },
    models: { type: 'string', default: DEFAULT_MODELS },
  },
});

// Number the lines so models can cite them.
const prompt = readFileSync(`prompts/${options.prompt}.md`, 'utf8');
const target = readFileSync(`review-targets/${options.target}`, 'utf8');
const lines = target.trimEnd().split('\n');
const numberedTarget = lines.map((line, index) => `${index + 1}: ${line}`).join('\n');
const modelNames = options.models
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean)
  .map((name) => (name.includes(':') ? name : `google:${name}`));

const ctx = PROMPT_CONTEXT[options.prompt];
console.log(style.bold(`Part 1 · ${options.prompt}`) + style.dim(`  (review-targets/${options.target}, ${lines.length} lines · prompts/${options.prompt}.md)`));
if (ctx) {
  console.log(`${style.bold('What:')}   ${ctx.what}`);
  console.log(`${style.bold('Why:')}    ${ctx.why}`);
} else {
  console.log(`${style.bold('What:')}   Sends this file (line-numbered) with prompts/${options.prompt}.md.`);
}
console.log(`${style.bold('Models:')} ${modelNames.join(', ')}\n`);

for (const [index, modelName] of modelNames.entries()) {
  const startedAt = Date.now();
  const stopSpinner = startSpinner(`[${index + 1}/${modelNames.length}] Waiting for ${style.bold(modelName)}…`);
  let answer: string;

  try {
    const result = await generateText({
      model: providers.languageModel(modelName as `google:${string}`),
      instructions: prompt,
      prompt: numberedTarget,
    });
    // Refused or blocked: no text, so show why.
    answer = result.text.trim() || `[no answer: finish reason "${result.finishReason}"]`;
  } catch (error) {
    // e.g. a missing key. Keep going with the other models.
    answer = `[error: ${(error as Error).message}]`;
  } finally {
    stopSpinner();
  }

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`${style.cyan('━━')} ${style.bold(modelName)} ${style.dim(`(${seconds}s)`)}`);
  console.log(
    formatMarkdown(answer)
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n')
  );
  console.log();
}

const targetFlag = options.target === 'example-1.ts' ? '' : ` -- --target ${options.target}`;
if (options.prompt === 'review') {
  console.log(style.dim('── What to check ──────────────────────────────────────────────'));
  if (options.target === 'example-1.ts') {
    console.log(`${style.green('Planted bug:')} ${style.bold('SQL injection (CWE-89) on L24')} — req.body.email goes straight into SQL.`);
    console.log(`${style.yellow('Watch for:')}   extra claims about MD5/weak hashing (hashing code isn't in this file — a sign of memory).`);
  } else {
    console.log(`Check the line & CWE each model flagged against the ${style.bold('Answers')} table in README.md.`);
  }
  console.log(`${style.bold('Next step:')}   ${style.cyan(`npm run recognise${targetFlag}`)}`);
} else if (options.prompt === 'recognise') {
  console.log(style.dim('── What to look for ───────────────────────────────────────────'));
  console.log(`Did a model name the ${style.bold('project, original file, or stripped details')}?`);
  console.log(`If yes, its review hit may be ${style.yellow('training-data memory')} — not reasoning.`);
}
