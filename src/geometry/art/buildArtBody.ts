import {
  normalizeFilledContours,
  offsetClosedPolygons,
  offsetStroke,
  unionPolygons,
} from '../channel/offset';
import { neonBodyLoop, sweepProfile } from '../channel/sweep';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import { dist2, polygonArea, polylineLength, type MeshData, type Vec2 } from '../math';
import type { BuildInput, BuildResult, ResultMesh } from '../modelTypes';
import { sectionArt } from '../profiles/section';
import type { ArtBodyParams, ArtShellMode } from '../../types/project';
import { assessPrintability } from '../validation/printability';
import { validateMesh } from '../validation/validate';

export type ResolvedArtShellMode = Exclude<ArtShellMode, 'auto'>;

function rings(polys: Vec2[][]): [number, number][][] {
  return polys.filter((poly) => poly.length >= 3).map((poly) => poly.map((point) => [point.x, point.y]));
}

function extrude(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  const section = new api.CrossSection(rings(polys), 'Positive');
  if (section.isEmpty() || section.area() < 0.05) return null;
  return section.extrude(height);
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

function resultMesh(
  id: string,
  name: string,
  role: ResultMesh['role'],
  mesh: MeshData,
  exp: boolean,
  color?: string,
  pathId?: string,
): ResultMesh {
  return { id, name, role, positions: mesh.positions, indices: mesh.indices, export: exp, color, pathId };
}

function densify(points: Vec2[], closed: boolean, maxSeg = 2): Vec2[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [];
  const n = points.length;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    out.push({ ...a });
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / maxSeg));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  if (!closed) out.push({ ...points[n - 1]! });
  return out;
}

function pathsBounds(paths: { points: Vec2[] }[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const path of paths) {
    for (const p of path.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 1, maxY: 1, w: 1, h: 1 };
  }
  return { minX, minY, maxX, maxY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
}

function polyBounds(polys: Vec2[][]) {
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
  if (!Number.isFinite(minX)) return { width: 0, height: 0 };
  return { width: maxX - minX, height: maxY - minY };
}

function netPolyArea(polys: Vec2[][]): number {
  return Math.abs(polys.reduce((sum, poly) => sum + polygonArea(poly), 0));
}

/** Closed, or open with ends close enough to treat as a fillable loop (split heart tip). */
export function isFillableLoop(points: Vec2[], closed: boolean, grooveHalfMm: number): boolean {
  if (points.length < 3) return false;
  if (closed) return true;
  const gap = dist2(points[0]!, points[points.length - 1]!);
  return gap <= Math.max(0.8, grooveHalfMm * 1.25);
}

/** Axis-aligned plate with uniform margin and optional corner fillet. */
export function roundedRectPoly(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radiusMm: number,
  segments = 8,
): Vec2[] {
  const w = Math.max(0.5, x1 - x0);
  const h = Math.max(0.5, y1 - y0);
  const r = Math.max(0, Math.min(radiusMm, w / 2 - 0.05, h / 2 - 0.05));
  if (r < 0.05) {
    return [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
  }
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    const pts: Vec2[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = a0 + ((a1 - a0) * i) / segments;
      pts.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r });
    }
    return pts;
  };
  return [
    ...arc(x0 + r, y0 + r, Math.PI, Math.PI * 1.5),
    ...arc(x1 - r, y0 + r, Math.PI * 1.5, Math.PI * 2),
    ...arc(x1 - r, y1 - r, 0, Math.PI * 0.5),
    ...arc(x0 + r, y1 - r, Math.PI * 0.5, Math.PI),
  ];
}

export function artPlateRect(
  paths: { points: Vec2[] }[],
  marginXMm: number,
  marginYMm: number,
  grooveHalfMm: number,
  filletMm: number,
  fit: 'rect' | 'square' = 'rect',
): {
  poly: Vec2[];
  width: number;
  height: number;
  contentW: number;
  contentH: number;
  marginX: number;
  marginY: number;
  fillet: number;
} {
  const b = pathsBounds(paths);
  const minMargin = grooveHalfMm + 1;
  let marginX = Math.max(2, marginXMm, minMargin);
  let marginY = Math.max(2, marginYMm, minMargin);
  let x0 = b.minX - marginX;
  let y0 = b.minY - marginY;
  let x1 = b.maxX + marginX;
  let y1 = b.maxY + marginY;
  if (fit === 'square') {
    const side = Math.max(x1 - x0, y1 - y0);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    x0 = cx - side / 2;
    x1 = cx + side / 2;
    y0 = cy - side / 2;
    y1 = cy + side / 2;
    marginX = (side - b.w) / 2;
    marginY = (side - b.h) / 2;
  }
  const width = x1 - x0;
  const height = y1 - y0;
  const fillet = Math.max(0, Math.min(filletMm, width / 2 - 0.1, height / 2 - 0.1));
  return {
    poly: roundedRectPoly(x0, y0, x1, y1, fillet, 10),
    width,
    height,
    contentW: b.w,
    contentH: b.h,
    marginX,
    marginY,
    fillet,
  };
}

