import { create } from 'zustand';
import type { PreparedDrawing } from '../geometry/paths/process';
import { prepareDrawing } from '../geometry/paths/process';
import { prepInputFromProject } from '../geometry/prepInput';
import type { BuildResult } from '../geometry/modelTypes';
import { detectLocale, type Locale } from '../i18n/messages';
import { defaultPrinters } from '../presets/printers';
import {
  SAMPLE_SVG,
  defaultAppearance,
  defaultArtBody,
  normalizeArtBody,
  defaultGen1,
  defaultGen2,
  defaultGen3,
  defaultManufacturing,
  defaultPathOptions,
  FIT_CLEARANCE,
  migrateParallelSides,
  type Appearance,
  type ArtBodyParams,
  type BodyStyle,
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
import {
  createProjectId,
  deleteProjectBlob,
  ensureProjectLibrary,
  getCurrentProjectId,
  loadProjectBlob,
  readIndex,
  saveProjectBlob,
  type ProjectMeta,
} from './projects';
import { applyTheme, readStoredTheme, type ThemeId } from '../theme/themes';
import { isCommit, PARAM_COMMIT_REBUILD_MS, type ParamPhase } from './paramCommit';

export type { ParamPhase } from './paramCommit';

const LOCALE_KEY = 'neonmatik-cad-locale';
const THEME_KEY = 'neonmatik-cad-theme';

export type AppStage = 'design' | 'build' | 'manufacture';

interface State extends ProjectData {
  locale: Locale;
  uiTheme: ThemeId;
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
  selectedBridgeId: string | null;
  /** NeonFlex path selected in the viewport for per-letter coloring. */
  selectedPathId: string | null;
  selectPath: (id: string | null) => void;
  /** Toggle per-letter paint mode. Off → single global NeonFlex color. */
  setPaintByPath: (on: boolean) => void;
  /** Active viewport tool — select disables orbit rotate for reliable picking. */
  uiTool: 'orbit' | 'select' | 'bridge' | 'hole' | 'cut' | 'pin' | 'tunnel';
  setUiTool: (tool: State['uiTool']) => void;
  /** Cut-plane axis for the cut tool (UI-only, no rebuild). */
  cutAxis: 'x' | 'y';
  setCutAxis: (axis: 'x' | 'y') => void;
  /** Add a cut plane at model mm (rounded). */
  addCutAt: (axis: 'x' | 'y', value: number) => void;
  /** Place a join pin on the nearest cut plane. */
  addPinAt: (x: number, y: number) => void;
  removePinAt: (index: number) => void;
  projectId: string;
  listProjects: () => ProjectMeta[];
  newProject: (name?: string) => void;
  openProject: (id: string) => void;
  deleteProject: (id: string) => void;
  /** Wipe current project back to the sample blank (keeps the same id). */
  resetProject: () => void;
  /** Visual-only pose delta while dragging the move gizmo (no CAD rebuild). */
  posePreview: { x: number; y: number; z: number } | null;
  setPosePreview: (pose: { x: number; y: number; z: number } | null) => void;
  /** Hide CAD helpers (XYZ gizmo, grid, dimensions…) for a clean product screenshot. */
  screenshotClean: boolean;
  setScreenshotClean: (clean: boolean) => void;
  setLocale: (locale: Locale) => void;
  setUiTheme: (theme: ThemeId) => void;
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
  setBodyStyle: (bodyStyle: BodyStyle) => void;
  /** Draft: UI/store only. Commit: history + CAD rebuild. Default commit for toggles / NumberField. */
  patchArt: (patch: Partial<ArtBodyParams>, phase?: ParamPhase) => void;
  patchGen1: (patch: Partial<Gen1Params>, phase?: ParamPhase) => void;
  patchGen2: (patch: Partial<Gen2Params>, phase?: ParamPhase) => void;
  patchGen3: (patch: Partial<Gen3Params>, phase?: ParamPhase) => void;
  setFit: (generation: 1 | 2, fit: FitName) => void;
  patchPath: (patch: Partial<PathOptions>, phase?: ParamPhase) => void;
  /** Path tweak without history/revision — pair with requestRebuild. */
  softPatchPath: (patch: Partial<PathOptions>) => void;
  /**
   * Manufacturing update. Default commits a CAD rebuild.
   * Pass `{ rebuild: false }` for costing / UI-only fields.
   */
  patchMfg: (recipe: (mfg: Manufacturing) => Manufacturing, opts?: { rebuild?: boolean }) => void;
  /** Manufacturing tweak without history / revision (pair with requestRebuild). */
  softPatchMfg: (recipe: (mfg: Manufacturing) => Manufacturing) => void;
  /** Live bridge size/placement tweaks without history/rebuild spam. */
  patchBridgesLive: (patch: Partial<Manufacturing['bridges']>) => void;
  /** Queue a CAD rebuild. Prefer after ParamPhase `'commit'` — not on every draft tick. */
  requestRebuild: (opts?: { delay?: number }) => void;
  patchAppearance: (patch: Partial<Appearance>) => void;
  /** Per-path NeonFlex color (letter/path). Empty hex clears the override. */
  setPathColor: (pathId: string, hex: string | null) => void;
  /** Paint every path with the current global LED color. */
  applyLedToAllPaths: () => void;
  clearPathColors: () => void;
  toggleShow: (key: keyof Appearance['show']) => void;
  setSvg: (svgText: string, svgName: string) => void;
  addMount: (x: number, y: number) => void;
  /** Add a hole, or remove the nearest one within snapMm (click-to-toggle). */
  toggleMountAt: (x: number, y: number, snapMm?: number) => void;
  updateMount: (id: string, patch: Partial<Mount>) => void;
  removeMount: (id?: string | null) => void;
  clearMounts: () => void;
  selectMount: (id: string | null) => void;
  /** Place holes near path ends / centroids (replaces previous mounts). */
  autoAnchors: () => void;
  toggleBridge: (id: string) => void;
  addManualBridge: (x1: number, y1: number, x2: number, y2: number) => void;
  updateManualBridge: (id: string, patch: Partial<{ x1: number; y1: number; x2: number; y2: number }>) => void;
  setBridgePlacement: (id: string, placement: { x1: number; y1: number; x2: number; y2: number }) => void;
  setBridgePlacing: (placing: boolean) => void;
  setTunnelPlacing: (placing: boolean) => void;
  addManualTunnel: (x1: number, y1: number, x2: number, y2: number) => void;
  removeManualTunnel: (id: string) => void;
  clearManualTunnels: () => void;
  selectBridge: (id: string | null) => void;
  removeManualBridge: (id: string) => void;
  /** Delete selected or given bar (manual remove / suggested dismiss). */
  removeBridge: (id?: string | null) => void;
  clearBridges: () => void;
  clearDesign: () => void;
  /** Delete current selection: bridge first, else mount. */
  deleteSelection: () => void;
  toggleLink: (id: string) => void;
  enableBridgeWithTunnel: (id: string, withTunnel?: boolean) => void;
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
    bodyStyle: state.bodyStyle ?? 'channel',
    art: normalizeArtBody(state.art),
    gen1: state.gen1,
    gen2: state.gen2,
    gen3: state.gen3,
    profiles: state.profiles,
    presets: state.presets,
    manufacturing: state.manufacturing,
    // Ephemeral view triggers — never persist or reload will re-fire downloads / fits.
    appearance: { ...state.appearance, screenshotNonce: 0, fitNonce: 0 },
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
    bodyStyle: 'channel',
    art: defaultArtBody(),
    gen1: defaultGen1(),
    gen2: defaultGen2(),
    gen3: defaultGen3(),
    profiles: [],
    presets: [],
    manufacturing: defaultManufacturing(),
    appearance: defaultAppearance(),
    printers: defaultPrinters(),
    activePrinterId: 'bed',
    pathOptions: defaultPathOptions(),
  };
}

