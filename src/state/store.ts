import { create } from 'zustand';
import { prepareDrawing, type PreparedDrawing } from '../geometry/paths/process';
import type { BuildResult } from '../geometry/modelTypes';
import { detectLocale, type Locale } from '../i18n/messages';
import { defaultPrinters } from '../presets/printers';
import {
  SAMPLE_SVG,
  defaultAppearance,
  defaultGen1,
  defaultGen2,
  defaultGen3,
  defaultManufacturing,
  defaultPathOptions,
  FIT_CLEARANCE,
  type Appearance,
  type FitName,
  type Gen1Params,
  type Gen2Params,
  type Gen3Params,
  type GenerationId,
  type Manufacturing,
  type Mount,
  type PathOptions,
  type PrinterPreset,
  type ProjectData,
  type SavedPreset,
  type SavedProfile,
} from '../types/project';

const KEY = 'neonmatik-cad-v1';
const LOCALE_KEY = 'neonmatik-cad-locale';

export type AppStage = 'design' | 'build' | 'manufacture';

interface State extends ProjectData {
  locale: Locale;
  stage: AppStage;
  revision: number;
  past: ProjectData[];
  future: ProjectData[];
  transient: ProjectData | null;
  result: BuildResult | null;
  drawing: PreparedDrawing | null;
  status: 'idle' | 'building' | 'ready' | 'error';
  error: string | null;
  selectedMountId: string | null;
  setLocale: (locale: Locale) => void;
  setStage: (stage: AppStage) => void;
  setResult: (result: BuildResult | null, error?: string | null) => void;
  setStatus: (status: State['status']) => void;
  setDrawing: (drawing: PreparedDrawing) => void;
  patch: (partial: Partial<ProjectData>, history?: boolean) => void;
  beginTransient: () => void;
  commitTransient: () => void;
  undo: () => void;
  redo: () => void;
  setGeneration: (generation: GenerationId) => void;
  patchGen1: (patch: Partial<Gen1Params>) => void;
  patchGen2: (patch: Partial<Gen2Params>) => void;
  patchGen3: (patch: Partial<Gen3Params>) => void;
  setFit: (generation: 1 | 2, fit: FitName) => void;
  patchPath: (patch: Partial<PathOptions>) => void;
  patchMfg: (recipe: (mfg: Manufacturing) => Manufacturing) => void;
  patchAppearance: (patch: Partial<Appearance>) => void;
  toggleShow: (key: keyof Appearance['show']) => void;
  setSvg: (svgText: string, svgName: string) => void;
  addMount: (x: number, y: number) => void;
  updateMount: (id: string, patch: Partial<Mount>) => void;
  removeMount: () => void;
  selectMount: (id: string | null) => void;
  toggleBridge: (id: string) => void;
  addManualBridge: (x1: number, y1: number, x2: number, y2: number) => void;
  removeManualBridge: (id: string) => void;
  toggleLink: (id: string) => void;
  savePreset: (name: string) => void;
  loadPreset: (id: string) => void;
  duplicatePreset: (id: string) => void;
  deletePreset: (id: string) => void;
  saveProfile: (name: string) => void;
  loadProfile: (id: string) => void;
  deleteProfile: (id: string) => void;
  importProfile: (params: Gen3Params) => void;
  updatePrinter: (patch: Partial<PrinterPreset>) => void;
  addPrinter: () => void;
  resetGeneration: () => void;
  resetAll: () => void;
  loadProject: (project: ProjectData) => void;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function toProject(state: ProjectData): ProjectData {
  return {
    version: 1,
    name: state.name,
    svgText: state.svgText,
    svgName: state.svgName,
    generation: state.generation,
    gen1: state.gen1,
    gen2: state.gen2,
    gen3: state.gen3,
    profiles: state.profiles,
    presets: state.presets,
    manufacturing: state.manufacturing,
    appearance: state.appearance,
    printers: state.printers,
    activePrinterId: state.activePrinterId,
    pathOptions: state.pathOptions,
  };
}

function blank(): ProjectData {
  return {
    version: 1,
    name: 'Untitled sign',
    svgText: SAMPLE_SVG,
    svgName: 'Sample monoline.svg',
    generation: 1,
    gen1: defaultGen1(),
    gen2: defaultGen2(),
    gen3: defaultGen3(),
    profiles: [],
    presets: [],
    manufacturing: defaultManufacturing(),
    appearance: defaultAppearance(),
    printers: defaultPrinters(),
    activePrinterId: 'bambu-a1',
    pathOptions: defaultPathOptions(),
  };
}

function loadStored(): ProjectData {
  if (typeof localStorage === 'undefined') return blank();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const parsed = JSON.parse(raw) as ProjectData;
    if (parsed.version !== 1 || !parsed.gen1 || !parsed.manufacturing) return blank();
    const base = blank();
    return {
      ...base,
      ...parsed,
      gen1: {
        ...base.gen1,
        ...parsed.gen1,
        // Legacy projects often saved flange 0/0 — restore SignFlex margen/altura.
        baseMargin:
          Number.isFinite(parsed.gen1?.baseMargin) && (parsed.gen1!.baseMargin > 0 || parsed.gen1!.baseHeight > 0)
            ? parsed.gen1!.baseMargin
            : base.gen1.baseMargin,
        baseHeight:
          Number.isFinite(parsed.gen1?.baseHeight) && (parsed.gen1!.baseMargin > 0 || parsed.gen1!.baseHeight > 0)
            ? parsed.gen1!.baseHeight
            : base.gen1.baseHeight,
      },
      gen2: {
        ...base.gen2,
        ...parsed.gen2,
        lipZ: Number.isFinite(parsed.gen2?.lipZ) ? parsed.gen2!.lipZ : base.gen2.lipZ,
        ledPitch: Number.isFinite(parsed.gen2?.ledPitch) && (parsed.gen2!.ledPitch as number) > 0 ? parsed.gen2!.ledPitch : base.gen2.ledPitch,
        baseMargin:
          Number.isFinite(parsed.gen2?.baseMargin) && (parsed.gen2!.baseMargin > 0 || parsed.gen2!.baseHeight > 0)
            ? parsed.gen2!.baseMargin
            : base.gen2.baseMargin,
        baseHeight:
          Number.isFinite(parsed.gen2?.baseHeight) && (parsed.gen2!.baseMargin > 0 || parsed.gen2!.baseHeight > 0)
            ? parsed.gen2!.baseHeight
            : base.gen2.baseHeight,
      },
      gen3: { ...base.gen3, ...parsed.gen3 },
      printers: parsed.printers?.length ? parsed.printers : defaultPrinters(),
      manufacturing: {
        ...base.manufacturing,
        ...parsed.manufacturing,
        costing: { ...base.manufacturing.costing, ...(parsed.manufacturing as Manufacturing)?.costing },
        fdm: { ...base.manufacturing.fdm, ...(parsed.manufacturing as Manufacturing)?.fdm },
      },
      appearance: {
        ...base.appearance,
        ...parsed.appearance,
        channel: parsed.appearance?.channel || base.appearance.channel,
        // Previous recovery forced glowIntensity:0 — restore a usable light layer if missing/zeroed.
        ledOn: typeof parsed.appearance?.ledOn === 'boolean' ? parsed.appearance.ledOn : base.appearance.ledOn,
        glowIntensity:
          typeof parsed.appearance?.glowIntensity === 'number' && parsed.appearance.glowIntensity > 0.3
            ? Math.max(parsed.appearance.glowIntensity, base.appearance.glowIntensity)
            : base.appearance.glowIntensity,
        brightness:
          typeof parsed.appearance?.brightness === 'number' && parsed.appearance.brightness > 0.5
            ? Math.max(parsed.appearance.brightness, base.appearance.brightness)
            : base.appearance.brightness,
        presentation: parsed.appearance?.presentation ?? base.appearance.presentation,
        surfaceMode: parsed.appearance?.surfaceMode ?? base.appearance.surfaceMode,
        channelMaterial: parsed.appearance?.channelMaterial ?? base.appearance.channelMaterial,
        background: parsed.appearance?.background ?? base.appearance.background,
        showWall: false,
        show: { ...base.appearance.show, ...parsed.appearance?.show },
      },
      pathOptions: {
        ...base.pathOptions,
        ...parsed.pathOptions,
        parallelPasses: (() => {
          const raw = parsed.pathOptions?.parallelPasses;
          if (!Number.isFinite(raw)) return base.pathOptions.parallelPasses;
          return Math.max(1, Math.min(5, Math.round(raw as number)));
        })(),
        // Upgrade legacy projects that never had SignFlex-style path quality defaults.
        ...(parsed.pathOptions?.cleanup === false ? { cleanup: true } : {}),
        ...(typeof parsed.pathOptions?.cornerRadius === 'number' && parsed.pathOptions.cornerRadius < 0.5
          ? { cornerRadius: base.pathOptions.cornerRadius }
          : {}),
        ...(parsed.pathOptions?.splitClosed === false ? { splitClosed: true } : {}),
        ...(typeof parsed.pathOptions?.resolution === 'number' && parsed.pathOptions.resolution < 0.55
          ? { resolution: base.pathOptions.resolution }
          : {}),
      },
    };
  } catch {
    return blank();
  }
}