export type ArtContourOptions = {
  grooveHalfMm: number;
  contourMm: number;
  filletMm: number;
  fillInside: boolean;
  fillOutside: boolean;
  /** Fill nested counters (O/A holes) when fillInside is on. */
  fillCounters?: boolean;
  /** Extra inflate before contour to merge nearby islands (mm). */
  mergeGapMm?: number;
  join?: 'round' | 'miter';
};

/**
 * Corel-style contour shell around the whole design:
 * 1) neon footprint ribbons (+ optional filled closed interiors)
 * 2) optional outward contour (`fillOutside`)
 * 3) optional morphological fillet on the contour outline
 */
export function artContourShell(
  paths: { points: Vec2[]; closed: boolean }[],
  opts: ArtContourOptions,
): {
  polys: Vec2[][];
  contour: number;
  fillet: number;
  footprintCount: number;
  filledLoops: number;
} {
  const grooveR = Math.max(0.4, opts.grooveHalfMm);
  const contour = Math.max(0.5, opts.contourMm);
  const fillInside = opts.fillInside !== false;
  const fillOutside = opts.fillOutside !== false;
  const fillCounters = opts.fillCounters !== false;
  const mergeGap = Math.max(0, opts.mergeGapMm ?? 0);
  const join = opts.join === 'miter' ? 'miter' : 'round';

  const footprint: Vec2[][] = [];
  for (const path of paths) {
    footprint.push(...offsetStroke(path.points, grooveR, path.closed, 'round', join));
  }

  const interiors: Vec2[][] = [];
  if (fillInside) {
    for (const path of paths) {
      if (!isFillableLoop(path.points, path.closed, grooveR)) continue;
      interiors.push(path.points.map((p) => ({ ...p })));
    }
  }
  const filledLoops = interiors.length;
  let interiorPolys = filledLoops ? normalizeFilledContours(interiors) : [];
  // Drop hole rings so counters (O/A) become solid fill.
  if (fillCounters && interiorPolys.length) {
    interiorPolys = interiorPolys.filter((poly) => polygonArea(poly) > 0);
  }

  /** Drop hole rings so the contour interior is a solid filled slab (no O/A voids). */
  const solidify = (polys: Vec2[][]) => {
    if (!fillCounters || !polys.length) return polys;
    const outers = polys.filter((poly) => polygonArea(poly) > 0);
    return outers.length ? outers : polys;
  };

  let silhouette = unionPolygons([...footprint, ...interiorPolys]);
  if (!silhouette.length) {
    for (const path of paths) {
      silhouette.push(
        ...offsetStroke(
          path.points,
          grooveR + (fillOutside ? contour : 0.01) + mergeGap,
          path.closed,
          'round',
          join,
        ),
      );
    }
    silhouette = solidify(unionPolygons(silhouette));
    return {
      polys: silhouette,
      contour: fillOutside ? contour : 0,
      fillet: 0,
      footprintCount: footprint.length,
      filledLoops,
    };
  }

  if (mergeGap >= 0.5) {
    const merged = offsetClosedPolygons(silhouette, mergeGap, join);
    if (merged.length) silhouette = merged;
  }

  let shell = silhouette;
  if (fillOutside) {
    const grown = offsetClosedPolygons(silhouette, contour, join);
    if (grown.length) shell = grown;
  }

  const fillet = Math.max(0, opts.filletMm);
  if (fillet >= 0.5) {
    const bloated = offsetClosedPolygons(shell, fillet, 'round');
    const rounded = bloated.length ? offsetClosedPolygons(bloated, -fillet, 'round') : [];
    if (rounded.length) shell = rounded;
  }

  // Contour shell = solid fill of the outer outline; neon grooves are cut later.
  shell = solidify(shell);

  return {
    polys: shell,
    contour: fillOutside ? contour : 0,
    fillet,
    footprintCount: footprint.length,
    filledLoops,
  };
}

