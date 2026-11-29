import { textToMonolineSvg } from '../design/textToSvg';

export type GenerationId = 1 | 2 | 3;
/** Orthogonal to Gen1/2/3 — standard neon channel vs solid recessed ART body. */
export type BodyStyle = 'channel' | 'art';
export type FitName = 'tight' | 'standard' | 'loose' | 'custom';

/** ART outer body strategy: filled plate, shape contour, or closed-shape fill. */
export type ArtShellMode = 'auto' | 'block' | 'contour' | 'shape';
/** Block plate aspect: fit content AABB, or force a square plate. */
export type ArtBlockFit = 'rect' | 'square';
/** Contour corner join style. */
export type ArtShellJoin = 'round' | 'miter';

/** Dolu Gövde ART — smart shell around the design + recessed neon groove. */
export interface ArtBodyParams {
  /** Outer shell strategy (auto picks from SVG). */
  shellMode: ArtShellMode;
  /** Master / linked margin (mm). Kept in sync when marginLinked. */
  bodyOffsetMm: number;
  /** Block plate margin on X / width (mm). */
  bodyMarginXMm: number;
  /** Block plate margin on Y / height (mm). */
  bodyMarginYMm: number;
  /** When true, X/Y margins follow bodyOffsetMm together. */
  marginLinked: boolean;
  /** Soften sharp corners of the shell outline (mm). 0 = leave as-offset. */
  cornerFilletMm: number;
  /** Block plate fit: rectangular AABB or forced square. */
  blockFit: ArtBlockFit;
  /** Extra inflate (mm) before contour so nearby letters merge into one cloud. */
  mergeGapMm: number;
  /** Shape mode: fill counters/holes (O, A) solid. */
  fillCounters: boolean;
  /** Contour / shape outline join. */
  shellJoin: ArtShellJoin;
  /** @deprecated Migrated into shellMode — kept for old project JSON. */
  fillInside?: boolean;
  /** @deprecated Migrated into shellMode — kept for old project JSON. */
  fillOutside?: boolean;
  /** Total solid height Z (mm). */
  bodyHeightMm: number;
  /** Recessed neon groove width (mm). */
  channelWidthMm: number;
  /** Groove depth from top surface (mm). */
  channelDepthMm: number;
  /** Minimum solid fill under the groove floor (mm). */
  bottomFillMm: 0.8 | 1.6 | 2.4;
  /** Cable exit tunnel diameter (mm). */
  cableHoleMm: number;
}
export type CoverMode = 'none' | 'internal' | 'external' | 'walled' | 'rear';
export type TunnelShape = 'circle' | 'rect';
export type LipShape = 'none' | 'rect' | 'wedge' | 'bead';
export type TopStyle = 'open' | 'slot';
export type MountKind = 'hole' | 'countersink' | 'keyhole' | 'tab' | 'hanging';
export type ChannelFinish = 'matte' | 'satin' | 'clear';
/** Plan-view open-path remate (SignFlex end style). */
export type EndCapStyle = 'round' | 'butt' | 'bevel';
/** Channel wall cross-section style. */
export type WallProfile = 'straight' | 'rounded' | 'bevel' | 'taper';
/** Viewport presentation extras for Completa shell. */
export type ViewLayoutMode = '3d' | '2d' | 'cotas';
export type BedMode = 'modelo' | 'bed';
export type BackWallShape = 'rect' | 'square';

export interface Gen1Params {
  neonWidth: number;
  neonHeight: number;
  internalMode: 'auto' | 'manual';
  internalChannelWidth: number;
  channelDepth: number;
  wallThickness: number;
  bottomThickness: number;
  insertionClearance: number;
  printingTolerance: number;
  fit: FitName;
  lips: boolean;
  lipWidth: number;
  lipHeight: number;
  openTop: boolean;
  topThickness: number;
  /** Extra print-bed flange beyond the outer wall, each side (SignFlex “margen base”). */
  baseMargin: number;
  /** Height of the bed flange under the channel floor (SignFlex “altura base”). */
  baseHeight: number;
  endCap?: EndCapStyle;
  wallProfile?: WallProfile;
}

