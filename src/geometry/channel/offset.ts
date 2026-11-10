import ClipperLib from 'clipper-lib';
import { add2, cross2, dist2, dot2, ensureWinding, mul2, norm2, right2, sub2, type Vec2 } from '../math';

const SCALE = 1000;

/**
 * Collapse near-collinear outline vertices so Manifold extrude keeps long planar walls
 * instead of a dense faceted mesh.
 */
export function simplifyPolyline(points: Vec2[], closed: boolean, eps = 0.04): Vec2[] {
  if (points.length < 3) return points.map((p) => ({ ...p }));
  const out: Vec2[] = [];
  const n = points.length;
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
    return cross > 0.015 || midDist > eps;
  };
  for (let i = 0; i < n; i++) {
    if (keep(i)) out.push({ ...points[i] });
  }
  if (out.length < (closed ? 3 : 2)) return points.map((p) => ({ ...p }));
  // Drop consecutive duplicates after collapse.
  const cleaned: Vec2[] = [];
  for (const p of out) {
    if (!cleaned.length || dist2(cleaned[cleaned.length - 1], p) > 0.02) cleaned.push(p);
  }
  if (closed && cleaned.length > 2 && dist2(cleaned[0], cleaned[cleaned.length - 1]) < 0.02) cleaned.pop();
  return cleaned.length >= (closed ? 3 : 2) ? cleaned : points.map((p) => ({ ...p }));
}

/**
 * SignFlex-style channel footprint: miter joins keep vertical walls clean and
 * “dümdüz” along straights; round ends match NeonFlex tube tips.
 */
export function offsetStroke(points: Vec2[], radius: number, closed: boolean): Vec2[][] {
  if (points.length < 2 || radius <= 0.05) return [];
  const cleaned = simplifyPolyline(points, closed, 0.035);
  const path = cleaned.map((point) => ({ X: Math.round(point.x * SCALE), Y: Math.round(point.y * SCALE) }));
  // MiterLimit 2.5 → sharp but not runaway spikes; tighter arcTol for round open ends.
  const offset = new ClipperLib.ClipperOffset(2.5, 0.12 * SCALE);
  offset.AddPath(
    path,
    ClipperLib.JoinType.jtMiter,
    closed ? ClipperLib.EndType.etClosedLine : ClipperLib.EndType.etOpenRound,
  );
  const solution: { X: number; Y: number }[][] = [];
  offset.Execute(solution, radius * SCALE);
  return solution
    .map((poly) => simplifyPolyline(
      poly.map((point) => ({ x: point.X / SCALE, y: point.Y / SCALE })),
      true,
      0.045,
    ))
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

export function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const r = sub2(b, a);
  const s = sub2(d, c);
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-9) return false;
  const t = cross2(sub2(c, a), s) / den;
  const u = cross2(sub2(c, a), r) / den;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}
