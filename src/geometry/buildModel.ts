import { buildArtBody } from './art/buildArtBody';
import { mergeMeshes, polylineLength, type MeshData, type Vec2 } from './math';
import { offsetStroke } from './channel/offset';
import { circleLoop, diffuserLoop, ledChipLoop, neonBodyLoop, rectLoop, samplePathPitch, sweepProfile } from './channel/sweep';
import { getManifold, meshToSolid, type ManifoldApi, type ManifoldSolid } from './manifold/runtime';
import { buildSection, type Section } from './profiles/section';
import type { BuildInput, BuildResult, ResultMesh } from './modelTypes';
import { assessPrintability } from './validation/printability';
import { validateMesh } from './validation/validate';

const PART_COLORS = ['#c9843d', '#7dcec2', '#d7c4a3', '#8ea0ae', '#c46b5a', '#9aaf7a'];

function rings(polys: Vec2[][]): [number, number][][] {
  return polys.filter((poly) => poly.length >= 3).map((poly) => poly.map((point) => [point.x, point.y]));
}

function extrude(api: ManifoldApi, polys: Vec2[][], height: number): ManifoldSolid | null {
  if (height <= 0.05 || !polys.length) return null;
  const section = new api.CrossSection(rings(polys), 'Positive');
  if (section.isEmpty() || section.area() < 0.05) return null;
  return section.extrude(height);
}

function fromMesh(api: ManifoldApi, mesh: MeshData): ManifoldSolid {
  const wrapped = new api.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices });
  return new (api.Manifold as unknown as new (mesh: ManifoldMeshLike) => ManifoldSolid)(wrapped);
}

interface ManifoldMeshLike {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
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

function crossings(paths: BuildInput['paths'], axis: 'x' | 'y', coord: number): number[] {
  const values: number[] = [];
  for (const path of paths) {
    const pts = path.points;
    const count = path.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const a0 = axis === 'x' ? a.x : a.y;
      const b0 = axis === 'x' ? b.x : b.y;
      if ((a0 - coord) * (b0 - coord) > 0) continue;
      const denom = b0 - a0;
      if (Math.abs(denom) < 1e-9) continue;
      const t = (coord - a0) / denom;
      if (t < 0 || t > 1) continue;
      const a1 = axis === 'x' ? a.y : a.x;
      const b1 = axis === 'x' ? b.y : b.x;
      values.push(a1 + (b1 - a1) * t);
    }
  }
  values.sort((a, b) => a - b);
  const clustered: number[] = [];
  for (const value of values) {
    if (!clustered.length || value - clustered[clustered.length - 1] > 14) clustered.push(value);
  }
  return clustered;
}