function apply(state: State, partial: Partial<ProjectData>, history: boolean): Partial<State> {
  const next = { ...partial, revision: state.revision + 1 };
  if (!history) return { ...next, transient: state.transient ?? toProject(state) };
  const snap = state.transient ?? toProject(state);
  const same = JSON.stringify(snap) === JSON.stringify({ ...toProject(state), ...partial });
  if (same) return { ...next, transient: null };
  return { ...next, transient: null, past: [...state.past, snap].slice(-40), future: [] };
}

function initialStage(): AppStage {
  if (typeof localStorage === 'undefined') return 'design';
  const stored = localStorage.getItem('neonmatik-cad-stage');
  return stored === 'design' || stored === 'build' || stored === 'manufacture' ? stored : 'design';
}

export const useProject = create<State>((set, get) => ({
  ...loadStored(),
  locale: detectLocale(),
  stage: initialStage(),
  revision: 1,
  past: [],
  future: [],
  transient: null,
  result: null,
  drawing: null,
  status: 'idle',
  error: null,
  selectedMountId: null,
  setLocale: (locale) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_KEY, locale);
    set({ locale });
  },
  setStage: (stage) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem('neonmatik-cad-stage', stage);
    set({ stage });
  },
  setResult: (result, error = null) => set({ result, error, status: error ? 'error' : 'ready' }),
  setStatus: (status) => set({ status }),
  setDrawing: (drawing) => set({ drawing }),
  patch: (partial, history = true) => set((state) => apply(state, partial, history)),
  beginTransient: () => set((state) => ({ transient: state.transient ?? toProject(state) })),
  commitTransient: () =>
    set((state) => {
      if (!state.transient) return state;
      const same = JSON.stringify(state.transient) === JSON.stringify(toProject(state));
      if (same) return { transient: null };
      return { transient: null, past: [...state.past, state.transient].slice(-40), future: [], revision: state.revision + 1 };
    }),
  undo: () =>
    set((state) => {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return { ...prev, past: state.past.slice(0, -1), future: [toProject(state), ...state.future], revision: state.revision + 1, transient: null };
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0];
      if (!next) return state;
      return { ...next, future: state.future.slice(1), past: [...state.past, toProject(state)].slice(-40), revision: state.revision + 1, transient: null };
    }),
  setGeneration: (generation) => get().patch({ generation }),
  patchGen1: (patch) => set((state) => apply(state, { gen1: { ...state.gen1, ...patch } }, true)),
  patchGen2: (patch) => set((state) => apply(state, { gen2: { ...state.gen2, ...patch } }, true)),
  patchGen3: (patch) => set((state) => apply(state, { gen3: { ...state.gen3, ...patch } }, true)),
  setFit: (generation, fit) => {
    const clearance = fit === 'custom' ? undefined : FIT_CLEARANCE[fit];
    if (generation === 1) get().patchGen1({ fit, ...(clearance != null ? { insertionClearance: clearance, internalMode: 'auto' as const } : {}) });
    else get().patchGen2({ fit, ...(clearance != null ? { insertionClearance: clearance, internalMode: 'auto' as const } : {}) });
  },
  patchPath: (patch) => set((state) => apply(state, { pathOptions: { ...state.pathOptions, ...patch } }, true)),
  patchMfg: (recipe) => set((state) => apply(state, { manufacturing: recipe(state.manufacturing) }, true)),
  patchAppearance: (patch) => set((state) => ({ appearance: { ...state.appearance, ...patch } })),
  toggleShow: (key) => set((state) => ({ appearance: { ...state.appearance, show: { ...state.appearance.show, [key]: !state.appearance.show[key] } } })),
  setSvg: (svgText, svgName) => get().patch({ svgText, svgName }),
  addMount: (x, y) => {
    const defaults = get().manufacturing.mountDefaults;
    const mount: Mount = {
      id: uid(),
      kind: defaults.kind,
      x,
      y,
      diameter: defaults.diameter,
      countersinkDiameter: defaults.countersinkDiameter,
      tabWidth: defaults.tabWidth,
      tabLength: defaults.tabLength,
    };
    get().patchMfg((mfg) => ({ ...mfg, mounts: [...mfg.mounts, mount] }));
    set({ selectedMountId: mount.id });
  },
  updateMount: (id, patch) => get().patchMfg((mfg) => ({ ...mfg, mounts: mfg.mounts.map((mount) => (mount.id === id ? { ...mount, ...patch } : mount)) })),
  removeMount: () => {
    const id = get().selectedMountId;
    if (!id) return;
    get().patchMfg((mfg) => ({ ...mfg, mounts: mfg.mounts.filter((mount) => mount.id !== id) }));
    set({ selectedMountId: null });
  },
  selectMount: (id) => set({ selectedMountId: id }),
  toggleBridge: (id) =>
    get().patchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        enabledIds: mfg.bridges.enabledIds.includes(id) ? mfg.bridges.enabledIds.filter((item) => item !== id) : [...mfg.bridges.enabledIds, id],
      },
    })),
  addManualBridge: (x1, y1, x2, y2) =>
    get().patchMfg((mfg) => ({ ...mfg, bridges: { ...mfg.bridges, manual: [...mfg.bridges.manual, { id: uid(), x1, y1, x2, y2 }] } })),
  removeManualBridge: (id) =>
    get().patchMfg((mfg) => ({ ...mfg, bridges: { ...mfg.bridges, manual: mfg.bridges.manual.filter((bridge) => bridge.id !== id) } })),
  toggleLink: (id) =>
    get().patchMfg((mfg) => ({
      ...mfg,
      wiring: {
        ...mfg.wiring,
        linkIds: mfg.wiring.linkIds.includes(id) ? mfg.wiring.linkIds.filter((item) => item !== id) : [...mfg.wiring.linkIds, id],
      },
    })),
  savePreset: (name) => {
    const state = get();
    const preset: SavedPreset = {
      id: uid(),
      name,
      generation: state.generation,
      gen1: state.generation === 1 ? state.gen1 : undefined,
      gen2: state.generation === 2 ? state.gen2 : undefined,
      gen3: state.generation === 3 ? state.gen3 : undefined,
    };
    get().patch({ presets: [...state.presets, preset] });
  },
  loadPreset: (id) => {
    const preset = get().presets.find((item) => item.id === id);
    if (!preset) return;
    get().patch({
      generation: preset.generation,
      ...(preset.gen1 ? { gen1: preset.gen1 } : {}),
      ...(preset.gen2 ? { gen2: preset.gen2 } : {}),
      ...(preset.gen3 ? { gen3: preset.gen3 } : {}),
    });
  },
  duplicatePreset: (id) => {
    const preset = get().presets.find((item) => item.id === id);
    if (!preset) return;
    get().patch({ presets: [...get().presets, { ...preset, id: uid(), name: `${preset.name} copy` }] });
  },
  deletePreset: (id) => get().patch({ presets: get().presets.filter((item) => item.id !== id) }),
  saveProfile: (name) => {
    const profile: SavedProfile = { id: uid(), name, params: { ...get().gen3, name } };
    get().patch({ profiles: [...get().profiles, profile] });
  },
  loadProfile: (id) => {
    const profile = get().profiles.find((item) => item.id === id);
    if (profile) get().patch({ generation: 3, gen3: profile.params });
  },
  deleteProfile: (id) => get().patch({ profiles: get().profiles.filter((item) => item.id !== id) }),
  importProfile: (params) => get().patch({ generation: 3, gen3: params, profiles: [...get().profiles, { id: uid(), name: params.name || 'Imported profile', params }] }),
  updatePrinter: (patch) => {
    const id = get().activePrinterId;
    get().patch({ printers: get().printers.map((printer) => (printer.id === id ? { ...printer, ...patch } : printer)) });
  },
  addPrinter: () => {
    const printer = { id: uid(), name: 'Custom printer', x: 220, y: 220, z: 250, source: 'User entered build volume' };
    get().patch({ printers: [...get().printers, printer], activePrinterId: printer.id });
  },
  resetGeneration: () => {
    const generation = get().generation;
    if (generation === 1) get().patch({ gen1: defaultGen1() });
    if (generation === 2) get().patch({ gen2: defaultGen2() });
    if (generation === 3) get().patch({ gen3: defaultGen3() });
  },
  resetAll: () => get().patch({ gen1: defaultGen1(), gen2: defaultGen2(), gen3: defaultGen3(), manufacturing: defaultManufacturing(), pathOptions: defaultPathOptions() }),
  loadProject: (project) => get().patch(project),
}));

export function activePrinter(state: ProjectData): PrinterPreset {
  return state.printers.find((printer) => printer.id === state.activePrinterId) ?? state.printers[0];
}

export function refreshDrawing(state: ProjectData): PreparedDrawing {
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
  // Parallel centerlines sit one outer width + thin air gap apart (channels don't collide).
  const parallelSpacing = outer + 0.5;
  return prepareDrawing(state.svgText, {
    ...state.pathOptions,
    maxGap: state.manufacturing.bridges.maxGap,
    minChannelClearance: outer + 1.5,
    parallelPasses: state.pathOptions.parallelPasses ?? 1,
    parallelSpacing,
  });
}

if (typeof window !== 'undefined') {
  useProject.subscribe((state) => {
    localStorage.setItem(KEY, JSON.stringify(toProject(state)));
  });
}
