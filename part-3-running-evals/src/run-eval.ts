/**
 * The eval runner. Runs the agent on each fixture, then runs your checks on each run.
 *
 *   npm run eval                                   both pull requests from the talk, one run each
 *   npm run eval -- --fixtures path/to/yours --runs 3
 *   npm run eval -- --rescore                      your checks again, on the last runs, no agent calls
 *   npm run eval -- --checks src/solutions/checks.ts
 *
 * Each run is one trace in Phoenix, grouped under one session. Each check's
 * score and explanation are saved on the trace of the run it scored.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { reviewPullRequest, type ReviewResult } from './agent.ts';
import type { Check, CheckResult } from './lib/check.ts';
import { loadFixture } from './lib/fixture.ts';
import { DEFAULT_MODEL } from './lib/model.ts';
import { startSpinner, style, type Spinner } from './lib/spinner.ts';
import { flushTracing, scoreTrace, sessionUrl, startTracing, traceUrl, withTrace } from './lib/tracing.ts';

// ── Types ───────────────────────────────────────────────────────────────────

/** One agent run, saved so checks can be run again without calling the agent. */
interface SavedRun {
  fixtureDir: string;
  model: string;
  run: number;
  traceId?: string;
  rootSpanId?: string;
  review?: ReviewResult;
  error?: string;
}

interface SavedSession {
  sessionId: string;
  runs: SavedRun[];
}

/** Score per check name. Absent: the check did not apply. */
type RunScores = Record<string, number | undefined>;

// ── Constants ───────────────────────────────────────────────────────────────

const DEFAULT_FIXTURES = 'fixtures/pr1-one-file,fixtures/pr2-two-files';
const DEFAULT_CHECKS = 'src/checks.ts';
const DEFAULT_RUNS = 1;
const DEFAULT_CONCURRENCY = 3;
const RESULTS_DIRECTORY = 'results';
const LAST_RUNS_FILE = `${RESULTS_DIRECTORY}/last-runs.json`;

// ── Implementation ──────────────────────────────────────────────────────────

function readOptions() {
  const { values } = parseArgs({
    options: {
      fixtures: { type: 'string', default: DEFAULT_FIXTURES },
      model: { type: 'string', default: DEFAULT_MODEL },
      runs: { type: 'string', default: String(DEFAULT_RUNS) },
      concurrency: { type: 'string', default: String(DEFAULT_CONCURRENCY) },
      checks: { type: 'string', default: DEFAULT_CHECKS },
      rescore: { type: 'boolean', default: false },
    },
  });
  return {
    fixtureDirs: values.fixtures.split(',').map((dir) => dir.trim()),
    model: values.model,
    runs: Number(values.runs),
    concurrency: Number(values.concurrency),
    checksFile: values.checks,
    rescore: values.rescore,
  };
}

async function loadChecks(file: string): Promise<Record<string, Check>> {
  const module = await import(pathToFileURL(resolve(file)).href);
  return module.CHECKS ?? {};
}

/** Runs `tasks` with at most `limit` in flight, so a shared, rate-limited key is not flooded. */
async function runWithLimit<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

async function runAgent(
  fixtureDir: string,
  model: string,
  run: number,
  sessionId: string,
  onStart: (label: string) => void,
  onDone: (label: string, summary: string) => void
): Promise<SavedRun> {
  const fixture = loadFixture(fixtureDir);
  const label = `${fixture.id} #${run}`;
  onStart(label);
  return withTrace(
    label,
    { input: fixture.title, sessionId, tags: ['eval', model, fixture.id], metadata: { model, run, fixture: fixture.id } },
    async (traceId, rootSpanId) => {
      try {
        const review = await reviewPullRequest(fixture, model);
        onDone(
          label,
          `  ${style.green('✓')} ${style.bold(label)}  ${review.findings.length} finding(s)  ${review.steps} step(s)  ${style.dim(`${(review.durationMs / 1000).toFixed(1)}s`)}`
        );
        return { fixtureDir, model, run, traceId, rootSpanId, review };
      } catch (error) {
        onDone(label, `  ${style.red('✗')} ${style.bold(label)}  ${style.red(`ERROR ${String(error).slice(0, 100)}`)}`);
        return { fixtureDir, model, run, traceId, rootSpanId, error: String(error) };
      }
    }
  );
}

/** A check that throws is reported and skipped, so one bug does not hide the other scores. */
async function runCheck(name: string, check: Check, saved: SavedRun, spinner?: Spinner): Promise<CheckResult | undefined> {
  if (!saved.review) return { score: 0, explanation: `The agent run failed: ${saved.error}` };
  try {
    return await check({ fixture: loadFixture(saved.fixtureDir), review: saved.review });
  } catch (error) {
    const message = `  ${name} failed on ${saved.fixtureDir} #${saved.run}: ${String(error).slice(0, 200)}`;
    if (spinner) spinner.log(message);
    else console.log(message);
    return undefined;
  }
}

