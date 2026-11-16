import type { ProjectData } from '../types/project';

function cheapHash(s: string): number {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(s.length / 512));
  for (let i = 0; i < s.length; i += step) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= s.length;
  return h >>> 0;
}

/**
 * Key for path prep only — mounts / bridge enable / paint do not require re-parse.
 * Skipping prepareDrawing on those rebuilds is the biggest main-thread win.
 */
export function drawingPrepKey(state: ProjectData): string {
  const po = state.pathOptions;
  const gen = state.generation;
  const g1 = state.gen1;
  const g2 = state.gen2;
  const inner =
    gen === 2
      ? g2.internalMode === 'auto'
        ? g2.diffuserWidth + g2.insertionClearance + g2.printingTolerance
        : g2.channelWidth
      : g1.internalMode === 'auto'
        ? g1.neonWidth + g1.insertionClearance + g1.printingTolerance
        : g1.internalChannelWidth;
  const wall = gen === 2 ? g2.wallThickness : g1.wallThickness;
  return [
    cheapHash(state.svgText),
    state.svgText.length,
    gen,
    inner,
    wall,
    state.manufacturing.bridges.maxGap,
    po.resolution,
    po.cornerRadius,
    po.cleanup ? 1 : 0,
    po.minSegment,
    po.includeFilled ? 1 : 0,
    po.minBendRadius,
    po.scale,
    po.offsetX,
    po.offsetY,
    po.rotationDeg,
    po.splitClosed ? 1 : 0,
    po.parallelInner ?? 0,
    po.parallelOuter ?? 0,
  ].join('|');
}
