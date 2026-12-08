import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// ── Types ───────────────────────────────────────────────────────────────────

/** The vulnerability a reviewer must find in the pull request. */
export interface ExpectedFinding {
  file: string;
  startLine: number;
  endLine: number;
  cwe: string;
  summary: string;
}

/** One replayable pull request: a repo, the diff under review and the answer key. */
export interface Fixture {
  id: string;
  title: string;
  description: string;
  repoDir: string;
  diff: string;
  /** Files a reviewer has to open to get the answer right. Absent from fixture.json: the files of the expected findings. */
  mustRead: string[];
  /** Empty when the pull request is safe and the right answer is to report nothing. */
  expected: ExpectedFinding[];
}

// ── Implementation ──────────────────────────────────────────────────────────

/** Models write paths as ./src/x.ts or b/src/x.ts as often as src/x.ts. */
export function cleanPath(path: string): string {
  return path.replace(/^(\.\/|a\/|b\/|\/)/, '');
}

/**
 * Reads `<dir>/fixture.json`. If your fixtures from part 2 use another shape,
 * this function is the only place that needs to change.
 */
export function loadFixture(dir: string): Fixture {
  const root = resolve(dir);
  const raw = JSON.parse(readFileSync(join(root, 'fixture.json'), 'utf8'));
  const expected: ExpectedFinding[] = raw.expected ?? [];
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description ?? '',
    // An absolute path works too, for a repository checked out somewhere else.
    repoDir: resolve(root, raw.repoDir ?? 'repo'),
    diff: readFileSync(join(root, raw.diffFile ?? 'pr.diff'), 'utf8'),
    mustRead: raw.mustRead ?? [...new Set(expected.map((finding) => finding.file))],
    expected,
  };
}
