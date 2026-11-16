import { create } from 'zustand';
import {
  buildLetters,
  migrateLegacyStyle,
  SAMPLE_LETTERS_SVG,
  type CoverFitId,
  type LettersParams,
  type LettersResult,
  type LightingId,
} from '../geometry/letters/buildLetters';
import type { ParamPhase } from '../state/paramCommit';
import { isCommit, PARAM_COMMIT_REBUILD_MS } from '../state/paramCommit';
import { SAMPLE_SIGN_TEXT } from '../types/project';

/** Preview-only look (does not change exported meshes). */
export type LettersLook = {
  ledOn: boolean;
  /** 0–100 light power. */
  brightness: number;
  ledColor: string;
  /** Front cover color. */
  faceColor: string;
  /** Back tray / body color. */
  backColor: string;
  /** LED mid-plate is always white in preview. */
  exploded: boolean;
  /** Gap between parts when exploded (mm). */
  explodeGap: number;
  /** Assembled sign vs slicer plate packing. */
  viewMode: 'assembly' | 'slicer';
  /** Print bed size (mm) — editable, no printer preset assets. */
  bedX: number;
  bedY: number;
  bedZ: number;
  /** Gap between packed parts on the plate (mm). */
  bedGap: number;
};

export const LED_PLATE_COLOR = '#FFFFFF';

type LettersState = LettersParams & {
  sourceMode: 'svg' | 'text';
  text: string;
  fontId: string;
  letterHeightMm: number;
  letterSpacing: number;
  hiddenRoles: Record<string, boolean>;
  look: LettersLook;
  result: LettersResult | null;
  status: 'idle' | 'building' | 'ready' | 'error';
  error: string | null;
  /** Draft: store only. Commit: schedule rebuild / text regen. */
  set: (
    patch: Partial<
      LettersParams & Pick<LettersState, 'sourceMode' | 'text' | 'fontId' | 'letterHeightMm' | 'letterSpacing'>
    >,
    phase?: ParamPhase,
  ) => void;
  loadSvg: (svg: string) => void;
  setCoverFit: (coverFit: CoverFitId) => void;
  setLighting: (lighting: LightingId) => void;
  toggleRole: (role: string) => void;
  setLook: (patch: Partial<LettersLook>) => void;
  setPartColor: (role: 'face' | 'back', hex: string) => void;
  rebuild: () => Promise<void>;
  applyText: () => Promise<void>;
  scheduleRebuild: () => void;
};

const defaults: LettersParams = {
  svgText: SAMPLE_LETTERS_SVG,
  depthMm: 40,
  wallMm: 1.6,
  coverFit: 'outer',
  lighting: 'front',
  faceMm: 2,
  ledPlateMm: 1.2,
  fitClearanceMm: 0.25,
  ledHoleMm: 3,
  ledPitchMm: 12,
  lipMm: 2,
  baseMarginMm: 0,
  baseHeightMm: 0,
  draftDeg: 0,
  targetWidthMm: 200,
};

const BED_KEY = 'neonmatik-letters-bed';

function readSavedBed(): Pick<LettersLook, 'bedX' | 'bedY' | 'bedZ' | 'bedGap'> {
  try {
    const raw = JSON.parse(localStorage.getItem(BED_KEY) || '{}') as Record<string, unknown>;
    const num = (v: unknown, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : fallback;
    };
    return {
      bedX: num(raw.bedX, 220),
      bedY: num(raw.bedY, 220),
      bedZ: num(raw.bedZ, 250),
      bedGap: num(raw.bedGap, 8),
    };
  } catch {
    return { bedX: 220, bedY: 220, bedZ: 250, bedGap: 8 };
  }
}

function persistBed(look: LettersLook) {
  try {
    localStorage.setItem(
      BED_KEY,
      JSON.stringify({ bedX: look.bedX, bedY: look.bedY, bedZ: look.bedZ, bedGap: look.bedGap }),
    );
  } catch {
    /* ignore */
  }
}

let seq = 0;
let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
let textTimer: ReturnType<typeof setTimeout> | null = null;

export const useLetters = create<LettersState>((set, get) => ({
  ...defaults,
  sourceMode: 'svg',
  text: SAMPLE_SIGN_TEXT,
  fontId: 'bebas-neue',
  letterHeightMm: 100,
  letterSpacing: 0.05,
  hiddenRoles: {},
  look: {
    ledOn: true,
    brightness: 55,
    ledColor: '#FFB86B',
    faceColor: '#E8F4FF',
    backColor: '#1A1A1A',
    exploded: false,
    explodeGap: 18,
    viewMode: 'assembly',
    ...readSavedBed(),
  },
  result: null,
  status: 'idle',
  error: null,
  set: (patch, phase = 'commit') => {
    set(patch);
    if (!isCommit(phase)) return;
    const next = get();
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
  setCoverFit: (coverFit) => {
    set({ coverFit });
    get().scheduleRebuild();
  },
  setLighting: (lighting) => {
    set({ lighting });
    get().scheduleRebuild();
  },
  toggleRole: (role) => {
    set((s) => ({ hiddenRoles: { ...s.hiddenRoles, [role]: !s.hiddenRoles[role] } }));
  },
  setLook: (patch) => {
    set((s) => {
      const look = { ...s.look, ...patch };
      if (
        patch.bedX != null ||
        patch.bedY != null ||
        patch.bedZ != null ||
        patch.bedGap != null
      ) {
        persistBed(look);
      }
      return { look };
    });
  },
  setPartColor: (role, hex) => {
    if (role === 'face') set((s) => ({ look: { ...s.look, faceColor: hex } }));
    else set((s) => ({ look: { ...s.look, backColor: hex } }));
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
        text: state.text || SAMPLE_SIGN_TEXT,
        sizeMm: state.letterHeightMm,
        letterSpacing: state.letterSpacing,
        lineHeight: 1.15,
        align: 'center',
      });
      if (id !== seq) return;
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
        coverFit: state.coverFit,
        lighting: state.lighting,
        faceMm: state.faceMm,
        ledPlateMm: state.ledPlateMm,
        fitClearanceMm: state.fitClearanceMm,
        ledHoleMm: state.ledHoleMm,
        ledPitchMm: state.ledPitchMm,
        lipMm: state.lipMm,
        baseMarginMm: state.baseMarginMm,
        baseHeightMm: state.baseHeightMm,
        draftDeg: state.draftDeg,
        targetWidthMm: state.targetWidthMm,
      });
      if (id !== seq) return;
      set({ result, status: 'ready' });
    } catch (err) {
      if (id !== seq) return;
      const prev = get().result;
      if (prev) {
        set({ status: 'ready', error: err instanceof Error ? err.message : String(err) });
      } else {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err), result: null });
      }
    }
  },
}));

/** Apply a saved preset that may still use legacy `style`. */
export function applyLettersPresetData(data: Record<string, unknown>) {
  const legacy = data.style as string | undefined;
  const migrated =
    data.coverFit && data.lighting
      ? { coverFit: data.coverFit as CoverFitId, lighting: data.lighting as LightingId }
      : migrateLegacyStyle(legacy);
  useLetters.setState({
    ...data,
    coverFit: migrated.coverFit,
    lighting: migrated.lighting,
  } as Partial<LettersState>);
}
