import { offsetCurve } from '../channel/offset';
import { add2, cross2, dist2, dot2, mul2, norm2, pathSelfIntersects, pathsIntersect, polylineLength, sub2, type Vec2 } from '../math';
import { parseSvg, type ParsedPath, type SvgWarning } from '../svg/parseSvg';

export interface CenterPath {
  id: string;
  points: Vec2[];
  closed: boolean;
}

/** Lateral offsets (mm) for N parallel NeonFlex centerlines, centered on the source path. */
export function parallelOffsets(passes: number, spacing: number): number[] {
  const n = Math.max(1, Math.min(5, Math.round(passes) || 1));
  if (n === 1) return [0];
  const d = Math.max(0.5, spacing);
  const half = (n - 1) / 2;
  return Array.from({ length: n }, (_, i) => (i - half) * d);
}

/** Expand each centerline into N parallel copies spaced by `spacing` (outer width + air gap). */
export function expandParallelPasses(paths: CenterPath[], passes: number, spacing: number): CenterPath[] {
  const offsets = parallelOffsets(passes, spacing);
  if (offsets.length === 1 && Math.abs(offsets[0]) < 1e-9) return paths;
  const out: CenterPath[] = [];
  for (const path of paths) {
    offsets.forEach((distance, index) => {
      const points =
        Math.abs(distance) < 1e-9
          ? path.points.map((point) => ({ ...point }))
          : offsetCurve(path.points, distance, path.closed);
      if (points.length < 2) return;
      out.push({
        id: `${path.id}-p${index + 1}`,
        closed: path.closed,
        points,
      });
    });
  }
  return out.length ? out : paths;
}

export interface BridgeSuggestion {
  id: string;
  pathA: number;
  endA: 0 | 1;
  pathB: number;
  endB: 0 | 1;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
}

export interface PreparedDrawing {
  paths: CenterPath[];
  warnings: SvgWarning[];
  width: number;
  height: number;
  length: number;
  openCount: number;
  closedCount: number;
  selfIntersections: number[];
  crossingPairs: [number, number][];
  tightBends: { path: number; radius: number; x: number; y: number }[];
  bridges: BridgeSuggestion[];
  unitNote: string;
}

function dedupe(points: Vec2[], minDist: number, closed: boolean): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    if (!out.length || dist2(out[out.length - 1], point) >= minDist) out.push(point);
  }
  if (closed && out.length > 2 && dist2(out[0], out[out.length - 1]) < minDist) out.pop();
  return out;
}

/**
 * Densify only curved regions. Long straights stay as single segments so
 * Clipper→Manifold walls remain planar CAD faces (not a faceted mesh).
 */
