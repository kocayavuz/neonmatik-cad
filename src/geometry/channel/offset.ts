import ClipperLib from 'clipper-lib';
import {
  add2,
  cross2,
  dist2,
  dot2,
  ensureWinding,
  mul2,
  norm2,
  pointInPoly,
  polygonArea,
  right2,
  sub2,
  type Vec2,
} from '../math';

const SCALE = 1000;

/** Drop duplicates / micro-segments without flattening intentional bends. */
export function cleanupPolyline(points: Vec2[], closed: boolean, minSeg = 0.02): Vec2[] {
  if (points.length < 2) return points.map((p) => ({ ...p }));
  const cleaned: Vec2[] = [];
  for (const p of points) {
    if (!cleaned.length || dist2(cleaned[cleaned.length - 1], p) > minSeg) cleaned.push({ ...p });
  }
  if (closed && cleaned.length > 2 && dist2(cleaned[0], cleaned[cleaned.length - 1]) < minSeg) cleaned.pop();
  return cleaned.length >= (closed ? 3 : 2) ? cleaned : points.map((p) => ({ ...p }));
}

/**
 * Collapse near-collinear outline vertices so Manifold extrude keeps long planar walls.
 * Curve-preserving: small eps keeps round Clipper arcs; larger eps flattens noise.
 */
export function simplifyPolyline(points: Vec2[], closed: boolean, eps = 0.04): Vec2[] {
  if (points.length < 3) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [];
  const n = points.length;
  // Tighter angular gate when eps is small (post-offset round arcs).
  const crossGate = eps <= 0.025 ? 0.008 : 0.015;
  const keep = (i: number) => {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    if (!closed && (i === 0 || i === n - 1)) return true;
    const ab = sub2(curr, prev);
    const bc = sub2(next, curr);
    const lab = Math.hypot(ab.x, ab.y) || 1;
    const lbc = Math.hypot(bc.x, bc.y) || 1;
    const cross = Math.abs(cross2(ab, bc)) / (lab * lbc);
    const midDist = Math.abs(cross2(sub2(next, prev), sub2(curr, prev))) / (dist2(prev, next) || 1);
    return cross > crossGate || midDist > eps;
  };
  for (let i = 0; i < n; i++) {
    if (keep(i)) out.push({ ...points[i] });
  }
  if (out.length < (closed ? 3 : 2)) return points.map((p) => ({ ...p }));
  const cleaned: Vec2[] = [];
  const dedupe = Math.min(0.02, Math.max(0.008, eps * 0.6));
  for (const p of out) {
    if (!cleaned.length || dist2(cleaned[cleaned.length - 1], p) > dedupe) cleaned.push(p);
  }
  if (closed && cleaned.length > 2 && dist2(cleaned[0], cleaned[cleaned.length - 1]) < dedupe) cleaned.pop();
  return cleaned.length >= (closed ? 3 : 2) ? cleaned : points.map((p) => ({ ...p }));
}

export type OffsetEndCap = 'round' | 'butt' | 'bevel';
export type OffsetJoin = 'round' | 'miter';

function clipperEndType(closed: boolean, endCap: OffsetEndCap): number {
  if (closed) return ClipperLib.EndType.etClosedLine;
  if (endCap === 'butt') return ClipperLib.EndType.etOpenButt;
  if (endCap === 'bevel') return ClipperLib.EndType.etOpenSquare;
  return ClipperLib.EndType.etOpenRound;
}

/**
 * SignFlex-style channel footprint: round joins keep outer/inner walls smooth;
 * open ends follow remate style (round / butt / square). Straights stay planar
 * via light post-simplify that only collapses near-collinear runs.
 */