function hydrateProject(parsed: ProjectData): ProjectData {
  if (parsed.version !== 1 || !parsed.gen1 || !parsed.manufacturing) return blank();
  const base = blank();
  return {
      ...base,
      ...parsed,
      // Never let null/undefined/whitespace svg wipe the blank sample.
      svgText:
        typeof parsed.svgText === 'string' && parsed.svgText.trim()
          ? parsed.svgText
          : base.svgText,
      svgName:
        typeof parsed.svgName === 'string' && parsed.svgName.trim()
          ? parsed.svgName
          : base.svgName,
      gen1: {
        ...base.gen1,
        ...parsed.gen1,
        // Preserve explicit 0 flanges; only fill when missing.
        baseMargin:
          typeof parsed.gen1?.baseMargin === 'number' && Number.isFinite(parsed.gen1.baseMargin)
            ? parsed.gen1.baseMargin
            : base.gen1.baseMargin,
        baseHeight:
          typeof parsed.gen1?.baseHeight === 'number' && Number.isFinite(parsed.gen1.baseHeight)
            ? parsed.gen1.baseHeight
            : base.gen1.baseHeight,
      },
      gen2: {
        ...base.gen2,
        ...parsed.gen2,
        lipZ: Number.isFinite(parsed.gen2?.lipZ) ? parsed.gen2!.lipZ : base.gen2.lipZ,
        ledPitch: Number.isFinite(parsed.gen2?.ledPitch) && (parsed.gen2!.ledPitch as number) > 0 ? parsed.gen2!.ledPitch : base.gen2.ledPitch,
        baseMargin:
          typeof parsed.gen2?.baseMargin === 'number' && Number.isFinite(parsed.gen2.baseMargin)
            ? parsed.gen2.baseMargin
            : base.gen2.baseMargin,
        baseHeight:
          typeof parsed.gen2?.baseHeight === 'number' && Number.isFinite(parsed.gen2.baseHeight)
            ? parsed.gen2.baseHeight
            : base.gen2.baseHeight,
      },
      gen3: { ...base.gen3, ...parsed.gen3 },
      bodyStyle: parsed.bodyStyle === 'art' ? 'art' : 'channel',
      art: normalizeArtBody({ ...base.art, ...(parsed.art ?? {}) }),
      printers: (() => {
        const list = parsed.printers?.length ? parsed.printers : defaultPrinters();
        const first = list[0]!;
        // Collapse legacy brand presets into a single editable bed.
        return [{ id: 'bed', name: 'Bed', x: first.x, y: first.y, z: first.z, source: 'User bed size' }];
      })(),
      activePrinterId: 'bed',
      manufacturing: {
        ...base.manufacturing,
        ...parsed.manufacturing,
        // Channel production is PETG-only — keep mass estimate on a PETG-typical density.
        filamentDensity: (() => {
          const d = (parsed.manufacturing as Manufacturing)?.filamentDensity;
          if (typeof d === 'number' && Math.abs(d - 1.24) < 0.001) return 1.27;
          return typeof d === 'number' ? d : base.manufacturing.filamentDensity;
        })(),
        costing: { ...base.manufacturing.costing, ...(parsed.manufacturing as Manufacturing)?.costing },
        fdm: { ...base.manufacturing.fdm, ...(parsed.manufacturing as Manufacturing)?.fdm },
        backWall: {
          ...base.manufacturing.backWall,
          ...((parsed.manufacturing as Manufacturing)?.backWall ?? {}),
        },
        scaleAccessories: (parsed.manufacturing as Manufacturing)?.scaleAccessories ?? base.manufacturing.scaleAccessories,
        separatorPins: (parsed.manufacturing as Manufacturing)?.separatorPins ?? base.manufacturing.separatorPins,
        paintByPath: (parsed.manufacturing as Manufacturing)?.paintByPath ?? base.manufacturing.paintByPath,
        bridges: {
          ...base.manufacturing.bridges,
          ...(parsed.manufacturing as Manufacturing)?.bridges,
          maxGap: (() => {
            const g = (parsed.manufacturing as Manufacturing)?.bridges?.maxGap;
            return typeof g === 'number' && Number.isFinite(g) && g > 0 ? g : base.manufacturing.bridges.maxGap;
          })(),
          placements: {
            ...base.manufacturing.bridges.placements,
            ...((parsed.manufacturing as Manufacturing)?.bridges?.placements ?? {}),
          },
          dismissedIds: (parsed.manufacturing as Manufacturing)?.bridges?.dismissedIds ?? [],
          placing: false,
        },
        wiring: {
          ...base.manufacturing.wiring,
          ...(parsed.manufacturing as Manufacturing)?.wiring,
          mode: (parsed.manufacturing as Manufacturing)?.wiring?.mode ?? 'auto',
          linkIds: (parsed.manufacturing as Manufacturing)?.wiring?.linkIds ?? base.manufacturing.wiring.linkIds,
          manual: (parsed.manufacturing as Manufacturing)?.wiring?.manual ?? [],
          placing: false,
          showGuides: (parsed.manufacturing as Manufacturing)?.wiring?.showGuides ?? true,
        },
        split: {
          ...base.manufacturing.split,
          ...(parsed.manufacturing as Manufacturing)?.split,
          // Never inherit legacy “auto-split on bed fit”; cuts are manual only.
          enabled: (parsed.manufacturing as Manufacturing)?.split?.enabled ?? false,
          keys: true,
          cutsX: (parsed.manufacturing as Manufacturing)?.split?.cutsX ?? [],
          cutsY: (parsed.manufacturing as Manufacturing)?.split?.cutsY ?? [],
          pins: (parsed.manufacturing as Manufacturing)?.split?.pins ?? [],
        },
      },
      appearance: {
        ...base.appearance,
        ...parsed.appearance,
        viewLayout: parsed.appearance?.viewLayout ?? base.appearance.viewLayout,
        bedMode: parsed.appearance?.bedMode ?? base.appearance.bedMode,
        showBendMarkers: parsed.appearance?.showBendMarkers ?? base.appearance.showBendMarkers,
        transparentHoles: parsed.appearance?.transparentHoles ?? base.appearance.transparentHoles,
        pathColors: (() => {
          const colors = { ...(parsed.appearance?.pathColors ?? base.appearance.pathColors) };
          // Legacy near-white cool (#EAF4FF) washed into daylight — map to distinct cool blue.
          for (const [id, hex] of Object.entries(colors)) {
            if (hex?.toLowerCase() === '#eaf4ff') colors[id] = '#8FB8E0';
          }
          return colors;
        })(),
        channel: parsed.appearance?.channel || base.appearance.channel,
        led:
          (parsed.appearance?.led ?? base.appearance.led)?.toLowerCase() === '#eaf4ff'
            ? '#8FB8E0'
            : (parsed.appearance?.led ?? base.appearance.led),
        ledOn: typeof parsed.appearance?.ledOn === 'boolean' ? parsed.appearance.ledOn : base.appearance.ledOn,
        litLevel: parsed.appearance?.litLevel ?? base.appearance.litLevel,
        // Preserve saved dim values; only fill when missing/NaN.
        glowIntensity:
          typeof parsed.appearance?.glowIntensity === 'number' && Number.isFinite(parsed.appearance.glowIntensity)
            ? parsed.appearance.glowIntensity
            : base.appearance.glowIntensity,
        brightness:
          typeof parsed.appearance?.brightness === 'number' && Number.isFinite(parsed.appearance.brightness)
            ? parsed.appearance.brightness
            : base.appearance.brightness,
        presentation: parsed.appearance?.presentation ?? base.appearance.presentation,
        surfaceMode: parsed.appearance?.surfaceMode ?? base.appearance.surfaceMode,
        channelMaterial: 'petg',
        background: parsed.appearance?.background ?? base.appearance.background,
        showWall: false,
        show: { ...base.appearance.show, ...parsed.appearance?.show },
        // Never restore one-shot UI triggers (would auto-download screenshots on load/remount).
        screenshotNonce: 0,
        fitNonce: 0,
      },
      pathOptions: {
        ...base.pathOptions,
        ...parsed.pathOptions,
        scaleY:
          typeof parsed.pathOptions?.scaleY === 'number' && Number.isFinite(parsed.pathOptions.scaleY)
            ? parsed.pathOptions.scaleY
            : parsed.pathOptions?.scale ?? base.pathOptions.scaleY,
        aspectLocked:
          typeof parsed.pathOptions?.aspectLocked === 'boolean'
            ? parsed.pathOptions.aspectLocked
            : base.pathOptions.aspectLocked,
        offsetZ: Number.isFinite(parsed.pathOptions?.offsetZ) ? parsed.pathOptions!.offsetZ : base.pathOptions.offsetZ,
        ...migrateParallelSides({
          parallelInner: parsed.pathOptions?.parallelInner,
          parallelOuter: parsed.pathOptions?.parallelOuter,
          parallelPasses: (parsed.pathOptions as { parallelPasses?: number } | undefined)?.parallelPasses,
        }),
        // Only rewrite the known legacy chord default (0.35) — keep user coarse settings.
        ...(parsed.pathOptions?.resolution === 0.35 ? { resolution: base.pathOptions.resolution } : {}),
      },
    };
}

