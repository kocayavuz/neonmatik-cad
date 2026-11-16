import { LETTER_CLEARANCE_MM } from '../../design/spacing';
import { add2, cross2, dist2, dot2, mul2, norm2, sub2, type Vec2 } from '../math';
import { areParallelPassSiblings, type CenterPath, type PreparedDrawing } from './process';

export type ManufactureIssueKind =
  | 'self_overlap'
  | 'path_cross'
  | 'channel_clearance'
  | 'tight_bend'
  | 'profile_pinch';

export interface ManufactureIssue {
  id: string;
  kind: ManufactureIssueKind;
  level: 'warn' | 'error';
  /** i18n key for the primary message. */
  code: string;
  vars?: Record<string, string | number>;
  /** i18n key for the suggestion line. */
  suggestionCode: string;
  suggestionVars?: Record<string, string | number>;
  /** English fallback (tests / logs). */
  message: string;
  suggestion: string;
  /** World-ish markers for UI overlays (drawing space). */
  points: { x: number; y: number }[];
  /** Optional auto-fix the user can accept. */
  fix?: {
    id: string;
    /** i18n key for the fix button. */
    labelCode: string;
    labelVars?: Record<string, string | number>;
    /** English fallback label. */
    label: string;
    /** Increase path corner radius toward min bend. */
    cornerRadius?: number;
    /** Uniform scale multiplier applied about drawing center. */
    scaleMul?: number;
  };
}

function bendRadius(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = dist2(a, b);
  const bc = dist2(b, c);
  const ac = dist2(a, c);
  const area2 = Math.abs(cross2(sub2(b, a), sub2(c, a)));
  if (area2 < 1e-8) return Infinity;
  return (ab * bc * ac) / (2 * area2);
}

function minSegDistance(a0: Vec2, a1: Vec2, b0: Vec2, b1: Vec2): number {
  // Sample midpoints — good enough for clearance warnings on NeonFlex centerlines.
  let best = Infinity;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const p = { x: a0.x + (a1.x - a0.x) * t, y: a0.y + (a1.y - a0.y) * t };
    for (let j = 0; j <= 4; j++) {
      const u = j / 4;
      const q = { x: b0.x + (b1.x - b0.x) * u, y: b0.y + (b1.y - b0.y) * u };
      best = Math.min(best, dist2(p, q));
    }
  }
  return best;
}

function pathMinDistance(a: Vec2[], closedA: boolean, b: Vec2[], closedB: boolean): { d: number; x: number; y: number } {
  let best = Infinity;
  let hx = 0;
  let hy = 0;
  const na = a.length;
  const nb = b.length;
  const ca = closedA ? na : na - 1;
  const cb = closedB ? nb : nb - 1;
  for (let i = 0; i < ca; i++) {
    const a0 = a[i];
    const a1 = a[(i + 1) % na];
    for (let j = 0; j < cb; j++) {
      const b0 = b[j];
      const b1 = b[(j + 1) % nb];
      const d = minSegDistance(a0, a1, b0, b1);
      if (d < best) {
        best = d;
        hx = (a0.x + a1.x + b0.x + b1.x) / 4;
        hy = (a0.y + a1.y + b0.y + b1.y) / 4;
      }
    }
  }
  return { d: best, x: hx, y: hy };
}

/**
 * Manufacturing checks that go beyond raw SVG warnings:
 * outer-channel clearance, bend radius vs NeonFlex limit, self-cross.
 */
