import { normalizeFilledContours, offsetClosedPolygons } from '../channel/offset';
import { parseSvg } from '../svg/parseSvg';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import type { MeshData, Vec2 } from '../math';
import { meshBounds, pointInPoly, polygonArea } from '../math';

/** How the front cover seats on the tray. */
export type CoverFitId = 'outer' | 'inner';

/** LED facing direction. */
export type LightingId = 'front' | 'back';

/** @deprecated Kept for reading old presets — prefer coverFit + lighting. */
export type LetterStyleId =
  | 'solid'
  | 'shell'
  | 'acrylic_printed_back'
  | 'backlit'
  | 'led_floor'
  | CoverFitId;

export type LettersParams = {
  svgText: string;
  depthMm: number;
  wallMm: number;
  /** Cover seating: outer wrap vs inner drop-in. */
  coverFit: CoverFitId;
  /** LED direction: face glow vs rear halo. */
  lighting: LightingId;
  /** @deprecated mapped via migrateLegacyStyle */
  style?: LetterStyleId;
  /** @deprecated prefer coverFit */
  hollow?: boolean;
  faceMm: number;
  /** Thin internal plate thickness for LED mounting. */
  ledPlateMm: number;
  fitClearanceMm: number;
  ledHoleMm: number;
  ledPitchMm: number;
  /** Depth of the cover seat / lip (mm). */
  lipMm: number;
  baseMarginMm: number;
  baseHeightMm: number;
  draftDeg: number;
  targetWidthMm: number;
};

export type LettersPart = {
  id: string;
  name: string;
  mesh: MeshData;
  export: boolean;
  color: string;
  role: 'body' | 'face' | 'back' | 'led' | 'base';
};

export type LettersResult = {
  parts: LettersPart[];
  size: { x: number; y: number; z: number };
  letterCount: number;
  warnings: string[];
  coverFit: CoverFitId;
  lighting: LightingId;
};

export const COVER_FITS: {
  id: CoverFitId;
  en: string;
  tr: string;
  hintEn: string;
  hintTr: string;
}[] = [
  {
    id: 'outer',
    en: 'Outer wrap',
    tr: 'Dış saran kapak',
    hintEn: 'Notch outside the tray — face cups over the wall',
    hintTr: 'Çentik tablanın dışında — kapak duvarın dışını sarar',
  },
  {
    id: 'inner',
    en: 'Inner drop-in',
    tr: 'İçe gömülen kapak',
    hintEn: 'Notch inside the tray — face drops into the seat',
    hintTr: 'Çentik tablanın içinde — kapak içeri oturur',
  },
];

export const LIGHTING_STYLES: {
  id: LightingId;
  en: string;
  tr: string;
  hintEn: string;
  hintTr: string;
}[] = [
  {
    id: 'front',
    en: 'Front lit',
    tr: 'Önden aydınlatma',
    hintEn: 'LEDs face the acrylic — face glow',
    hintTr: 'LED’ler öne bakar — yüz parlar',
  },
  {
    id: 'back',
    en: 'Back lit',
    tr: 'Arkadan aydınlatma',
    hintEn: 'LEDs face the rear — halo / silhouette glow',
    hintTr: 'LED’ler arkaya bakar — hale / siluet',
  },
];

/** Map old single-style presets onto the new axes. */
export function migrateLegacyStyle(style?: LetterStyleId | string): {
  coverFit: CoverFitId;
  lighting: LightingId;
} {
  switch (style) {
    case 'outer':
      return { coverFit: 'outer', lighting: 'front' };
    case 'inner':
      return { coverFit: 'inner', lighting: 'front' };
    case 'backlit':
      return { coverFit: 'inner', lighting: 'back' };
    case 'led_floor':
      return { coverFit: 'inner', lighting: 'front' };
    case 'shell':
      return { coverFit: 'outer', lighting: 'front' };
    case 'acrylic_printed_back':
      return { coverFit: 'inner', lighting: 'front' };
    case 'solid':
    default:
      return { coverFit: 'outer', lighting: 'front' };
  }
}

function rings(polys: Vec2[][]): [number, number][][] {
  return polys.filter((p) => p.length >= 3).map((poly) => poly.map((pt) => [pt.x, pt.y] as [number, number]));
}

