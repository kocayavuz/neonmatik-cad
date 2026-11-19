import type {
  ArtBodyParams,
  Gen1Params,
  Gen2Params,
  Gen3Params,
  GenerationId,
  LipShape,
  WallProfile,
} from '../../types/project';

export interface ProfilePoint {
  y: number;
  z: number;
}

export interface NominalDims {
  innerWidth: number;
  outerWidth: number;
  channelDepth: number;
  outerHeight: number;
  bottomThickness: number;
  wallThickness: number;
  openingWidth: number;
  insertionClearance: number;
  printingTolerance: number;
  baseMargin: number;
  baseHeight: number;
  /** Absolute Z of the cavity floor top face. */
  floorZ: number;
}

export interface RailSpec {
  width: number;
  height: number;
  spacing: number;
  position: number;
}

export interface LipSpec {
  width: number;
  height: number;
  /** Mid-cavity bead: height of bead center above the cavity floor. */
  fromFloor?: number;
  style?: 'top' | 'mid';
}

export interface Section {
  generation: GenerationId;
  loops: ProfilePoint[][];
  nominal: NominalDims;
  lip: LipSpec | null;
  rails: RailSpec | null;
  closedTop: boolean;
  preview: {
    neon?: { width: number; height: number; z: number };
    led?: { width: number; height: number; z: number };
    silicone?: { width: number; height: number; z: number };
  };
  warnings: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pushUnique(points: ProfilePoint[], point: ProfilePoint) {
  const last = points[points.length - 1];
  if (!last || Math.hypot(last.y - point.y, last.z - point.z) > 0.02) points.push(point);
}

/** Shape outer wall tops for rounded / bevel / taper profiles (straight = no-op). */
function applyWallProfile(
  points: ProfilePoint[],
  profile: WallProfile,
  oh: number,
  height: number,
  wall: number,
): ProfilePoint[] {
  if (profile === 'straight' || points.length < 4) return points;
  const chamfer = Math.min(wall * 0.55, 1.2);
  const taperIn = Math.min(wall * 0.35, 0.9);
  const round = Math.min(wall * 0.45, 1.0);
  const out: ProfilePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    // Outer top corners (±oh, height): shape by profile.
    const atOuterTop = Math.abs(Math.abs(p.y) - oh) < 0.08 && Math.abs(p.z - height) < 0.08;
    if (!atOuterTop) {
      out.push(p);
      continue;
    }
    const sign = p.y >= 0 ? 1 : -1;
    if (profile === 'bevel') {
      out.push({ y: sign * (oh - chamfer), z: height });
      out.push({ y: sign * oh, z: height - chamfer });
    } else if (profile === 'taper') {
      out.push({ y: sign * (oh - taperIn), z: height });
    } else if (profile === 'rounded') {
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const a = (Math.PI / 2) * t;
        out.push({
          y: sign * (oh - round + Math.cos(a) * round),
          z: height - round + Math.sin(a) * round,
        });
      }
    } else {
      out.push(p);
    }
  }
  return out;
}

export function buildSection(generation: GenerationId, gen1: Gen1Params, gen2: Gen2Params, gen3: Gen3Params): Section {
  if (generation === 2) return sectionGen2(gen2);
  if (generation === 3) return sectionGen3(gen3);
  return sectionGen1(gen1);
}

/**
 * Nominal dims + neon preview for Dolu Gövde ART.
 * Z stack (same idea as Gen1): floor from Z=0 → floorZ, walls sit on top of the floor.
 *   floorZ = bottomFill
 *   wall/groove height = channelDepth
 *   total body height = bottomFill + channelDepth
 * Outer XY footprint is filled in by buildArtBody from the shell.
 */