export function analyzeManufacture(
  drawing: PreparedDrawing,
  options: {
    minBendRadius: number;
    outerChannelWidth: number;
    wallThickness: number;
    currentCornerRadius: number;
    currentScale: number;
  },
): ManufactureIssue[] {
  const issues: ManufactureIssue[] = [];
  const clearance = options.outerChannelWidth + LETTER_CLEARANCE_MM;
  const paths = drawing.paths;

  for (const index of drawing.selfIntersections) {
    const path = paths[index];
    const mid = path?.points[Math.floor((path?.points.length ?? 1) / 2)] ?? { x: 0, y: 0 };
    const n = index + 1;
    issues.push({
      id: `self-${index}`,
      kind: 'self_overlap',
      level: 'error',
      code: 'mfgSelfOverlap',
      vars: { n },
      suggestionCode: 'mfgSelfOverlapTip',
      message: `Path ${n} crosses itself — the channel would fuse or self-intersect.`,
      suggestion: 'Edit the SVG / text so the centerline does not cross, or split the loop.',
      points: [mid],
    });
  }

  for (const [i, j] of drawing.crossingPairs) {
    const hit = pathMinDistance(paths[i].points, paths[i].closed, paths[j].points, paths[j].closed);
    const a = i + 1;
    const b = j + 1;
    issues.push({
      id: `cross-${i}-${j}`,
      kind: 'path_cross',
      level: 'error',
      code: 'mfgPathCross',
      vars: { a, b },
      suggestionCode: 'mfgPathCrossTip',
      message: `Paths ${a} and ${b} intersect — channels will union at the crossing.`,
      suggestion: 'Separate the strokes or redesign the letter junction before printing.',
      points: [{ x: hit.x, y: hit.y }],
    });
  }

  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (drawing.crossingPairs.some(([a, b]) => a === i && b === j)) continue;
      // Parallel NeonFlex passes are intentional neighbors — not letter collisions.
      if (areParallelPassSiblings(paths[i].id, paths[j].id)) continue;
      const endsA = [paths[i].points[0], paths[i].points[paths[i].points.length - 1]];
      const endsB = [paths[j].points[0], paths[j].points[paths[j].points.length - 1]];
      // Split-O / joined arcs share endpoints — not a neighbor collision.
      let endsClose = false;
      for (const p of endsA) for (const q of endsB) if (dist2(p, q) < 0.6) endsClose = true;
      if (endsClose) continue;
      const hit = pathMinDistance(paths[i].points, paths[i].closed, paths[j].points, paths[j].closed);
      // Near an endpoint of either path → likely a split/join remnant, not letter collision.
      const nearEnd = [...endsA, ...endsB].some((p) => dist2(p, { x: hit.x, y: hit.y }) < 1.2);
      if (nearEnd && hit.d < 1.5) continue;
      if (hit.d < clearance) {
        const needScale = clearance / Math.max(1, hit.d);
        const scaleMul = Math.min(1.35, Math.max(1.05, needScale));
        const a = i + 1;
        const b = j + 1;
        const dist = hit.d.toFixed(1);
        const need = clearance.toFixed(1);
        const nearly = hit.d < 1;
        issues.push({
          id: `clr-${i}-${j}`,
          kind: 'channel_clearance',
          level: hit.d < options.outerChannelWidth * 0.55 ? 'error' : 'warn',
          code: 'mfgChannelClearance',
          vars: { a, b, dist, need },
          suggestionCode: nearly ? 'mfgChannelClearanceNearTip' : 'mfgChannelClearanceTip',
          message: `Paths ${a} and ${b} are ${dist} mm apart (need ≥ ${need} mm outer clearance). Walls may fuse.`,
          suggestion: nearly
            ? 'Inspect the SVG/text paths — centerlines nearly coincide. Prefer letter spacing over extreme scaling.'
            : 'Increase letter spacing, enlarge the design slightly, or accept fused walls only if intentional.',
          points: [{ x: hit.x, y: hit.y }],
          fix:
            hit.d >= 1
              ? {
                  id: `scale-${i}-${j}`,
                  labelCode: 'mfgFixScale',
                  labelVars: { mul: scaleMul.toFixed(2) },
                  label: `Scale design ×${scaleMul.toFixed(2)}`,
                  scaleMul,
                }
              : undefined,
        });
      }
    }
  }

  const bendTarget = Math.max(options.minBendRadius, options.currentCornerRadius);
  // One issue per path — keep the tightest bend only.
  const tightestByPath = new Map<number, (typeof drawing.tightBends)[number]>();
  for (const bend of drawing.tightBends) {
    const prev = tightestByPath.get(bend.path);
    if (!prev || bend.radius < prev.radius) tightestByPath.set(bend.path, bend);
  }
  for (const bend of tightestByPath.values()) {
    const n = bend.path + 1;
    const radius = bend.radius.toFixed(1);
    const min = options.minBendRadius.toFixed(1);
    const corner = bendTarget.toFixed(1);
    issues.push({
      id: `bend-${bend.path}`,
      kind: 'tight_bend',
      level: bend.radius < options.minBendRadius * 0.5 ? 'error' : 'warn',
      code: 'mfgTightBend',
      vars: { n, radius, min },
      suggestionCode: 'mfgTightBendTip',
      message: `Bend on path ${n} is ~${radius} mm (minimum ${min} mm). NeonFlex / LED strip may kink.`,
      suggestion: 'Raise corner radius or enlarge the letter so the inner bend clears the product limit.',
      points: [{ x: bend.x, y: bend.y }],
      fix: {
        id: `corner-${bend.path}`,
        labelCode: 'mfgFixCorner',
        labelVars: { mm: corner },
        label: `Set corner radius ${corner} mm`,
        cornerRadius: bendTarget,
      },
    });
  }

  // Profile pinch: inner bend radius of the channel cavity (centerline R − half outer).
  const halfOuter = options.outerChannelWidth / 2;
  const pinchByPath = new Map<number, { r: number; x: number; y: number; innerR: number }>();
  paths.forEach((path, index) => {
    const count = path.closed ? path.points.length : path.points.length - 2;
    for (let i = 0; i < count; i++) {
      const a = path.points[i % path.points.length];
      const b = path.points[(i + 1) % path.points.length];
      const c = path.points[(i + 2) % path.points.length];
      const ab = norm2(sub2(b, a));
      const bc = norm2(sub2(c, b));
      const turn = Math.atan2(cross2(ab, bc), dot2(ab, bc));
      if (Math.abs(turn) < 0.35) continue;
      const r = bendRadius(a, b, c);
      const innerR = r - halfOuter;
      if (innerR < options.wallThickness * 0.8) {
        const prev = pinchByPath.get(index);
        if (!prev || innerR < prev.innerR) pinchByPath.set(index, { r, x: b.x, y: b.y, innerR });
      }
    }
  });
  for (const [index, pinch] of pinchByPath) {
    const n = index + 1;
    const inner = Math.max(0, pinch.innerR).toFixed(1);
    const cornerMm = Math.max(bendTarget, halfOuter + options.minBendRadius);
    const corner = cornerMm.toFixed(1);
    issues.push({
      id: `pinch-${index}`,
      kind: 'profile_pinch',
      level: 'error',
      code: 'mfgProfilePinch',
      vars: { n, inner },
      suggestionCode: 'mfgProfilePinchTip',
      message: `Path ${n} inner wall radius collapses (~${inner} mm) — channel profile cannot stay constant through this bend.`,
      suggestion: 'Increase bend radius or reduce channel width before printing.',
      points: [{ x: pinch.x, y: pinch.y }],
      fix: {
        id: `pinch-corner-${index}`,
        labelCode: 'mfgFixCorner',
        labelVars: { mm: corner },
        label: `Set corner radius ${corner} mm`,
        cornerRadius: cornerMm,
      },
    });
  }

  // De-dupe by id
  const seen = new Set<string>();
  return issues.filter((issue) => {
    if (seen.has(issue.id)) return false;
    seen.add(issue.id);
    return true;
  });
}