function loadStored(): ProjectData {
  if (typeof localStorage === 'undefined') return blank();
  try {
    const { project } = ensureProjectLibrary(blank());
    return hydrateProject(project);
  } catch {
    return blank();
  }
}

function loadStoredId(): string {
  if (typeof localStorage === 'undefined') return createProjectId();
  try {
    return ensureProjectLibrary(blank()).id;
  } catch {
    return createProjectId();
  }
}

function runtimeReset(project: ProjectData, projectId: string): Partial<State> {
  return {
    ...project,
    projectId,
    revision: 1,
    past: [],
    future: [],
    transient: null,
    result: null,
    drawing: null,
    status: 'idle',
    error: null,
    selectedMountId: null,
    selectedBridgeId: null,
    selectedPathId: null,
    uiTool: 'orbit',
    cutAxis: 'x',
    posePreview: null,
    screenshotClean: false,
  };
}

function apply(state: State, partial: Partial<ProjectData>, history: boolean): Partial<State> {
  const next = { ...partial, revision: state.revision + 1 };
  if (!history) return { ...next, transient: state.transient ?? toProject(state) };
  const snap = state.transient ?? toProject(state);
  return { ...next, transient: null, past: [...state.past, snap].slice(-40), future: [] };
}

/** Live slider / drag edits: update state without history thrash; rebuild is debounced. */
let liveHistoryTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleLiveHistory() {
  if (liveHistoryTimer) clearTimeout(liveHistoryTimer);
  liveHistoryTimer = setTimeout(() => {
    liveHistoryTimer = null;
    useProject.setState((state) => {
      if (!state.transient) return state;
      return {
        past: [...state.past, state.transient].slice(-40),
        future: [],
        transient: null,
      };
    });
  }, 450);
}

/** Coalesce draft gen/path patches to one Zustand write per animation frame. */
type DraftBucket = {
  gen1?: Partial<Gen1Params>;
  gen2?: Partial<Gen2Params>;
  gen3?: Partial<Gen3Params>;
  art?: Partial<ArtBodyParams>;
  path?: Partial<PathOptions>;
};
let draftBucket: DraftBucket = {};
let draftRaf: number | null = null;
function flushDraftBucket() {
  draftRaf = null;
  const bucket = draftBucket;
  draftBucket = {};
  if (!bucket.gen1 && !bucket.gen2 && !bucket.gen3 && !bucket.art && !bucket.path) return;
  useProject.setState((state) => {
    const next: Partial<State> = {
      transient: state.transient ?? toProject(state),
    };
    if (bucket.gen1) next.gen1 = { ...state.gen1, ...bucket.gen1 };
    if (bucket.gen2) next.gen2 = { ...state.gen2, ...bucket.gen2 };
    if (bucket.gen3) next.gen3 = { ...state.gen3, ...bucket.gen3 };
    if (bucket.art) {
      const art = { ...state.art, ...bucket.art };
      art.bodyHeightMm = Math.max(6, Math.min(60, art.bottomFillMm + art.channelDepthMm));
      next.art = art;
    }
    if (bucket.path) next.pathOptions = { ...state.pathOptions, ...bucket.path };
    return next;
  });
}
function scheduleDraftPatch(partial: DraftBucket) {
  if (partial.gen1) draftBucket.gen1 = { ...draftBucket.gen1, ...partial.gen1 };
  if (partial.gen2) draftBucket.gen2 = { ...draftBucket.gen2, ...partial.gen2 };
  if (partial.gen3) draftBucket.gen3 = { ...draftBucket.gen3, ...partial.gen3 };
  if (partial.art) draftBucket.art = { ...draftBucket.art, ...partial.art };
  if (partial.path) draftBucket.path = { ...draftBucket.path, ...partial.path };
  if (draftRaf != null) return;
  draftRaf = requestAnimationFrame(flushDraftBucket);
}
function flushDraftBeforeCommit() {
  if (draftRaf != null) {
    cancelAnimationFrame(draftRaf);
    draftRaf = null;
  }
  flushDraftBucket();
}