export function sectionArt(art: ArtBodyParams): Section {
  const warnings: string[] = [];
  const margin = clamp(art.bodyOffsetMm ?? art.bodyMarginXMm ?? 15, 0.5, 80);
  const channelW = clamp(art.channelWidthMm, 3, 20);
  const bottom = ([0.8, 1.6, 2.4] as const).includes(art.bottomFillMm as 0.8 | 1.6 | 2.4)
    ? (art.bottomFillMm as 0.8 | 1.6 | 2.4)
    : 1.6;
  const depth = clamp(art.channelDepthMm, 2, 48);
  // Walls are built on top of the floor — never steal height from the walls to fit a fixed body Z.
  const floorZ = bottom;
  const height = clamp(bottom + depth, 6, 60);
  if (Math.abs((art.bodyHeightMm ?? height) - height) > 0.05) {
    warnings.push(
      `ART body height set to ${(height).toFixed(1)} mm (= bottom ${bottom.toFixed(1)} + walls ${depth.toFixed(1)}).`,
    );
  }
  const neonH = Math.min(channelW * 0.95, Math.max(2, depth * 0.75));
  return {
    generation: 1,
    loops: [],
    nominal: {
      innerWidth: channelW,
      // Placeholder — buildArtBody replaces with actual contour shell size.
      outerWidth: margin * 2 + channelW,
      channelDepth: depth,
      outerHeight: height,
      bottomThickness: bottom,
      wallThickness: margin,
      openingWidth: channelW,
      insertionClearance: 0,
      printingTolerance: 0,
      baseMargin: 0,
      baseHeight: 0,
      floorZ,
    },
    lip: null,
    rails: null,
    closedTop: false,
    preview: {
      neon: { width: channelW * 0.92, height: neonH, z: floorZ },
    },
    warnings,
  };
}