function extrude(api: ManifoldApi, polys: Vec2[][], height: number, fillRule: 'NonZero' | 'EvenOdd' = 'NonZero'): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  const section = new api.CrossSection(rings(polys), fillRule);
  if (section.isEmpty() || Math.abs(section.area()) < 0.05) return null;
  return section.extrude(height);
}

/**
 * Extrude a filled subject that may contain holes.
 * Never union each ring as its own solid — that would fill counters (O/A/B holes).
 */
function extrudeUnion(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (!polys.length) return null;
  const normalized = normalizeFilledContours(polys);
  // NonZero + nest windings is the font/SVG hole path; EvenOdd as fallback for messy imports.
  const joined = extrude(api, normalized, height, 'NonZero') ?? extrude(api, normalized, height, 'EvenOdd');
  if (joined) return joined;

  // Last resort: each outer with nested holes as one CrossSection, then union solids.
  const areas = normalized.map((poly) => ({ poly, area: Math.abs(polygonArea(poly)) }));
  const ordered = [...areas].sort((a, b) => b.area - a.area);
  const used = new Set<Vec2[]>();
  let body: ManifoldSolid | null = null;
  for (const outer of ordered) {
    if (used.has(outer.poly)) continue;
    const group = [outer.poly];
    used.add(outer.poly);
    for (const other of ordered) {
      if (used.has(other.poly) || other.area >= outer.area) continue;
      let sx = 0;
      let sy = 0;
      for (const p of other.poly) {
        sx += p.x;
        sy += p.y;
      }
      const pt = { x: sx / other.poly.length, y: sy / other.poly.length };
      if (!pointInPoly(pt, outer.poly)) continue;
      group.push(other.poly);
      used.add(other.poly);
    }
    const part =
      extrude(api, normalizeFilledContours(group), height, 'NonZero') ?? extrude(api, group, height, 'EvenOdd');
    if (!part) continue;
    body = body ? body.add(part) : part;
  }
  return body;
}

