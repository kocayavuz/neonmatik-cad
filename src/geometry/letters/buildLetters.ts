import { parseSvg } from '../svg/parseSvg';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import type { MeshData, Vec2 } from '../math';
import { meshBounds } from '../math';

export type LettersParams = {
  svgText: string;
  depthMm: number;
  wallMm: number;
  hollow: boolean;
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
};

export type LettersResult = {
  parts: LettersPart[];
  size: { x: number; y: number; z: number };
  letterCount: number;
  warnings: string[];
};

function rings(polys: Vec2[][]): [number, number][][] {
  return polys.filter((p) => p.length >= 3).map((poly) => poly.map((pt) => [pt.x, pt.y] as [number, number]));
}

function extrude(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  // EvenOdd so letter counters (holes) punch correctly when outer+inner share a CrossSection.
  const section = new api.CrossSection(rings(polys), 'EvenOdd');
  if (section.isEmpty() || Math.abs(section.area()) < 0.05) return null;
  return section.extrude(height);
}

function extrudeUnion(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (!polys.length) return null;
  // Prefer a single EvenOdd section; fall back to per-contour union if needed.
  const joined = extrude(api, polys, height);
  if (joined) return joined;
  let body: ManifoldSolid | null = null;
  for (const poly of polys) {
    const part = extrude(api, [poly], height);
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

function offsetPoly(poly: Vec2[], delta: number): Vec2[] {
  // Simple inward offset via centroid shrink — good enough for letter cavities.
  if (poly.length < 3 || Math.abs(delta) < 0.01) return poly;
  let cx = 0;
  let cy = 0;
  for (const p of poly) {
    cx += p.x;
    cy += p.y;
  }
  cx /= poly.length;
  cy /= poly.length;
  return poly.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const t = Math.max(0.15, 1 + delta / len);
    return { x: cx + dx * t, y: cy + dy * t };
  });
}

function rect(minX: number, minY: number, maxX: number, maxY: number): Vec2[] {
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

export async function buildLetters(params: LettersParams): Promise<LettersResult> {
  const api = await getManifold();
  const warnings: string[] = [];
  const parsed = parseSvg(params.svgText || '', 0.35, true);
  const closed = parsed.paths.filter((p) => p.closed && p.points.length >= 3);
  const open = parsed.paths.filter((p) => !p.closed && p.points.length >= 2);

  let polys: Vec2[][] = closed.map((p) => p.points);
  if (!polys.length && open.length) {
    // Treat near-closed strokes as filled outlines for corporea.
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
    // Default sample letter "A" style block for empty state preview.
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

  const b0 = boundsOf(polys);
  const scale = params.targetWidthMm > 0 ? params.targetWidthMm / b0.w : 1;
  polys = scalePolys(polys, scale, scale);
  const b = boundsOf(polys);
  // Normalize to origin
  polys = polys.map((poly) => poly.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY })));
  const bb = boundsOf(polys);

  const depth = Math.max(1, params.depthMm);
  let body = extrudeUnion(api, polys, depth);
  if (!body) throw new Error('Could not extrude letter shapes.');

  if (params.hollow && params.wallMm > 0.4) {
    const inner = polys.map((poly) => offsetPoly(poly, -params.wallMm));
    const cavity = extrudeUnion(api, inner, Math.max(0.5, depth - params.wallMm));
    if (cavity) {
      body = body.subtract(cavity.translate([0, 0, params.wallMm]));
    }
  }

  const parts: LettersPart[] = [
    { id: 'letters', name: '3D letters', mesh: solidMesh(body), export: true, color: '#d4c4a8' },
  ];

  if (params.baseHeightMm > 0.2 && params.baseMarginMm >= 0) {
    const basePoly = [
      rect(
        -params.baseMarginMm,
        -params.baseMarginMm,
        bb.w + params.baseMarginMm,
        bb.h + params.baseMarginMm,
      ),
    ];
    let base = extrude(api, basePoly, params.baseHeightMm);
    if (base) {
      const cut = extrude(api, polys, params.baseHeightMm + 0.05);
      if (cut) base = base.subtract(cut);
      // Union body sitting on base
      const stacked = body.translate([0, 0, params.baseHeightMm]).add(base);
      parts[0] = { id: 'letters', name: 'Letters + base', mesh: solidMesh(stacked), export: true, color: '#d4c4a8' };
      parts.push({ id: 'base-only', name: 'Base plate', mesh: solidMesh(base), export: true, color: '#8ea0ae' });
    }
  }

  // Optional draft: skip complex taper for MVP stability; flag in warnings if requested.
  if (params.draftDeg > 0.1) {
    warnings.push(`Draft ${params.draftDeg}° preview uses straight walls in this build.`);
  }

  const sizeMesh = parts[0]!.mesh;
  const bounds = meshBounds(sizeMesh);
  return {
    parts,
    size: {
      x: bounds.max.x - bounds.min.x,
      y: bounds.max.y - bounds.min.y,
      z: bounds.max.z - bounds.min.z,
    },
    letterCount: polys.length,
    warnings: [...warnings, ...parsed.warnings.map((w) => w.message)],
  };
}

export const SAMPLE_LETTERS_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="100mm" viewBox="0 0 120 100">
  <path fill="#111" stroke="none" d="M10 90 L40 10 L60 10 L90 90 L70 90 L55 50 L45 50 L30 90 Z"/>
  <path fill="#111" stroke="none" d="M100 10 L115 10 L115 90 L100 90 Z"/>
</svg>`;
