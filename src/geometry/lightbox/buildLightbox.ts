import { textToFilledLetterSvg } from '../../design/fontEngine';
import { parseSvg } from '../svg/parseSvg';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import type { MeshData, Vec2 } from '../math';
import { meshBounds } from '../math';

export type LightboxShape = 'round' | 'square' | 'rectangle';
export type LightboxFace = 'acrylic' | 'printed';
export type LightboxMount = 'wall' | 'ceiling';
export type LightboxSides = 'double' | 'single';

export type LightboxParams = {
  shape: LightboxShape;
  widthMm: number;
  heightMm: number;
  cornerRadiusMm: number;
  ringDepthMm: number;
  wallMm: number;
  sides: LightboxSides;
  mount: LightboxMount;
  wallDistanceMm: number;
  armHeightMm: number;
  dovetailClearanceMm: number;
  cableHoleMm: number;
  face: LightboxFace;
  acrylicMm: number;
  printedFaceMm: number;
  lidCoverMm: number;
  lidClickMm: number;
  lidOverlapMm: number;
  innerLip: boolean;
  lipWidthMm: number;
  text: string;
  /** Google/catalog font id for face letter cut (MakerWorld-style). */
  fontId: string;
  letterHeightMm: number;
  textOffsetYMm: number;
  textColor: string;
  logoSvg: string | null;
  logoWidthMm: number;
  logoOffsetYMm: number;
  ledMarks: boolean;
  ledStripWidthMm: number;
  lightColor: string;
  ringColor: string;
  faceColor: string;
  separateMm: number;
};

export type LightboxPart = {
  id: string;
  name: string;
  mesh: MeshData;
  export: boolean;
  color: string;
};

export type LightboxResult = {
  parts: LightboxPart[];
  size: { x: number; y: number; z: number };
  warnings: string[];
};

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

function roundedRect(w: number, h: number, r: number, segs = 8): Vec2[] {
  const rr = Math.max(0, Math.min(r, w / 2 - 0.1, h / 2 - 0.1));
  const hw = w / 2;
  const hh = h / 2;
  if (rr < 0.05) {
    return [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
  }
  const pts: Vec2[] = [];
  const corners: [number, number, number, number][] = [
    [hw - rr, hh - rr, 0, Math.PI / 2],
    [-hw + rr, hh - rr, Math.PI / 2, Math.PI],
    [-hw + rr, -hh + rr, Math.PI, (3 * Math.PI) / 2],
    [hw - rr, -hh + rr, (3 * Math.PI) / 2, 2 * Math.PI],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
    }
  }
  return pts;
}

function circle(r: number, segs = 48): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}

function extrude(api: ManifoldApi, poly: Vec2[], height: number): ManifoldSolid | null {
  if (height <= 0.05 || poly.length < 3) return null;
  const section = new api.CrossSection([poly.map((p) => [p.x, p.y] as [number, number])], 'Positive');
  if (section.isEmpty()) return null;
  return section.extrude(height);
}

function extrudeFilled(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  const rings = polys
    .filter((p) => p.length >= 3)
    .map((poly) => poly.map((pt) => [pt.x, pt.y] as [number, number]));
  if (!rings.length) return null;
  const section = new api.CrossSection(rings, 'EvenOdd');
  if (section.isEmpty() || Math.abs(section.area()) < 0.05) return null;
  return section.extrude(height);
}