/** Apply a single accepted manufacture fix onto path options / scale. */
export function applyManufactureFix(
  fix: NonNullable<ManufactureIssue['fix']>,
  current: { cornerRadius: number; scale: number },
): { cornerRadius: number; scale: number } {
  return {
    cornerRadius: fix.cornerRadius != null ? Math.max(current.cornerRadius, fix.cornerRadius) : current.cornerRadius,
    scale: fix.scaleMul != null ? current.scale * fix.scaleMul : current.scale,
  };
}

/** Soften centerline bends below min radius by inserting fillets (optional auto-heal). */
export function softenTightBends(path: CenterPath, minRadius: number): CenterPath {
  if (minRadius <= 0.5 || path.points.length < 3) return path;
  const points = path.points.map((p) => ({ ...p }));
  // Reuse a light fillet pass at minRadius — caller may already fillet; this is a safety net.
  const n = points.length;
  const out: Vec2[] = [];
  if (!path.closed) out.push({ ...points[0] });
  const last = path.closed ? n : n - 1;
  for (let i = path.closed ? 0 : 1; i < last; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const incoming = norm2(sub2(curr, prev));
    const outgoing = norm2(sub2(next, curr));
    const turn = Math.atan2(cross2(incoming, outgoing), dot2(incoming, outgoing));
    const mag = Math.abs(turn);
    const r = bendRadius(prev, curr, next);
    if (mag < 0.2 || r >= minRadius) {
      out.push({ ...curr });
      continue;
    }
    const useR = Math.min(minRadius, Math.min(dist2(prev, curr), dist2(curr, next)) * 0.4 / Math.tan(Math.max(0.05, mag / 2)));
    if (!Number.isFinite(useR) || useR < 0.4) {
      out.push({ ...curr });
      continue;
    }
    const trim = useR * Math.tan(mag / 2);
    const t1 = add2(curr, mul2(incoming, -trim));
    const t2 = add2(curr, mul2(outgoing, trim));
    const left = cross2(incoming, outgoing) > 0;
    const normal = left ? { x: -incoming.y, y: incoming.x } : { x: incoming.y, y: -incoming.x };
    const center = add2(t1, mul2(normal, useR));
    const a0 = Math.atan2(t1.y - center.y, t1.x - center.x);
    const a1 = Math.atan2(t2.y - center.y, t2.x - center.x);
    let delta = a1 - a0;
    if (left && delta < 0) delta += Math.PI * 2;
    if (!left && delta > 0) delta -= Math.PI * 2;
    const steps = Math.max(4, Math.ceil(Math.abs(delta) / (Math.PI / 36)));
    out.push(t1);
    for (let s = 1; s < steps; s++) {
      const ang = a0 + delta * (s / steps);
      out.push({ x: center.x + Math.cos(ang) * useR, y: center.y + Math.sin(ang) * useR });
    }
    out.push(t2);
  }
  if (!path.closed) out.push({ ...points[n - 1] });
  return { ...path, points: out.length >= 2 ? out : path.points };
}