export interface Gen2Params {
  ledWidth: number;
  ledThickness: number;
  diffuserWidth: number;
  diffuserHeight: number;
  insertionDepth: number;
  internalMode: 'auto' | 'manual';
  channelWidth: number;
  channelDepth: number;
  wallThickness: number;
  bottomThickness: number;
  insertionClearance: number;
  printingTolerance: number;
  fit: FitName;
  /** How far the mid-height retention bead projects into the cavity. */
  lipWidth: number;
  /** Vertical thickness of the retention bead. */
  lipHeight: number;
  /** Bead centerline height above the cavity floor (SignFlex “resalte”). */
  lipZ: number;
  rails: boolean;
  railWidth: number;
  railHeight: number;
  railSpacing: number;
  railPosition: number;
  baseMargin: number;
  baseHeight: number;
  /** Center-to-center LED chip pitch along the strip (visual Gen2 only). */
  ledPitch: number;
  endCap?: EndCapStyle;
  wallProfile?: WallProfile;
}

export interface Gen3Params {
  name: string;
  overallWidth: number;
  overallHeight: number;
  bottomWidth: number;
  wallThickness: number;
  cavityWidth: number;
  cavityHeight: number;
  bottomThickness: number;
  lipShape: LipShape;
  lipWidth: number;
  lipHeight: number;
  diffuserThickness: number;
  slotWidth: number;
  topStyle: TopStyle;
  guides: boolean;
  railWidth: number;
  railHeight: number;
  railSpacing: number;
  railPosition: number;
}

export interface Mount {
  id: string;
  kind: MountKind;
  x: number;
  y: number;
  diameter: number;
  countersinkDiameter: number;
  tabWidth: number;
  tabLength: number;
}

