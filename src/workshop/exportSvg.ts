import { polygonPoints, type Stroke } from './types';

function pathD(points: { x: number; y: number }[], closed: boolean): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  let d = `M${fmt(first.x)} ${fmt(first.y)}`;
  for (const p of rest) d += ` L${fmt(p.x)} ${fmt(p.y)}`;
  if (closed && points.length > 2) d += ' Z';
  return d;
}

function fmt(n: number): string {
  return Number(n.toFixed(3)).toString();
}

function strokePoints(stroke: Stroke): { x: number; y: number }[] {
  switch (stroke.kind) {
    case 'path':
      return stroke.points;
    case 'line':
      return [stroke.a, stroke.b];
    case 'rect':
      return [
        { x: stroke.x, y: stroke.y },
        { x: stroke.x + stroke.w, y: stroke.y },
        { x: stroke.x + stroke.w, y: stroke.y + stroke.h },
        { x: stroke.x, y: stroke.y + stroke.h },
      ];
    case 'ellipse': {
      const { cx, cy, rx, ry } = stroke;
      const steps = Math.max(24, Math.ceil((2 * Math.PI * Math.max(rx, ry)) / 1.5));
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
      }
      return pts;
    }
    case 'polygon':
      return polygonPoints(stroke.cx, stroke.cy, stroke.r, stroke.sides);
    default:
      return [];
  }
}

function strokeToPath(stroke: Stroke, forceClosed = false): string | null {
  switch (stroke.kind) {
    case 'path':
      return pathD(stroke.points, forceClosed || stroke.closed);
    case 'line':
      return forceClosed ? null : `M${fmt(stroke.a.x)} ${fmt(stroke.a.y)} L${fmt(stroke.b.x)} ${fmt(stroke.b.y)}`;
    case 'rect': {
      const x = Math.min(stroke.x, stroke.x + stroke.w);
      const y = Math.min(stroke.y, stroke.y + stroke.h);
      const w = Math.abs(stroke.w);
      const h = Math.abs(stroke.h);
      return `M${fmt(x)} ${fmt(y)} L${fmt(x + w)} ${fmt(y)} L${fmt(x + w)} ${fmt(y + h)} L${fmt(x)} ${fmt(y + h)} Z`;
    }
    case 'ellipse':
    case 'polygon': {
      const pts = strokePoints(stroke);
      return pathD(pts, true);
    }
    default:
      return null;
  }
}

function boundsOf(strokes: Stroke[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const stroke of strokes) {
    for (const p of strokePoints(stroke)) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 40, maxY: 40 };
  return { minX, minY, maxX, maxY };
}

function shiftD(d: string, dx: number, dy: number): string {
  return d.replace(/([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, cmd: string, x: string, y: string) => {
    return `${cmd}${fmt(Number(x) + dx)} ${fmt(Number(y) + dy)}`;
  });
}

export function strokesToMonolineSvg(strokes: Stroke[], pad = 8): string {
  const paths = strokes.map((s) => strokeToPath(s, false)).filter((d): d is string => Boolean(d && d.length > 2));
  const b = boundsOf(strokes);
  const w = Math.max(1, b.maxX - b.minX + pad * 2);
  const h = Math.max(1, b.maxY - b.minY + pad * 2);
  const ox = b.minX - pad;
  const oy = b.minY - pad;
  const body = paths
    .map((d) => `  <path fill="none" stroke="#111" stroke-width="0.4" stroke-linecap="round" stroke-linejoin="round" d="${shiftD(d, -ox, -oy)}"/>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="0 0 ${fmt(w)} ${fmt(h)}">
${body}
</svg>
`;
}

/** Closed filled outlines for Corporea / CNC cut. */
export function strokesToFilledSvg(strokes: Stroke[], pad = 8): string {
  const closed = strokes.filter((s) => s.kind !== 'line');
  const paths = closed.map((s) => strokeToPath(s, true)).filter((d): d is string => Boolean(d && d.length > 2));
  const b = boundsOf(closed.length ? closed : strokes);
  const w = Math.max(1, b.maxX - b.minX + pad * 2);
  const h = Math.max(1, b.maxY - b.minY + pad * 2);
  const ox = b.minX - pad;
  const oy = b.minY - pad;
  const body = paths.map((d) => `  <path fill="#111" stroke="none" d="${shiftD(d, -ox, -oy)}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w)}mm" height="${fmt(h)}mm" viewBox="0 0 ${fmt(w)} ${fmt(h)}">
${body}
</svg>
`;
}

export function strokeLengthMm(stroke: Stroke): number {
  const pts = strokePoints(stroke);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  if ((stroke.kind === 'path' && stroke.closed) || stroke.kind === 'rect' || stroke.kind === 'ellipse' || stroke.kind === 'polygon') {
    if (pts.length > 2) len += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y);
  }
  return len;
}

export function ledCutMarks(stroke: Stroke, runMm: number): { x: number; y: number }[] {
  if (runMm <= 1) return [];
  const pts = strokePoints(stroke);
  if (pts.length < 2) return [];
  const marks: { x: number; y: number }[] = [];
  let acc = 0;
  let next = runMm;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (acc + seg >= next) {
      const t = (next - acc) / seg;
      marks.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      next += runMm;
    }
    acc += seg;
  }
  return marks;
}

export function strokeLabel(stroke: Stroke, index: number): string {
  const n = index + 1;
  switch (stroke.kind) {
    case 'path':
      return stroke.closed ? `Shape ${n}` : `Stroke ${n}`;
    case 'line':
      return `Line ${n}`;
    case 'rect':
      return `Rectangle ${n}`;
    case 'ellipse':
      return `Ellipse ${n}`;
    case 'polygon':
      return `Polygon ${n}`;
    default:
      return `Object ${n}`;
  }
}