function sectionGen1(p: Gen1Params): Section {
  const warnings: string[] = [];
  const extra = Math.max(0, p.insertionClearance) + Math.max(0, p.printingTolerance);
  const inner = Math.max(0.8, p.internalMode === 'auto' ? p.neonWidth + extra : p.internalChannelWidth);
  const wall = Math.max(0.4, p.wallThickness);
  const bottom = Math.max(0.4, p.bottomThickness);
  const depth = Math.max(0.8, p.channelDepth);
  const baseH = Math.max(0, p.baseHeight);
  const baseM = Math.max(0, p.baseMargin);
  const lipW = p.lips && p.openTop ? Math.max(0, p.lipWidth) : 0;
  const lipH = p.lips && p.openTop ? Math.max(0, p.lipHeight) : 0;
  const opening = inner - lipW * 2;
  if (p.lips && opening < 0.8) warnings.push('Retention lips were kept, but the remaining opening is under 0.8 mm. Reduce the lip width if the tube must drop in from above.');
  if (p.neonHeight > depth + 0.05) {
    warnings.push(
      `NeonFlex height (${p.neonHeight.toFixed(1)} mm) is taller than the cavity (${depth.toFixed(1)} mm), so the light face protrudes above the channel walls.`,
    );
  }
  if (p.neonWidth + 0.01 > inner) {
    warnings.push(
      `NeonFlex width (${p.neonWidth.toFixed(2)} mm) is wider than the cavity (${inner.toFixed(2)} mm). Increase clearance or reduce the tube width.`,
    );
  }
  const top = p.openTop ? 0 : Math.max(0.4, p.topThickness);
  const outer = inner + wall * 2;
  const floorZ = baseH + bottom;
  const height = floorZ + depth + top;
  const ih = inner / 2;
  const oh = outer / 2;
  const bh = oh + baseM;
  // Margin alone still builds a floor lip: use flange height, else the floor slab thickness.
  const flangeH = baseM > 0.05 ? (baseH > 0.05 ? baseH : bottom) : 0;
  const mouth = Math.max(0.4, opening / 2);
  const points: ProfilePoint[] = [];
  if (flangeH > 0.05) {
    pushUnique(points, { y: -bh, z: 0 });
    pushUnique(points, { y: bh, z: 0 });
    pushUnique(points, { y: bh, z: flangeH });
    pushUnique(points, { y: oh, z: flangeH });
  } else {
    pushUnique(points, { y: -oh, z: 0 });
    pushUnique(points, { y: oh, z: 0 });
  }
  pushUnique(points, { y: oh, z: height });
  if (p.openTop) {
    pushUnique(points, { y: mouth, z: height });
    if (lipH > 0.05 && lipW > 0.05) {
      pushUnique(points, { y: mouth, z: height - lipH });
      pushUnique(points, { y: ih, z: height - lipH });
    }
    pushUnique(points, { y: ih, z: floorZ });
    pushUnique(points, { y: -ih, z: floorZ });
    if (lipH > 0.05 && lipW > 0.05) {
      pushUnique(points, { y: -ih, z: height - lipH });
      pushUnique(points, { y: -mouth, z: height - lipH });
    }
    pushUnique(points, { y: -mouth, z: height });
  }
  pushUnique(points, { y: -oh, z: height });
  if (flangeH > 0.05) {
    pushUnique(points, { y: -oh, z: flangeH });
    pushUnique(points, { y: -bh, z: flangeH });
  }
  const shaped = applyWallProfile(points, p.wallProfile ?? 'straight', oh, height, wall);
  const loops = [shaped];
  if (!p.openTop) {
    loops.push([
      { y: ih, z: floorZ },
      { y: ih, z: floorZ + depth },
      { y: -ih, z: floorZ + depth },
      { y: -ih, z: floorZ },
    ]);
  }
  // Lateral clearance keeps the tube inside the walls; height may sit proud of
  // the cavity top (SignFlex Gen1: 6×11 neon in a 6.2×10 channel).
  const fitClear = Math.max(0.15, Math.min(0.35, extra || 0.2));
  const previewW = Math.min(p.neonWidth, Math.max(0.5, inner - fitClear * 2));
  const previewH = Math.max(0.8, p.neonHeight);
  return {
    generation: 1,
    loops,
    nominal: {
      innerWidth: inner,
      outerWidth: outer,
      channelDepth: depth,
      outerHeight: height,
      bottomThickness: bottom,
      wallThickness: wall,
      openingWidth: p.openTop ? opening : 0,
      insertionClearance: p.insertionClearance,
      printingTolerance: p.printingTolerance,
      baseMargin: baseM,
      baseHeight: baseH,
      floorZ,
    },
    lip: lipW > 0 && lipH > 0 ? { width: lipW, height: lipH, style: 'top' } : null,
    rails: null,
    closedTop: !p.openTop,
    preview: {
      neon: {
        width: previewW,
        height: previewH,
        z: floorZ,
      },
    },
    warnings,
  };
}