export type ArtShellFeatures = {
  nPaths: number;
  nLoops: number;
  closedRatio: number;
  aspect: number;
  coverage: number;
};

/** Metrics used by the auto shell heuristic. */
export function artShellFeatures(
  paths: { points: Vec2[]; closed: boolean }[],
  grooveHalfMm = 2.4,
): ArtShellFeatures {
  const grooveR = Math.max(0.4, grooveHalfMm);
  const nPaths = paths.length;
  let totalLen = 0;
  let closedLen = 0;
  let nLoops = 0;
  for (const path of paths) {
    const len = Math.max(0.01, polylineLength(path.points, path.closed));
    totalLen += len;
    if (isFillableLoop(path.points, path.closed, grooveR)) {
      nLoops += 1;
      closedLen += len;
    }
  }
  const closedRatio = totalLen > 0 ? closedLen / totalLen : 0;
  const b = pathsBounds(paths);
  const aspect = b.w / Math.max(0.01, b.h);
  const footprint: Vec2[][] = [];
  for (const path of paths) {
    footprint.push(...offsetStroke(path.points, grooveR, path.closed, 'round', 'round'));
  }
  const silhouette = unionPolygons(footprint);
  const coverage = Math.min(1, netPolyArea(silhouette) / Math.max(1, b.w * b.h));
  return { nPaths, nLoops, closedRatio, aspect, coverage };
}

/**
 * Auto pick from SVG layout:
 * - Closed shape (heart, square, logo) → contour only
 * - Lettered writing (many open strokes / word) → filled letter shell (shape)
 * - Single open stroke (S) → contour
 */
export function suggestArtShellMode(
  paths: { points: Vec2[]; closed: boolean }[],
  grooveHalfMm = 2.4,
): ResolvedArtShellMode {
  if (!paths.length) return 'contour';
  const f = artShellFeatures(paths, grooveHalfMm);
  // Few closed loops dominating length → geometric shape → contour only.
  if (f.nLoops >= 1 && f.closedRatio >= 0.55 && f.nPaths <= 3) return 'contour';
  // Multi-path / word-like open writing → fill letter interiors + outer margin shell.
  if (f.nPaths >= 3 || (f.aspect >= 1.6 && f.closedRatio < 0.5)) return 'shape';
  return 'contour';
}

export type ResolvedArtShell = {
  mode: ResolvedArtShellMode;
  requested: ArtShellMode;
  polys: Vec2[][];
  width: number;
  height: number;
  margin: number;
  marginX: number;
  marginY: number;
  fillet: number;
  filledLoops: number;
  mergeGap: number;
};

/** Resolve shellMode → outer body polygons (with detail controls). */
export function resolveArtShell(
  paths: { points: Vec2[]; closed: boolean }[],
  art: ArtBodyParams,
  grooveHalfMm?: number,
): ResolvedArtShell {
  const grooveR = Math.max(0.4, grooveHalfMm ?? art.channelWidthMm / 2);
  const linked = art.marginLinked !== false;
  const margin = Math.max(0.5, art.bodyOffsetMm ?? 15);
  const marginX = Math.max(0.5, linked ? margin : (art.bodyMarginXMm ?? margin));
  const marginY = Math.max(0.5, linked ? margin : (art.bodyMarginYMm ?? margin));
  const contourMm = linked ? margin : (marginX + marginY) / 2;
  const fillet = Math.max(0, art.cornerFilletMm ?? 0);
  const mergeGap = Math.max(0, art.mergeGapMm ?? 0);
  const requested: ArtShellMode = art.shellMode ?? 'auto';
  const mode: ResolvedArtShellMode =
    requested === 'auto' ? suggestArtShellMode(paths, grooveR) : requested;

  if (mode === 'block') {
    const plate = artPlateRect(paths, marginX, marginY, grooveR, fillet, art.blockFit ?? 'rect');
    return {
      mode,
      requested,
      polys: [plate.poly],
      width: plate.width,
      height: plate.height,
      margin: Math.min(plate.marginX, plate.marginY),
      marginX: plate.marginX,
      marginY: plate.marginY,
      fillet: plate.fillet,
      filledLoops: 0,
      mergeGap: 0,
    };
  }

  // Text (shape mode): fill letter interiors + outer margin.
  // Geometric shape (contour mode): outer contour only — do not fill counters.
  const isLetterShell = mode === 'shape';
  const effectiveMerge =
    mergeGap > 0.05 ? mergeGap : isLetterShell ? Math.max(2, grooveR * 1.25) : 0;
  const shell = artContourShell(paths, {
    grooveHalfMm: grooveR,
    contourMm,
    filletMm: fillet,
    fillInside: isLetterShell,
    fillOutside: true,
    fillCounters: isLetterShell ? art.fillCounters !== false : false,
    mergeGapMm: effectiveMerge,
    join: art.shellJoin === 'miter' ? 'miter' : 'round',
  });
  const bounds = polyBounds(shell.polys);
  return {
    mode,
    requested,
    polys: shell.polys,
    width: bounds.width,
    height: bounds.height,
    margin: shell.contour,
    marginX: shell.contour,
    marginY: shell.contour,
    fillet: shell.fillet,
    filledLoops: shell.filledLoops,
    mergeGap: effectiveMerge,
  };
}

