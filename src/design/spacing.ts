import type { GenerationId, Gen1Params, Gen2Params } from '../types/project';

/** Outer printed channel width (cavity + both walls). */
export function channelOuterWidth(generation: GenerationId, gen1: Gen1Params, gen2: Gen2Params): number {
  if (generation === 2) {
    const inner = gen2.internalMode === 'auto' ? gen2.diffuserWidth + gen2.insertionClearance + gen2.printingTolerance : gen2.channelWidth;
    return Math.max(1, inner) + Math.max(0.4, gen2.wallThickness) * 2;
  }
  const inner =
    gen1.internalMode === 'auto' ? gen1.neonWidth + gen1.insertionClearance + gen1.printingTolerance : gen1.internalChannelWidth;
  return Math.max(1, inner) + Math.max(0.4, gen1.wallThickness) * 2;
}

/**
 * Air gap between neighboring channel *outer walls* (mm).
 * SignFlex-tight: channels almost touch with a thin readable slit — not a wide street.
 */
export const LETTER_CLEARANCE_MM = 0.5;

/**
 * Ink-edge gap so offset outer walls sit `clearanceMm` apart.
 * Centerline (ink) gap = outerWidth + airGap.
 */
export function minCenterlineGapMm(outerWidth: number, clearanceMm = LETTER_CLEARANCE_MM): number {
  return Math.max(1, outerWidth) + Math.max(0, clearanceMm);
}

/**
 * Extra tracking in em when absolute gapMm is not used.
 * Kept modest so manual mode does not explode spacing.
 */
export function trackingEmForChannel(sizeMm: number, outerWidth: number, clearanceMm = LETTER_CLEARANCE_MM): number {
  const size = Math.max(8, sizeMm);
  const need = minCenterlineGapMm(outerWidth, clearanceMm);
  const tracking = need / size - 0.2;
  return Math.max(0.06, Math.min(0.35, tracking));
}

/** Line-height: modest extra so stacked rows clear by ~one outer width, not two. */
export function lineHeightForChannel(sizeMm: number, outerWidth: number, clearanceMm = LETTER_CLEARANCE_MM): number {
  const size = Math.max(8, sizeMm);
  const need = outerWidth + clearanceMm;
  return Math.max(1.2, Math.min(1.55, 1 + need / size));
}