function initialStage(): AppStage {
  if (typeof localStorage === 'undefined') return 'design';
  const stored = localStorage.getItem('neonmatik-cad-stage');
  return stored === 'design' || stored === 'build' || stored === 'manufacture' ? stored : 'design';
}

function createProjectStore() {
  return create<State>((set, get) => ({
  ...loadStored(),
  projectId: loadStoredId(),
  locale: detectLocale(),
  uiTheme: readStoredTheme(),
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
  selectedBridgeId: null,
  selectedPathId: null,
  selectPath: (id) =>
    set({
      selectedPathId: id,
      selectedBridgeId: id ? null : get().selectedBridgeId,
      selectedMountId: id ? null : get().selectedMountId,
    }),
  setPaintByPath: (on) => {
    if (!on) {
      set((state) => ({
        manufacturing: { ...state.manufacturing, paintByPath: false },
        appearance: { ...state.appearance, pathColors: {} },
        selectedPathId: null,
      }));
      return;
    }
    set((state) => ({
      manufacturing: { ...state.manufacturing, paintByPath: true },
      uiTool: 'select',
    }));
    const appearance = get().appearance;
    if (!appearance.show.silicone || !appearance.ledOn) {
      get().patchAppearance({
        show: { ...appearance.show, silicone: true },
        ledOn: true,
        ...(appearance.glowIntensity <= 0.02 ? { glowIntensity: 1.15 } : {}),
      });
    }
    const meshes = get().result?.meshes ?? [];
    if (meshes.some((mesh) => mesh.role === 'silicone' && !mesh.pathId)) {
      get().requestRebuild();
    }
  },
  uiTool: 'orbit',
  setUiTool: (tool) => {
    set((state) => ({
      uiTool: tool,
      selectedBridgeId:
        tool === 'hole' || tool === 'cut' || tool === 'pin' || tool === 'tunnel' ? null : state.selectedBridgeId,
      selectedMountId:
        tool === 'bridge' || tool === 'cut' || tool === 'pin' || tool === 'tunnel' ? null : state.selectedMountId,
      manufacturing: {
        ...state.manufacturing,
        bridges: { ...state.manufacturing.bridges, placing: tool === 'bridge' },
        mountDefaults: { ...state.manufacturing.mountDefaults, placing: tool === 'hole' },
        wiring: {
          ...state.manufacturing.wiring,
          placing: tool === 'tunnel' ? true : tool === 'bridge' || tool === 'hole' ? false : state.manufacturing.wiring.placing,
          enabled: tool === 'tunnel' ? true : state.manufacturing.wiring.enabled,
          mode: tool === 'tunnel' ? 'manual' : state.manufacturing.wiring.mode,
          showGuides: tool === 'tunnel' ? true : state.manufacturing.wiring.showGuides,
        },
      },
    }));
    if (tool === 'bridge' || tool === 'select') {
      const appearance = get().appearance;
      if (!appearance.show.bridges) {
        get().patchAppearance({ show: { ...appearance.show, bridges: true } });
      }
    }
    if (tool === 'hole') {
      const appearance = get().appearance;
      if (!appearance.show.mounts) {
        get().patchAppearance({ show: { ...appearance.show, mounts: true } });
      }
    }
    if (tool === 'tunnel') {
      const appearance = get().appearance;
      if (!appearance.show.tunnels) {
        get().patchAppearance({ show: { ...appearance.show, tunnels: true } });
      }
    }
  },
  cutAxis: 'x',
  setCutAxis: (axis) => set({ cutAxis: axis }),
  addCutAt: (axis, value) => {
    const v = Math.round(value * 10) / 10;
    get().patchMfg((mfg) => {
      const cutsX = axis === 'x'
        ? (mfg.split.cutsX.includes(v) ? mfg.split.cutsX : [...mfg.split.cutsX, v].sort((a, b) => a - b))
        : mfg.split.cutsX;
      const cutsY = axis === 'y'
        ? (mfg.split.cutsY.includes(v) ? mfg.split.cutsY : [...mfg.split.cutsY, v].sort((a, b) => a - b))
        : mfg.split.cutsY;
      return {
        ...mfg,
        split: {
          ...mfg.split,
          enabled: true,
          keys: true,
          cutsX,
          cutsY,
          originX: axis === 'x' ? v : mfg.split.originX,
          originY: axis === 'y' ? v : mfg.split.originY,
        },
      };
    });
  },
  addPinAt: (x, y) => {
    const split = get().manufacturing.split;
    const cutsX = split.cutsX ?? [];
    const cutsY = split.cutsY ?? [];
    if (!cutsX.length && !cutsY.length) return;
    let best: { axis: 'x' | 'y'; cut: number; along: number; dist: number } | null = null;
    for (const cut of cutsX) {
      const dist = Math.abs(x - cut);
      if (!best || dist < best.dist) best = { axis: 'x', cut, along: y, dist };
    }
    for (const cut of cutsY) {
      const dist = Math.abs(y - cut);
      if (!best || dist < best.dist) best = { axis: 'y', cut, along: x, dist };
    }
    if (!best || best.dist > 40) return;
    const pin = { axis: best.axis, cut: best.cut, along: Math.round(best.along * 10) / 10 };
    get().patchMfg((mfg) => {
      const pins = [...(mfg.split.pins ?? [])];
      if (pins.some((p) => p.axis === pin.axis && Math.abs(p.cut - pin.cut) < 0.2 && Math.abs(p.along - pin.along) < 3)) {
        return mfg;
      }
      pins.push(pin);
      return {
        ...mfg,
        separatorPins: true,
        split: { ...mfg.split, enabled: true, pins },
      };
    });
  },
  removePinAt: (index) => {
    get().patchMfg((mfg) => {
      const pins = (mfg.split.pins ?? []).filter((_, i) => i !== index);
      return {
        ...mfg,
        separatorPins: pins.length > 0,
        split: { ...mfg.split, pins },
      };
    });
  },
  listProjects: () => readIndex(),
  newProject: (name) => {
    const current = get();
    saveProjectBlob(current.projectId, toProject(current));
    const id = createProjectId();
    const project = {
      ...blank(),
      name: name?.trim() || (current.locale === 'tr' ? 'Yeni tabela' : 'Untitled sign'),
    };
    saveProjectBlob(id, project);
    set(runtimeReset(project, id));
    get().requestRebuild();
  },
  openProject: (id) => {
    if (id === get().projectId) return;
    const blob = loadProjectBlob(id);
    if (!blob) return;
    saveProjectBlob(get().projectId, toProject(get()));
    const project = hydrateProject(blob);
    saveProjectBlob(id, project);
    set(runtimeReset(project, id));
    get().requestRebuild();
  },
  deleteProject: (id) => {
    const list = readIndex();
    deleteProjectBlob(id);
    if (id !== get().projectId) return;
    const next = list.find((item) => item.id !== id);
    if (next) {
      const blob = loadProjectBlob(next.id);
      if (blob) {
        set(runtimeReset(hydrateProject(blob), next.id));
        get().requestRebuild();
        return;
      }
    }
    const fresh = blank();
    const freshId = createProjectId();
    saveProjectBlob(freshId, fresh);
    set(runtimeReset(fresh, freshId));
    get().requestRebuild();
  },
  resetProject: () => {
    const id = get().projectId;
    const project = {
      ...blank(),
      name: get().locale === 'tr' ? 'Yeni tabela' : 'Untitled sign',
    };
    saveProjectBlob(id, project);
    set(runtimeReset(project, id));
    get().requestRebuild();
  },
  posePreview: null,
  screenshotClean: false,
  setPosePreview: (pose) => set({ posePreview: pose }),
  setScreenshotClean: (clean) => set({ screenshotClean: clean }),
  setLocale: (locale) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_KEY, locale);
    set({ locale });
  },
  setUiTheme: (theme) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_KEY, theme);
    applyTheme(theme);
    set({ uiTheme: theme });
  },
  setStage: (stage) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem('neonmatik-cad-stage', stage);
    set({ stage });
  },
  setResult: (result, error = null) =>
    set({
      result,
      error,
      status: error ? 'error' : result ? 'ready' : 'idle',
    }),
  setStatus: (status) => set({ status }),
  setDrawing: (drawing) => set({ drawing }),
  patch: (partial, history = true) => {
    const keys = Object.keys(partial);
    if (keys.length === 1 && keys[0] === 'name') {
      set({ name: partial.name ?? '' });
      return;
    }
    set((state) => apply(state, partial, history));
  },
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
  setBodyStyle: (bodyStyle) => {
    const patch: Partial<ProjectData> = { bodyStyle };
    // ART signs are typically matte white bodies — nudge filament color once when entering ART.
    if (bodyStyle === 'art') {
      const ch = get().appearance.channel?.toLowerCase?.() ?? '';
      if (!ch || ch === '#1a1a1a' || ch === '#121212') {
        patch.appearance = {
          ...get().appearance,
          channel: '#F7F6F2',
          channelFinish: 'matte',
        };
      }
    }
    get().patch(patch);
    get().requestRebuild();
  },
  patchArt: (patch, phase = 'commit') => {
    const withSyncedZ = (art: ArtBodyParams, p: Partial<ArtBodyParams>): ArtBodyParams => {
      const next = { ...art, ...p };
      if (p.bottomFillMm != null || p.channelDepthMm != null || p.bodyHeightMm == null) {
        next.bodyHeightMm = Math.max(6, Math.min(60, next.bottomFillMm + next.channelDepthMm));
      }
      return next;
    };
    if (!isCommit(phase)) {
      scheduleDraftPatch({ art: patch });
      return;
    }
    flushDraftBeforeCommit();
    set((state) => ({
      art: withSyncedZ(state.art, patch),
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    get().requestRebuild();
  },
  patchGen1: (patch, phase = 'commit') => {
    if (!isCommit(phase)) {
      scheduleDraftPatch({ gen1: patch });
      return;
    }
    flushDraftBeforeCommit();
    set((state) => ({
      gen1: { ...state.gen1, ...patch },
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    get().requestRebuild();
  },
  patchGen2: (patch, phase = 'commit') => {
    if (!isCommit(phase)) {
      scheduleDraftPatch({ gen2: patch });
      return;
    }
    flushDraftBeforeCommit();
    set((state) => ({
      gen2: { ...state.gen2, ...patch },
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    get().requestRebuild();
  },
  patchGen3: (patch, phase = 'commit') => {
    if (!isCommit(phase)) {
      scheduleDraftPatch({ gen3: patch });
      return;
    }
    flushDraftBeforeCommit();
    set((state) => ({
      gen3: { ...state.gen3, ...patch },
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    get().requestRebuild();
  },
  setFit: (generation, fit) => {
    const clearance = fit === 'custom' ? undefined : FIT_CLEARANCE[fit];
    if (generation === 1) get().patchGen1({ fit, ...(clearance != null ? { insertionClearance: clearance, internalMode: 'auto' as const } : {}) });
    else get().patchGen2({ fit, ...(clearance != null ? { insertionClearance: clearance, internalMode: 'auto' as const } : {}) });
  },
  patchPath: (patch, phase = 'commit') => {
    if (!isCommit(phase)) {
      scheduleDraftPatch({ path: patch });
      return;
    }
    flushDraftBeforeCommit();
    set((state) => ({
      pathOptions: { ...state.pathOptions, ...patch },
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    get().requestRebuild();
  },
  softPatchPath: (patch) => set((state) => ({ pathOptions: { ...state.pathOptions, ...patch } })),
  patchMfg: (recipe, opts) => {
    const rebuild = opts?.rebuild !== false;
    set((state) => ({
      manufacturing: recipe(state.manufacturing),
      transient: state.transient ?? toProject(state),
    }));
    scheduleLiveHistory();
    if (rebuild) get().requestRebuild();
  },
  softPatchMfg: (recipe) => set((state) => ({ manufacturing: recipe(state.manufacturing) })),
  patchBridgesLive: (patch) =>
    set((state) => ({
      manufacturing: {
        ...state.manufacturing,
        bridges: { ...state.manufacturing.bridges, ...patch, elevation: 0 },
      },
    })),
  requestRebuild: (() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return (opts?: { delay?: number }) => {
      if (timer) clearTimeout(timer);
      const delay = opts?.delay ?? PARAM_COMMIT_REBUILD_MS;
      // Keep previous meshes on screen; only bump revision after the commit settles.
      const bump = () => {
        timer = null;
        set((state) => ({
          revision: state.revision + 1,
          status: 'building' as const,
          error: null,
        }));
      };
      if (delay <= 0) {
        bump();
        return;
      }
      timer = setTimeout(bump, delay);
    };
  })(),
  patchAppearance: (patch) => set((state) => ({ appearance: { ...state.appearance, ...patch } })),
  setPathColor: (pathId, hex) => {
    if (!get().manufacturing.paintByPath) return;
    set((state) => {
      const pathColors = { ...state.appearance.pathColors };
      if (!hex) delete pathColors[pathId];
      else pathColors[pathId] = hex;
      return {
        appearance: { ...state.appearance, pathColors },
        selectedPathId: pathId,
      };
    });
    // Older builds merged all NeonFlex into one mesh — rebuild once so each path is separate.
    const meshes = get().result?.meshes ?? [];
    if (meshes.some((mesh) => mesh.role === 'silicone' && !mesh.pathId)) {
      get().requestRebuild();
    }
  },
  applyLedToAllPaths: () => {
    const state = get();
    if (!state.manufacturing.paintByPath) return;
    const paths = state.drawing?.paths ?? [];
    if (!paths.length) return;
    const pathColors: Record<string, string> = {};
    paths.forEach((path) => {
      pathColors[path.id] = state.appearance.led;
    });
    set({ appearance: { ...state.appearance, pathColors } });
  },
  clearPathColors: () =>
    set((state) => ({
      appearance: { ...state.appearance, pathColors: {} },
      selectedPathId: state.manufacturing.paintByPath ? state.selectedPathId : null,
    })),
  toggleShow: (key) => set((state) => ({ appearance: { ...state.appearance, show: { ...state.appearance.show, [key]: !state.appearance.show[key] } } })),
  // New SVG / sample / text apply: always start as a single NeonFlex tube.
  // Multi-pass is an explicit choice after import (do not keep a prior 2–5 setting).
  setSvg: (svgText, svgName) => {
    set((state) => {
      const projectPatch = {
        svgText,
        svgName,
        pathOptions: { ...state.pathOptions, parallelInner: 0, parallelOuter: 0 },
        appearance: {
          ...state.appearance,
          pathColors: {},
          fitNonce: (state.appearance.fitNonce || 0) + 1,
          show: {
            ...state.appearance.show,
            channel: true,
            silicone: true,
            led: true,
          },
        },
        manufacturing: {
          ...state.manufacturing,
          paintByPath: false,
          bridges: {
            ...state.manufacturing.bridges,
            enabledIds: [],
            manual: [],
            placements: {},
            dismissedIds: [],
            placing: false,
          },
          wiring: { ...state.manufacturing.wiring, linkIds: [] },
        },
      };
      const next = { ...state, ...apply(state, projectPatch, true) };
      // Defer prepareDrawing to useModel (revision effect) — avoid double/triple sync parse on upload.
      if (!svgText.trim()) {
        return {
          ...next,
          drawing: null,
          result: null,
          error: null,
          status: 'idle' as const,
          selectedBridgeId: null,
          selectedMountId: null,
          selectedPathId: null,
          uiTool: 'orbit' as const,
          screenshotClean: false,
        };
      }
      return {
        ...next,
        // Clear paths immediately so stale geometry isn't shown; solid stays until rebuild.
        drawing: null,
        result: state.result,
        error: null,
        status: 'building' as const,
        selectedBridgeId: null,
        selectedMountId: null,
        selectedPathId: null,
        uiTool: 'orbit' as const,
        screenshotClean: false,
      };
    });
  },
  addMount: (x, y) => {
    const defaults = get().manufacturing.mountDefaults;
    const scale = get().manufacturing.scaleAccessories !== false ? Math.max(0.25, get().pathOptions.scale || 1) : 1;
    const mount: Mount = {
      id: uid(),
      kind: defaults.kind,
      x,
      y,
      diameter: defaults.diameter * scale,
      countersinkDiameter: defaults.countersinkDiameter * scale,
      tabWidth: defaults.tabWidth * scale,
      tabLength: defaults.tabLength * scale,
    };
    get().patchMfg((mfg) => ({ ...mfg, mounts: [...mfg.mounts, mount] }));
    set({ selectedMountId: mount.id });
  },
  toggleMountAt: (x, y, snapMm = 7) => {
    const mounts = get().manufacturing.mounts;
    let nearest: { id: string; dist: number } | null = null;
    for (const mount of mounts) {
      const dist = Math.hypot(mount.x - x, mount.y - y);
      if (dist <= snapMm && (!nearest || dist < nearest.dist)) nearest = { id: mount.id, dist };
    }
    if (nearest) {
      get().removeMount(nearest.id);
      return;
    }
    get().addMount(x, y);
  },
  autoAnchors: () => {
    const drawing = get().drawing;
    const defaults = get().manufacturing.mountDefaults;
    if (!drawing?.paths.length) return;
    const scale = get().manufacturing.scaleAccessories !== false ? Math.max(0.25, get().pathOptions.scale || 1) : 1;
    const mounts: Mount[] = [];
    for (const path of drawing.paths) {
      if (!path.points.length) continue;
      const ends = path.closed
        ? [path.points[0]]
        : [path.points[0], path.points[path.points.length - 1]];
      let cx = 0;
      let cy = 0;
      for (const p of path.points) {
        cx += p.x;
        cy += p.y;
      }
      cx /= path.points.length;
      cy /= path.points.length;
      const spots = [...ends, { x: cx, y: cy }];
      for (const spot of spots) {
        const tooClose = mounts.some((m) => Math.hypot(m.x - spot.x, m.y - spot.y) < 12);
        if (tooClose) continue;
        mounts.push({
          id: uid(),
          kind: defaults.kind,
          x: spot.x,
          y: spot.y,
          diameter: defaults.diameter * scale,
          countersinkDiameter: defaults.countersinkDiameter * scale,
          tabWidth: defaults.tabWidth * scale,
          tabLength: defaults.tabLength * scale,
        });
      }
    }
    // Replace existing mounts so auto-place is idempotent and easy to clear/redo.
    get().patchMfg((mfg) => ({ ...mfg, mounts }));
    set({ selectedMountId: mounts[0]?.id ?? null });
  },
  updateMount: (id, patch) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      mounts: mfg.mounts.map((mount) => (mount.id === id ? { ...mount, ...patch } : mount)),
    }));
  },
  removeMount: (id) => {
    const target = id ?? get().selectedMountId;
    if (!target) return;
    get().patchMfg((mfg) => ({ ...mfg, mounts: mfg.mounts.filter((mount) => mount.id !== target) }));
    set((state) => ({ selectedMountId: state.selectedMountId === target ? null : state.selectedMountId }));
  },
  clearMounts: () => {
    get().patchMfg((mfg) => ({ ...mfg, mounts: [] }));
    set({ selectedMountId: null });
  },
  selectMount: (id) =>
    set({
      selectedMountId: id,
      selectedBridgeId: id ? null : get().selectedBridgeId,
      selectedPathId: id ? null : get().selectedPathId,
    }),
  toggleBridge: (id) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        enabledIds: mfg.bridges.enabledIds.includes(id)
          ? mfg.bridges.enabledIds.filter((item) => item !== id)
          : [...mfg.bridges.enabledIds, id],
      },
    }));
    get().requestRebuild();
  },
  addManualBridge: (x1, y1, x2, y2) => {
    const id = uid();
    // Place only — do not auto-enable / auto-tunnel; user confirms via “Use bar”.
    get().softPatchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        manual: [...mfg.bridges.manual, { id, x1, y1, x2, y2 }],
        placing: true,
      },
    }));
    set({ selectedBridgeId: id, uiTool: 'bridge' });
  },
  updateManualBridge: (id, patch) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        manual: mfg.bridges.manual.map((bridge) => (bridge.id === id ? { ...bridge, ...patch } : bridge)),
        placements: {
          ...mfg.bridges.placements,
          [id]: {
            x1: patch.x1 ?? mfg.bridges.placements[id]?.x1 ?? mfg.bridges.manual.find((b) => b.id === id)?.x1 ?? 0,
            y1: patch.y1 ?? mfg.bridges.placements[id]?.y1 ?? mfg.bridges.manual.find((b) => b.id === id)?.y1 ?? 0,
            x2: patch.x2 ?? mfg.bridges.placements[id]?.x2 ?? mfg.bridges.manual.find((b) => b.id === id)?.x2 ?? 0,
            y2: patch.y2 ?? mfg.bridges.placements[id]?.y2 ?? mfg.bridges.manual.find((b) => b.id === id)?.y2 ?? 0,
          },
        },
      },
    }));
    if (get().manufacturing.bridges.enabledIds.includes(id)) get().requestRebuild();
  },
  setBridgePlacement: (id, placement) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        placements: { ...mfg.bridges.placements, [id]: placement },
      },
    }));
    if (get().manufacturing.bridges.enabledIds.includes(id)) get().requestRebuild();
  },
  setBridgePlacing: (placing) => {
    get().setUiTool(placing ? 'bridge' : 'select');
  },
  setTunnelPlacing: (placing) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      wiring: {
        ...mfg.wiring,
        placing,
        enabled: placing ? true : mfg.wiring.enabled,
        mode: placing ? 'manual' : mfg.wiring.mode,
        showGuides: placing ? true : mfg.wiring.showGuides,
      },
      bridges: { ...mfg.bridges, placing: placing ? false : mfg.bridges.placing },
    }));
    get().setUiTool(placing ? 'tunnel' : 'select');
  },
  addManualTunnel: (x1, y1, x2, y2) => {
    const id = uid();
    get().softPatchMfg((mfg) => ({
      ...mfg,
      wiring: {
        ...mfg.wiring,
        enabled: true,
        mode: 'manual',
        manual: [...(mfg.wiring.manual ?? []), { id, x1, y1, x2, y2 }],
        placing: true,
      },
    }));
    get().requestRebuild();
    set({ uiTool: 'tunnel' });
  },
  removeManualTunnel: (id) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      wiring: {
        ...mfg.wiring,
        manual: (mfg.wiring.manual ?? []).filter((seg) => seg.id !== id),
      },
    }));
    get().requestRebuild();
  },
  clearManualTunnels: () => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      wiring: { ...mfg.wiring, manual: [], placing: false },
    }));
    get().requestRebuild();
  },
  selectBridge: (id) =>
    set({
      selectedBridgeId: id,
      selectedMountId: id ? null : get().selectedMountId,
      selectedPathId: id ? null : get().selectedPathId,
    }),
  removeManualBridge: (id) => get().removeBridge(id),
  removeBridge: (id) => {
    const target = id ?? get().selectedBridgeId;
    if (!target) return;
    get().softPatchMfg((mfg) => {
      const isManual = mfg.bridges.manual.some((bridge) => bridge.id === target);
      const { [target]: _removed, ...placements } = mfg.bridges.placements;
      return {
        ...mfg,
        bridges: {
          ...mfg.bridges,
          manual: isManual ? mfg.bridges.manual.filter((bridge) => bridge.id !== target) : mfg.bridges.manual,
          enabledIds: mfg.bridges.enabledIds.filter((item) => item !== target),
          placements,
          dismissedIds: isManual
            ? mfg.bridges.dismissedIds
            : mfg.bridges.dismissedIds.includes(target)
              ? mfg.bridges.dismissedIds
              : [...mfg.bridges.dismissedIds, target],
        },
        wiring: { ...mfg.wiring, linkIds: mfg.wiring.linkIds.filter((item) => item !== target) },
      };
    });
    set((state) => ({ selectedBridgeId: state.selectedBridgeId === target ? null : state.selectedBridgeId }));
    get().requestRebuild();
  },
  clearBridges: () => {
    const suggested = get().drawing?.bridges.map((b) => b.id) ?? [];
    get().softPatchMfg((mfg) => ({
      ...mfg,
      bridges: {
        ...mfg.bridges,
        enabledIds: [],
        manual: [],
        placements: {},
        dismissedIds: suggested,
        placing: false,
      },
      wiring: { ...mfg.wiring, linkIds: [] },
    }));
    set({ selectedBridgeId: null });
    get().requestRebuild();
  },
  clearDesign: () => {
    set((state) => {
      const projectPatch = {
        svgText: '',
        svgName: '',
        pathOptions: { ...state.pathOptions, parallelInner: 0, parallelOuter: 0 },
        appearance: { ...state.appearance, pathColors: {} },
        manufacturing: {
          ...state.manufacturing,
          paintByPath: false,
          mounts: [],
          bridges: {
            ...state.manufacturing.bridges,
            enabledIds: [],
            manual: [],
            placements: {},
            dismissedIds: [],
            placing: false,
          },
          wiring: { ...state.manufacturing.wiring, linkIds: [] },
        },
      };
      return {
        ...apply(state, projectPatch, true),
        drawing: null,
        result: null,
        status: 'idle' as const,
        error: null,
        selectedBridgeId: null,
        selectedMountId: null,
        selectedPathId: null,
      };
    });
  },
  deleteSelection: () => {
    const state = get();
    if (state.selectedBridgeId) {
      state.removeBridge(state.selectedBridgeId);
      return;
    }
    if (state.selectedMountId) {
      state.removeMount(state.selectedMountId);
    }
  },
  toggleLink: (id) => {
    get().softPatchMfg((mfg) => ({
      ...mfg,
      wiring: {
        ...mfg.wiring,
        enabled: true,
        linkIds: mfg.wiring.linkIds.includes(id)
          ? mfg.wiring.linkIds.filter((item) => item !== id)
          : [...mfg.wiring.linkIds, id],
      },
    }));
    get().requestRebuild();
  },
  enableBridgeWithTunnel: (id, withTunnel = true) => {
    const mfg = get().manufacturing;
    const already =
      mfg.bridges.enabledIds.includes(id) &&
      (!withTunnel || mfg.wiring.linkIds.includes(id)) &&
      (!withTunnel || mfg.wiring.enabled);
    if (already) {
      set({ selectedBridgeId: id, selectedMountId: null });
      return;
    }
    get().softPatchMfg((current) => {
      const enabled = current.bridges.enabledIds.includes(id)
        ? current.bridges.enabledIds
        : [...current.bridges.enabledIds, id];
      const linkIds = withTunnel
        ? current.wiring.linkIds.includes(id)
          ? current.wiring.linkIds
          : [...current.wiring.linkIds, id]
        : current.wiring.linkIds.filter((item) => item !== id);
      return {
        ...current,
        bridges: { ...current.bridges, enabledIds: enabled },
        wiring: { ...current.wiring, enabled: withTunnel || current.wiring.enabled, linkIds },
      };
    });
    set({ selectedBridgeId: id, selectedMountId: null });
    if (withTunnel) {
      const appearance = get().appearance;
      if (!appearance.show.bridges) {
        get().patchAppearance({ show: { ...appearance.show, bridges: true, tunnels: true } });
      }
    }
    get().requestRebuild();
  },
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
    // Brand presets removed — keep a single editable bed.
    get().updatePrinter({ name: 'Bed', source: 'User bed size' });
  },
  resetGeneration: () => {
    const generation = get().generation;
    if (generation === 1) get().patch({ gen1: defaultGen1() });
    if (generation === 2) get().patch({ gen2: defaultGen2() });
    if (generation === 3) get().patch({ gen3: defaultGen3() });
  },
  resetAll: () =>
    get().patch({
      bodyStyle: 'channel',
      art: defaultArtBody(),
      gen1: defaultGen1(),
      gen2: defaultGen2(),
      gen3: defaultGen3(),
      manufacturing: defaultManufacturing(),
      pathOptions: defaultPathOptions(),
    }),
  loadProject: (project) => {
    const id = get().projectId;
    const hydrated = hydrateProject(project);
    saveProjectBlob(id, hydrated);
    set(runtimeReset(hydrated, id));
    get().requestRebuild();
  },
}));
}