function sectionGen2(p: Gen2Params): Section {
  const warnings: string[] = [];
  const extra = Math.max(0, p.insertionClearance) + Math.max(0, p.printingTolerance);
  const inner = Math.max(1, p.internalMode === 'auto' ? p.diffuserWidth + extra : p.channelWidth);
  const wall = Math.max(0.4, p.wallThickness);
  const bottom = Math.max(0.6, p.bottomThickness);
  const baseH = Math.max(0, p.baseHeight);
  const baseM = Math.max(0, p.baseMargin);
  const insertion = Math.max(p.ledThickness + 0.5, p.insertionDepth);
  const depth = Math.max(p.ledThickness + 1, p.channelDepth, insertion);
  const lipW = clamp(p.lipWidth, 0, inner / 2 - 0.35);
  const lipH = clamp(p.lipHeight, 0, Math.max(0.2, depth - p.ledThickness - 0.4));
  const fromFloor = clamp(p.lipZ, lipH / 2 + 0.2, depth - lipH / 2 - 0.2);
  const opening = inner;
  if (p.insertionDepth + 0.01 < p.ledThickness + Math.min(p.diffuserHeight, 2)) {
    warnings.push(
      'Insertion depth is shallower than the LED strip plus a short diffuser seat. Increase insertion depth or reduce the strip thickness.',
    );
  }
  if (lipW > 0.05 && inner - lipW * 2 < p.diffuserWidth * 0.45) {
    warnings.push(
      'Retention beads leave a narrow free opening relative to the diffuser. Reduce the bead inset or widen the channel.',
    );
  }
  const outer = inner + wall * 2;
  const floorZ = baseH + bottom;
  const height = floorZ + depth;
  const ih = inner / 2;
  const oh = outer / 2;
  const bh = oh + baseM;
  const flangeH = baseM > 0.05 ? (baseH > 0.05 ? baseH : bottom) : 0;
  const lipTop = floorZ + fromFloor + lipH / 2;
  const lipBot = floorZ + fromFloor - lipH / 2;
  const points: ProfilePoint[] = [];
  if (flangeH > 0.05) {
    pushUnique(points, { y: -bh, z: 0 });
    pushUnique(points, { y: bh, z: 0 });
    pushUnique(points, { y: bh, z: flangeH });
    pushUnique(points, { y: oh, z: flangeH });
  } else {
    pushUnique(points, { y: -oh, z: 0 });
    pushUnique(points, { y: oh, z: 0 });
  }
  pushUnique(points, { y: oh, z: height });
  pushUnique(points, { y: ih, z: height });
  if (lipH > 0.05 && lipW > 0.05) {
    pushUnique(points, { y: ih, z: lipTop });
    pushUnique(points, { y: ih - lipW, z: lipTop });
    pushUnique(points, { y: ih - lipW, z: lipBot });
    pushUnique(points, { y: ih, z: lipBot });
  }
  pushUnique(points, { y: ih, z: floorZ });
  const rawRails = railOrNull(p.rails, p.railWidth, p.railHeight, p.railSpacing, p.railPosition, ih, warnings);
  const rails = rawRails
    ? { ...rawRails, height: Math.min(rawRails.height, Math.max(0.3, p.ledThickness * 0.85)) }
    : null;
  if (rails) appendRails(points, rails, floorZ, ih);
  else pushUnique(points, { y: -ih, z: floorZ });
  if (lipH > 0.05 && lipW > 0.05) {
    pushUnique(points, { y: -ih, z: lipBot });
    pushUnique(points, { y: -(ih - lipW), z: lipBot });
    pushUnique(points, { y: -(ih - lipW), z: lipTop });
    pushUnique(points, { y: -ih, z: lipTop });
  }
  pushUnique(points, { y: -ih, z: height });
  pushUnique(points, { y: -oh, z: height });
  if (flangeH > 0.05) {
    pushUnique(points, { y: -oh, z: flangeH });
    pushUnique(points, { y: -bh, z: flangeH });
  }
  const shaped = applyWallProfile(points, p.wallProfile ?? 'straight', oh, height, wall);
  const fitClear = Math.max(0.12, Math.min(0.35, extra || 0.2));
  const ledH = Math.min(p.ledThickness, Math.max(0.4, depth - 0.5));
  // Preview may sit proud of the cavity (visual NeonFlex face); STL channel is unchanged.
  const diffuserH = Math.max(0.8, p.diffuserHeight);
  return {
    generation: 2,
    loops: [shaped],
    nominal: {
      innerWidth: inner,
      outerWidth: outer,
      channelDepth: depth,
      outerHeight: height,
      bottomThickness: bottom,
      wallThickness: wall,
      openingWidth: opening,
      insertionClearance: p.insertionClearance,
      printingTolerance: p.printingTolerance,
      baseMargin: baseM,
      baseHeight: baseH,
      floorZ,
    },
    lip: lipW > 0 && lipH > 0 ? { width: lipW, height: lipH, fromFloor, style: 'mid' } : null,
    rails,
    closedTop: false,
    preview: {
      led: {
        width: Math.min(p.ledWidth, Math.max(0.8, inner - fitClear * 2)),
        height: ledH,
        z: floorZ,
      },
      silicone: {
        width: Math.min(p.diffuserWidth, Math.max(0.8, inner - fitClear * 2)),
        height: diffuserH,
        z: floorZ + ledH,
      },
    },
    warnings,
  };
}