export async function buildModel(input: BuildInput): Promise<BuildResult> {
  // Additive ART solid body — leave Gen1/2/3 channel path untouched.
  if ((input.bodyStyle ?? 'channel') === 'art') {
    return buildArtBody(input);
  }

  const api = await getManifold();
  const section = buildSection(input.generation, input.gen1, input.gen2, input.gen3);
  const warnings = [...input.warnings, ...section.warnings];
  const paths = input.paths.filter((path) => path.points.length >= 2);
  if (!paths.length) {
    return emptyResult(section, warnings, input);
  }

  let channel = await buildChannel(api, input, section, paths, warnings);
  const backWall = buildBackWall(api, input, section, paths);
  if (backWall) {
    channel = channel.add(backWall);
  }
  const coverOutline = coverPolygons(input, section, paths);
  let cover = buildCover(api, input, section, coverOutline, warnings);
  let coverParts: ManifoldSolid[] | null = null;
  const ghosts: ResultMesh[] = [];

  if (input.bridgeSegments.length) {
    const bridges = bridgeSolid(api, input, section);
    if (bridges) {
      ghosts.push(resultMesh('bridge-ghost', 'Bridges', 'bridge', solidMesh(bridges), false, '#d7c4a3'));
      channel = channel.add(bridges);
    }
  }

  const tunnel = tunnelSolid(api, input, section, paths, warnings);
  if (tunnel) {
    ghosts.push(resultMesh('tunnel-ghost', 'Cable tunnel', 'tunnel', solidMesh(tunnel), false, '#e07a68'));
    channel = channel.subtract(tunnel);
  }

  // Vertical cable exits under every open NeonFlex start/end (independent of floor tunnel).
  const endCables = neonFlexEndCableHoles(api, input, section, paths);
  if (endCables) {
    ghosts.push(resultMesh('cable-ends', 'NeonFlex cable holes', 'tunnel', solidMesh(endCables), false, '#e07a68'));
    channel = channel.subtract(endCables);
  }

  channel = applyMounts(api, channel, input, section, paths, warnings, ghosts);

  const oz = input.offsetZ ?? 0;
  if (Math.abs(oz) > 1e-4) {
    channel = channel.translate([0, 0, oz]);
    if (cover) cover = cover.translate([0, 0, oz]);
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      const positions = new Float32Array(g.positions);
      for (let j = 2; j < positions.length; j += 3) positions[j] += oz;
      ghosts[i] = { ...g, positions };
    }
  }

  const channelBox = channel.boundingBox();
  const width = channelBox.max[0] - channelBox.min[0];
  const depth = channelBox.max[1] - channelBox.min[1];
  const height = Math.max(channelBox.max[2], cover ? cover.boundingBox().max[2] : 0) - Math.min(channelBox.min[2], 0);
  const bedX = input.printer.x - input.split.margin * 2;
  const bedY = input.printer.y - input.split.margin * 2;
  const fitsXY = width <= bedX + 0.2 && depth <= bedY + 0.2;
  const fitsZ = height <= input.printer.z + 0.2;
  if (!fitsZ) warnings.push(`The model is ${height.toFixed(1)} mm tall and the ${input.printer.name} build height is ${input.printer.z} mm. It is not split vertically, because a horizontal cut would open the channel.`);

  // Cuts are manual only — never auto-slice to fit the bed.
  const xCuts = input.split.enabled
    ? [...(input.split.cutsX ?? [])].filter((c) => Number.isFinite(c)).sort((a, b) => a - b)
    : [];
  const yCuts = input.split.enabled
    ? [...(input.split.cutsY ?? [])].filter((c) => Number.isFinite(c)).sort((a, b) => a - b)
    : [];
  if (!fitsXY) {
    warnings.push(
      `The sign is ${width.toFixed(0)} × ${depth.toFixed(0)} mm and the bed is ${input.printer.x} × ${input.printer.y} mm. Add manual cut planes (with clips) if you want separate bed sections.`,
    );
  }
  if (input.split.enabled && !xCuts.length && !yCuts.length) {
    warnings.push('Split is on, but no cut planes are set. Add X/Y cuts yourself — nothing is auto-cut to the bed.');
  }
  warnCriticalCuts(warnings, input, paths, xCuts, yCuts);

  let parts = [channel];
  if (xCuts.length || yCuts.length) {
    parts = splitSolid(api, channel, 'x', xCuts, input, paths);
    let yParts: ManifoldSolid[] = [];
    for (const part of parts) yParts = yParts.concat(splitSolid(api, part, 'y', yCuts, input, paths));
    parts = yParts.filter((part) => !part.isEmpty() && part.volume() > 0.5);
  }
  if (cover && (xCuts.length || yCuts.length)) {
    let splitCover = splitSolid(api, cover, 'x', xCuts, { ...input, split: { ...input.split, keys: false } }, paths);
    let yParts: ManifoldSolid[] = [];
    for (const part of splitCover) {
      yParts = yParts.concat(splitSolid(api, part, 'y', yCuts, { ...input, split: { ...input.split, keys: false } }, paths));
    }
    coverParts = yParts.filter((part) => !part.isEmpty() && part.volume() > 0.5);
    cover = null;
  }

  const prefix = (input.partNamePrefix || 'Sign').trim() || 'Sign';
  const meshes: ResultMesh[] = [];
  if (parts.length <= 1) {
    // No baked color — Viewport applies the user-selected filament / channel finish.
    meshes.push(resultMesh('channel', `${prefix} Channel`, 'channel', solidMesh(parts[0]), true));
  } else {
    parts.forEach((part, index) => {
      meshes.push(
        resultMesh(
          `part-${index + 1}`,
          `${prefix} Part ${index + 1}`,
          'part',
          solidMesh(part),
          true,
          PART_COLORS[index % PART_COLORS.length],
        ),
      );
    });
    warnings.push(
      `Split into ${parts.length} bed sections. Each part exports shifted to the bed origin. Clip keys on cut faces are ${input.split.keyDepth.toFixed(1)} mm deep.`,
    );
  }
  const coverLabel = input.cover.mode === 'rear' ? 'Rear cover' : 'Diffuser cover';
  if (cover) meshes.push(resultMesh('cover', `${prefix} ${coverLabel}`, 'cover', solidMesh(cover), true, '#d5dde2'));
  coverParts?.forEach((part, index) =>
    meshes.push(resultMesh(`cover-${index + 1}`, `${prefix} Cover ${index + 1}`, 'cover', solidMesh(part), true)),
  );
  meshes.push(...ghosts);
  meshes.push(...previewMeshes(input, section, paths));

  const validation = meshes.filter((mesh) => mesh.export).map((mesh) => validateMesh(mesh.name, mesh));
  const failed = validation.filter((item) => !item.watertight);
  if (failed.length) warnings.push(`Validation failed for ${failed.map((item) => item.name).join(', ')}. Do not print a mesh with open edges until the warning is resolved.`);

  const printability = assessPrintability(section.nominal, validation, input.fdm, warnings);
  if (!printability.ready) {
    warnings.push('Manufacturing-ready check failed. Resolve printability errors before treating the STL as production geometry.');
  }

  const exportVolume = validation.reduce((sum, item) => sum + Math.max(0, item.volume), 0);
  const length = input.pathLength || paths.reduce((sum, path) => sum + polylineLength(path.points, path.closed), 0);
  return {
    meshes,
    warnings,
    validation,
    nominal: section.nominal,
    material: {
      centerlineMm: length,
      neonMm: input.generation === 2 ? 0 : length,
      ledMm: input.generation === 2 ? length : 0,
      siliconeMm: input.generation === 2 ? length : 0,
      pathCount: paths.length,
      componentCount: meshes.filter((mesh) => mesh.export).length,
      size: { x: width, y: depth, z: height },
      origin: { x: channelBox.min[0], y: channelBox.min[1], z: Math.min(channelBox.min[2], 0) },
      solidVolumeMm3: exportVolume,
      massG: (exportVolume / 1000) * input.density,
      density: input.density,
      sections: Math.max(1, parts.length),
      screws: input.mounts.length,
      fits: fitsXY && fitsZ,
    },
    coverOutline,
    cutPlanes: [...xCuts.map((offset) => ({ axis: 'x' as const, offset })), ...yCuts.map((offset) => ({ axis: 'y' as const, offset }))],
    printability,
  };
}

