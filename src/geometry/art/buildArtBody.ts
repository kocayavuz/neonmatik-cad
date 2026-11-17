import {
  normalizeFilledContours,
  offsetClosedPolygons,
  offsetStroke,
  unionPolygons,
} from '../channel/offset';
import { neonBodyLoop, sweepProfile } from '../channel/sweep';
import { getManifold, type ManifoldApi, type ManifoldSolid } from '../manifold/runtime';
import { dist2, polylineLength, type MeshData, type Vec2 } from '../math';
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

/** Closed, or open with ends close enough to treat as a fillable loop (split heart tip). */
export function isFillableLoop(points: Vec2[], closed: boolean, grooveHalfMm: number): boolean {
  if (points.length < 3) return false;
  if (closed) return true;
  const gap = dist2(points[0]!, points[points.length - 1]!);
  return gap <= Math.max(0.8, grooveHalfMm * 1.25);
}

export type ArtContourOptions = {
  grooveHalfMm: number;
  contourMm: number;
  filletMm: number;
  fillInside: boolean;
  fillOutside: boolean;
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

  const footprint: Vec2[][] = [];
  for (const path of paths) {
    footprint.push(...offsetStroke(path.points, grooveR, path.closed, 'round', 'round'));
  }

  const interiors: Vec2[][] = [];
  if (fillInside) {
    for (const path of paths) {
      if (!isFillableLoop(path.points, path.closed, grooveR)) continue;
      interiors.push(path.points.map((p) => ({ ...p })));
    }
  }
  const filledLoops = interiors.length;
  const interiorPolys = filledLoops ? normalizeFilledContours(interiors) : [];

  let silhouette = unionPolygons([...footprint, ...interiorPolys]);
  if (!silhouette.length) {
    for (const path of paths) {
      silhouette.push(
        ...offsetStroke(path.points, grooveR + (fillOutside ? contour : 0.01), path.closed, 'round', 'round'),
      );
    }
    silhouette = unionPolygons(silhouette);
    return { polys: silhouette, contour: fillOutside ? contour : 0, fillet: 0, footprintCount: footprint.length, filledLoops };
  }

  let shell = silhouette;
  if (fillOutside) {
    const grown = offsetClosedPolygons(silhouette, contour, 'round');
    if (grown.length) shell = grown;
  }

  const fillet = Math.max(0, opts.filletMm);
  if (fillet >= 0.5) {
    const bloated = offsetClosedPolygons(shell, fillet, 'round');
    const rounded = bloated.length ? offsetClosedPolygons(bloated, -fillet, 'round') : [];
    if (rounded.length) shell = rounded;
  }

  return {
    polys: shell,
    contour: fillOutside ? contour : 0,
    fillet,
    footprintCount: footprint.length,
    filledLoops,
  };
}

/**
 * Dolu Gövde ART: Corel-style contour shell of the design + recessed neon grooves.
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

  const legacyMargin =
    typeof input.art.bodyMarginXMm === 'number' || typeof input.art.bodyMarginYMm === 'number'
      ? ((input.art.bodyMarginXMm ?? 15) + (input.art.bodyMarginYMm ?? 15)) / 2
      : null;
  const reqContour = Math.max(0.5, input.art.bodyOffsetMm ?? legacyMargin ?? 15);
  const reqFillet = Math.max(0, input.art.cornerFilletMm ?? 0);
  const fillInside = input.art.fillInside !== false;
  const fillOutside = input.art.fillOutside !== false;

  const shell = artContourShell(paths, {
    grooveHalfMm: grooveR,
    contourMm: reqContour,
    filletMm: reqFillet,
    fillInside,
    fillOutside,
  });
  if (!shell.polys.length) throw new Error('ART contour shell is empty — check path length vs channel width.');

  const bounds = polyBounds(shell.polys);
  const content = pathsBounds(paths);
  const fillBits = [
    fillInside ? `fill-in×${shell.filledLoops}` : 'hollow-in',
    fillOutside ? 'fill-out' : 'no-out',
  ].join(', ');
  warnings.push(
    `ART contour shell ${bounds.width.toFixed(1)}×${bounds.height.toFixed(1)} mm (content ${content.w.toFixed(1)}×${content.h.toFixed(1)}, contour ${shell.contour.toFixed(1)} mm, fillet ${shell.fillet.toFixed(1)}, ${fillBits}).`,
  );

  const outers = shell.polys;
  const grooves: Vec2[][] = [];
  for (const path of paths) {
    grooves.push(...offsetStroke(path.points, grooveR, path.closed, 'round'));
  }

  let body = extrude(api, outers, height);
  if (!body) throw new Error('ART contour could not be extruded.');

  const groove = extrude(api, grooves, depth + 0.05);
  if (groove) body = body.subtract(groove.translate([0, 0, floorZ]));
  else warnings.push('Could not cut the recessed neon channel. Check path sharpness vs channel width.');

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
    outerWidth: Math.max(bounds.width, bounds.height),
    wallThickness: shell.contour,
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