function railOrNull(
  enabled: boolean,
  width: number,
  height: number,
  spacing: number,
  position: number,
  innerHalf: number,
  warnings: string[],
): RailSpec | null {
  if (!enabled) return null;
  const railWidth = Math.max(0.3, width);
  const railHeight = Math.max(0.3, height);
  const gap = Math.max(railWidth + 0.4, spacing);
  const shift = position;
  const reach = Math.abs(shift) + gap / 2 + railWidth / 2;
  if (reach > innerHalf - 0.25) {
    warnings.push('LED guide rails do not fit inside the cavity, so they were not generated. Reduce rail spacing or widen the channel.');
    return null;
  }
  return { width: railWidth, height: railHeight, spacing: gap, position: shift };
}

function appendRails(points: ProfilePoint[], rails: RailSpec, floor: number, innerHalf: number) {
  const bands = [-1, 1].map((side) => {
    const center = side * (rails.spacing / 2) + rails.position;
    return { y0: center - rails.width / 2, y1: center + rails.width / 2 };
  });
  bands.sort((a, b) => b.y1 - a.y1);
  let cursor = innerHalf;
  for (const band of bands) {
    pushUnique(points, { y: band.y1, z: floor });
    pushUnique(points, { y: band.y1, z: floor + rails.height });
    pushUnique(points, { y: band.y0, z: floor + rails.height });
    pushUnique(points, { y: band.y0, z: floor });
    cursor = band.y0;
  }
  pushUnique(points, { y: -innerHalf, z: floor });
  void cursor;
}

