import { parseSvg } from '../svg/parseSvg';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import type { MeshData, Vec2 } from '../math';
import { meshBounds } from '../math';

/** LetraMaker-inspired letter constructions. */
export type LetterStyleId =
  | 'solid'
  | 'shell'
  | 'acrylic_printed_back'
  | 'backlit'
  | 'led_floor';

export type LettersParams = {
  svgText: string;
  depthMm: number;
  wallMm: number;
  /** @deprecated prefer style */
  hollow?: boolean;
  style: LetterStyleId;
  faceMm: number;
  fitClearanceMm: number;
  ledHoleMm: number;
  ledPitchMm: number;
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
};

export const LETTER_STYLES: { id: LetterStyleId; en: string; tr: string; hintEn: string; hintTr: string }[] = [
  {
    id: 'acrylic_printed_back',
    en: 'Acrylic face — printed back',
    tr: 'Yüz akrilik — baskı taban',
    hintEn: 'Face plate + body + printed back',
    hintTr: 'Yüz plaka + gövde + baskı taban',
  },
  {
    id: 'shell',
    en: 'Acrylic face — hollow back',
    tr: 'Yüz akrilik — oyuk taban',
    hintEn: 'Open-back channel shell',
    hintTr: 'Açık arkalı kanal kabuk',
  },
  {
    id: 'backlit',
    en: 'Backlit',
    tr: 'Arka aydınlatmalı',
    hintEn: 'Shell with LED cable exits',
    hintTr: 'Kabuk + LED kablo çıkışları',
  },
  {
    id: 'led_floor',
    en: 'LED floor',
    tr: 'LED tabanlı',
    hintEn: 'Shell with floor LED hole grid',
    hintTr: 'Tabanda LED delik ızgarası',
  },
  {
    id: 'solid',
    en: 'Solid body',
    tr: 'Dolu gövde',
    hintEn: 'Single extruded letter',
    hintTr: 'Tek parça ekstrüzyon',
  },
];

function rings(polys: Vec2[][]): [number, number][][] {
  return polys.filter((p) => p.length >= 3).map((poly) => poly.map((pt) => [pt.x, pt.y] as [number, number]));
}

function extrude(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  const section = new api.CrossSection(rings(polys), 'EvenOdd');
  if (section.isEmpty() || Math.abs(section.area()) < 0.05) return null;
  return section.extrude(height);
}

