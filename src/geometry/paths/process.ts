import { offsetCurve } from '../channel/offset';
import {
  add2,
  cross2,
  dist2,
  dot2,
  lerp2,
  mul2,
  norm2,
  pathSelfIntersects,
  pathsIntersect,
  pointInPoly,
  polylineLength,
  sub2,
  type Vec2,
} from '../math';
import { parseSvg, type SvgWarning } from '../svg/parseSvg';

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

/**
 * Lateral offsets for independent inner (−) / outer (+) parallel counts.
 * Source centerline (0) is always kept; 0/0 → single tube.
 */
export function parallelOffsetsSides(inner: number, outer: number, spacing: number): number[] {
  const inn = Math.max(0, Math.min(3, Math.round(inner) || 0));
  const out = Math.max(0, Math.min(3, Math.round(outer) || 0));
  const d = Math.max(0.5, spacing);
  if (inn === 0 && out === 0) return [0];
  const offsets: number[] = [];
  for (let i = inn; i >= 1; i--) offsets.push(-i * d);
  offsets.push(0);
  for (let j = 1; j <= out; j++) offsets.push(j * d);
  return offsets;
}

/** Expand each centerline into parallel copies spaced by `spacing` (outer width + air gap). */
export function expandParallelPasses(
  paths: CenterPath[],
  passesOrInner: number,
  spacing: number,
  outer?: number,
): CenterPath[] {
  const offsets =
    outer == null
      ? parallelOffsets(passesOrInner, spacing)
      : parallelOffsetsSides(passesOrInner, outer, spacing);
  if (offsets.length === 1 && Math.abs(offsets[0]!) < 1e-9) return paths;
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
    // Low turn gate so gentle arcs (O / S / heart lobes) densify before Clipper offset.
    const curved = turnAt(i) > 0.03 || turnAt((i + 1) % n) > 0.03;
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

/** `path-3-p1` and `path-3-p2` are intentional parallel NeonFlex siblings. */
export function areParallelPassSiblings(idA: string, idB: string): boolean {
  const strip = (id: string) => id.replace(/-p\d+$/, '');
  const a = strip(idA);
  const b = strip(idB);
  return a === b && /-p\d+$/.test(idA) && /-p\d+$/.test(idB);
}

function nearestDistToPath(point: Vec2, path: Vec2[]): number {
  let best = Infinity;
  for (const q of path) best = Math.min(best, dist2(point, q));
  return best;
}

function resampleOpen(points: Vec2[], count: number): Vec2[] {
  if (points.length < 2 || count < 2) return points.map((p) => ({ ...p }));
  const total = polylineLength(points, false);
  if (total < 0.2) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [{ ...points[0] }];
  let traveled = 0;
  let seg = 0;
  for (let i = 1; i < count - 1; i++) {
    const target = (total * i) / (count - 1);
    while (seg < points.length - 1 && traveled + dist2(points[seg], points[seg + 1]) < target) {
      traveled += dist2(points[seg], points[seg + 1]);
      seg += 1;
    }
    if (seg >= points.length - 1) {
      out.push({ ...points[points.length - 1] });
      continue;
    }
    const span = dist2(points[seg], points[seg + 1]) || 1;
    const t = (target - traveled) / span;
    out.push(lerp2(points[seg], points[seg + 1], t));
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

/**
 * Illustrator “outline stroke” / dual-contour Neon SVGs land as two near-parallel paths.
 * Collapse each pair into a medial centerline so import starts as one tube.
 */
export function collapseStrokeOutlinePairs(paths: CenterPath[]): {
  paths: CenterPath[];
  centerlines: CenterPath[];
  leftovers: CenterPath[];
  collapsed: number;
} {
  if (paths.length < 2) {
    return { paths, centerlines: [], leftovers: [...paths], collapsed: 0 };
  }
  const used = new Set<number>();
  const centerlines: CenterPath[] = [];
  const leftovers: CenterPath[] = [];
  let collapsed = 0;
  for (let i = 0; i < paths.length; i++) {
    if (used.has(i)) continue;
    let partner = -1;
    let bestScore = Infinity;
    const a = paths[i];
    // Only nested closed outlines → centerline. Open monoline letters must not pair
    // (denser sampling made N/E-style neighbors look like parallel stroke edges).
    if (!a.closed) {
      leftovers.push(a);
      continue;
    }
    const lenA = polylineLength(a.points, a.closed);
    for (let j = i + 1; j < paths.length; j++) {
      if (used.has(j)) continue;
      const b = paths[j];
      if (!b.closed) continue;
      const lenB = polylineLength(b.points, b.closed);
      const ratio = lenA / Math.max(0.1, lenB);
      // Looser pairing — small/uneven glyph outlines still collapse to a tube.
      if (ratio < 0.3 || ratio > 3.2) continue;
      const aInB = pointInPoly(a.points[0], b.points);
      const bInA = pointInPoly(b.points[0], a.points);
      if (!aInB && !bInA) continue;
      const step = Math.max(1, Math.floor(a.points.length / 48));
      const sa = a.points.filter((_, idx) => idx % step === 0);
      const dists: number[] = [];
      for (const p of sa) dists.push(nearestDistToPath(p, b.points));
      const mean = dists.reduce((s, d) => s + d, 0) / dists.length;
      // Allow thinner neon outlines (mean gap can be < 1.2 mm after mm scale).
      if (mean < 0.15 || mean > 55) continue;
      const variance = dists.reduce((s, d) => s + (d - mean) ** 2, 0) / dists.length;
      const cv = Math.sqrt(variance) / mean;
      if (cv > 0.65) continue;
      if (cv < bestScore) {
        bestScore = cv;
        partner = j;
      }
    }
    if (partner < 0) {
      leftovers.push(a);
      continue;
    }
    used.add(i);
    used.add(partner);
    const b = paths[partner];
    const outer = lenA >= polylineLength(b.points, b.closed) ? a : b;
    const inner = outer === a ? b : a;
    const len = polylineLength(outer.points, outer.closed);
    const n = Math.max(24, Math.min(256, Math.max(outer.points.length, Math.ceil(len / 0.5))));
    const sa = resampleClosed(outer.points, n);
    const mid: Vec2[] = [];
    for (const p of sa) {
      let best = inner.points[0];
      let bestD = Infinity;
      for (const q of inner.points) {
        const d = dist2(p, q);
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
      mid.push({ x: (p.x + best.x) / 2, y: (p.y + best.y) / 2 });
    }
    if (mid.length >= 2) {
      centerlines.push({ id: `${a.id}-center`, closed: true, points: mid });
      collapsed += 1;
    } else {
      leftovers.push(a);
      used.delete(partner);
    }
  }
  const out = [...centerlines, ...leftovers];
  return { paths: out.length ? out : paths, centerlines, leftovers, collapsed };
}

function resampleClosed(points: Vec2[], count: number): Vec2[] {
  if (points.length < 2 || count < 2) return points.map((p) => ({ ...p }));
  const closed = [...points];
  if (dist2(closed[0], closed[closed.length - 1]) > 1e-6) closed.push({ ...closed[0] });
  return resampleOpen(closed, count + 1).slice(0, count);
}

export function filletPolyline(points: Vec2[], radius: number, closed: boolean): { points: Vec2[]; skipped: number } {
  if (radius <= 0.05 || points.length < 3) return { points: points.map((point) => ({ ...point })), skipped: 0 };
  const n = points.length;
  const turnAt = (i: number) => {
    if (!closed && (i <= 0 || i >= n - 1)) return 0;
    const a = points[(i - 1 + n) % n];
    const b = points[i];
    const c = points[(i + 1) % n];
    const ab = norm2(sub2(b, a));
    const bc = norm2(sub2(c, b));
    return Math.atan2(cross2(ab, bc), dot2(ab, bc));
  };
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
    const turn = turnAt(i);
    const mag = Math.abs(turn);
    // Only true corners (letters). Skip gentle polyline bends on hearts/curves —
    // filleting those with a large radius cuts flat "dents" into lobes.
    if (mag < 0.55) {
      out.push({ ...curr });
      continue;
    }
    const prevTurn = turnAt((i - 1 + n) % n);
    const nextTurn = turnAt((i + 1) % n);
    if (
      Math.abs(prevTurn) > 0.12 &&
      Math.abs(nextTurn) > 0.12 &&
      Math.sign(prevTurn) === Math.sign(turn) &&
      Math.sign(nextTurn) === Math.sign(turn)
    ) {
      // Continuous same-sign curvature → part of a sampled arc, not a letter corner.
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
  const gap = Math.max(1, maxGap);
  const found: BridgeSuggestion[] = [];

  // Closest sampled points between each path pair — works for open/closed glyphs.
  for (let a = 0; a < paths.length; a++) {
    for (let b = a + 1; b < paths.length; b++) {
      const pa = paths[a]!;
      const pb = paths[b]!;
      if (pa.points.length < 2 || pb.points.length < 2) continue;
      let best = {
        distance: Infinity,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        endA: 0 as 0 | 1,
        endB: 0 as 0 | 1,
      };
      const stepA = Math.max(1, Math.floor(pa.points.length / 16));
      const stepB = Math.max(1, Math.floor(pb.points.length / 16));
      for (let i = 0; i < pa.points.length; i += stepA) {
        const p = pa.points[i]!;
        for (let j = 0; j < pb.points.length; j += stepB) {
          const q = pb.points[j]!;
          const d = dist2(p, q);
          if (d < best.distance) {
            best = {
              distance: d,
              x1: p.x,
              y1: p.y,
              x2: q.x,
              y2: q.y,
              endA: i < pa.points.length / 2 ? 0 : 1,
              endB: j < pb.points.length / 2 ? 0 : 1,
            };
          }
        }
      }
      if (best.distance < 0.5 || best.distance > gap) continue;
      found.push({
        id: `p${a}-p${b}`,
        pathA: a,
        endA: best.endA,
        pathB: b,
        endB: best.endB,
        x1: best.x1,
        y1: best.y1,
        x2: best.x2,
        y2: best.y2,
        distance: best.distance,
      });
    }
  }

  found.sort((a, b) => a.distance - b.distance);
  // Keep the shortest bar per path so the picker stays readable.
  const used = new Set<number>();
  return found.filter((item) => {
    if (used.has(item.pathA) || used.has(item.pathB)) return false;
    used.add(item.pathA);
    used.add(item.pathB);
    return true;
  });
}

/**
 * Open a closed loop at one feed cut so it stays a single NeonFlex tube.
 * (Previously split into two diameter arcs — that bisected hearts and put
 * round end-caps on the cleft, which looked crooked / lumpy.)
 */
function splitClosedPath(path: CenterPath): CenterPath[] {
  if (!path.closed || path.points.length < 4) return [path];
  let cx = 0;
  let cy = 0;
  for (const p of path.points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= path.points.length;
  cy /= path.points.length;
  // Prefer a sharp tip farthest from the centroid (heart bottom, letter extremity).
  let bestI = 0;
  let bestScore = -Infinity;
  const n = path.points.length;
  for (let i = 0; i < n; i++) {
    const prev = path.points[(i - 1 + n) % n];
    const curr = path.points[i];
    const next = path.points[(i + 1) % n];
    const ab = norm2(sub2(curr, prev));
    const bc = norm2(sub2(next, curr));
    const turn = Math.abs(Math.atan2(cross2(ab, bc), dot2(ab, bc)));
    const radial = dist2(curr, { x: cx, y: cy });
    const score = radial + turn * 8;
    if (score > bestScore) {
      bestScore = score;
      bestI = i;
    }
  }
  const rotated = [...path.points.slice(bestI), ...path.points.slice(0, bestI)];
  return [{ id: path.id, closed: false, points: rotated }];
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
    scaleY?: number;
    aspectLocked?: boolean;
    offsetX?: number;
    offsetY?: number;
    rotationDeg?: number;
    splitClosed?: boolean;
    /** Warn when separate paths are closer than this (channel outer width). */
    minChannelClearance?: number;
    /** @deprecated Prefer parallelInner / parallelOuter. */
    parallelPasses?: number;
    /** Extra inward parallel NeonFlex centerlines (0–3). */
    parallelInner?: number;
    /** Extra outward parallel NeonFlex centerlines (0–3). */
    parallelOuter?: number;
    /** Centerline-to-centerline spacing for parallel passes (mm). */
    parallelSpacing?: number;
  },
): PreparedDrawing {
  const parsed = parseSvg(svgText, options.resolution, true);
  const warnings = [...parsed.warnings];
  const strokePaths: CenterPath[] = [];
  const outlinePaths: CenterPath[] = [];
  for (const path of parsed.paths) {
    const mapped: CenterPath = {
      id: path.id,
      closed: path.closed,
      points: dedupe(path.points, 0.05, path.closed),
    };
    if (path.role === 'outline') outlinePaths.push(mapped);
    else strokePaths.push(mapped);
  }
  let paths: CenterPath[] = [...strokePaths];
  const collapsed = collapseStrokeOutlinePairs(outlinePaths);
  if (collapsed.collapsed) {
    paths = [...paths, ...collapsed.centerlines];
    warnings.push({
      level: 'info',
      code: 'svgCollapsed',
      vars: { n: collapsed.collapsed },
      message: `Collapsed ${collapsed.collapsed} stroke-outline pair${collapsed.collapsed === 1 ? '' : 's'} into NeonFlex centerline${collapsed.collapsed === 1 ? '' : 's'} (import starts as a single tube).`,
    });
  }
  if (options.includeFilled) {
    // Keep unpaired filled outlines — small glyphs often arrive as fill-only paths.
    if (collapsed.leftovers.length) {
      paths = [...paths, ...collapsed.leftovers];
      if (strokePaths.length) {
        warnings.push({
          level: 'info',
          code: 'svgOutlineIncluded',
          vars: { n: collapsed.leftovers.length },
          message: `Included ${collapsed.leftovers.length} filled outline${collapsed.leftovers.length === 1 ? '' : 's'} as NeonFlex path${collapsed.leftovers.length === 1 ? '' : 's'}.`,
        });
      } else {
        warnings.push({
          level: 'info',
          code: 'svgOutlineFallback',
          message:
            'Using filled outlines as the tube path — verify scale and shape. Prefer a monoline SVG when possible.',
        });
      }
    }
  } else if (!paths.length && collapsed.leftovers.length) {
    // Last resort: use unpaired filled outlines as centerlines so import is not empty.
    paths = collapsed.leftovers;
    warnings.push({
      level: 'warn',
      code: 'svgOutlineFallback',
      message:
        'No stroke centerline was found. Using filled outlines as the tube path — verify scale and shape. Prefer a monoline SVG, or enable “Use filled outlines”.',
    });
  } else if (collapsed.leftovers.length && strokePaths.length) {
    warnings.push({
      level: 'warn',
      code: 'svgOutlineSkipped',
      vars: { n: collapsed.leftovers.length },
      message: `${collapsed.leftovers.length} unpaired filled outline${collapsed.leftovers.length === 1 ? '' : 's'} skipped (stroke paths are used). Enable “Use filled outlines” to keep them.`,
    });
  }
  if (options.cleanup) {
    paths = paths.map((path) => ({
      ...path,
      points: dedupe(path.points, Math.max(0.05, options.minSegment), path.closed),
    }));
    warnings.push({
      level: 'info',
      code: 'svgCleanup',
      vars: { mm: options.minSegment.toFixed(2) },
      message: `Cleanup removed duplicate points and segments shorter than ${options.minSegment.toFixed(2)} mm. Corners were kept.`,
    });
  }
  // Slightly tighter join — 0.2 mm was gluing neighboring letter ends on dense logos.
  paths = joinTouching(paths, 0.12);
  if (options.splitClosed) {
    const before = paths.length;
    paths = paths.flatMap(splitClosedPath);
    const opened = paths.length - before;
    if (opened > 0) {
      warnings.push({
        level: 'info',
        code: 'svgSplitClosed',
        vars: { n: opened },
        message: `Split ${opened} closed loop${opened === 1 ? '' : 's'} into open arcs so NeonFlex can be fed from the ends.`,
      });
    }
  }
  if (options.cornerRadius > 0) {
    let skipped = 0;
    paths = paths.map((path) => {
      // Skip fillet on tiny paths — a 2 mm radius erases small letters.
      const len = polylineLength(path.points, path.closed);
      if (len < options.cornerRadius * 6) return path;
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
  // Keep anything with ≥2 points pre-scale; drop only after design-width scale.
  paths = paths.filter((path) => path.points.length >= 2);

  const scaleX = Math.max(0.05, options.scale ?? 1);
  const locked = options.aspectLocked !== false;
  const scaleY = Math.max(0.05, locked ? scaleX : (options.scaleY ?? scaleX));
  const rotation = ((options.rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const ox = options.offsetX ?? 0;
  const oy = options.offsetY ?? 0;
  if (scaleX !== 1 || scaleY !== 1 || rotation !== 0 || ox || oy) {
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
          const dx = (point.x - cx) * scaleX;
          const dy = (point.y - cy) * scaleY;
          return {
            x: cx + dx * cos - dy * sin + ox,
            y: cy + dx * sin + dy * cos + oy,
          };
        }),
      }));
    }
  }

  // Length floor after scale so tiny SVG units survive design-width enlarge.
  const beforeLen = paths.length;
  paths = paths.filter((path) => polylineLength(path.points, path.closed) > 0.05);
  if (beforeLen > paths.length) {
    warnings.push({
      level: 'info',
      code: 'svgShortDropped',
      vars: { n: beforeLen - paths.length },
      message: `Dropped ${beforeLen - paths.length} path${beforeLen - paths.length === 1 ? '' : 's'} shorter than 0.05 mm after scale.`,
    });
  }

  // Densify after scale so enlarged artwork doesn’t inherit coarse chords.
  // Curves only — straights stay single edges for planar extruded walls.
  const densifyMax = Math.max(0.35, Math.min(1.0, options.resolution * 2.5));
  paths = paths.map((path) => ({ ...path, points: densifyPolyline(path.points, path.closed, densifyMax) }));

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

  const spacing = Math.max(0.5, options.parallelSpacing ?? options.minChannelClearance ?? 10);
  // Prefer explicit inner/outer; fall back to legacy centered parallelPasses.
  let parallelInner = Math.max(0, Math.min(3, Math.round(options.parallelInner ?? 0) || 0));
  let parallelOuter = Math.max(0, Math.min(3, Math.round(options.parallelOuter ?? 0) || 0));
  if (
    options.parallelInner == null &&
    options.parallelOuter == null &&
    options.parallelPasses != null
  ) {
    const passes = Math.max(1, Math.min(5, Math.round(options.parallelPasses) || 1));
    if (passes <= 1) {
      parallelInner = 0;
      parallelOuter = 0;
    } else {
      const each = Math.floor((passes - 1) / 2);
      const rem = (passes - 1) % 2;
      parallelInner = each + rem;
      parallelOuter = each;
    }
  }
  if (parallelInner > 0 || parallelOuter > 0) {
    const before = paths.length;
    paths = expandParallelPasses(paths, parallelInner, spacing, parallelOuter);
    warnings.push({
      level: 'info',
      message: `Expanded ${before} path${before === 1 ? '' : 's'} into inner ${parallelInner} / outer ${parallelOuter} parallel NeonFlex (${spacing.toFixed(1)} mm spacing).`,
    });
    // Bounds grow laterally after offset copies.
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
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
      maxX -= minX;
      maxY -= minY;
      minX = 0;
      minY = 0;
    }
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
        // Intentional parallel-pass siblings (path-1-p1 / path-1-p2) — skip clearance noise.
        if (areParallelPassSiblings(paths[i].id, paths[j].id)) continue;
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