function densifyPolyline(points: Vec2[], closed: boolean, maxSegCurve: number): Vec2[] {
  if (points.length < 2 || maxSegCurve <= 0.05) return points.map((p) => ({ ...p }));
  const n = points.length;
  const turnAt = (i: number) => {
    if (!closed && (i <= 0 || i >= n - 1)) return 0;
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const ab = norm2(sub2(curr, prev));
    const bc = norm2(sub2(next, curr));
    return Math.abs(Math.atan2(cross2(ab, bc), dot2(ab, bc)));
  };
  const out: Vec2[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    out.push({ ...a });
    const curved = turnAt(i) > 0.12 || turnAt((i + 1) % n) > 0.12;
    if (!curved) continue;
    const len = dist2(a, b);
    const steps = Math.max(1, Math.ceil(len / maxSegCurve));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  if (!closed) out.push({ ...points[n - 1] });
  return dedupe(out, Math.min(0.03, maxSegCurve * 0.15), closed);
}

function minPathDistance(a: Vec2[], b: Vec2[]): number {
  let best = Infinity;
  for (const p of a) {
    for (const q of b) {
      best = Math.min(best, dist2(p, q));
      if (best < 0.2) return best;
    }
  }
  return best;
}

function pathAabb(points: Vec2[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, maxX, minY, maxY };
}

function aabbsOverlap(
  a: { minX: number; maxX: number; minY: number; maxY: number },
  b: { minX: number; maxX: number; minY: number; maxY: number },
  margin: number,
): boolean {
  return !(a.maxX + margin < b.minX || b.maxX + margin < a.minX || a.maxY + margin < b.minY || b.maxY + margin < a.minY);
}

function pathsShareEndpoint(a: Vec2[], b: Vec2[], tol: number): boolean {
  if (!a.length || !b.length) return false;
  const endsA = [a[0], a[a.length - 1]];
  const endsB = [b[0], b[b.length - 1]];
  for (const p of endsA) for (const q of endsB) if (dist2(p, q) <= tol) return true;
  return false;
}

export function filletPolyline(points: Vec2[], radius: number, closed: boolean): { points: Vec2[]; skipped: number } {
  if (radius <= 0.05 || points.length < 3) return { points: points.map((point) => ({ ...point })), skipped: 0 };
  const n = points.length;
  const out: Vec2[] = [];
  let skipped = 0;
  if (!closed) out.push({ ...points[0] });
  const last = closed ? n : n - 1;
  for (let i = closed ? 0 : 1; i < last; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const incoming = norm2(sub2(curr, prev));
    const outgoing = norm2(sub2(next, curr));
    const turn = Math.atan2(cross2(incoming, outgoing), dot2(incoming, outgoing));
    const mag = Math.abs(turn);
    if (mag < 0.08) {
      out.push({ ...curr });
      continue;
    }
    const trim = radius * Math.tan(mag / 2);
    const room = Math.min(dist2(prev, curr), dist2(curr, next)) * 0.45;
    if (!Number.isFinite(trim) || trim > room || trim < 0.05) {
      out.push({ ...curr });
      skipped += 1;
      continue;
    }
    const t1 = add2(curr, mul2(incoming, -trim));
    const t2 = add2(curr, mul2(outgoing, trim));
    const left = cross2(incoming, outgoing) > 0;
    const normal = left ? { x: -incoming.y, y: incoming.x } : { x: incoming.y, y: -incoming.x };
    const center = add2(t1, mul2(normal, radius));
    const a0 = Math.atan2(t1.y - center.y, t1.x - center.x);
    const a1 = Math.atan2(t2.y - center.y, t2.x - center.x);
    let delta = a1 - a0;
    if (left && delta < 0) delta += Math.PI * 2;
    if (!left && delta > 0) delta -= Math.PI * 2;
    // Chord-error sampling (~0.12 mm) instead of fixed ~10° — cleaner CAD arcs.
    const chord = Math.max(0.08, Math.min(0.25, radius * 0.08));
    const stepAng = Math.max(0.04, 2 * Math.acos(Math.max(-1, Math.min(1, 1 - chord / Math.max(radius, 0.2)))));
    const steps = Math.max(4, Math.ceil(Math.abs(delta) / stepAng));
    out.push(t1);
    for (let step = 1; step < steps; step++) {
      const angle = a0 + delta * (step / steps);
      out.push({ x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius });
    }
    out.push(t2);
  }
  if (!closed) out.push({ ...points[n - 1] });
  return { points: dedupe(out, 0.02, closed), skipped };
}

function joinTouching(paths: CenterPath[], tolerance: number): CenterPath[] {
  const items = paths.map((path) => ({ points: path.points.map((point) => ({ ...point })), closed: path.closed }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < items.length && !changed; i++) {
      if (items[i].closed) continue;
      for (let j = i + 1; j < items.length; j++) {
        if (items[j].closed) continue;
        const a = items[i].points;
        const b = items[j].points;
        const pairs: [Vec2, Vec2, string][] = [
          [a[a.length - 1], b[0], 'end-start'],
          [a[a.length - 1], b[b.length - 1], 'end-end'],
          [a[0], b[0], 'start-start'],
          [a[0], b[b.length - 1], 'start-end'],
        ];
        const hit = pairs.find(([p, q]) => dist2(p, q) <= tolerance);
        if (!hit) continue;
        let bb = b.map((point) => ({ ...point }));
        if (hit[2] === 'end-end' || hit[2] === 'start-start') bb.reverse();
        items[i].points = hit[2].startsWith('start') ? [...bb.slice(0, -1), ...a] : [...a.slice(0, -1), ...bb];
        items.splice(j, 1);
        changed = true;
        break;
      }
    }
  }
  return items
    .filter((item) => item.points.length >= 2)
    .map((item, index) => ({ id: `path-${index + 1}`, points: item.points, closed: item.closed }));
}

function bendRadius(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = dist2(a, b);
  const bc = dist2(b, c);
  const ac = dist2(a, c);
  const area2 = Math.abs(cross2(sub2(b, a), sub2(c, a)));
  if (area2 < 1e-8) return Infinity;
  return (ab * bc * ac) / (2 * area2);
}

export function suggestBridges(paths: CenterPath[], maxGap: number): BridgeSuggestion[] {
  const ends: { path: number; end: 0 | 1; point: Vec2 }[] = [];
  paths.forEach((path, index) => {
    if (path.closed || path.points.length < 2) return;
    ends.push({ path: index, end: 0, point: path.points[0] });
    ends.push({ path: index, end: 1, point: path.points[path.points.length - 1] });
  });
  const found: BridgeSuggestion[] = [];
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length; j++) {
      if (ends[i].path === ends[j].path) continue;
      const distance = dist2(ends[i].point, ends[j].point);
      if (distance < 0.4 || distance > maxGap) continue;
      const [a, b] = ends[i].path < ends[j].path ? [ends[i], ends[j]] : [ends[j], ends[i]];
      found.push({
        id: `p${a.path}e${a.end}-p${b.path}e${b.end}`,
        pathA: a.path,
        endA: a.end,
        pathB: b.path,
        endB: b.end,
        x1: a.point.x,
        y1: a.point.y,
        x2: b.point.x,
        y2: b.point.y,
        distance,
      });
    }
  }
  found.sort((a, b) => a.distance - b.distance);
  const used = new Set<string>();
  return found.filter((item) => {
    const ka = `${item.pathA}:${item.endA}`;
    const kb = `${item.pathB}:${item.endB}`;
    if (used.has(ka) || used.has(kb)) return false;
    used.add(ka);
    used.add(kb);
    return true;
  });
}

