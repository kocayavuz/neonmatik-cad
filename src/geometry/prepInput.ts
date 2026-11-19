import { minCenterlineGapMm } from '../design/spacing';
import type { PathOptions, ProjectData } from '../types/project';

/** Serializable options for off-main-thread `prepareDrawing`. */
export type PrepDrawingInput = {
  svgText: string;
  resolution: number;
  cornerRadius: number;
  cleanup: boolean;
  minSegment: number;
  includeFilled: boolean;
  minBendRadius: number;
  maxGap: number;
  scale: number;
  scaleY: number;
  aspectLocked: boolean;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  splitClosed: boolean;
  minChannelClearance: number;
  parallelInner: number;
  parallelOuter: number;
  parallelSpacing: number;
};

/** Build prep options from project state (same math as `refreshDrawing`). */
export function prepInputFromProject(state: ProjectData): PrepDrawingInput {
  const gen = state.generation === 2 ? state.gen2 : state.gen1;
  const inner =
    state.generation === 2
      ? state.gen2.internalMode === 'auto'
        ? state.gen2.diffuserWidth + state.gen2.insertionClearance + state.gen2.printingTolerance
        : state.gen2.channelWidth
      : state.gen1.internalMode === 'auto'
        ? state.gen1.neonWidth + state.gen1.insertionClearance + state.gen1.printingTolerance
        : state.gen1.internalChannelWidth;
  const outer = Math.max(1, inner) + Math.max(0.4, gen.wallThickness) * 2;
  const parallelSpacing = minCenterlineGapMm(outer);
  const po: PathOptions = state.pathOptions;
  return {
    svgText: state.svgText,
    resolution: po.resolution,
    cornerRadius: po.cornerRadius,
    cleanup: po.cleanup,
    minSegment: po.minSegment,
    includeFilled: po.includeFilled,
    minBendRadius: po.minBendRadius,
    maxGap: state.manufacturing.bridges.maxGap,
    scale: po.scale,
    scaleY: po.scaleY ?? po.scale,
    aspectLocked: po.aspectLocked !== false,
    offsetX: po.offsetX,
    offsetY: po.offsetY,
    rotationDeg: po.rotationDeg,
    splitClosed: po.splitClosed,
    minChannelClearance: outer + 1.5,
    parallelInner: po.parallelInner ?? 0,
    parallelOuter: po.parallelOuter ?? 0,
    parallelSpacing,
  };
}
