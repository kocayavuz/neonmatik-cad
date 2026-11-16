/**
 * Central draft vs commit parameter phases.
 *
 * draft  — update UI / store values immediately; never bump revision or rebuild CAD
 * commit — finalize after the gesture (pointer-up, blur, Enter, toggle, dropdown)
 */

export type ParamPhase = 'draft' | 'commit';

/** Trailing delay after a commit before bumping revision (coalesces multi-param releases). */
export const PARAM_COMMIT_REBUILD_MS = 90;

export function isCommit(phase: ParamPhase | undefined): boolean {
  return phase !== 'draft';
}
