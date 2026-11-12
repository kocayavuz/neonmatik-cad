import { create } from 'zustand';
import { buildLetters, SAMPLE_LETTERS_SVG, type LettersParams, type LettersResult } from '../geometry/letters/buildLetters';

type LettersState = LettersParams & {
  result: LettersResult | null;
  status: 'idle' | 'building' | 'ready' | 'error';
  error: string | null;
  set: (patch: Partial<LettersParams>) => void;
  loadSvg: (svg: string) => void;
  rebuild: () => Promise<void>;
};

const defaults: LettersParams = {
  svgText: SAMPLE_LETTERS_SVG,
  depthMm: 20,
  wallMm: 2,
  hollow: false,
  baseMarginMm: 6,
  baseHeightMm: 3,
  draftDeg: 0,
  targetWidthMm: 200,
};

let seq = 0;

export const useLetters = create<LettersState>((set, get) => ({
  ...defaults,
  result: null,
  status: 'idle',
  error: null,
  set: (patch) => {
    set(patch);
    void get().rebuild();
  },
  loadSvg: (svg) => {
    set({ svgText: svg });
    void get().rebuild();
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
        hollow: state.hollow,
        baseMarginMm: state.baseMarginMm,
        baseHeightMm: state.baseHeightMm,
        draftDeg: state.draftDeg,
        targetWidthMm: state.targetWidthMm,
      });
      if (id !== seq) return;
      set({ result, status: 'ready' });
    } catch (err) {
      if (id !== seq) return;
      set({ status: 'error', error: err instanceof Error ? err.message : String(err), result: null });
    }
  },
}));
