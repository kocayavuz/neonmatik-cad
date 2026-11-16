import { create } from 'zustand';
import {
  buildLetters,
  SAMPLE_LETTERS_SVG,
  type LetterStyleId,
  type LettersParams,
  type LettersResult,
} from '../geometry/letters/buildLetters';
import type { ParamPhase } from '../state/paramCommit';
import { isCommit, PARAM_COMMIT_REBUILD_MS } from '../state/paramCommit';

type LettersState = LettersParams & {
  sourceMode: 'svg' | 'text';
  text: string;
  fontId: string;
  letterHeightMm: number;
  letterSpacing: number;
  hiddenRoles: Record<string, boolean>;
  result: LettersResult | null;
  status: 'idle' | 'building' | 'ready' | 'error';
  error: string | null;
  /** Draft: store only. Commit: schedule rebuild / text regen. */
  set: (
    patch: Partial<LettersParams & Pick<LettersState, 'sourceMode' | 'text' | 'fontId' | 'letterHeightMm' | 'letterSpacing'>>,
    phase?: ParamPhase,
  ) => void;
  loadSvg: (svg: string) => void;
  setStyle: (style: LetterStyleId) => void;
  toggleRole: (role: string) => void;
  rebuild: () => Promise<void>;
  applyText: () => Promise<void>;
  scheduleRebuild: () => void;
};

const defaults: LettersParams = {
  svgText: SAMPLE_LETTERS_SVG,
  depthMm: 40,
  wallMm: 1.6,
  style: 'acrylic_printed_back' as const,
  faceMm: 2,
  fitClearanceMm: 0.25,
  ledHoleMm: 3,
  ledPitchMm: 12,
  baseMarginMm: 0,
  baseHeightMm: 0,
  draftDeg: 0,
  targetWidthMm: 200,
};

let seq = 0;
let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
let textTimer: ReturnType<typeof setTimeout> | null = null;

export const useLetters = create<LettersState>((set, get) => ({
  ...defaults,
  sourceMode: 'svg',
  text: 'LETRA',
  fontId: 'bebas-neue',
  letterHeightMm: 100,
  letterSpacing: 0.05,
  hiddenRoles: {},
  result: null,
  status: 'idle',
  error: null,
  set: (patch, phase = 'commit') => {
    set(patch);
    if (!isCommit(phase)) return;
    const next = get();
    // Text presets must regenerate SVG — rebuild alone keeps stale letter paths.
    if (
      next.sourceMode === 'text' &&
      ('text' in patch || 'fontId' in patch || 'letterHeightMm' in patch || 'letterSpacing' in patch)
    ) {
      if (textTimer) clearTimeout(textTimer);
      textTimer = setTimeout(() => {
        textTimer = null;
        void get().applyText();
      }, PARAM_COMMIT_REBUILD_MS);
      return;
    }
    get().scheduleRebuild();
  },
  loadSvg: (svg) => {
    set({ svgText: svg, sourceMode: 'svg' });
    get().scheduleRebuild();
  },
  setStyle: (style) => {
    set({ style });
    get().scheduleRebuild();
  },
  toggleRole: (role) => {
    set((s) => ({ hiddenRoles: { ...s.hiddenRoles, [role]: !s.hiddenRoles[role] } }));
  },
  scheduleRebuild: () => {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      void get().rebuild();
    }, PARAM_COMMIT_REBUILD_MS);
  },
  applyText: async () => {
    const state = get();
    const id = ++seq;
    set({ status: 'building', error: null, sourceMode: 'text' });
    try {
      const { textToFilledLetterSvg } = await import('../design/fontEngine');
      const { svg } = await textToFilledLetterSvg({
        fontId: state.fontId,
        text: state.text || 'NEON',
        sizeMm: state.letterHeightMm,
        letterSpacing: state.letterSpacing,
        lineHeight: 1.15,
        align: 'center',
      });
      if (id !== seq) return;
      // Lock target width to the SVG’s natural width so letterHeightMm is not
      // overridden by the uniform scale in buildLetters (targetWidth / bbox.w).
      const widthMatch = /width="([\d.]+)mm"/.exec(svg);
      const naturalW = widthMatch ? Number(widthMatch[1]) : NaN;
      set({
        svgText: svg,
        targetWidthMm:
          Number.isFinite(naturalW) && naturalW > 1
            ? Math.round(naturalW * 10) / 10
            : state.targetWidthMm,
      });
      await get().rebuild();
    } catch (err) {
      if (id !== seq) return;
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  },
  rebuild: async () => {
    const id = ++seq;
    set({ status: 'building', error: null });
    try {
      const state = get();
      const result = await buildLetters({
        svgText: state.svgText,
        depthMm: state.depthMm,
        wallMm: state.wallMm,
        style: state.style,
        faceMm: state.faceMm,
        fitClearanceMm: state.fitClearanceMm,
        ledHoleMm: state.ledHoleMm,
        ledPitchMm: state.ledPitchMm,
        baseMarginMm: state.baseMarginMm,
        baseHeightMm: state.baseHeightMm,
        draftDeg: state.draftDeg,
        targetWidthMm: state.targetWidthMm,
      });
      if (id !== seq) return;
      set({ result, status: 'ready' });
    } catch (err) {
      if (id !== seq) return;
      // Keep previous meshes on screen when a rebuild fails mid-edit.
      const prev = get().result;
      if (prev) {
        set({ status: 'ready', error: err instanceof Error ? err.message : String(err) });
      } else {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err), result: null });
      }
    }
  },
}));