type ProjectStore = ReturnType<typeof createProjectStore>;

/** Survive Vite HMR — duplicate module instances were splitting UI vs Canvas state (dead camera/orbit). */
const storeGlobal = globalThis as unknown as { __neonmatikProject?: ProjectStore; __neonmatikPersistBound?: boolean };
export const useProject: ProjectStore = storeGlobal.__neonmatikProject ?? createProjectStore();
storeGlobal.__neonmatikProject = useProject;

// On HMR, drop the singleton so the next reload binds fresh actions (stale setSvg froze imports).
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    delete storeGlobal.__neonmatikProject;
    delete storeGlobal.__neonmatikPersistBound;
  });
}

export function activeProjectStore(): ProjectStore {
  return useProject;
}

export function activePrinter(state: ProjectData): PrinterPreset {
  return state.printers.find((printer) => printer.id === state.activePrinterId) ?? state.printers[0];
}

export function refreshDrawing(state: ProjectData): PreparedDrawing {
  const prep = prepInputFromProject(state);
  return prepareDrawing(prep.svgText, prep);
}

if (typeof window !== 'undefined') {
  const g = globalThis as unknown as { __neonmatikPersistBound?: boolean };
  if (!g.__neonmatikPersistBound) {
  g.__neonmatikPersistBound = true;
  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  useProject.subscribe((state, prev) => {
    // Skip runtime-only noise (selection, status, result, uiTool, pose, drawing).
    const appearanceDurable =
      state.appearance === prev.appearance ||
      (state.appearance.led === prev.appearance.led &&
        state.appearance.channel === prev.appearance.channel &&
        state.appearance.channelFinish === prev.appearance.channelFinish &&
        state.appearance.channelMaterial === prev.appearance.channelMaterial &&
        state.appearance.wireframe === prev.appearance.wireframe &&
        state.appearance.section === prev.appearance.section &&
        state.appearance.sectionAxis === prev.appearance.sectionAxis &&
        state.appearance.sectionPos === prev.appearance.sectionPos &&
        state.appearance.projection === prev.appearance.projection &&
        state.appearance.view === prev.appearance.view &&
        state.appearance.background === prev.appearance.background &&
        state.appearance.presentation === prev.appearance.presentation &&
        state.appearance.surfaceMode === prev.appearance.surfaceMode &&
        state.appearance.viewLayout === prev.appearance.viewLayout &&
        state.appearance.bedMode === prev.appearance.bedMode &&
        state.appearance.showBendMarkers === prev.appearance.showBendMarkers &&
        state.appearance.transparentHoles === prev.appearance.transparentHoles &&
        state.appearance.dotted === prev.appearance.dotted &&
        state.appearance.exploded === prev.appearance.exploded &&
        state.appearance.show === prev.appearance.show &&
        state.appearance.pathColors === prev.appearance.pathColors);
    // Draft slider ticks change gen/path without bumping revision — skip JSON.stringify until commit.
    const geometryDraftOnly =
      state.revision === prev.revision &&
      state.manufacturing === prev.manufacturing &&
      state.name === prev.name &&
      state.svgText === prev.svgText &&
      state.svgName === prev.svgName &&
      state.generation === prev.generation &&
      appearanceDurable &&
      state.printers === prev.printers &&
      state.activePrinterId === prev.activePrinterId &&
      state.presets === prev.presets &&
      state.profiles === prev.profiles &&
      state.projectId === prev.projectId &&
      (state.gen1 !== prev.gen1 ||
        state.gen2 !== prev.gen2 ||
        state.gen3 !== prev.gen3 ||
        state.pathOptions !== prev.pathOptions);
    if (geometryDraftOnly) return;

    // Brightness / glow / ledOn / litLevel / fitNonce / screenshotNonce are ephemeral UI — do not rewrite the project blob every slider tick.
    if (
      state.revision === prev.revision &&
      state.name === prev.name &&
      state.svgText === prev.svgText &&
      state.svgName === prev.svgName &&
      state.generation === prev.generation &&
      state.gen1 === prev.gen1 &&
      state.gen2 === prev.gen2 &&
      state.gen3 === prev.gen3 &&
      state.manufacturing === prev.manufacturing &&
      appearanceDurable &&
      state.pathOptions === prev.pathOptions &&
      state.printers === prev.printers &&
      state.activePrinterId === prev.activePrinterId &&
      state.presets === prev.presets &&
      state.profiles === prev.profiles &&
      state.projectId === prev.projectId
    ) {
      return;
    }
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      const current = useProject.getState();
      const id = current.projectId || getCurrentProjectId() || createProjectId();
      saveProjectBlob(id, toProject(current));
    }, 550);
  });
  }
}