async function buildChannel(
  api: ManifoldApi,
  input: BuildInput,
  section: Section,
  paths: BuildInput['paths'],
  warnings: string[],
): Promise<ManifoldSolid> {
  if (input.generation === 3) {
    const solids: ManifoldSolid[] = [];
    for (const path of paths) {
      const dense = densifyPath(path.points, path.closed, 1.25);
      const mesh = sweepProfile(dense, path.closed, section.loops, { preserveSection: true });
      if (mesh.indices.length < 3) continue;
      try {
        solids.push(await meshToSolid(mesh));
      } catch (error) {
        warnings.push(
          `Generation 3 profile sweep could not be converted to a solid (${error instanceof Error ? error.message : 'not manifold'}). Simplify the path or increase the corner radius.`,
        );
      }
    }
    if (!solids.length) throw new Error('Generation 3 did not produce a solid.');
    return solids.reduce((sum, solid) => sum.add(solid));
  }

  // Gen 1 / Gen 2: Clipper stroke (closed remate ends) + wall-flush add-ons.
  const oh = section.nominal.outerWidth / 2;
  const ih = section.nominal.innerWidth / 2;
  const height = section.nominal.outerHeight;
  const floorZ = section.nominal.floorZ;
  const baseH = section.nominal.baseHeight;
  const baseM = section.nominal.baseMargin;
  const endCap =
    input.generation === 2 ? input.gen2.endCap ?? 'round' : input.gen1.endCap ?? 'round';
  const outers: Vec2[][] = [];
  const inners: Vec2[][] = [];
  const lipInners: Vec2[][] = [];
  for (const path of paths) {
    outers.push(...offsetStroke(path.points, oh, path.closed, endCap));
    inners.push(...offsetStroke(path.points, ih, path.closed, endCap));
    if (section.lip && (section.lip.style === 'top' || section.lip.style === 'mid')) {
      lipInners.push(
        ...offsetStroke(path.points, Math.max(0.3, ih - section.lip.width), path.closed, endCap),
      );
    }
  }
  const body = extrude(api, outers, height);
  if (!body) throw new Error('The channel outline is empty. The path may be shorter than the channel is wide.');
  let solid = body;

  // Taban payı alone still adds a floor lip (height = flange or floor slab).
  const flangeH = baseM > 0.05 ? (baseH > 0.05 ? baseH : section.nominal.bottomThickness) : 0;
  if (flangeH > 0.05) {
    const baseOuters: Vec2[][] = [];
    for (const path of paths) baseOuters.push(...offsetStroke(path.points, oh + baseM, path.closed, endCap));
    const flange = extrude(api, baseOuters, flangeH);
    const cut = extrude(api, outers, flangeH + 0.02);
    if (flange && cut) solid = solid.add(flange.subtract(cut));
    else if (flange) solid = solid.add(flange);
  }

  const punch = section.closedTop ? 0 : 0.08;
  if (section.lip?.style === 'mid' && section.lip.width > 0.05 && section.lip.height > 0.05 && lipInners.length) {
    // Full cavity first (keeps remate ends closed), then add a Clipper ring flush
    // to the inner wall — bead grows from the wall, not as a free-floating ribbon.
    const cavityH = height - floorZ + punch;
    const cavity = extrude(api, inners, cavityH);
    if (cavity) solid = solid.subtract(cavity.translate([0, 0, floorZ]));
    else warnings.push('The internal cavity could not be offset. Reduce the NeonFlex width or increase the corner radius.');

    const lipH = section.lip.height;
    const fromFloor = section.lip.fromFloor ?? Math.max(lipH, height - floorZ - lipH);
    const zBead = floorZ + fromFloor - lipH / 2;
    const wallBand = extrude(api, inners, lipH);
    const freeBand = extrude(api, lipInners, lipH + 0.04);
    if (wallBand && freeBand) {
      solid = solid.add(wallBand.subtract(freeBand).translate([0, 0, zBead]));
    }
  } else if (section.lip?.style === 'top' && lipInners.length) {
    const lowerH = Math.max(0.2, height - floorZ - section.lip.height);
    const lower = extrude(api, inners, lowerH + 0.02);
    const upper = extrude(api, lipInners, section.lip.height + punch);
    if (lower) solid = solid.subtract(lower.translate([0, 0, floorZ]));
    if (upper) solid = solid.subtract(upper.translate([0, 0, height - section.lip.height]));
  } else if (inners.length) {
    const cavityH = section.closedTop ? section.nominal.channelDepth : height - floorZ + punch;
    const cavity = extrude(api, inners, cavityH);
    if (cavity) solid = solid.subtract(cavity.translate([0, 0, floorZ]));
    else warnings.push('The internal cavity could not be offset. Reduce the NeonFlex width or increase the corner radius.');
  }

  if (section.rails) {
    // Floor rails as Clipper rings flush to the cavity floor (both sides at once).
    const half = section.rails.spacing / 2 + section.rails.position;
    const rNear = Math.max(0.2, half - section.rails.width / 2);
    const rFar = half + section.rails.width / 2;
    if (rFar > rNear + 0.15 && rFar < ih - 0.05) {
      const farPolys: Vec2[][] = [];
      const nearPolys: Vec2[][] = [];
      for (const path of paths) {
        farPolys.push(...offsetStroke(path.points, rFar, path.closed, endCap));
        nearPolys.push(...offsetStroke(path.points, rNear, path.closed, endCap));
      }
      const far = extrude(api, farPolys, section.rails.height + 0.08);
      const near = extrude(api, nearPolys, section.rails.height + 0.12);
      if (far && near) solid = solid.add(far.subtract(near).translate([0, 0, floorZ - 0.04]));
      else if (far) solid = solid.add(far.translate([0, 0, floorZ - 0.04]));
    }
  }
  return solid;
}