function extrudeUnion(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (!polys.length) return null;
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

function makeShell(
  api: ManifoldApi,
  polys: Vec2[][],
  depth: number,
  wall: number,
  openBack: boolean,
): ManifoldSolid | null {
  let body = extrudeUnion(api, polys, depth);
  if (!body) return null;
  if (wall > 0.4) {
    const inner = polys.map((poly) => offsetPoly(poly, -wall));
    const cavityH = openBack ? Math.max(0.5, depth - wall) : Math.max(0.5, depth - wall * 2);
    const cavityZ = openBack ? wall : wall;
    const cavity = extrudeUnion(api, inner, cavityH);
    if (cavity) body = body.subtract(cavity.translate([0, 0, cavityZ]));
  }
  return body;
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

function endCableHoles(
  api: ManifoldApi,
  body: ManifoldSolid,
  polys: Vec2[][],
  holeMm: number,
  height: number,
): ManifoldSolid {
  const r = Math.max(0.45, holeMm / 2);
  let out = body;
  const seen: { x: number; y: number }[] = [];
  for (const poly of polys) {
    if (poly.length < 2) continue;
    // Approximate “ends” as first/last vertices of each contour ring.
    for (const end of [poly[0]!, poly[poly.length - 1]!]) {
      if (seen.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < r * 2)) continue;
      seen.push(end);
      out = out.subtract(api.Manifold.cylinder(height, r, r, 14, false).translate([end.x, end.y, -0.2]));
    }
  }
  return out;
}

export async function buildLetters(params: LettersParams): Promise<LettersResult> {
  const api = await getManifold();
  const warnings: string[] = [];
  const style: LetterStyleId =
    params.style ?? (params.hollow ? 'shell' : 'solid');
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

  const b0 = boundsOf(polys);
  const scale = params.targetWidthMm > 0 ? params.targetWidthMm / b0.w : 1;
  polys = scalePolys(polys, scale, scale);
  const b = boundsOf(polys);
  polys = polys.map((poly) => poly.map((p) => ({ x: p.x - b.minX, y: p.y - b.minY })));
  const bb = boundsOf(polys);

  const depth = Math.max(1, params.depthMm);
  const wall = Math.max(0.6, params.wallMm);
  const faceMm = Math.max(0.4, params.faceMm || 2);
  const fit = Math.max(0, params.fitClearanceMm || 0.2);
  const ledHole = Math.max(0.8, params.ledHoleMm || 3);
  const ledPitch = Math.max(4, params.ledPitchMm || 12);
  const parts: LettersPart[] = [];

  if (style === 'solid') {
    const body = extrudeUnion(api, polys, depth);
    if (!body) throw new Error('Could not extrude letter shapes.');
    parts.push({ id: 'body', name: 'Letters body', mesh: solidMesh(body), export: true, color: '#d4c4a8', role: 'body' });
  } else if (style === 'shell') {
    const body = makeShell(api, polys, depth, wall, true);
    if (!body) throw new Error('Could not build shell letters.');
    parts.push({ id: 'body', name: 'Letter shell', mesh: solidMesh(body), export: true, color: '#c8b89a', role: 'body' });
  } else if (style === 'acrylic_printed_back') {
    const bodyDepth = Math.max(2, depth - faceMm);
    const body = makeShell(api, polys, bodyDepth, wall, false);
    if (!body) throw new Error('Could not build letter body.');
    const facePolys = polys.map((poly) => offsetPoly(poly, -fit));
    const face = extrudeUnion(api, facePolys, faceMm);
    const backInner = polys.map((poly) => offsetPoly(poly, -(wall + fit)));
    let back = extrudeUnion(api, polys, Math.max(1, wall));
    if (back && backInner.length) {
      const cut = extrudeUnion(api, backInner, Math.max(0.5, wall - 0.4));
      if (cut) back = back.subtract(cut.translate([0, 0, 0.4]));
    }
    parts.push({
      id: 'body',
      name: 'Letter body',
      mesh: solidMesh(body.translate([0, 0, faceMm])),
      export: true,
      color: '#1a1a1a',
      role: 'body',
    });
    if (face) {
      parts.push({ id: 'face', name: 'Acrylic face', mesh: solidMesh(face), export: true, color: '#e8f4ff', role: 'face' });
    }
    if (back) {
      parts.push({
        id: 'back',
        name: 'Printed back',
        mesh: solidMesh(back.translate([0, 0, faceMm + bodyDepth])),
        export: true,
        color: '#8ea0ae',
        role: 'back',
      });
    }
  } else if (style === 'backlit') {
    let body = makeShell(api, polys, depth, wall, true);
    if (!body) throw new Error('Could not build backlit shell.');
    body = endCableHoles(api, body, polys, ledHole, wall + 1.5);
    parts.push({ id: 'body', name: 'Backlit shell', mesh: solidMesh(body), export: true, color: '#1a1a1a', role: 'body' });
    const face = extrudeUnion(api, polys.map((p) => offsetPoly(p, -fit)), faceMm);
    if (face) {
      parts.push({
        id: 'face',
        name: 'Diffuser face',
        mesh: solidMesh(face.translate([0, 0, depth])),
        export: true,
        color: '#fff4e0',
        role: 'face',
      });
    }
  } else {
    // led_floor
    let body = makeShell(api, polys, depth, wall, true);
    if (!body) throw new Error('Could not build LED-floor shell.');
    body = punchLedGrid(api, body, bb, ledHole, ledPitch, -0.15, wall + 0.8);
    parts.push({ id: 'body', name: 'LED-floor shell', mesh: solidMesh(body), export: true, color: '#1a1a1a', role: 'body' });
  }

  if (params.baseHeightMm > 0.2 && params.baseMarginMm >= 0 && style === 'solid') {
    const basePoly = [rect(-params.baseMarginMm, -params.baseMarginMm, bb.w + params.baseMarginMm, bb.h + params.baseMarginMm)];
    let base = extrude(api, basePoly, params.baseHeightMm);
    if (base) {
      const cut = extrude(api, polys, params.baseHeightMm + 0.05);
      if (cut) base = base.subtract(cut);
      const bodyPart = parts.find((p) => p.id === 'body');
      if (bodyPart) {
        const lifted = extrudeUnion(api, polys, depth)?.translate([0, 0, params.baseHeightMm]);
        if (lifted) {
          const stacked = lifted.add(base);
          bodyPart.mesh = solidMesh(stacked);
          bodyPart.name = 'Letters + base';
        }
      }
      parts.push({ id: 'base', name: 'Base plate', mesh: solidMesh(base), export: true, color: '#8ea0ae', role: 'base' });
    }
  }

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
      z: Math.max(...parts.map((p) => {
        const b = meshBounds(p.mesh);
        return b.max.z - b.min.z;
      })),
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