function polysBounds(polys: Vec2[][]) {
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
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Center + optional uniform scale + Y flip (SVG → model) + Y offset. */
function placePolys(polys: Vec2[][], scale: number, offsetY: number): Vec2[][] {
  const b = polysBounds(polys);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return polys.map((poly) =>
    poly.map((p) => ({
      x: (p.x - cx) * scale,
      y: -(p.y - cy) * scale + offsetY,
    })),
  );
}

/** Build letter cutters at real mm height (letterHeightMm) centered on the face. */
async function textLetterCutters(
  api: ManifoldApi,
  params: LightboxParams,
  cutHeight: number,
): Promise<ManifoldSolid | null> {
  if (!params.text.trim() || params.letterHeightMm < 2) return null;
  try {
    const { svg } = await textToFilledLetterSvg({
      fontId: params.fontId || 'bebas-neue',
      text: params.text,
      sizeMm: params.letterHeightMm,
      letterSpacing: 0.04,
      lineHeight: 1.12,
      align: 'center',
    });
    const parsed = parseSvg(svg, 0.35, true);
    const polys = parsed.paths.filter((p) => p.closed && p.points.length >= 3).map((p) => p.points);
    if (!polys.length) return null;
    return extrudeFilled(api, placePolys(polys, 1, params.textOffsetYMm), cutHeight);
  } catch {
    return null;
  }
}

function logoCutters(
  api: ManifoldApi,
  params: LightboxParams,
  cutHeight: number,
): ManifoldSolid | null {
  if (!params.logoSvg?.trim() || params.logoWidthMm < 2) return null;
  try {
    const parsed = parseSvg(params.logoSvg, 0.35, true);
    const polys = parsed.paths.filter((p) => p.closed && p.points.length >= 3).map((p) => p.points);
    if (!polys.length) return null;
    const b = polysBounds(polys);
    if (b.w < 0.1) return null;
    const scale = params.logoWidthMm / b.w;
    return extrudeFilled(api, placePolys(polys, scale, params.logoOffsetYMm), cutHeight);
  } catch {
    return null;
  }
}

function outlineShape(p: LightboxParams): Vec2[] {
  if (p.shape === 'round') return circle(p.widthMm / 2);
  if (p.shape === 'square') return roundedRect(p.widthMm, p.widthMm, p.cornerRadiusMm);
  return roundedRect(p.widthMm, p.heightMm, p.cornerRadiusMm);
}

function insetPoly(poly: Vec2[], delta: number): Vec2[] {
  let cx = 0;
  let cy = 0;
  for (const pt of poly) {
    cx += pt.x;
    cy += pt.y;
  }
  cx /= poly.length;
  cy /= poly.length;
  return poly.map((pt) => {
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const t = Math.max(0.2, 1 - delta / len);
    return { x: cx + dx * t, y: cy + dy * t };
  });
}

export function defaultLightboxParams(): LightboxParams {
  return {
    shape: 'round',
    widthMm: 300,
    heightMm: 200,
    cornerRadiusMm: 25,
    ringDepthMm: 70,
    wallMm: 2.6,
    sides: 'double',
    mount: 'wall',
    wallDistanceMm: 45,
    armHeightMm: 70,
    dovetailClearanceMm: 0.5,
    cableHoleMm: 8,
    face: 'acrylic',
    acrylicMm: 3,
    printedFaceMm: 1.2,
    lidCoverMm: 6,
    lidClickMm: 0.4,
    lidOverlapMm: 7,
    innerLip: true,
    lipWidthMm: 3,
    text: 'CAFÉ',
    fontId: 'bebas-neue',
    letterHeightMm: 60,
    textOffsetYMm: 0,
    textColor: '#d8333a',
    logoSvg: null,
    logoWidthMm: 150,
    logoOffsetYMm: 0,
    ledMarks: true,
    ledStripWidthMm: 10,
    lightColor: '#fff2d6',
    ringColor: '#3a4554',
    faceColor: '#f4f1e8',
    separateMm: 0,
  };
}

export async function buildLightbox(params: LightboxParams): Promise<LightboxResult> {
  const api = await getManifold();
  const warnings: string[] = [];
  const sep = Math.max(0, params.separateMm);
  const outer = outlineShape(params);
  const inner = insetPoly(outer, params.wallMm);
  const depth = Math.max(10, params.ringDepthMm);

  let ringOuter = extrude(api, outer, depth);
  const ringInner = extrude(api, inner, depth + 0.2);
  if (!ringOuter || !ringInner) throw new Error('Could not build light-box ring.');
  let ring = ringOuter.subtract(ringInner.translate([0, 0, -0.1]));

  if (params.innerLip && params.lipWidthMm > 0.2) {
    const lipOuter = insetPoly(outer, params.wallMm * 0.2);
    const lipInner = insetPoly(outer, params.wallMm + params.lipWidthMm);
    const lip = extrude(api, lipOuter, 2);
    const lipCut = extrude(api, lipInner, 2.2);
    if (lip && lipCut) {
      ring = ring.add(lip.subtract(lipCut.translate([0, 0, -0.1])).translate([0, 0, 1]));
      if (params.sides === 'double') {
        ring = ring.add(lip.subtract(lipCut.translate([0, 0, -0.1])).translate([0, 0, depth - 3]));
      }
    }
  }

  // Cable hole at bottom
  if (params.cableHoleMm > 0.5) {
    const hole = api.Manifold.cylinder(params.wallMm * 4, params.cableHoleMm / 2, params.cableHoleMm / 2, 20, true)
      .rotate([90, 0, 0])
      .translate([0, -(params.shape === 'round' ? params.widthMm / 2 : params.heightMm / 2) + params.wallMm, depth / 2]);
    ring = ring.subtract(hole);
  }

  const faceT = params.face === 'acrylic' ? params.acrylicMm : params.printedFaceMm;
  const facePoly = insetPoly(outer, params.wallMm * 0.35);
  let face = extrude(api, facePoly, faceT);
  if (!face) throw new Error('Could not build face.');

  // Real mm cuts — letterHeightMm / logoWidthMm actually change the solid.
  const letterCut = await textLetterCutters(api, params, faceT + 0.6);
  if (letterCut) {
    face = face.subtract(letterCut.translate([0, 0, -0.2]));
    warnings.push(
      `Face letters cut at ${params.letterHeightMm.toFixed(0)} mm height (“${params.text}”).`,
    );
  } else if (params.text.trim()) {
    warnings.push('Face text could not be cut — check font/network, or export SVG for vinyl.');
  }
  const logoCut = logoCutters(api, params, faceT + 0.6);
  if (logoCut) {
    face = face.subtract(logoCut.translate([0, 0, -0.2]));
    warnings.push(`Logo cut at ${params.logoWidthMm.toFixed(0)} mm width.`);
  } else if (params.logoSvg) {
    warnings.push('Logo SVG could not be cut — export face SVG for vinyl / multicolour.');
  }

  // Lid ring that covers the face edge
  const lidOuter = insetPoly(outer, -params.lidCoverMm * 0.15);
  const lidInner = insetPoly(outer, params.lidCoverMm);
  let lid = extrude(api, lidOuter, params.lidOverlapMm);
  const lidCut = extrude(api, lidInner, params.lidOverlapMm + 0.2);
  if (lid && lidCut) lid = lid.subtract(lidCut.translate([0, 0, -0.1]));
  else lid = null;

  // Wall base / arm for double-sided projecting mount
  let base: ManifoldSolid | null = null;
  if (params.sides === 'double' && params.mount === 'wall') {
    const armW = Math.min(80, params.widthMm * 0.28);
    const armD = Math.max(20, params.wallDistanceMm);
    const armH = Math.max(20, params.armHeightMm);
    base = api.Manifold.cube([armW, armD, armH], true).translate([0, -(params.widthMm / 2 + armD / 2 - 4), armH / 2]);
    // Dovetail stub on ring side
    const dove = api.Manifold.cube([armW * 0.55, 12 + params.dovetailClearanceMm, armH * 0.7], true)
      .translate([0, -(params.widthMm / 2 - 2), armH / 2]);
    ring = ring.add(dove);
    warnings.push('Dovetail clearance applied to projecting arm stub.');
  } else if (params.mount === 'ceiling') {
    base = api.Manifold.cube([40, 40, 12], true).translate([0, 0, depth + 8]);
  } else {
    // Flat wall: keyhole plate
    base = api.Manifold.cube([Math.min(120, params.widthMm * 0.4), 8, 40], true)
      .translate([0, -(params.shape === 'round' ? params.widthMm / 2 : params.heightMm / 2) - 6, depth / 2]);
  }

  const parts: LightboxPart[] = [];
  const push = (id: string, name: string, solid: ManifoldSolid | null, color: string, dx = 0) => {
    if (!solid) return;
    const mesh = solidMesh(dx ? solid.translate([dx, 0, 0]) : solid);
    parts.push({ id, name, mesh, export: true, color });
  };

  push('ring', 'Ring', ring, params.ringColor, 0);
  push('face', params.face === 'acrylic' ? 'Acrylic face' : 'Printed face', face.translate([0, 0, depth + 1 + sep * 0.2]), params.faceColor, sep);
  if (params.sides === 'double') {
    push('face-back', 'Back face', face.translate([0, 0, -faceT - 1 - sep * 0.2]), params.faceColor, -sep);
  }
  push('lid', 'Lid', lid ? lid.translate([0, 0, depth + faceT + 2 + sep * 0.4]) : null, '#9aa3ad', sep * 1.4);
  if (params.sides === 'double' && lid) {
    push('lid-back', 'Back lid', lid.translate([0, 0, -params.lidOverlapMm - faceT - 2 - sep * 0.4]), '#9aa3ad', -sep * 1.4);
  }
  push('base', params.mount === 'ceiling' ? 'Ceiling mount' : 'Wall base', base, '#6b7280', sep * 2);

  if (params.ledMarks) {
    const strip = insetPoly(inner, params.ledStripWidthMm * 0.5);
    const mark = extrude(api, strip, 0.6);
    if (mark) {
      parts.push({
        id: 'led-marks',
        name: 'LED strip marks',
        mesh: solidMesh(mark.translate([0, 0, depth * 0.45])),
        export: false,
        color: params.lightColor,
      });
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const part of parts) {
    const b = meshBounds(part.mesh);
    minX = Math.min(minX, b.min.x);
    minY = Math.min(minY, b.min.y);
    minZ = Math.min(minZ, b.min.z);
    maxX = Math.max(maxX, b.max.x);
    maxY = Math.max(maxY, b.max.y);
    maxZ = Math.max(maxZ, b.max.z);
  }

  return {
    parts,
    size: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    warnings,
  };
}

export function faceCutSvg(params: LightboxParams): string {
  const outer = outlineShape(params);
  const d = outer.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') + ' Z';
  const w = params.widthMm + 20;
  const h = (params.shape === 'rectangle' ? params.heightMm : params.widthMm) + 20;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="${(-w / 2).toFixed(1)} ${(-h / 2).toFixed(1)} ${w} ${h}">
  <path fill="none" stroke="#111" stroke-width="0.4" d="${d}"/>
  ${params.text ? `<text x="0" y="${params.textOffsetYMm}" text-anchor="middle" font-size="${params.letterHeightMm}" fill="${params.textColor}" font-family="Arial Black, sans-serif">${escapeXml(params.text)}</text>` : ''}
</svg>`;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