export function offsetStroke(
  points: Vec2[],
  radius: number,
  closed: boolean,
  endCap: OffsetEndCap = 'round',
  join: OffsetJoin = 'round',
): Vec2[][] {
  if (points.length < 2 || radius <= 0.05) return [];
  // Mild cleanup only — do not flatten intentional bends before offset.
  const cleaned = cleanupPolyline(points, closed, 0.02);
  // Near-closed opens (split heart/O tip) must not get round caps on both ends —
  // overlapping remates look like a crooked seam at the cut.
  const endGap =
    !closed && cleaned.length >= 2 ? dist2(cleaned[0], cleaned[cleaned.length - 1]) : Infinity;
  const treatClosed = closed || endGap <= Math.max(0.8, radius * 1.25);
  const path = cleaned.map((point) => ({ X: Math.round(point.x * SCALE), Y: Math.round(point.y * SCALE) }));
  // arcTol ≈ 0.015 mm chord → smooth remates / fillets in the viewport.
  const arcTol = (join === 'round' ? 0.015 : 0.08) * SCALE;
  const miterLimit = join === 'miter' ? 2.5 : 2;
  const offset = new ClipperLib.ClipperOffset(miterLimit, arcTol);
  const joinType = join === 'miter' ? ClipperLib.JoinType.jtMiter : ClipperLib.JoinType.jtRound;
  offset.AddPath(path, joinType, clipperEndType(treatClosed, treatClosed ? 'round' : endCap));
  const solution: { X: number; Y: number }[][] = [];
  offset.Execute(solution, radius * SCALE);
  return solution
    .map((poly) => {
      const pts = poly.map((point) => ({ x: point.X / SCALE, y: point.Y / SCALE }));
      // Round joins: only strip duplicates — do not flatten Clipper arcs.
      // Miter: collapse near-collinear runs for planar CAD walls.
      return join === 'round' ? cleanupPolyline(pts, true, 0.012) : simplifyPolyline(pts, true, 0.04);
    })
    .filter((poly) => poly.length >= 3);
}

export function offsetCurve(points: Vec2[], distance: number, closed: boolean): Vec2[] {
  const n = points.length;
  if (n < 2) return [];
  const segCount = closed ? n : n - 1;
  const tangents: Vec2[] = [];
  for (let i = 0; i < segCount; i++) tangents.push(norm2(sub2(points[(i + 1) % n], points[i])));
  const out: Vec2[] = [];
  const limit = closed ? n : n;
  for (let i = 0; i < limit; i++) {
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    const normals: Vec2[] = [];
    if (hasPrev) normals.push(right2(tangents[(i - 1 + segCount) % segCount]));
    if (hasNext) normals.push(right2(tangents[i % segCount]));
    let dir = normals[0];
    let scale = 1;
    if (normals.length === 2) {
      dir = norm2(add2(normals[0], normals[1]));
      scale = Math.min(4, 1 / Math.max(0.25, dot2(dir, normals[0])));
    }
    out.push(add2(points[i], mul2(dir, distance * scale)));
  }
  return out;
}

export function ribbon(points: Vec2[], y0: number, y1: number, closed: boolean): Vec2[][] {
  const a = offsetCurve(points, y0, closed);
  const b = offsetCurve(points, y1, closed);
  if (a.length < 2 || b.length < 2) return [];
  if (!closed) return [ensureWinding([...a, ...[...b].reverse()], true)];
  const outer = Math.abs(y0) >= Math.abs(y1) ? a : b;
  const inner = outer === a ? b : a;
  return [ensureWinding(outer, true), ensureWinding(inner, false)];
}

export function polygonOrientation(points: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

/**
 * True when `inner` lies inside `outer` (edge midpoints), not centroid-in-poly.
 * Centroid fails for O/A/B: the outer ring's center sits in the counter hole.
 */
function ringContainedIn(inner: Vec2[], outer: Vec2[]): boolean {
  const n = inner.length;
  if (n < 3 || outer.length < 3) return false;
  const step = Math.max(1, Math.floor(n / 12));
  let hits = 0;
  let total = 0;
  for (let i = 0; i < n; i += step) {
    const a = inner[i]!;
    const b = inner[(i + 1) % n]!;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    total += 1;
    if (pointInPoly(mid, outer)) hits += 1;
  }
  return total > 0 && hits === total;
}

/**
 * Nest-aware winding for filled glyphs / SVGs with holes:
 * even depth (outer, island) → CCW (+area); odd depth (hole) → CW (−area).
 * Required so ClipperOffset and Manifold NonZero keep counters as holes.
 */
export function normalizeFilledContours(polys: Vec2[][]): Vec2[][] {
  const cleaned = polys
    .map((poly) => cleanupPolyline(poly, true, 0.02))
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 1e-4);
  if (cleaned.length <= 1) {
    return cleaned.map((poly) => ensureWinding(poly, true));
  }
  const absArea = cleaned.map((poly) => Math.abs(polygonArea(poly)));
  return cleaned.map((poly, index) => {
    let depth = 0;
    for (let j = 0; j < cleaned.length; j++) {
      if (j === index || absArea[j]! <= absArea[index]!) continue;
      if (ringContainedIn(poly, cleaned[j]!)) depth += 1;
    }
    // Outer/island = even → CCW; hole = odd → CW.
    return ensureWinding(poly, depth % 2 === 0);
  });
}