function splitClosedPath(path: CenterPath): CenterPath[] {
  if (!path.closed || path.points.length < 4) return [path];
  let bestI = 0;
  let bestJ = Math.floor(path.points.length / 2);
  let bestD = -1;
  for (let i = 0; i < path.points.length; i++) {
    for (let j = i + 1; j < path.points.length; j++) {
      const d = dist2(path.points[i], path.points[j]);
      if (d > bestD) {
        bestD = d;
        bestI = i;
        bestJ = j;
      }
    }
  }
  const arcA = path.points.slice(bestI, bestJ + 1);
  const arcB = [...path.points.slice(bestJ), ...path.points.slice(0, bestI + 1)];
  const out: CenterPath[] = [];
  if (arcA.length >= 2) out.push({ id: `${path.id}-a`, closed: false, points: arcA });
  if (arcB.length >= 2) out.push({ id: `${path.id}-b`, closed: false, points: arcB });
  return out.length ? out : [path];
}

export function prepareDrawing(
  svgText: string,
  options: {
    resolution: number;
    cornerRadius: number;
    cleanup: boolean;
    minSegment: number;
    includeFilled: boolean;
    minBendRadius: number;
    maxGap: number;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    rotationDeg?: number;
    splitClosed?: boolean;
    /** Warn when separate paths are closer than this (channel outer width). */
    minChannelClearance?: number;
    /** How many parallel NeonFlex centerlines per source path (1–5). */
    parallelPasses?: number;
    /** Centerline-to-centerline spacing for parallel passes (mm). */
    parallelSpacing?: number;
  },
): PreparedDrawing {
  const parsed = parseSvg(svgText, options.resolution, options.includeFilled);
  const warnings = [...parsed.warnings];
  let paths: CenterPath[] = parsed.paths.map((path: ParsedPath) => ({
    id: path.id,
    closed: path.closed,
    points: dedupe(path.points, 0.05, path.closed),
  }));
  if (options.cleanup) {
    paths = paths.map((path) => ({ ...path, points: dedupe(path.points, Math.max(0.05, options.minSegment), path.closed) }));
    warnings.push({
      level: 'info',
      message: `Cleanup removed duplicate points and segments shorter than ${options.minSegment.toFixed(2)} mm. Corners were kept.`,
    });
  }
  paths = joinTouching(paths, 0.2);
  if (options.splitClosed) {
    const before = paths.length;
    paths = paths.flatMap(splitClosedPath);
    const opened = paths.length - before;
    if (opened > 0) {
      warnings.push({
        level: 'info',
        message: `Split ${opened} closed loop${opened === 1 ? '' : 's'} into open arcs so NeonFlex can be fed from the ends.`,
      });
    }
  }
  if (options.cornerRadius > 0) {
    let skipped = 0;
    paths = paths.map((path) => {
      const filleted = filletPolyline(path.points, options.cornerRadius, path.closed);
      skipped += filleted.skipped;
      return { ...path, points: filleted.points };
    });
    if (skipped) {
      warnings.push({
        level: 'info',
        message: `${skipped} corner${skipped === 1 ? '' : 's'} stayed sharp because the requested radius does not fit the adjacent segments.`,
      });
    }
  }
  paths = paths.filter((path) => path.points.length >= 2 && polylineLength(path.points, path.closed) > 0.2);
  // Densify curves only — straights stay single edges for planar extruded walls.
  const densifyMax = Math.max(1.2, Math.min(3.5, options.resolution * 4));
  paths = paths.map((path) => ({ ...path, points: densifyPolyline(path.points, path.closed, densifyMax) }));

  const scale = Math.max(0.05, options.scale ?? 1);
  const rotation = ((options.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const ox = options.offsetX ?? 0;
  const oy = options.offsetY ?? 0;
  if (scale !== 1 || rotation !== 0 || ox || oy) {
    let cx = 0;
    let cy = 0;
    let count = 0;
    for (const path of paths) {
      for (const point of path.points) {
        cx += point.x;
        cy += point.y;
        count += 1;
      }
    }
    if (count) {
      cx /= count;
      cy /= count;
      paths = paths.map((path) => ({
        ...path,
        points: path.points.map((point) => {
          const dx = (point.x - cx) * scale;
          const dy = (point.y - cy) * scale;
          return {
            x: cx + dx * cos - dy * sin + ox,
            y: cy + dx * sin + dy * cos + oy,
          };
        }),
      }));
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const path of paths) {
    for (const point of path.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (paths.length && Number.isFinite(minX)) {
    for (const path of paths) {
      path.points = path.points.map((point) => ({ x: point.x - minX, y: point.y - minY }));
    }
  }

  const passes = Math.max(1, Math.min(5, Math.round(options.parallelPasses ?? 1) || 1));
  const spacing = Math.max(0.5, options.parallelSpacing ?? options.minChannelClearance ?? 10);
  if (passes > 1) {
    const before = paths.length;
    paths = expandParallelPasses(paths, passes, spacing);
    warnings.push({
      level: 'info',
      message: `Expanded ${before} path${before === 1 ? '' : 's'} into ${passes} parallel NeonFlex pass${passes === 1 ? '' : 'es'} (${spacing.toFixed(1)} mm spacing).`,
    });
  }

  const selfIntersections: number[] = [];
  paths.forEach((path, index) => {
    if (pathSelfIntersects(path.points, path.closed)) selfIntersections.push(index);
  });
  if (selfIntersections.length) {
    warnings.push({
      level: 'warn',
      message: `Path ${selfIntersections.map((index) => index + 1).join(', ')} crosses itself. Generation 1 and 2 build the union of the channel outline. Inspect the crossing before printing.`,
    });
  }
  const crossingPairs: [number, number][] = [];
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (pathsIntersect(paths[i].points, paths[j].points)) crossingPairs.push([i, j]);
    }
  }
  if (crossingPairs.length) {
    warnings.push({
      level: 'warn',
      message: 'Separate paths intersect. Their channels are unioned where they overlap. Confirm that this is intentional.',
    });
  }

  const clearance = options.minChannelClearance ?? 0;
  if (clearance > 0.5) {
    const tightPairs: string[] = [];
    const boxes = paths.map((path) => pathAabb(path.points));
    for (let i = 0; i < paths.length; i++) {
      for (let j = i + 1; j < paths.length; j++) {
        if (crossingPairs.some(([a, b]) => a === i && b === j)) continue;
        // Far-apart AABBs cannot collide — early out. Nearby / overlapping AABBs are checked.
        if (!aabbsOverlap(boxes[i], boxes[j], clearance)) continue;
        // Split-O / joined arcs share endpoints — not a neighbor fusion.
        if (pathsShareEndpoint(paths[i].points, paths[j].points, 0.35)) continue;
        const d = minPathDistance(paths[i].points, paths[j].points);
        if (d < clearance) tightPairs.push(`${i + 1}/${j + 1} (${d.toFixed(1)} mm)`);
      }
    }
    if (tightPairs.length) {
      warnings.push({
        level: 'warn',
        message: `Paths ${tightPairs.slice(0, 6).join(', ')} are closer than the ${clearance.toFixed(1)} mm outer channel width, so walls may fuse. Increase letter spacing or scale the design up.`,
      });
    }
  }

  const tightBends: PreparedDrawing['tightBends'] = [];
  paths.forEach((path, index) => {
    const count = path.closed ? path.points.length : path.points.length - 2;
    for (let i = 0; i < count; i++) {
      const a = path.points[i % path.points.length];
      const b = path.points[(i + 1) % path.points.length];
      const c = path.points[(i + 2) % path.points.length];
      const radius = bendRadius(a, b, c);
      const turn = Math.abs(Math.atan2(cross2(sub2(b, a), sub2(c, b)), dot2(norm2(sub2(b, a)), norm2(sub2(c, b)))));
      if (turn > 0.35 && radius < options.minBendRadius) {
        tightBends.push({ path: index, radius, x: b.x, y: b.y });
      }
    }
  });
  if (tightBends.length) {
    const tightest = Math.min(...tightBends.map((bend) => bend.radius));
    warnings.push({
      level: 'warn',
      message: `${tightBends.length} bend${tightBends.length === 1 ? '' : 's'} are tighter than the ${options.minBendRadius.toFixed(1)} mm minimum (tightest about ${tightest.toFixed(1)} mm). Measure the physical NeonFlex before printing; this limit is a check, not a material guarantee.`,
    });
  }

  const length = paths.reduce((sum, path) => sum + polylineLength(path.points, path.closed), 0);
  const bridges = suggestBridges(paths, options.maxGap);
  return {
    paths,
    warnings,
    width: paths.length ? maxX - minX : 0,
    height: paths.length ? maxY - minY : 0,
    length,
    openCount: paths.filter((path) => !path.closed).length,
    closedCount: paths.filter((path) => path.closed).length,
    selfIntersections,
    crossingPairs,
    tightBends,
    bridges,
    unitNote: parsed.unitNote,
  };
}
