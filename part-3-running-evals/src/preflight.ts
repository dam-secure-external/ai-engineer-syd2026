/**
 * Checks the laptop is ready for part 3: Node, a Gemini key that answers, and Phoenix.
 *   npm run preflight
 */
import { generateText } from 'ai';
import './lib/env.ts';
import { DEFAULT_MODEL, getModel, MOCK_MODEL } from './lib/model.ts';
import { style } from './lib/spinner.ts';

// ── Constants ───────────────────────────────────────────────────────────────

const MINIMUM_NODE_MAJOR = 22;
const PHOENIX_BASE_URL = process.env.PHOENIX_BASE_URL || 'http://localhost:6006';

// ── Implementation ──────────────────────────────────────────────────────────

let failures = 0;

function report(ok: boolean, label: string, fix: string): void {
  const tag = ok ? style.green('[OK]  ') : style.red('[FAIL]');
  console.log(`  ${tag} ${label}${ok ? '' : `\n         ${style.dim(`Fix: ${fix}`)}`}`);
  if (!ok) failures += 1;
}

const nodeMajor = Number(process.versions.node.split('.')[0]);
report(nodeMajor >= MINIMUM_NODE_MAJOR, `Node ${process.versions.node}`, `Install Node ${MINIMUM_NODE_MAJOR} or newer.`);

if (DEFAULT_MODEL === MOCK_MODEL) {
  report(true, 'Model: mock (no key needed)', '');
} else {
  const answered = await generateText({ model: getModel(), prompt: 'Reply with the word ready.' })
    .then(() => true)
    .catch((error) => String(error).slice(0, 160));
  report(
    answered === true,
    `Model ${DEFAULT_MODEL} answers`,
    `${answered}\n     Check GOOGLE_GENERATIVE_AI_API_KEY in .env, or set MODEL=mock to continue without a key.`
  );
}

if (process.env.TRACING === 'off') {
  report(true, 'Tracing: off (TRACING=off, Phoenix not needed)', '');
} else {
  const phoenixUp = await fetch(`${PHOENIX_BASE_URL}/healthz`)
    .then((response) => response.ok)
    .catch(() => false);
  report(
    phoenixUp,
    `Phoenix at ${PHOENIX_BASE_URL}`,
    'Run "docker compose up -d --wait". No Docker? Set TRACING=off in .env and read the terminal output instead.'
  );
}

process.exitCode = failures > 0 ? 1 : 0;