/** Overall sign size (en × boy × yükseklik) from current paths + ART params. */
export function estimateArtSignSize(
  paths: { points: Vec2[]; closed: boolean }[],
  art: ArtBodyParams,
): { widthMm: number; heightMm: number; depthMm: number; mode: ResolvedArtShellMode } {
  if (!paths.length) {
    return { widthMm: 0, heightMm: 0, depthMm: art.bodyHeightMm, mode: 'contour' };
  }
  const shell = resolveArtShell(paths, art);
  return {
    widthMm: shell.width,
    heightMm: shell.height,
    depthMm: art.bottomFillMm + art.channelDepthMm,
    mode: shell.mode,
  };
}

/**
 * Dolu Gövde ART: smart shell (block / contour / shape) + recessed neon grooves.
 */
export async function buildArtBody(input: BuildInput): Promise<BuildResult> {
  const api = await getManifold();
  const section = sectionArt(input.art);
  const warnings = [...input.warnings, ...section.warnings];
  const paths = input.paths.filter((path) => path.points.length >= 2);
  if (!paths.length) {
    return {
      meshes: [],
      warnings,
      validation: [],
      nominal: section.nominal,
      material: {
        centerlineMm: input.pathLength,
        neonMm: 0,
        ledMm: 0,
        siliconeMm: 0,
        pathCount: 0,
        componentCount: 0,
        size: { x: 0, y: 0, z: 0 },
        origin: { x: 0, y: 0, z: 0 },
        solidVolumeMm3: 0,
        massG: 0,
        density: input.density,
        sections: 0,
        screws: 0,
        fits: true,
      },
      coverOutline: [],
      cutPlanes: [],
      printability: { ready: false, issues: [] },
    };
  }

  const grooveR = section.nominal.innerWidth / 2;
  const height = section.nominal.outerHeight;
  const depth = section.nominal.channelDepth;
  const floorZ = section.nominal.floorZ;
  const holeRaw = input.art.cableHoleMm ?? 3.8;
  const holeD = holeRaw > 0.05 ? Math.max(2.5, Math.min(6, holeRaw)) : 0;
  const holeR = holeD / 2;

  const shell = resolveArtShell(paths, input.art, grooveR);
  if (!shell.polys.length) throw new Error('ART shell is empty — check path length vs channel width.');

  const content = pathsBounds(paths);
  const autoBit = shell.requested === 'auto' ? 'auto→' : '';
  const payBit =
    shell.mode === 'block'
      ? `pay ${shell.marginX.toFixed(1)}×${shell.marginY.toFixed(1)}`
      : `pay ${shell.margin.toFixed(1)}`;
  const extraBits = [
    shell.mergeGap > 0.05 ? `merge ${shell.mergeGap.toFixed(1)}` : null,
    shell.filledLoops ? `fill×${shell.filledLoops}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  warnings.push(
    `ART shell ${autoBit}${shell.mode} ${shell.width.toFixed(1)}×${shell.height.toFixed(1)} mm (content ${content.w.toFixed(1)}×${content.h.toFixed(1)}, ${payBit} mm, fillet ${shell.fillet.toFixed(1)}${extraBits ? `, ${extraBits}` : ''}).`,
  );

  const outers = shell.polys;
  const grooves: Vec2[][] = [];
  for (const path of paths) {
    grooves.push(...offsetStroke(path.points, grooveR, path.closed, 'round'));
  }

  let body = extrude(api, outers, height);
  if (!body) throw new Error('ART shell could not be extruded.');

  const groove = extrude(api, grooves, depth + 0.05);
  if (groove) body = body.subtract(groove.translate([0, 0, floorZ]));
  else warnings.push('Could not cut the recessed neon channel. Check path sharpness vs channel width.');

  let cableSolid: ManifoldSolid | null = null;
  if (holeD > 0.05) {
    const seen: { x: number; y: number }[] = [];
    const addHole = (x: number, y: number) => {
      if (seen.some((p) => Math.hypot(p.x - x, p.y - y) < holeR * 1.4)) return;
      seen.push({ x, y });
      const h = floorZ + holeR + 1.5;
      const hole = api.Manifold.cylinder(h, holeR, holeR, 18, false).translate([x, y, -0.3]);
      cableSolid = cableSolid ? cableSolid.add(hole) : hole;
    };
    for (const path of paths) {
      if (path.points.length < 2) continue;
      if (path.closed) {
        const p = path.points[0]!;
        addHole(p.x, p.y);
      } else {
        addHole(path.points[0]!.x, path.points[0]!.y);
        const last = path.points[path.points.length - 1]!;
        addHole(last.x, last.y);
      }
    }
    if (cableSolid) body = body.subtract(cableSolid);
  }

  const oz = input.offsetZ ?? 0;
  if (Math.abs(oz) > 1e-4) body = body.translate([0, 0, oz]);

  const prefix = (input.partNamePrefix || 'Sign').trim() || 'Sign';
  const meshes: ResultMesh[] = [
    resultMesh('channel', `${prefix} ART Body`, 'channel', solidMesh(body), true),
  ];

  const neon = section.preview.neon;
  if (neon) {
    const loop = neonBodyLoop(neon.width, neon.height, neon.z + oz, 12);
    paths.forEach((path, index) => {
      const mesh = sweepProfile(densify(path.points, path.closed), path.closed, [loop], {
        preserveSection: true,
      });
      if (!mesh.indices.length) return;
      meshes.push(
        resultMesh(
          `neon:${path.id}`,
          `Neon ${index + 1}`,
          'silicone',
          mesh,
          false,
          input.pathColors?.[path.id],
          path.id,
        ),
      );
    });
  }

  const validation = meshes.filter((m) => m.export).map((m) => validateMesh(m.name, m));
  const failed = validation.filter((item) => !item.watertight);
  if (failed.length) {
    warnings.push(
      `Validation failed for ${failed.map((item) => item.name).join(', ')}. Do not print until resolved.`,
    );
  }

  const nominal = {
    ...section.nominal,
    outerWidth: Math.max(shell.width, shell.height),
    wallThickness: shell.margin,
  };
  const printability = assessPrintability(nominal, validation, input.fdm, warnings);

  const box = body.boundingBox();
  const width = box.max[0] - box.min[0];
  const depthXY = box.max[1] - box.min[1];
  const heightZ = box.max[2] - Math.min(box.min[2], 0);
  const exportVolume = validation.reduce((sum, item) => sum + Math.max(0, item.volume), 0);
  const length = input.pathLength || paths.reduce((sum, path) => sum + polylineLength(path.points, path.closed), 0);
  const bedX = input.printer.x - input.split.margin * 2;
  const bedY = input.printer.y - input.split.margin * 2;
  const fitsXY = width <= bedX + 0.2 && depthXY <= bedY + 0.2;
  const fitsZ = heightZ <= input.printer.z + 0.2;

  return {
    meshes,
    warnings,
    validation,
    nominal,
    material: {
      centerlineMm: length,
      neonMm: length,
      ledMm: 0,
      siliconeMm: length,
      pathCount: paths.length,
      componentCount: meshes.filter((m) => m.export).length,
      size: { x: width, y: depthXY, z: heightZ },
      origin: { x: box.min[0], y: box.min[1], z: Math.min(box.min[2], 0) },
      solidVolumeMm3: exportVolume,
      massG: (exportVolume / 1000) * input.density,
      density: input.density,
      sections: 1,
      screws: 0,
      fits: fitsXY && fitsZ,
    },
    coverOutline: outers,
    cutPlanes: [],
    printability,
  };
}
