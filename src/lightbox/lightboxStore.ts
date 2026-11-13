import { create } from 'zustand';
import {
  buildLightbox,
  defaultLightboxParams,
  type LightboxParams,
  type LightboxResult,
} from '../geometry/lightbox/buildLightbox';

type LightboxState = LightboxParams & {
  result: LightboxResult | null;
  status: 'idle' | 'building' | 'ready' | 'error';
  error: string | null;
  view: 'assembled' | 'bed';
  lit: boolean;
  set: (patch: Partial<LightboxParams>) => void;
  setView: (view: 'assembled' | 'bed') => void;
  setLit: (lit: boolean) => void;
  rebuild: () => Promise<void>;
};

let seq = 0;
let rebuildTimer: ReturnType<typeof setTimeout> | null = null;

export const useLightbox = create<LightboxState>((set, get) => ({
  ...defaultLightboxParams(),
  result: null,
  status: 'idle',
  error: null,
  view: 'assembled',
  lit: false,
  set: (patch) => {
    set(patch);
    // Debounce so typing text / nudging mm fields doesn't thrash Manifold+font.
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      void get().rebuild();
    }, 280);
  },
  setView: (view) => set({ view }),
  setLit: (lit) => set({ lit }),
  rebuild: async () => {
    const id = ++seq;
    set({ status: 'building', error: null });
    try {
      const p = get();
      const result = await buildLightbox({
        shape: p.shape,
        widthMm: p.widthMm,
        heightMm: p.heightMm,
        cornerRadiusMm: p.cornerRadiusMm,
        ringDepthMm: p.ringDepthMm,
        wallMm: p.wallMm,
        sides: p.sides,
        mount: p.mount,
        wallDistanceMm: p.wallDistanceMm,
        armHeightMm: p.armHeightMm,
        dovetailClearanceMm: p.dovetailClearanceMm,
        cableHoleMm: p.cableHoleMm,
        face: p.face,
        acrylicMm: p.acrylicMm,
        printedFaceMm: p.printedFaceMm,
        lidCoverMm: p.lidCoverMm,
        lidClickMm: p.lidClickMm,
        lidOverlapMm: p.lidOverlapMm,
        innerLip: p.innerLip,
        lipWidthMm: p.lipWidthMm,
        text: p.text,
        fontId: p.fontId,
        letterHeightMm: p.letterHeightMm,
        textOffsetYMm: p.textOffsetYMm,
        textColor: p.textColor,
        logoSvg: p.logoSvg,
        logoWidthMm: p.logoWidthMm,
        logoOffsetYMm: p.logoOffsetYMm,
        ledMarks: p.ledMarks,
        ledStripWidthMm: p.ledStripWidthMm,
        lightColor: p.lightColor,
        ringColor: p.ringColor,
        faceColor: p.faceColor,
        separateMm: p.view === 'bed' ? Math.max(p.separateMm, 40) : p.separateMm,
      });
      if (id !== seq) return;
      set({ result, status: 'ready' });
    } catch (err) {
      if (id !== seq) return;
      set({ status: 'error', error: err instanceof Error ? err.message : String(err), result: null });
    }
  },
}));