function sectionGen3(p: Gen3Params): Section {
  const warnings: string[] = [];
  const bottomWidth = Math.max(4, p.bottomWidth);
  const topWidth = Math.max(4, p.overallWidth);
  const height = Math.max(4, p.overallHeight);
  const bottom = clamp(p.bottomThickness, 0.6, height - 1.5);
  const cavityW = clamp(p.cavityWidth, 1, Math.min(bottomWidth, topWidth) - 1.2);
  const cavityH = clamp(p.cavityHeight, 1, height - bottom - 0.4);
  const wall = Math.max(0.4, p.wallThickness);
  const narrow = Math.min(bottomWidth, topWidth);
  if (cavityW + wall * 2 > narrow) {
    warnings.push('The cavity plus the walls is wider than the narrow end of the profile. The cavity was limited so the walls stay at least the requested thickness.');
  }
  const limitedCavity = Math.min(cavityW, narrow - wall * 2);
  const ih = limitedCavity / 2;
  const yb = bottomWidth / 2;
  const yt = topWidth / 2;
  const lipActive = p.lipShape !== 'none';
  const lipW = lipActive ? clamp(p.lipWidth, 0, ih - 0.3) : 0;
  const lipH = lipActive ? clamp(p.lipHeight, 0, cavityH * 0.6) : 0;
  const skin = p.topStyle === 'slot' ? clamp(p.diffuserThickness, 0.4, Math.max(0.4, height - bottom - 1)) : 0;
  const slot = p.topStyle === 'slot' ? clamp(p.slotWidth, 0.8, Math.max(0.8, limitedCavity - lipW * 2)) : limitedCavity - lipW * 2;
  if (p.topStyle === 'slot' && slot < limitedCavity * 0.45) {
    warnings.push('The top slot is narrow relative to the cavity. Confirm it does not shade the light-emitting face.');
  }
  const mouth = slot / 2;
  const zMouth = p.topStyle === 'slot' ? height - skin : height;
  const points: ProfilePoint[] = [];
  pushUnique(points, { y: -yb, z: 0 });
  pushUnique(points, { y: yb, z: 0 });
  pushUnique(points, { y: yt, z: height });
  pushUnique(points, { y: mouth, z: height });
  if (skin > 0) pushUnique(points, { y: mouth, z: zMouth });
  addLip(points, mouth, ih, zMouth, lipW, lipH, p.lipShape, 1);
  pushUnique(points, { y: ih, z: bottom });
  const rails = railOrNull(p.guides, p.railWidth, p.railHeight, p.railSpacing, p.railPosition, ih, warnings);
  if (rails) appendRails(points, rails, bottom, ih);
  else pushUnique(points, { y: -ih, z: bottom });
  addLip(points, -mouth, -ih, zMouth, lipW, lipH, p.lipShape, -1);
  if (skin > 0) pushUnique(points, { y: -mouth, z: zMouth });
  pushUnique(points, { y: -mouth, z: height });
  pushUnique(points, { y: -yt, z: height });
  const draft = (Math.atan2((bottomWidth - topWidth) / 2, height) * 180) / Math.PI;
  warnings.push(
    `Custom profile draft is ${draft.toFixed(1)}° from the flared base to the top. This is calculated from the widths you entered, not taken from a commercial NeonFlex standard.`,
  );
  return {
    generation: 3,
    loops: [points],
    nominal: {
      innerWidth: limitedCavity,
      outerWidth: Math.max(bottomWidth, topWidth),
      channelDepth: cavityH,
      outerHeight: height,
      bottomThickness: bottom,
      wallThickness: wall,
      openingWidth: slot,
      insertionClearance: 0,
      printingTolerance: 0,
      baseMargin: Math.max(0, (Math.max(bottomWidth, topWidth) - Math.min(bottomWidth, topWidth)) / 2),
      baseHeight: 0,
      floorZ: bottom,
    },
    lip: lipW > 0 && lipH > 0 ? { width: lipW, height: lipH, style: 'top' } : null,
    rails,
    closedTop: false,
    preview: {
      neon: {
        width: Math.max(0.8, limitedCavity * 0.92),
        height: Math.max(0.8, cavityH * 0.92),
        z: bottom,
      },
      ...(rails
        ? { led: { width: Math.max(1, Math.min(rails.spacing - rails.width, limitedCavity * 0.7)), height: Math.min(1.4, rails.height), z: bottom } }
        : {}),
    },
    warnings,
  };
}

function addLip(
  points: ProfilePoint[],
  mouth: number,
  inner: number,
  zTop: number,
  lipW: number,
  lipH: number,
  shape: LipShape,
  side: 1 | -1,
) {
  if (lipW < 0.05 || lipH < 0.05 || shape === 'none') {
    pushUnique(points, { y: inner, z: zTop });
    return;
  }
  const forward: ProfilePoint[] = [{ y: mouth, z: zTop }];
  if (shape === 'wedge') forward.push({ y: inner, z: zTop - lipH });
  else if (shape === 'bead') {
    forward.push(
      { y: mouth - side * lipW * 0.2, z: zTop - lipH * 0.35 },
      { y: inner + side * lipW * 0.2, z: zTop - lipH * 0.75 },
      { y: inner, z: zTop - lipH },
    );
  } else {
    forward.push({ y: mouth, z: zTop - lipH }, { y: inner, z: zTop - lipH });
  }
  const sequence = side > 0 ? forward : [...forward].reverse();
  for (const point of sequence) pushUnique(points, point);
}

export function sectionArea(loops: ProfilePoint[][]): number {
  const area = (loop: ProfilePoint[]) => {
    let sum = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      sum += a.y * b.z - b.y * a.z;
    }
    return Math.abs(sum) / 2;
  };
  if (!loops.length) return 0;
  let total = area(loops[0]);
  for (let i = 1; i < loops.length; i++) total -= area(loops[i]);
  return total;
}