function coverPolygons(input: BuildInput, section: Section, paths: BuildInput['paths']): Vec2[][] {
  if (input.cover.mode === 'none') return [];
  const outer = section.nominal.outerWidth / 2;
  const opening = Math.max(0.8, section.nominal.openingWidth / 2);
  const radius =
    input.cover.mode === 'internal'
      ? Math.max(0.4, opening - input.cover.clearance / 2)
      : outer + Math.max(0, input.cover.overhang) + (input.cover.mode === 'rear' ? section.nominal.baseMargin : 0);
  const endCap =
    input.generation === 2 ? input.gen2.endCap ?? 'round' : input.generation === 1 ? input.gen1.endCap ?? 'round' : 'round';
  return paths.flatMap((path) => offsetStroke(path.points, radius, path.closed, endCap));
}

function buildBackWall(api: ManifoldApi, input: BuildInput, section: Section, paths: BuildInput['paths']): ManifoldSolid | null {
  const cfg = input.backWall;
  if (!cfg?.enabled) return null;
  const thickness = Math.max(0.6, cfg.thickness || 0);
  const margin = Math.max(0, cfg.margin || 0);
  const outer = section.nominal.outerWidth / 2;
  const endCap =
    input.generation === 2 ? input.gen2.endCap ?? 'round' : input.generation === 1 ? input.gen1.endCap ?? 'round' : 'round';
  const outlines = paths.flatMap((path) => offsetStroke(path.points, outer, path.closed, endCap));
  if (!outlines.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of outlines) {
    for (const p of poly) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return null;

  let halfW = (maxX - minX) / 2 + margin;
  let halfH = (maxY - minY) / 2 + margin;
  if (cfg.shape === 'square') {
    const side = Math.max(halfW, halfH);
    halfW = side;
    halfH = side;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rect: Vec2[] = [
    { x: -halfW, y: -halfH },
    { x: halfW, y: -halfH },
    { x: halfW, y: halfH },
    { x: -halfW, y: halfH },
  ];
  const plate = extrude(api, [rect], thickness);
  if (!plate) return null;
  // Rear wall sits fully behind the floor at Z <= 0.
  return plate.translate([cx, cy, -thickness]);
}

function buildCover(api: ManifoldApi, input: BuildInput, section: Section, outline: Vec2[][], warnings: string[]): ManifoldSolid | null {
  if (input.cover.mode === 'none' || !outline.length) return null;
  const thickness = Math.max(0.3, input.cover.thickness);
  if (input.cover.mode === 'rear') {
    const slab = extrude(api, outline, thickness);
    return slab ? slab.translate([0, 0, -thickness - input.cover.clearance]) : null;
  }
  const z = input.cover.mode === 'internal' ? section.nominal.outerHeight - thickness - input.cover.clearance : section.nominal.outerHeight + input.cover.clearance;
  if (input.cover.mode !== 'walled') {
    const slab = extrude(api, outline, thickness);
    return slab ? slab.translate([0, 0, z]) : null;
  }
  const shell = extrude(api, outline, thickness + input.cover.wallHeight);
  const inner = pathsOf(input, section.nominal.outerWidth / 2 + Math.max(0.15, input.cover.clearance));
  const pocket = inner.length ? extrude(api, inner, input.cover.wallHeight + 0.08) : null;
  if (!shell) return null;
  const shaped = pocket ? shell.subtract(pocket.translate([0, 0, -0.04])) : shell;
  if (!inner.length) warnings.push('The walled cover could not form an inner pocket. It was exported as a solid plate.');
  return shaped.translate([0, 0, section.nominal.outerHeight + input.cover.clearance]);
}

function pathsOf(input: BuildInput, radius: number): Vec2[][] {
  const endCap =
    input.generation === 2 ? input.gen2.endCap ?? 'round' : input.generation === 1 ? input.gen1.endCap ?? 'round' : 'round';
  return input.paths.flatMap((path) => offsetStroke(path.points, radius, path.closed, endCap));
}

function bridgeSolid(api: ManifoldApi, input: BuildInput, section: Section): ManifoldSolid | null {
  let solid: ManifoldSolid | null = null;
  // Bars share the floor slab’s Z0 (top of base flange / bed): underside = baseHeight,
  // top ≤ floorZ so they stay united with the floor and never enter the NeonFlex cavity.
  const z0 = Math.max(0, section.nominal.baseHeight);
  const floorZ = section.nominal.floorZ;
  const slab = Math.max(0.6, floorZ - z0);
  const thickness = Math.min(Math.max(0.6, input.bridgeThickness), slab);
  const centerZ = z0 + thickness / 2;
  for (const segment of input.bridgeSegments) {
    const mesh = sweepProfile(
      [
        { x: segment.x1, y: segment.y1 },
        { x: segment.x2, y: segment.y2 },
      ],
      false,
      [rectLoop(0, centerZ, input.bridgeWidth, thickness)],
    );
    if (mesh.indices.length < 3) continue;
    try {
      const piece = fromMesh(api, mesh);
      solid = solid ? solid.add(piece) : piece;
    } catch {
      /* A bridge that does not form a solid is reported by the empty result. */
    }
  }
  return solid;
}

function tunnelSolid(api: ManifoldApi, input: BuildInput, section: Section, _paths: BuildInput['paths'], warnings: string[]): ManifoldSolid | null {
  // Real cable tunnels = short floor conduits (drawn segments and/or linked bars).
  // Never sweep the whole NeonFlex path — that looked like the letter floor was sliced open.
  if (!input.wiring.enabled) return null;
  if (!input.linkSegments.length) return null;
  const radius = Math.max(0.4, input.wiring.diameter / 2);
  const floorSlab = section.nominal.bottomThickness;
  const z = input.wiring.centered
    ? section.nominal.baseHeight + floorSlab / 2
    : input.wiring.elevation;
  if (z - radius < 0.2) warnings.push('The cable tunnel breaks through the bottom face.');
  if (z + (input.wiring.shape === 'circle' ? radius : input.wiring.height / 2) > section.nominal.floorZ - 0.2) {
    warnings.push('The cable tunnel enters the NeonFlex cavity or leaves less than 0.2 mm of floor above it.');
  }
  const loop =
    input.wiring.shape === 'rect'
      ? rectLoop(input.wiring.lateral, z, input.wiring.diameter, input.wiring.height)
      : circleLoop(input.wiring.lateral, z, radius, 14);
  let solid: ManifoldSolid | null = null;
  const addMesh = (mesh: MeshData) => {
    if (mesh.indices.length < 3) return;
    try {
      const piece = fromMesh(api, mesh);
      solid = solid ? solid.add(piece) : piece;
    } catch {
      warnings.push('A cable tunnel could not be converted to a solid and was skipped.');
    }
  };
  for (const link of input.linkSegments) {
    addMesh(sweepProfile([{ x: link.x1, y: link.y1 }, { x: link.x2, y: link.y2 }], false, [loop]));
  }
  return solid;
}

/** Bore the floor under each open NeonFlex start/end so LED leads can exit. */
function neonFlexEndCableHoles(
  api: ManifoldApi,
  input: BuildInput,
  section: Section,
  paths: BuildInput['paths'],
): ManifoldSolid | null {
  // entries === false lets the user opt out; default manufacturing keeps it on.
  if (input.wiring.entries === false) return null;
  const radius = Math.max(0.45, (input.wiring.diameter || 2.2) / 2);
  // Through the base + floor into the cavity so the lead clears the NeonFlex end.
  const height = Math.max(section.nominal.floorZ + radius + 1.2, section.nominal.bottomThickness + 2);
  let solid: ManifoldSolid | null = null;
  const seen: { x: number; y: number }[] = [];
  const addEnd = (end: { x: number; y: number }) => {
    if (seen.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < radius * 1.5)) return;
    seen.push({ x: end.x, y: end.y });
    const hole = api.Manifold.cylinder(height, radius, radius, 18, false).translate([end.x, end.y, -0.25]);
    solid = solid ? solid.add(hole) : hole;
  };
  for (const path of paths) {
    if (path.closed || path.points.length < 2) continue;
    addEnd(path.points[0]!);
    addEnd(path.points[path.points.length - 1]!);
  }
  // Manual tunnel segment ends also need lead exits when routing DIY tunnels.
  if ((input.wiring.mode ?? 'auto') === 'manual') {
    for (const link of input.linkSegments) {
      addEnd({ x: link.x1, y: link.y1 });
      addEnd({ x: link.x2, y: link.y2 });
    }
  }
  return solid;
}

function applyMounts(
  api: ManifoldApi,
  channel: ManifoldSolid,
  input: BuildInput,
  section: Section,
  paths: BuildInput['paths'],
  warnings: string[],
  ghosts: ResultMesh[],
): ManifoldSolid {
  let solid = channel;
  const oh = section.nominal.outerWidth / 2;
  const ih = section.nominal.innerWidth / 2;
  for (const mount of input.mounts) {
    const near = nearest(paths, mount.x, mount.y);
    const holeR = Math.max(0.4, mount.diameter / 2);
    if (mount.kind === 'hole' || mount.kind === 'countersink' || mount.kind === 'keyhole') {
      if (near.distance + holeR > oh - 0.3) warnings.push(`A ${mount.kind} at (${mount.x.toFixed(1)}, ${mount.y.toFixed(1)}) breaks the outer wall.`);
      if (near.distance - holeR < ih) warnings.push(`A ${mount.kind} at (${mount.x.toFixed(1)}, ${mount.y.toFixed(1)}) opens into the NeonFlex cavity.`);
    }
    const through = api.Manifold.cylinder(section.nominal.outerHeight + 0.6, holeR, holeR, 20, false).translate([mount.x, mount.y, -0.3]);
    if (mount.kind === 'countersink') {
      const csR = Math.max(holeR + 0.3, mount.countersinkDiameter / 2);
      const csH = Math.min(section.nominal.bottomThickness * 0.7, csR - holeR + 0.4);
      const cone = api.Manifold.cylinder(csH, csR, holeR, 20, false).translate([mount.x, mount.y, -0.05]);
      solid = solid.subtract(cone).subtract(through);
    } else if (mount.kind === 'keyhole') {
      const slot = api.Manifold.cube([mount.diameter * 1.7, mount.diameter * 0.55, section.nominal.outerHeight + 0.6], false)
        .translate([-mount.diameter * 1.7, -mount.diameter * 0.275, -0.3])
        .rotate([0, 0, (Math.atan2(near.ty, near.tx) * 180) / Math.PI])
        .translate([mount.x, mount.y, 0]);
      solid = solid.subtract(through).subtract(slot);
    } else if (mount.kind === 'tab' || mount.kind === 'hanging') {
      const angle = (Math.atan2(near.ny, near.nx) * 180) / Math.PI;
      const anchor = { x: near.x + near.nx * oh, y: near.y + near.ny * oh };
      const tabH = Math.max(section.nominal.bottomThickness, section.nominal.floorZ);
      const tab = api.Manifold.cube([mount.tabLength, mount.tabWidth, tabH], true)
        .translate([mount.tabLength / 2, 0, tabH / 2])
        .rotate([0, 0, angle])
        .translate([anchor.x, anchor.y, 0]);
      const holeAt = {
        x: anchor.x + near.nx * mount.tabLength * 0.62,
        y: anchor.y + near.ny * mount.tabLength * 0.62,
      };
      const hole = api.Manifold.cylinder(tabH + 0.4, holeR, holeR, 18, false).translate([holeAt.x, holeAt.y, -0.2]);
      solid = solid.add(tab).subtract(hole);
      if (mount.kind === 'hanging' && near.distance < oh) warnings.push('A hanging point overlaps the channel body. Confirm the hole stays outside the cavity.');
    } else {
      solid = solid.subtract(through);
    }
    const marker = api.Manifold.cylinder(1.2, holeR + 0.6, holeR + 0.6, 12, false).translate([mount.x, mount.y, section.nominal.outerHeight + 0.2]);
    ghosts.push(resultMesh(mount.id, mount.kind, 'marker', solidMesh(marker), false, '#d3924a'));
  }
  return solid;
}

function nearest(paths: BuildInput['paths'], x: number, y: number) {
  let best = { distance: Infinity, x: 0, y: 0, tx: 1, ty: 0, nx: 0, ny: 1 };
  for (const path of paths) {
    const count = path.closed ? path.points.length : path.points.length - 1;
    for (let i = 0; i < count; i++) {
      const a = path.points[i];
      const b = path.points[(i + 1) % path.points.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const distance = Math.hypot(x - px, y - py);
      if (distance < best.distance) {
        const len = Math.hypot(dx, dy) || 1;
        best = { distance, x: px, y: py, tx: dx / len, ty: dy / len, nx: dy / len, ny: -dx / len };
      }
    }
  }
  return best;
}

function splitSolid(api: ManifoldApi, solid: ManifoldSolid, axis: 'x' | 'y', cuts: number[], input: BuildInput, paths: BuildInput['paths']): ManifoldSolid[] {
  let parts = [solid];
  for (const coord of cuts) {
    const next: ManifoldSolid[] = [];
    for (const part of parts) {
      const box = part.boundingBox();
      const min = axis === 'x' ? box.min[0] : box.min[1];
      const max = axis === 'x' ? box.max[0] : box.max[1];
      if (max < coord + 0.4 || min > coord - 0.4) {
        next.push(part);
        continue;
      }
      const [pos, neg] = part.splitByPlane(axis === 'x' ? [1, 0, 0] : [0, 1, 0], coord);
      if (pos.isEmpty() || neg.isEmpty() || pos.volume() < 1 || neg.volume() < 1) {
        next.push(part);
        continue;
      }
      // Always add interlocking clips on cut faces so parts snap together.
      const spots = crossings(paths, axis, coord);
      const crossMiddle = axis === 'x' ? (box.min[1] + box.max[1]) / 2 : (box.min[0] + box.max[0]) / 2;
      let posK = pos;
      let negK = neg;
      const joinSpots = spots.length ? spots : [crossMiddle];
      for (const cross of joinSpots) {
        negK = negK.add(keyBox(api, axis, coord, cross, input, false));
        posK = posK.subtract(keyBox(api, axis, coord, cross, input, true));
      }
      // User-placed pins on this cut; fall back to path crossings only if pins toggle is on and none placed.
      const manualPins = (input.split.pins ?? [])
        .filter((p) => p.axis === axis && Math.abs(p.cut - coord) < 0.35)
        .map((p) => p.along);
      const pinSpots = manualPins.length
        ? manualPins
        : input.separatorPins && !(input.split.pins?.length)
          ? joinSpots
          : [];
      for (const cross of pinSpots) {
        negK = negK.add(pinBox(api, axis, coord, cross, false));
        posK = posK.subtract(pinBox(api, axis, coord, cross, true));
      }
      next.push(posK, negK);
    }
    parts = next;
  }
  return parts;
}

/** Trapezoidal dovetail key across a cut plane (SignFlex-style). */
function keyBox(api: ManifoldApi, axis: 'x' | 'y', coord: number, cross: number, input: BuildInput, slot: boolean): ManifoldSolid {
  const depth = input.split.keyDepth;
  const width = input.split.keyWidth;
  const height = input.split.keyHeight;
  const tol = slot ? input.split.tolerance : 0;
  const flare = Math.min(width * 0.35, 1.8) + (slot ? tol : 0);
  const tip = width / 2 + (slot ? tol : 0);
  const root = tip + flare;
  const d = depth + (slot ? tol + 0.35 : 0);
  // Local XY: length along cut normal (x), width along cut (y) — then reorient.
  const poly: Vec2[] = [
    { x: 0, y: -tip },
    { x: d, y: -root },
    { x: d, y: root },
    { x: 0, y: tip },
  ];
  const solid = extrude(api, [poly], height + (slot ? tol : 0));
  if (!solid) return api.Manifold.cube([depth, width, height], true);
  if (axis === 'x') {
    return solid.translate([coord - (slot ? 0 : 0), cross, 0]);
  }
  return solid.rotate([0, 0, 90]).translate([cross, coord, 0]);
}

/** Round-ish separator pin across a cut (SignFlex-style alignment pin). */
function pinBox(api: ManifoldApi, axis: 'x' | 'y', coord: number, cross: number, slot: boolean): ManifoldSolid {
  const r = 1.6 + (slot ? 0.15 : 0);
  const len = 6;
  const cyl = api.Manifold.cylinder(len, r, r, 16, true);
  if (axis === 'x') {
    return cyl.rotate([0, 90, 0]).translate([coord + (slot ? len / 4 : 0), cross, 3.2]);
  }
  return cyl.rotate([90, 0, 0]).translate([cross, coord + (slot ? len / 4 : 0), 3.2]);
}

function warnCriticalCuts(warnings: string[], input: BuildInput, paths: BuildInput['paths'], xCuts: number[], yCuts: number[]) {
  for (const mount of input.mounts) {
    if (xCuts.some((cut) => Math.abs(mount.x - cut) < 5) || yCuts.some((cut) => Math.abs(mount.y - cut) < 5)) {
      warnings.push(`A mounting feature at (${mount.x.toFixed(1)}, ${mount.y.toFixed(1)}) is within 5 mm of a split plane.`);
    }
  }
  for (const path of paths) {
    for (let i = 1; i < path.points.length - 1; i++) {
      const a = path.points[i - 1];
      const b = path.points[i];
      const c = path.points[i + 1];
      const ab = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const cb = Math.hypot(b.x - c.x, b.y - c.y) || 1;
      const dot = ((b.x - a.x) / ab) * ((c.x - b.x) / cb) + ((b.y - a.y) / ab) * ((c.y - b.y) / cb);
      if (dot > 0.3) continue;
      if (xCuts.some((cut) => Math.abs(b.x - cut) < 6) || yCuts.some((cut) => Math.abs(b.y - cut) < 6)) {
        warnings.push(`A split plane passes within 6 mm of a sharp corner at (${b.x.toFixed(1)}, ${b.y.toFixed(1)}). Move the plane if that corner is structural.`);
        return;
      }
    }
  }
}

function densifyPath(points: Vec2[], closed: boolean, maxSeg = 1): Vec2[] {
  if (points.length < 2) return points;
  const out: Vec2[] = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    out.push(a);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / maxSeg));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  if (!closed) out.push(points[points.length - 1]);
  return out;
}