async function scoreRun(saved: SavedRun, checks: Record<string, Check>, spinner: Spinner): Promise<RunScores> {
  const scores: RunScores = {};
  const runLabel = `${loadFixture(saved.fixtureDir).id} #${saved.run}`;
  for (const [name, check] of Object.entries(checks)) {
    spinner.update(`Scoring ${runLabel} with ${name}…`);
    const result = await runCheck(name, check, saved, spinner);
    scores[name] = result?.score;
    if (result) scoreTrace(saved.traceId, saved.rootSpanId, name, result.score, result.explanation, result.annotatorKind);
  }
  return scores;
}

function printScores(runs: SavedRun[], scores: RunScores[], checkNames: string[]): void {
  const cell = (value: number | undefined) => (value === undefined ? 'n/a' : value.toFixed(2));
  console.log(`\n  ${style.bold('run'.padEnd(22))}${checkNames.map((name) => `  ${style.bold(name)}`).join('')}  ${style.bold('trace')}`);
  runs.forEach((saved, index) => {
    const label = `${loadFixture(saved.fixtureDir).id} #${saved.run}`;
    const cells = checkNames.map((name) => `  ${cell(scores[index][name]).padStart(name.length)}`).join('');
    console.log(`  ${label.padEnd(22)}${cells}  ${style.dim(traceUrl(saved.traceId) ?? '')}`);
  });
}

async function main(): Promise<void> {
  const options = readOptions();
  const checks = await loadChecks(options.checksFile);
  const checkNames = Object.keys(checks);
  startTracing();

  let session: SavedSession;
  if (options.rescore) {
    if (!existsSync(LAST_RUNS_FILE)) throw new Error('No saved runs yet. Run "npm run eval" first.');
    session = JSON.parse(readFileSync(LAST_RUNS_FILE, 'utf8'));
    console.log(
      `${style.bold('Re-scoring')} ${session.runs.length} saved run(s) with ${style.cyan(options.checksFile)} ` +
        style.dim('(skips agent calls — fast & free for code checks)')
    );
  } else {
    const sessionId = `eval-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    const totalRuns = options.fixtureDirs.length * options.runs;
    console.log(`${style.bold('Phase 1/2 — Agent review')} ${style.dim(`(${options.model} · ${options.runs} run(s) per fixture)`)}`);
    console.log(style.dim('  Gives the agent each PR diff + read_file/grep/report_finding tools and sends traces to Phoenix.'));
    console.log(`${style.dim('  Fixtures:')} ${options.fixtureDirs.join(', ')}\n`);

    let completed = 0;
    const active = new Set<string>();
    const spinner = startSpinner(() => {
      const running = active.size > 0 ? ` · in flight: ${[...active].join(', ')}` : '';
      return `Running agent (${completed}/${totalRuns} done${running})…`;
    });

    const tasks = options.fixtureDirs.flatMap((fixtureDir) =>
      Array.from(
        { length: options.runs },
        (_, index) => () =>
          runAgent(
            fixtureDir,
            options.model,
            index + 1,
            sessionId,
            (label) => active.add(label),
            (label, summary) => {
              active.delete(label);
              completed += 1;
              spinner.log(summary);
            }
          )
      )
    );
    try {
      session = { sessionId, runs: await runWithLimit(tasks, options.concurrency) };
    } finally {
      spinner.stop();
    }
    mkdirSync(RESULTS_DIRECTORY, { recursive: true });
    writeFileSync(LAST_RUNS_FILE, JSON.stringify(session, null, 2));
  }

  if (checkNames.length === 0) {
    console.log(`\n${style.yellow('No checks enabled yet.')} Open ${style.bold('src/checks.ts')} and start at ${style.bold('Step 2')} in README.md.`);
    for (const saved of session.runs) console.log(`  ${style.bold(`${loadFixture(saved.fixtureDir).id} #${saved.run}`)}  ${style.cyan(traceUrl(saved.traceId) ?? '')}`);
  } else {
    console.log(`\n${style.bold('Phase 2/2 — Scoring')} ${style.dim(`(${options.checksFile}: ${checkNames.join(', ')})`)}`);
    const spinner = startSpinner(`Scoring ${session.runs.length} run(s)…`);
    const scores: RunScores[] = [];
    try {
      for (const saved of session.runs) scores.push(await scoreRun(saved, checks, spinner));
    } finally {
      spinner.stop();
    }
    printScores(session.runs, scores, checkNames);
    writeFileSync(
      `${RESULTS_DIRECTORY}/${session.sessionId}-scores.json`,
      JSON.stringify(session.runs.map((saved, index) => ({ fixture: saved.fixtureDir, run: saved.run, scores: scores[index] })), null, 2)
    );
  }

  await flushTracing();
  console.log(`\n${style.bold('Phoenix session:')} ${style.cyan(sessionUrl(session.sessionId) ?? 'tracing is off')}`);
}

await main();