export interface ManualBridge {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** User-dragged placement for a suggested (or manual) bridge bar. */
export interface BridgePlacement {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Manufacturing {
  cover: {
    mode: CoverMode;
    thickness: number;
    clearance: number;
    wallHeight: number;
    overhang: number;
  };
  wiring: {
    enabled: boolean;
    /** auto = follow NeonFlex paths + linked bridges; manual = only drawn segments. */
    mode: 'auto' | 'manual';
    shape: TunnelShape;
    diameter: number;
    height: number;
    lateral: number;
    centered: boolean;
    elevation: number;
    entries: boolean;
    linkIds: string[];
    /** DIY tunnel centerlines (two-click segments). */
    manual: { id: string; x1: number; y1: number; x2: number; y2: number }[];
    placing: boolean;
    /** Marker-pen guide overlay in the viewport. */
    showGuides: boolean;
  };
  bridges: {
    enabledIds: string[];
    manual: ManualBridge[];
    /** Dragged endpoint overrides keyed by suggested/manual bridge id. */
    placements: Record<string, BridgePlacement>;
    /** Suggested bars the user deleted (hidden until design changes). */
    dismissedIds: string[];
    width: number;
    thickness: number;
    elevation: number;
    maxGap: number;
    /** Click two points in the viewport to place a connecting bar. */
    placing: boolean;
  };
  mounts: Mount[];
  mountDefaults: {
    kind: MountKind;
    diameter: number;
    countersinkDiameter: number;
    tabWidth: number;
    tabLength: number;
    placing: boolean;
  };
  split: {
    enabled: boolean;
    margin: number;
    keys: boolean;
    keyWidth: number;
    keyDepth: number;
    keyHeight: number;
    tolerance: number;
    originX: number;
    originY: number;
    /** Manual cut planes in model mm — never auto-generated from bed size. */
    cutsX: number[];
    cutsY: number[];
    /**
     * User-placed join pins on cut faces (SignFlex-style).
     * `along` is the coordinate across the cut (Y for an X-cut, X for a Y-cut).
     */
    pins: { axis: 'x' | 'y'; cut: number; along: number }[];
  };
  filamentDensity: number;
  costing: {
    neonPerMeter: number;
    ledPerMeter: number;
    filamentPerGram: number;
    screwUnit: number;
    wattsPerMeter: number;
    laborHours: number;
    laborRate: number;
    currency: string;
    /** Gross margin applied on top of materials + labor (0–1). */
    marginPercent: number;
    shipping: number;
    coverPerPart: number;
  };
  /** When true, mounts/bridges scale with pathOptions.scale. */
  scaleAccessories: boolean;
  /** Rectangular separator pins on split faces (in addition to keys). */
  separatorPins: boolean;
  /** Paint each path with a distinct channel color (visual / BOM). */
  paintByPath: boolean;
  fdm: {
    nozzleDiameter: number;
    layerHeight: number;
    minWallThickness: number;
  };
  backWall: {
    enabled: boolean;
    shape: BackWallShape;
    /** Extra XY margin around the sign AABB (mm). */
    margin: number;
    /** Rear wall thickness (mm). */
    thickness: number;
  };
}

export type PresentationMode = 'product' | 'manufacturing' | 'exploded';
/** Clean technical CAD vs FDM printed-product shading (same geometry). */
export type SurfaceMode = 'cad' | 'printed';
/** Simple neon light keys: off / low / mid / high. */
export type LitLevel = 'off' | 'low' | 'mid' | 'high';

export interface Appearance {
  led: string;
  ledOn: boolean;
  /** Discrete light key — preferred over deriving from brightness×glow (avoids sticky wrong key). */
  litLevel?: LitLevel;
  brightness: number;
  glowIntensity: number;
  /** When true, Gen2 LED chips stay visible through / without relying on diffuser hide. */
  dotted: boolean;
  channel: string;
  channelFinish: ChannelFinish;
  /** Optional filament family label for the channel (visual + BOM note). */
  channelMaterial: 'pla' | 'petg' | 'abs' | 'other';
  exploded: boolean;
  wireframe: boolean;
  section: boolean;
  sectionAxis: 'x' | 'y' | 'z';
  sectionPos: number;
  projection: 'perspective' | 'ortho';
  view: 'top' | 'bottom' | 'front' | 'back' | 'side' | 'left' | 'iso';
  fitNonce: number;
  /** Bump to capture a PNG of the 3D viewport and download it. */
  screenshotNonce: number;
  background: 'studio' | 'wall' | 'black' | 'grid';
  showWall: boolean;
  /** Product photo / assembly / exploded presentation of the same CAD. */
  presentation: PresentationMode;
  surfaceMode: SurfaceMode;
  /** 3D solid / plan 2D / dimension overlay. */
  viewLayout: ViewLayoutMode;
  /** Modelo (design space) vs printer bed packing. */
  bedMode: BedMode;
  /** Show tight-bend markers on the design layer. */
  showBendMarkers: boolean;
  /** Softer opacity on covers / mount holes for inspection. */
  transparentHoles: boolean;
  /** Optional per-path NeonFlex colors (path id → hex). Fallback is appearance.led. */
  pathColors: Record<string, string>;
  show: {
    design: boolean;
    channel: boolean;
    led: boolean;
    silicone: boolean;
    cover: boolean;
    tunnels: boolean;
    mounts: boolean;
    bridges: boolean;
    parts: boolean;
  };
}

export interface PrinterPreset {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  source: string;
}

export interface PathOptions {
  resolution: number;
  cornerRadius: number;
  cleanup: boolean;
  minSegment: number;
  includeFilled: boolean;
  minBendRadius: number;
  /** Uniform / X scale of the design. */
  scale: number;
  /** Y scale when aspectLocked is false; ignored (uses scale) when locked. */
  scaleY: number;
  /** When true, En and Boy stay proportional (one scale). */
  aspectLocked: boolean;
  offsetX: number;
  offsetY: number;
  /** Lift the whole sign along print Z (mm). Preview + exported solids. */
  offsetZ: number;
  rotationDeg: number;
  /** Split closed loops (O / 0) into two open arcs for end-feed NeonFlex. */
  splitClosed: boolean;
  /**
   * Extra NeonFlex centerlines inward of the source path (0–3).
   * Spacing uses channel outer width + air gap. 0 + outer 0 = single tube.
   */
  parallelInner: number;
  /**
   * Extra NeonFlex centerlines outward of the source path (0–3).
   * Source centerline is always kept when either side is > 0.
   */
  parallelOuter: number;
}

export interface SavedProfile {
  id: string;
  name: string;
  params: Gen3Params;
}

export interface SavedPreset {
  id: string;
  name: string;
  generation: GenerationId;
  gen1?: Gen1Params;
  gen2?: Gen2Params;
  gen3?: Gen3Params;
}

export interface ProjectData {
  version: 1;
  name: string;
  svgText: string;
  svgName: string;
  generation: GenerationId;
  /** Default channel — ART is an additive solid-body mode. */
  bodyStyle: BodyStyle;
  art: ArtBodyParams;
  gen1: Gen1Params;
  gen2: Gen2Params;
  gen3: Gen3Params;
  profiles: SavedProfile[];
  presets: SavedPreset[];
  manufacturing: Manufacturing;
  appearance: Appearance;
  printers: PrinterPreset[];
  activePrinterId: string;
  pathOptions: PathOptions;
}

export const FIT_CLEARANCE: Record<Exclude<FitName, 'custom'>, number> = {
  tight: 0.1,
  standard: 0.2,
  loose: 0.45,
};

export const WIDTH_PRESETS = [4.8, 5, 6, 8, 10, 12, 15];

/** Real NeonFlex / LED neon tube hues used in sign shops (compact paint set). */
export const LED_PRESETS: { name: string; hex: string; glow?: string; off?: string }[] = [
  // Daylight (~4000K) vs cool white (~6500K) stay visually distinct when lit — no pure-white glow.
  { name: 'Daylight', hex: '#FFB86B', glow: '#FFC878', off: '#E8D5C0' },
  { name: 'Cool white', hex: '#8FB8E0', glow: '#A8CCEC', off: '#B0BCC8' },
  { name: 'Red', hex: '#FF1E1E', glow: '#FF5A5A', off: '#C89494' },
  { name: 'Orange', hex: '#FF6B00', glow: '#FF9A3D', off: '#C8A890' },
  { name: 'Amber', hex: '#FFB000', glow: '#FFD24D', off: '#C8B890' },
  { name: 'Yellow', hex: '#FFE600', glow: '#FFF066', off: '#C8C490' },
  { name: 'Green', hex: '#00E676', glow: '#69F0AE', off: '#90B8A0' },
  { name: 'Turquoise', hex: '#00E5C8', glow: '#64FFDA', off: '#90B8B0' },
  { name: 'Blue', hex: '#2979FF', glow: '#82B1FF', off: '#90A8C8' },
  { name: 'Ice blue', hex: '#40C4FF', glow: '#80D8FF', off: '#98C0D4' },
  { name: 'Purple', hex: '#D500F9', glow: '#E040FB', off: '#B8A0C8' },
  { name: 'Pink', hex: '#FF4081', glow: '#FF80AB', off: '#C8A0B0' },
];

export const MATERIAL_PRESETS: { name: string; hex: string; finish: ChannelFinish; material?: Appearance['channelMaterial'] }[] = [
  { name: 'Black', hex: '#1A1A1A', finish: 'satin', material: 'petg' },
  { name: 'Matte black', hex: '#121212', finish: 'matte', material: 'petg' },
  { name: 'Anthracite', hex: '#2B2F33', finish: 'matte', material: 'petg' },
  { name: 'Gray', hex: '#8E9498', finish: 'matte', material: 'petg' },
  { name: 'White', hex: '#F3F3F0', finish: 'satin', material: 'petg' },
  { name: 'Matte white', hex: '#F7F6F2', finish: 'matte', material: 'petg' },
  { name: 'Red', hex: '#B42318', finish: 'satin', material: 'petg' },
  { name: 'Blue', hex: '#1D4ED8', finish: 'satin', material: 'petg' },
  { name: 'Green', hex: '#15803D', finish: 'satin', material: 'petg' },
  { name: 'Yellow', hex: '#CA8A04', finish: 'satin', material: 'petg' },
  { name: 'Transparent-like', hex: '#D5DDE2', finish: 'clear', material: 'petg' },
];

/** Default demo copy for neon / letters samples. */
export const SAMPLE_SIGN_TEXT = 'VIYOLED';

/** Built-in monoline sample — always spells SAMPLE_SIGN_TEXT. */
export const SAMPLE_SVG = textToMonolineSvg(SAMPLE_SIGN_TEXT, {
  sizeMm: 48,
  style: 'block',
  letterSpacing: 0.08,
  gapMm: 4,
});

export function defaultArtBody(): ArtBodyParams {
  return {
    // Auto: lettered text → filled shell; closed shape → contour only. Margin default 20 mm.
    shellMode: 'auto',
    bodyOffsetMm: 20,
    bodyMarginXMm: 20,
    bodyMarginYMm: 20,
    marginLinked: true,
    cornerFilletMm: 0,
    blockFit: 'rect',
    mergeGapMm: 0,
    fillCounters: true,
    shellJoin: 'round',
    channelWidthMm: 4.8,
    channelDepthMm: 10,
    bottomFillMm: 2.4,
    // Total Z = bottom fill + wall/groove height (walls sit on the floor).
    bodyHeightMm: 2.4 + 10,
    cableHoleMm: 3.8,
  };
}

function migrateShellMode(raw: Partial<ArtBodyParams>): ArtShellMode {
  const mode = raw.shellMode;
  if (mode === 'auto' || mode === 'block' || mode === 'contour' || mode === 'shape') return mode;
  // Legacy fill toggles → nearest shell mode.
  if (typeof raw.fillInside === 'boolean' || typeof raw.fillOutside === 'boolean') {
    const inside = raw.fillInside !== false;
    const outside = raw.fillOutside !== false;
    if (inside && outside) return 'shape';
    if (!inside && outside) return 'contour';
    if (inside && !outside) return 'shape';
    return 'contour';
  }
  return 'auto';
}

/** Normalize ART fields (legacy margins / fill toggles → shellMode + detail controls). */
export function normalizeArtBody(raw?: Partial<ArtBodyParams> | null): ArtBodyParams {
  const base = defaultArtBody();
  if (!raw) return base;
  const hasX = typeof raw.bodyMarginXMm === 'number' && Number.isFinite(raw.bodyMarginXMm);
  const hasY = typeof raw.bodyMarginYMm === 'number' && Number.isFinite(raw.bodyMarginYMm);
  const hasOffset = typeof raw.bodyOffsetMm === 'number' && Number.isFinite(raw.bodyOffsetMm);
  const offset = hasOffset
    ? Math.max(0.5, raw.bodyOffsetMm!)
    : hasX || hasY
      ? Math.max(0.5, ((hasX ? raw.bodyMarginXMm! : 15) + (hasY ? raw.bodyMarginYMm! : 15)) / 2)
      : base.bodyOffsetMm;
  const marginLinked = typeof raw.marginLinked === 'boolean' ? raw.marginLinked : base.marginLinked;
  const marginX = marginLinked
    ? offset
    : hasX
      ? Math.max(0.5, raw.bodyMarginXMm!)
      : offset;
  const marginY = marginLinked
    ? offset
    : hasY
      ? Math.max(0.5, raw.bodyMarginYMm!)
      : offset;
  const fillet =
    typeof raw.cornerFilletMm === 'number' && Number.isFinite(raw.cornerFilletMm)
      ? Math.max(0, raw.cornerFilletMm)
      : base.cornerFilletMm;
  const bottomRaw = typeof raw.bottomFillMm === 'number' && Number.isFinite(raw.bottomFillMm) ? raw.bottomFillMm : base.bottomFillMm;
  // Snap legacy 1 / 1.5 / 2 (and other values) to nearest 0.8 / 1.6 / 2.4.
  const bottomChoices = [0.8, 1.6, 2.4] as const;
  const bottom = bottomChoices.reduce((best, v) =>
    Math.abs(v - bottomRaw) < Math.abs(best - bottomRaw) ? v : best,
  );
  const blockFit = raw.blockFit === 'square' ? 'square' : 'rect';
  const mergeGap =
    typeof raw.mergeGapMm === 'number' && Number.isFinite(raw.mergeGapMm)
      ? Math.max(0, Math.min(40, raw.mergeGapMm))
      : base.mergeGapMm;
  const shellJoin = raw.shellJoin === 'miter' ? 'miter' : 'round';
  const channelDepth =
    typeof raw.channelDepthMm === 'number' && Number.isFinite(raw.channelDepthMm)
      ? Math.max(2, Math.min(48, raw.channelDepthMm))
      : base.channelDepthMm;
  // Walls sit on the floor: total Z is always bottom + wall height.
  const bodyHeightMm = Math.max(6, Math.min(60, bottom + channelDepth));
  return {
    ...base,
    ...raw,
    shellMode: migrateShellMode(raw),
    bodyOffsetMm: offset,
    bodyMarginXMm: marginX,
    bodyMarginYMm: marginY,
    marginLinked,
    cornerFilletMm: fillet,
    blockFit,
    mergeGapMm: mergeGap,
    fillCounters: typeof raw.fillCounters === 'boolean' ? raw.fillCounters : base.fillCounters,
    shellJoin,
    bottomFillMm: bottom,
    channelDepthMm: channelDepth,
    bodyHeightMm,
  };
}

export function defaultGen1(): Gen1Params {
  return {
    // Channel cavity preset 4.8 mm (auto = neonWidth + standard clearance 0.2).
    neonWidth: 4.6,
    // SignFlex Gen1: tube is taller than the cavity so the light face sits proud of the walls.
    neonHeight: 11,
    internalMode: 'auto',
    internalChannelWidth: 4.8,
    channelDepth: 10,
    wallThickness: 1.6,
    bottomThickness: 2.4,
    insertionClearance: FIT_CLEARANCE.standard,
    printingTolerance: 0,
    fit: 'standard',
    lips: false,
    lipWidth: 0.8,
    lipHeight: 1.2,
    openTop: true,
    topThickness: 1.2,
    // No flange by default: floor 2.4 + walls 10 = total 12.4. Walls start at floor top.
    baseMargin: 0,
    baseHeight: 0,
    endCap: 'round',
    wallProfile: 'straight',
  };
}

export function defaultGen2(): Gen2Params {
  return {
    ledWidth: 8,
    ledThickness: 1,
    diffuserWidth: 7.8,
    // Slightly proud of the 6.5 mm cavity so the neon face reads above the walls.
    diffuserHeight: 5.8,
    insertionDepth: 6.5,
    internalMode: 'auto',
    channelWidth: 8,
    channelDepth: 6.5,
    wallThickness: 1.6,
    bottomThickness: 2.4,
    insertionClearance: FIT_CLEARANCE.standard,
    printingTolerance: 0,
    fit: 'standard',
    lipWidth: 0.7,
    lipHeight: 0.8,
    lipZ: 4.5,
    rails: true,
    railWidth: 0.6,
    railHeight: 0.7,
    railSpacing: 5.6,
    railPosition: 0,
    baseMargin: 0,
    baseHeight: 0,
    ledPitch: 16.7,
    endCap: 'round',
    wallProfile: 'straight',
  };
}

export function defaultGen3(): Gen3Params {
  return {
    name: 'Flared slot',
    overallWidth: 16,
    overallHeight: 14,
    bottomWidth: 22,
    wallThickness: 1.8,
    cavityWidth: 10,
    cavityHeight: 8,
    bottomThickness: 2.2,
    lipShape: 'wedge',
    lipWidth: 1.2,
    lipHeight: 1.6,
    diffuserThickness: 1.4,
    slotWidth: 6,
    topStyle: 'slot',
    guides: false,
    railWidth: 0.8,
    railHeight: 1,
    railSpacing: 8,
    railPosition: 0,
  };
}

export function defaultManufacturing(): Manufacturing {
  return {
    cover: { mode: 'none', thickness: 1.2, clearance: 0.3, wallHeight: 4, overhang: 1.2 },
    wiring: {
      enabled: false,
      mode: 'auto',
      shape: 'circle',
      diameter: 2.2,
      height: 1.6,
      lateral: 0,
      centered: true,
      elevation: 1.1,
      entries: true,
      linkIds: [],
      manual: [],
      placing: false,
      showGuides: true,
    },
    bridges: {
      enabledIds: [],
      manual: [],
      placements: {},
      dismissedIds: [],
      width: 4,
      thickness: 2,
      elevation: 0,
      maxGap: 18,
      placing: false,
    },
    mounts: [],
    mountDefaults: {
      kind: 'hole',
      diameter: 3.2,
      countersinkDiameter: 6.2,
      tabWidth: 10,
      tabLength: 8,
      placing: false,
    },
    split: {
      enabled: false,
      margin: 4,
      keys: true,
      keyWidth: 8,
      keyDepth: 3,
      keyHeight: 2.4,
      tolerance: 0.3,
      originX: 0,
      originY: 0,
      cutsX: [],
      cutsY: [],
      pins: [],
    },
    filamentDensity: 1.27,
    costing: {
      neonPerMeter: 12,
      ledPerMeter: 8,
      filamentPerGram: 0.03,
      screwUnit: 0.15,
      wattsPerMeter: 12,
      laborHours: 0.5,
      laborRate: 25,
      currency: 'USD',
      marginPercent: 0.25,
      shipping: 0,
      coverPerPart: 2.5,
    },
    fdm: {
      nozzleDiameter: 0.4,
      layerHeight: 0.2,
      minWallThickness: 0.8,
    },
    backWall: {
      enabled: false,
      shape: 'rect',
      margin: 20,
      thickness: 2.4,
    },
    scaleAccessories: true,
    separatorPins: false,
    paintByPath: false,
  };
}

export const LIT_LEVEL: Record<
  LitLevel,
  { ledOn: boolean; brightness: number; glowIntensity: number; exposure: number; pointMul: number; bloom: boolean }
> = {
  // Live bloom when LEDs are on — AdaptiveBloom mounts EffectComposer only while lit.
  off: { ledOn: false, brightness: 1.2, glowIntensity: 0.85, exposure: 0.95, pointMul: 0, bloom: false },
  low: { ledOn: true, brightness: 1.25, glowIntensity: 1.05, exposure: 1.02, pointMul: 2.0, bloom: true },
  mid: { ledOn: true, brightness: 1.55, glowIntensity: 1.35, exposure: 1.06, pointMul: 2.8, bloom: true },
  high: { ledOn: true, brightness: 1.85, glowIntensity: 1.7, exposure: 1.12, pointMul: 3.6, bloom: true },
};

export function litLevelFromAppearance(
  a: Pick<Appearance, 'ledOn' | 'brightness' | 'glowIntensity' | 'litLevel'>,
): LitLevel {
  if (a.litLevel === 'off' || a.litLevel === 'low' || a.litLevel === 'mid' || a.litLevel === 'high') {
    return a.litLevel;
  }
  if (!a.ledOn) return 'off';
  const score = a.brightness * a.glowIntensity;
  if (score < 1.15) return 'low';
  if (score < 2.15) return 'mid';
  return 'high';
}

export function appearanceForLitLevel(level: LitLevel, current: Appearance): Appearance {
  const preset = LIT_LEVEL[level];
  return {
    ...current,
    litLevel: level,
    ledOn: preset.ledOn,
    brightness: preset.brightness,
    glowIntensity: preset.glowIntensity,
  };
}

/** Continuous neon power 0–100 from brightness × glow (LED off → 0). */
export function lightPowerPercent(
  a: Pick<Appearance, 'ledOn' | 'brightness' | 'glowIntensity'>,
): number {
  if (!a.ledOn) return 0;
  const score = a.brightness * a.glowIntensity;
  // low≈1.31 · mid≈2.09 · high≈3.15
  const t = (score - 0.9) / (3.2 - 0.9);
  return Math.round(Math.max(0, Math.min(100, t * 100)));
}

/** Map a fine 0–100 slider onto brightness / glow / nearest litLevel key. */
export function appearanceForLightPower(pct: number, _current?: Appearance): Partial<Appearance> {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  const brightness = 1.05 + t * 0.95;
  const glowIntensity = 0.9 + t * 1.0;
  const litLevel: LitLevel = t < 0.34 ? 'low' : t < 0.67 ? 'mid' : 'high';
  return {
    ledOn: true,
    brightness,
    glowIntensity,
    litLevel,
  };
}

/** Smooth exposure / point light / bloom from current brightness (not only 4 keys). */
export function continuousLitParams(
  a: Pick<Appearance, 'ledOn' | 'brightness' | 'glowIntensity'>,
): { exposure: number; pointMul: number; bloom: boolean } {
  if (!a.ledOn) return { exposure: 0.95, pointMul: 0, bloom: false };
  const score = a.brightness * a.glowIntensity;
  const t = Math.max(0, Math.min(1, (score - 0.9) / 2.3));
  return {
    exposure: 1.0 + t * 0.14,
    pointMul: 1.6 + t * 2.4,
    bloom: true,
  };
}

export function defaultAppearance(): Appearance {
  return {
    led: '#FFB86B',
    ledOn: true,
    litLevel: 'mid',
    brightness: LIT_LEVEL.mid.brightness,
    glowIntensity: LIT_LEVEL.mid.glowIntensity,
    dotted: false,
    // SignFlex-style matte black printed channel.
    channel: '#1A1A1A',
    channelFinish: 'matte',
    channelMaterial: 'petg',
    exploded: false,
    wireframe: false,
    section: false,
    sectionAxis: 'y',
    sectionPos: 0.55,
    fitNonce: 0,
    screenshotNonce: 0,
    background: 'studio',
    showWall: false,
    projection: 'perspective',
    view: 'iso',
    presentation: 'product',
    surfaceMode: 'cad',
    viewLayout: '3d',
    bedMode: 'modelo',
    showBendMarkers: true,
    transparentHoles: false,
    pathColors: {},
    show: {
      design: false,
      channel: true,
      led: true,
      silicone: true,
      cover: true,
      tunnels: false,
      mounts: true,
      bridges: true,
      parts: true,
    },
  };
}

/** Apply a presentation preset without changing CAD geometry. */
export function appearanceForPresentation(mode: PresentationMode, current: Appearance): Appearance {
  const base = { ...current, presentation: mode };
  if (mode === 'product') {
    // Keep the user’s lit key — don’t crush brightness into a mismatched mid.
    const level = litLevelFromAppearance(current);
    const lit = appearanceForLitLevel(level === 'off' ? 'mid' : level, current);
    return {
      ...base,
      ...lit,
      exploded: false,
      section: false,
      background: 'studio',
      surfaceMode: 'printed',
      show: {
        design: false,
        channel: true,
        led: true,
        silicone: true,
        cover: true,
        tunnels: false,
        mounts: true,
        bridges: true,
        parts: true,
      },
    };
  }
  if (mode === 'exploded') {
    return {
      ...base,
      exploded: true,
      section: false,
      ledOn: false,
      background: 'grid',
      surfaceMode: 'cad',
      show: {
        design: false,
        channel: true,
        led: true,
        silicone: true,
        cover: true,
        tunnels: true,
        mounts: true,
        bridges: true,
        parts: true,
      },
    };
  }
  return {
    ...base,
    exploded: false,
    ledOn: false,
    background: 'grid',
    surfaceMode: 'cad',
    show: {
      design: false,
      channel: true,
      led: true,
      silicone: true,
      cover: true,
      tunnels: true,
      mounts: true,
      bridges: true,
      parts: true,
    },
  };
}

export function defaultPathOptions(): PathOptions {
  return {
    // Chord error for Bézier/arc flatten — keep low so viewport walls aren’t polygonal.
    resolution: 0.22,
    cornerRadius: 0.5,
    cleanup: true,
    minSegment: 0.08,
    // Keep fill-only glyph outlines (Illustrator lettering) by default.
    includeFilled: true,
    // Default NeonFlex/LED strip bend floor (override with product datasheet).
    minBendRadius: 10,
    scale: 1,
    scaleY: 1,
    aspectLocked: true,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    rotationDeg: 0,
    splitClosed: true,
    parallelInner: 0,
    parallelOuter: 0,
  };
}

/** Migrate legacy `parallelPasses` (1–5 centered) into inner/outer counts. */
export function migrateParallelSides(opts: {
  parallelInner?: number;
  parallelOuter?: number;
  parallelPasses?: number;
}): { parallelInner: number; parallelOuter: number } {
  const clampSide = (n: unknown) => {
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(3, Math.round(n as number)));
  };
  const inner = clampSide(opts.parallelInner);
  const outer = clampSide(opts.parallelOuter);
  if (inner != null || outer != null) {
    return { parallelInner: inner ?? 0, parallelOuter: outer ?? 0 };
  }
  const passes = Number.isFinite(opts.parallelPasses)
    ? Math.max(1, Math.min(5, Math.round(opts.parallelPasses as number)))
    : 1;
  if (passes <= 1) return { parallelInner: 0, parallelOuter: 0 };
  // Odd counts were centered (3→1+1, 5→2+2). Even 2/4 → balanced sides + center.
  const each = Math.floor((passes - 1) / 2);
  const rem = (passes - 1) % 2;
  return { parallelInner: each + rem, parallelOuter: each };
}
