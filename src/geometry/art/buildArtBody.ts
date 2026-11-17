import { offsetStroke } from '../channel/offset';
import { neonBodyLoop, sweepProfile } from '../channel/sweep';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import { polylineLength, type MeshData, type Vec2 } from '../math';
import type { BuildInput, BuildResult, ResultMesh } from '../modelTypes';
import { sectionArt } from '../profiles/section';
import { assessPrintability } from '../validation/printability';
import { validateMesh } from '../validation/validate';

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
    return { minX: 0, minY: 0, maxX: 1, maxY: 1, w: 1, h: 1, cx: 0.5, cy: 0.5 };
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  return { minX, minY, maxX, maxY, w, h, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

/** Axis-aligned plate with independent X/Y margins and optional corner fillet. */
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
  // CCW from bottom-left, outward arcs at each corner.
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
  channelHalfMm: number,
  filletMm: number,
): {
  poly: Vec2[];
  width: number;
  height: number;
  contentW: number;
  contentH: number;
  marginX: number;
  marginY: number;
  fillet: number;
  cx: number;
  cy: number;
} {
  const b = pathsBounds(paths);
  const minMargin = channelHalfMm + 1;
  const marginX = Math.max(2, marginXMm, minMargin);
  const marginY = Math.max(2, marginYMm, minMargin);
  const x0 = b.minX - marginX;
  const y0 = b.minY - marginY;
  const x1 = b.maxX + marginX;
  const y1 = b.maxY + marginY;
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
    cx: b.cx,
    cy: b.cy,
  };
}

/**
 * Dolu Gövde ART: solid rectangular plate (X/Y margins + fillet) + recessed neon grooves.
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
  const holeD = Math.max(2.5, Math.min(6, input.art.cableHoleMm || 3.8));
  const holeR = holeD / 2;
  const reqX = Math.max(2, input.art.bodyMarginXMm ?? input.art.bodyOffsetMm ?? 15);
  const reqY = Math.max(2, input.art.bodyMarginYMm ?? input.art.bodyOffsetMm ?? 15);
  const reqFillet = Math.max(0, input.art.cornerFilletMm ?? 0);

  const plate = artPlateRect(paths, reqX, reqY, grooveR, reqFillet);
  if (plate.marginX > reqX + 0.05 || plate.marginY > reqY + 0.05) {
    warnings.push(
      `Margins raised to ${plate.marginX.toFixed(1)}×${plate.marginY.toFixed(1)} mm so the neon groove stays inside the plate.`,
    );
  }
  warnings.push(
    `ART plate ${plate.width.toFixed(1)}×${plate.height.toFixed(1)} mm (content ${plate.contentW.toFixed(1)}×${plate.contentH.toFixed(1)}, margin ${plate.marginX.toFixed(1)}×${plate.marginY.toFixed(1)}, fillet ${plate.fillet.toFixed(1)}).`,
  );

  const outers = [plate.poly];
  const grooves: Vec2[][] = [];
  for (const path of paths) {
    grooves.push(...offsetStroke(path.points, grooveR, path.closed, 'round'));
  }

  let body = extrude(api, outers, height);
  if (!body) throw new Error('ART plate could not be extruded.');

  const groove = extrude(api, grooves, depth + 0.05);
  if (groove) body = body.subtract(groove.translate([0, 0, floorZ]));
  else warnings.push('Could not cut the recessed neon channel. Check path sharpness vs channel width.');

  // Cable tunnels: open paths → start+end; closed → one hole at start.
  let cableSolid: ManifoldSolid | null = null;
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
    outerWidth: plate.width,
    wallThickness: Math.min(plate.marginX, plate.marginY),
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