function solidMesh(solid: ManifoldSolid): MeshData {
  const mesh = solid.getMesh();
  const stride = mesh.numProp || 3;
  const count = Math.floor(mesh.vertProperties.length / stride);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = mesh.vertProperties[i * stride];
    positions[i * 3 + 1] = mesh.vertProperties[i * stride + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * stride + 2];
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

function scalePolys(polys: Vec2[][], sx: number, sy: number): Vec2[][] {
  return polys.map((poly) => poly.map((p) => ({ x: p.x * sx, y: p.y * sy })));
}

function boundsOf(polys: Vec2[][]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of polys) {
    for (const p of poly) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { minX, minY, maxX, maxY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

/** Clipper inset/outset — same class of 2D prep LetraMaker uses before Manifold extrude. */
function offsetPolys(polys: Vec2[][], delta: number): Vec2[][] {
  return offsetClosedPolygons(polys, delta);
}

function punchLedGrid(
  api: ManifoldApi,
  body: ManifoldSolid,
  bb: { w: number; h: number },
  holeMm: number,
  pitchMm: number,
  z: number,
  height: number,
): ManifoldSolid {
  const r = Math.max(0.4, holeMm / 2);
  const pitch = Math.max(holeMm + 1, pitchMm);
  let out = body;
  for (let x = pitch / 2; x < bb.w - pitch / 2; x += pitch) {
    for (let y = pitch / 2; y < bb.h - pitch / 2; y += pitch) {
      const hole = api.Manifold.cylinder(height, r, r, 14, false).translate([x, y, z]);
      out = out.subtract(hole);
    }
  }
  return out;
}

/**
 * Build tray: bottom + walls + cover seat.
 * Z=0 is the outside of the back face; +Z toward the front cover.
 */
function buildTray(
  api: ManifoldApi,
  polys: Vec2[][],
  depth: number,
  wall: number,
  bottom: number,
  lip: number,
  coverFit: CoverFitId,
): ManifoldSolid | null {
  let tray = extrudeUnion(api, polys, depth);
  if (!tray) return null;

  // Main cavity (leaves bottom + side walls).
  const cavityInner = offsetPolys(polys, -wall);
  const cavityH = Math.max(0.5, depth - bottom);
  const cavity = extrudeUnion(api, cavityInner, cavityH);
  if (cavity) tray = tray.subtract(cavity.translate([0, 0, bottom]));

  const seatH = Math.min(lip, Math.max(0.6, depth * 0.2));

  if (coverFit === 'inner') {
    // Widen cavity at the top so the face drops onto an inner ledge.
    const seatInner = offsetPolys(polys, -(wall - Math.min(wall * 0.55, lip + 0.2)));
    const seatCut = extrudeUnion(api, seatInner, seatH + 0.05);
    if (seatCut) tray = tray.subtract(seatCut.translate([0, 0, depth - seatH]));
  } else {
    // Outer wrap: step the outside of the wall at the top so the face can cup over.
    const outer = extrudeUnion(api, polys, seatH + 0.05);
    const stepped = extrudeUnion(api, offsetPolys(polys, -Math.min(wall * 0.55, lip + 0.15)), seatH + 0.05);
    if (outer && stepped) {
      const ring = outer.subtract(stepped);
      tray = tray.subtract(ring.translate([0, 0, depth - seatH]));
    }
  }

  return tray;
}

function buildFace(
  api: ManifoldApi,
  polys: Vec2[][],
  wall: number,
  faceMm: number,
  lip: number,
  fit: number,
  coverFit: CoverFitId,
): ManifoldSolid | null {
  // Skirt uses the 40% cover wall budget (lip), not just a short bevel.
  const skirt = Math.max(0.8, lip);

  if (coverFit === 'outer') {
    // Larger plate + downward rim that cups outside the tray.
    const platePolys = offsetPolys(polys, Math.max(0.3, lip - fit));
    let face = extrudeUnion(api, platePolys, faceMm);
    if (!face) return null;
    const rimOuter = platePolys;
    const rimInner = offsetPolys(polys, -fit);
    const rimShell = extrudeUnion(api, rimOuter, skirt);
    const rimCut = extrudeUnion(api, rimInner, skirt + 0.05);
    if (rimShell && rimCut) {
      const rim = rimShell.subtract(rimCut);
      face = face.add(rim.translate([0, 0, -skirt + 0.02]));
    }
    return face;
  }

  // Inner drop-in: smaller plate + short skirt into the seat.
  const platePolys = offsetPolys(polys, -(wall * 0.45 + fit));
  let face = extrudeUnion(api, platePolys, faceMm);
  if (!face) return null;
  const rimOuter = platePolys;
  const rimInner = offsetPolys(polys, -(wall * 0.45 + fit + Math.min(wall * 0.35, 1.2)));
  const rimShell = extrudeUnion(api, rimOuter, skirt);
  const rimCut = extrudeUnion(api, rimInner, skirt + 0.05);
  if (rimShell && rimCut) {
    const rim = rimShell.subtract(rimCut);
    face = face.add(rim.translate([0, 0, -skirt + 0.02]));
  }
  return face;
}

function buildLedPlate(
  api: ManifoldApi,
  polys: Vec2[][],
  wall: number,
  plateMm: number,
  fit: number,
  bb: { w: number; h: number },
  ledHole: number,
  ledPitch: number,
  lighting: LightingId,
): ManifoldSolid | null {
  // Slightly inside the cavity so it seats without fighting the walls.
  const platePolys = offsetPolys(polys, -(wall + fit + 0.15));
  let plate = extrudeUnion(api, platePolys, plateMm);
  if (!plate) return null;
  // Hole grid: “facing” is a layout cue — front keeps denser face-side holes;
  // back adds a clearance ring near the outer path for rear light spill.
  plate = punchLedGrid(api, plate, bb, ledHole, ledPitch, -0.05, plateMm + 0.2);
  if (lighting === 'back') {
    const spill = extrudeUnion(api, offsetPolys(polys, -(wall + fit + 0.8)), plateMm + 0.1);
    const keep = extrudeUnion(api, offsetPolys(polys, -(wall + fit + 2.2)), plateMm + 0.15);
    if (spill && keep) {
      const ring = spill.subtract(keep);
      plate = plate.subtract(ring.translate([0, 0, -0.02]));
    }
  }
  return plate;
}

export async function buildLetters(params: LettersParams): Promise<LettersResult> {
  const api = await getManifold();
  const warnings: string[] = [];

  const migrated =
    params.coverFit && params.lighting
      ? { coverFit: params.coverFit, lighting: params.lighting }
      : migrateLegacyStyle(params.style);
  const coverFit = migrated.coverFit;
  const lighting = migrated.lighting;

  const parsed = parseSvg(params.svgText || '', 0.35, true);
  const closed = parsed.paths.filter((p) => p.closed && p.points.length >= 3);
  const open = parsed.paths.filter((p) => !p.closed && p.points.length >= 2);

  let polys: Vec2[][] = closed.map((p) => p.points);
  if (!polys.length && open.length) {
    polys = open.map((p) => {
      const pts = [...p.points];
      const a = pts[0]!;
      const b = pts[pts.length - 1]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) > 0.5) pts.push({ ...a });
      return pts;
    });
    warnings.push('Open paths were closed for 3D letter extrusion.');
  }
  if (!polys.length) {
    polys = [
      [
        { x: 10, y: 10 },
        { x: 40, y: 90 },
        { x: 60, y: 90 },
        { x: 90, y: 10 },
        { x: 72, y: 10 },
        { x: 62, y: 40 },
        { x: 38, y: 40 },
        { x: 28, y: 10 },
      ],
      [
        { x: 42, y: 52 },
        { x: 58, y: 52 },
        { x: 50, y: 74 },
      ],
    ];
    warnings.push('No filled SVG — showing sample letter.');
  }

  // parseSvg already flips SVG Y-down → CAD Y-up. Do not flip again (that mirrored signs upside-down).
  polys = normalizeFilledContours(polys);
  const b0 = boundsOf(polys);
  const scale = params.targetWidthMm > 0 ? params.targetWidthMm / b0.w : 1;
  polys = scalePolys(polys, scale, scale);
  const b = boundsOf(polys);
  polys = polys.map((poly) => poly.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY })));
  polys = normalizeFilledContours(polys);
  const bb = boundsOf(polys);

  // FDM print/assembly floors — thin walls and tight fits fail on real printers.
  const PRINT_WALL_MIN = 1.2;
  const PRINT_FACE_MIN = 1.2;
  const PRINT_LIP_MIN = 1.6;
  const PRINT_BOTTOM_MIN = 1.2;
  const PRINT_FIT_MIN = 0.15;
  const PRINT_FIT_MAX = 0.45;

  const depth = Math.max(12, params.depthMm);
  const wall = Math.max(PRINT_WALL_MIN, params.wallMm);
  if (params.wallMm < PRINT_WALL_MIN) {
    warnings.push(`Wall raised to ${PRINT_WALL_MIN} mm for printable perimeter strength.`);
  }
  // Fixed split: tray walls 60% · cover walls 40% (front or back cover).
  const trayH = Math.round(depth * 0.6 * 100) / 100;
  const coverH = Math.round(depth * 0.4 * 100) / 100;
  const faceMm = Math.min(
    Math.max(PRINT_FACE_MIN, params.faceMm || 2),
    Math.max(PRINT_FACE_MIN, coverH * 0.4),
  );
  const ledPlateMm = Math.max(PRINT_FACE_MIN, params.ledPlateMm || 1.2);
  const fitRaw = params.fitClearanceMm ?? 0.25;
  const fit = Math.min(PRINT_FIT_MAX, Math.max(PRINT_FIT_MIN, fitRaw));
  if (fit !== fitRaw) {
    warnings.push(`Fit clearance clamped to ${fit.toFixed(2)} mm for assemblable FDM joins.`);
  }
  // Cover seat / skirt — must engage tray deep enough to register without glue jigs.
  const lip = Math.min(
    coverH,
    Math.max(
      PRINT_LIP_MIN,
      params.lipMm > 0 ? Math.min(params.lipMm, coverH) : Math.max(PRINT_LIP_MIN, coverH - faceMm),
    ),
  );
  const ledHole = Math.max(0.8, params.ledHoleMm || 3);
  const ledPitch = Math.max(4, params.ledPitchMm || 12);
  const bottom = Math.max(PRINT_BOTTOM_MIN, Math.min(wall, trayH * 0.22));

  if (ledPlateMm + bottom + 1 > trayH) {
    warnings.push(
      `LED plate + bottom need room inside the ${trayH.toFixed(1)} mm tray (60% of depth).`,
    );
  }
  warnings.push(`Depth split 60/40 — tray ${trayH.toFixed(1)} mm · cover ${coverH.toFixed(1)} mm.`);
  warnings.push(
    `Print joins: wall ${wall.toFixed(1)} · lip ${lip.toFixed(1)} · fit ${fit.toFixed(2)} mm — print tray flat on back, cover flat on face.`,
  );

  const tray = buildTray(api, polys, trayH, wall, bottom, lip, coverFit);
  if (!tray) throw new Error('Could not build back tray.');

  // For back-lit halo: open light paths in the tray bottom.
  let trayFinal = tray;
  if (lighting === 'back') {
    trayFinal = punchLedGrid(api, tray, bb, ledHole * 1.15, ledPitch, -0.1, bottom + 0.4);
  }

  const ledPlate = buildLedPlate(api, polys, wall, ledPlateMm, fit, bb, ledHole, ledPitch, lighting);
  if (!ledPlate) throw new Error('Could not build LED plate.');

  // Cover wall height = coverH (40%); plate thickness stays faceMm.
  const face = buildFace(api, polys, wall, faceMm, lip, fit, coverFit);
  if (!face) throw new Error('Could not build front cover.');

  // Stack along total depth: tray occupies [0, trayH], cover sits on the open end.
  // Front-lit: cover at +Z (front). Back-lit: same 60/40 walls; LEDs face rear.
  const ledZ =
    lighting === 'front'
      ? bottom + 0.2 // near tray floor — shine toward cover
      : Math.max(bottom + 0.2, trayH - lip - ledPlateMm - 0.3); // near cover seat — shine toward back

  const faceZ =
    coverFit === 'outer' ? trayH - 0.05 : trayH - Math.min(lip, coverH) * 0.35;

  const parts: LettersPart[] = [
    {
      id: 'back',
      name: lighting === 'back' ? 'Back tray (halo exits)' : 'Back tray',
      mesh: solidMesh(trayFinal),
      export: true,
      color: '#1a1a1a',
      role: 'back',
    },
    {
      id: 'led',
      name: lighting === 'front' ? 'LED plate (front-facing)' : 'LED plate (rear-facing)',
      mesh: solidMesh(ledPlate.translate([0, 0, ledZ])),
      export: true,
      color: '#FFFFFF',
      role: 'led',
    },
    {
      id: 'face',
      name: coverFit === 'outer' ? 'Front cover (outer wrap)' : 'Front cover (inner drop-in)',
      mesh: solidMesh(face.translate([0, 0, faceZ])),
      export: true,
      color: lighting === 'front' ? '#e8f4ff' : '#2a2a2a',
      role: 'face',
    },
  ];

  if (params.draftDeg > 0.1) {
    warnings.push(`Draft ${params.draftDeg}° preview uses straight walls in this build.`);
  }

  const bounds = parts.reduce(
    (acc, p) => {
      const m = meshBounds(p.mesh);
      return {
        minX: Math.min(acc.minX, m.min.x),
        minY: Math.min(acc.minY, m.min.y),
        minZ: Math.min(acc.minZ, m.min.z),
        maxX: Math.max(acc.maxX, m.max.x),
        maxY: Math.max(acc.maxY, m.max.y),
        maxZ: Math.max(acc.maxZ, m.max.z),
      };
    },
    { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity },
  );

  return {
    parts,
    size: {
      x: bounds.maxX - bounds.minX,
      y: bounds.maxY - bounds.minY,
      z: bounds.maxZ - bounds.minZ,
    },
    letterCount: polys.length,
    warnings: [...warnings, ...parsed.warnings.map((w) => w.message)],
    coverFit,
    lighting,
  };
}

export const SAMPLE_LETTERS_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="100mm" viewBox="0 0 120 100">
  <path fill="#111" stroke="none" d="M10 90 L40 10 L60 10 L90 90 L70 90 L55 50 L45 50 L30 90 Z"/>
  <path fill="#111" stroke="none" d="M100 10 L115 10 L115 90 L100 90 Z"/>
</svg>`;