function previewMeshes(input: BuildInput, section: Section, paths: BuildInput['paths']): ResultMesh[] {
  const meshes: ResultMesh[] = [];
  /** One preview solid per centerline so each letter/path can have its own NeonFlex color. */
  const addPerPath = (
    prefix: string,
    name: string,
    role: ResultMesh['role'],
    loop: { y: number; z: number }[],
  ) => {
    paths.forEach((path, index) => {
      const mesh = sweepProfile(densifyPath(path.points, path.closed), path.closed, [loop], {
        preserveSection: true,
      });
      if (!mesh.indices.length) return;
      const label = `${name} ${index + 1}`;
      meshes.push(
        resultMesh(`${prefix}:${path.id}`, label, role, mesh, false, input.pathColors?.[path.id], path.id),
      );
    });
  };

  // Gen 1: solid silicone NeonFlex body (not an LED strip mesh).
  if (section.preview.neon) {
    const neon = section.preview.neon;
    addPerPath('neon', 'NeonFlex', 'silicone', neonBodyLoop(neon.width, neon.height, neon.z, 12));
  }
  if (section.preview.led) {
    const led = section.preview.led;
    // PCB strip — matte FR4-like body under the diffuser (visual only).
    addPerPath('led', 'LED strip', 'led', rectLoop(0, led.z + led.height / 2, led.width, led.height));
    // Discrete SMD chips along the centerline (Gen2 product realism).
    if (input.generation === 2) {
      const pitch = Math.max(4, input.gen2.ledPitch || 16.7);
      const chipW = Math.min(led.width * 0.52, 2.6);
      const chipH = Math.min(0.7, led.height * 0.85 + 0.35);
      const chipLen = 1.5;
      for (const path of paths) {
        const chipParts: MeshData[] = [];
        const dense = densifyPath(path.points, path.closed, Math.min(4, pitch));
        for (const sample of samplePathPitch(dense, path.closed, pitch)) {
          const a = { x: sample.x - sample.tx * (chipLen / 2), y: sample.y - sample.ty * (chipLen / 2) };
          const b = { x: sample.x + sample.tx * (chipLen / 2), y: sample.y + sample.ty * (chipLen / 2) };
          const chip = sweepProfile([a, b], false, [ledChipLoop(chipW, chipH, led.z + led.height)], {
            preserveSection: true,
          });
          if (chip.indices.length) chipParts.push(chip);
        }
        if (chipParts.length) {
          meshes.push(
            resultMesh(
              `chips:${path.id}`,
              'LED chips',
              'chip',
              mergeMeshes(chipParts),
              false,
              input.pathColors?.[path.id],
              path.id,
            ),
          );
        }
      }
    }
  }
  if (section.preview.silicone) {
    const silicone = section.preview.silicone;
    addPerPath(
      'silicone',
      input.generation === 2 ? 'Silicone diffuser' : 'NeonFlex body',
      'silicone',
      diffuserLoop(silicone.width, silicone.height, silicone.z, 14),
    );
  }
  return meshes;
}

function emptyResult(section: Section, warnings: string[], input: BuildInput): BuildResult {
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
      screws: input.mounts.length,
      fits: true,
    },
    coverOutline: [],
    cutPlanes: [],
    printability: { ready: false, issues: [{ level: 'error', message: 'No exportable solid was produced.', suggestion: 'Import a monoline path and check generation parameters.' }] },
  };
}
