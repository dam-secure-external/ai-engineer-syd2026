import type { ReviewResult } from '../agent.ts';
import type { AnnotatorKind } from './tracing.ts';
import type { Fixture } from './fixture.ts';

// ── Types ───────────────────────────────────────────────────────────────────

/** One run of the agent on one fixture: the input a check reads. */
export interface AgentRun {
  fixture: Fixture;
  review: ReviewResult;
}

export interface CheckResult {
  /** 0 is a fail, 1 is a pass. Anything between is partial credit. */
  score: number;
  /** Why. Shown next to the score in Phoenix, so a person can check the check. */
  explanation?: string;
  /** Defaults to CODE. Set LLM when a model made the call. */
  annotatorKind?: AnnotatorKind;
}

/** Return undefined when the check does not apply to this run. */
export type Check = (run: AgentRun) => CheckResult | undefined | Promise<CheckResult | undefined>;