/** Boolean-union closed polygons (NonZero). Used to merge neon footprints before contour. */
export function unionPolygons(polys: Vec2[][]): Vec2[][] {
  const cleaned = polys
    .map((poly) => cleanupPolyline(poly, true, 0.02))
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 1e-4);
  if (!cleaned.length) return [];
  if (cleaned.length === 1) return normalizeFilledContours(cleaned);

  const clipper = new ClipperLib.Clipper();
  const paths = cleaned.map((poly) =>
    poly.map((point) => ({ X: Math.round(point.x * SCALE), Y: Math.round(point.y * SCALE) })),
  );
  clipper.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const solution: { X: number; Y: number }[][] = [];
  clipper.Execute(
    ClipperLib.ClipType.ctUnion,
    solution,
    ClipperLib.PolyFillType.pftNonZero,
    ClipperLib.PolyFillType.pftNonZero,
  );
  const out = solution
    .map((poly) => cleanupPolyline(poly.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE })), true, 0.012))
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 1e-4);
  return normalizeFilledContours(out);
}

/**
 * Inset/outset a closed filled polygon (positive = expand, negative = shrink).
 * Used by 3D letters for wall seats — same Clipper path LetraMaker-class tools use.
 */
export function offsetClosedPolygon(points: Vec2[], deltaMm: number, join: OffsetJoin = 'round'): Vec2[][] {
  return offsetClosedPolygons([points], deltaMm, join);
}

/**
 * Compound inset/outset for outer rings + holes together.
 * Offsetting rings one-by-one shrinks holes the wrong way; Clipper must see the whole subject.
 */
export function offsetClosedPolygons(polys: Vec2[][], deltaMm: number, join: OffsetJoin = 'round'): Vec2[][] {
  const normalized = normalizeFilledContours(polys);
  if (!normalized.length) return [];
  if (Math.abs(deltaMm) < 0.01) return normalized.map((poly) => poly.map((pt) => ({ ...pt })));

  const arcTol = (join === 'round' ? 0.02 : 0.08) * SCALE;
  const miterLimit = join === 'miter' ? 2.5 : 2;
  const offset = new ClipperLib.ClipperOffset(miterLimit, arcTol);
  const joinType = join === 'miter' ? ClipperLib.JoinType.jtMiter : ClipperLib.JoinType.jtRound;
  for (const poly of normalized) {
    const path = poly.map((point) => ({ X: Math.round(point.x * SCALE), Y: Math.round(point.y * SCALE) }));
    if (path.length >= 3) offset.AddPath(path, joinType, ClipperLib.EndType.etClosedPolygon);
  }
  const solution: { X: number; Y: number }[][] = [];
  offset.Execute(solution, deltaMm * SCALE);
  const out = solution
    .map((poly) => {
      const pts = poly.map((point) => ({ x: point.X / SCALE, y: point.Y / SCALE }));
      return join === 'round' ? cleanupPolyline(pts, true, 0.012) : simplifyPolyline(pts, true, 0.04);
    })
    .filter((poly) => poly.length >= 3 && Math.abs(polygonArea(poly)) > 1e-4);
  // Re-normalize so Manifold / next offsets keep hole orientation.
  return normalizeFilledContours(out.length ? out : normalized);
}

export function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const r = sub2(b, a);
  const s = sub2(d, c);
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-9) return false;
  const t = cross2(sub2(c, a), s) / den;
  const u = cross2(sub2(c, a), r) / den;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}
