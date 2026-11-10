import type { Vec2 } from '../math';

export interface Subpath {
  points: Vec2[];
  closed: boolean;
}

interface Token {
  kind: 'cmd' | 'num';
  value: string;
}

function tokenize(d: string): Token[] {
  const out: Token[] = [];
  const re = /[a-zA-Z]|[-+]?(?:\d+\.\d+|\d+\.|\.\d+|\d+)(?:[eE][-+]?\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) {
    const value = m[0];
    out.push({ kind: /[a-zA-Z]/.test(value) ? 'cmd' : 'num', value });
  }
  return out;
}

function distPointLine(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

function flattenCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, tol: number, out: Vec2[], depth = 0): void {
  const d1 = distPointLine(p1, p0, p3);
  const d2 = distPointLine(p2, p0, p3);
  if (depth > 16 || d1 + d2 <= tol) {
    out.push(p3);
    return;
  }
  const p01 = mid(p0, p1);
  const p12 = mid(p1, p2);
  const p23 = mid(p2, p3);
  const p012 = mid(p01, p12);
  const p123 = mid(p12, p23);
  const p0123 = mid(p012, p123);
  flattenCubic(p0, p01, p012, p0123, tol, out, depth + 1);
  flattenCubic(p0123, p123, p23, p3, tol, out, depth + 1);
}

function mid(a: Vec2, b: Vec2): Vec2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function angleBetween(u: Vec2, v: Vec2): number {
  const sign = u.x * v.y - u.y * v.x < 0 ? -1 : 1;
  const dot = u.x * v.x + u.y * v.y;
  const lu = Math.hypot(u.x, u.y);
  const lv = Math.hypot(v.x, v.y);
  const c = Math.min(1, Math.max(-1, dot / (lu * lv || 1)));
  return sign * Math.acos(c);
}

function flattenArc(
  p0: Vec2,
  rxIn: number,
  ryIn: number,
  xAxisRotationDeg: number,
  largeArc: boolean,
  sweep: boolean,
  p1: Vec2,
  tol: number,
  out: Vec2[],
): void {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-9 || ry < 1e-9 || (Math.abs(p0.x - p1.x) < 1e-9 && Math.abs(p0.y - p1.y) < 1e-9)) {
    out.push(p1);
    return;
  }
  const phi = (xAxisRotationDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (p0.x - p1.x) / 2;
  const dy = (p0.y - p1.y) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  let lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
    lambda = 1;
  }
  const sign = largeArc === sweep ? -1 : 1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = sign * Math.sqrt(Math.max(0, num / (den || 1)));
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * ((-ry * x1p) / rx);
  const cx = cos * cxp - sin * cyp + (p0.x + p1.x) / 2;
  const cy = sin * cxp + cos * cyp + (p0.y + p1.y) / 2;
  const start = angleBetween({ x: 1, y: 0 }, { x: (x1p - cxp) / rx, y: (y1p - cyp) / ry });
  let delta = angleBetween(
    { x: (x1p - cxp) / rx, y: (y1p - cyp) / ry },
    { x: (-x1p - cxp) / rx, y: (-y1p - cyp) / ry },
  );
  if (!sweep && delta > 0) delta -= Math.PI * 2;
  if (sweep && delta < 0) delta += Math.PI * 2;
  const radius = Math.max(rx, ry);
  const step = Math.max(0.05, 2 * Math.acos(Math.min(1, Math.max(-1, 1 - tol / Math.max(radius, tol)))));
  const n = Math.max(1, Math.ceil(Math.abs(delta) / step));
  for (let i = 1; i <= n; i++) {
    const t = start + delta * (i / n);
    const x = rx * Math.cos(t);
    const y = ry * Math.sin(t);
    out.push({ x: cos * x - sin * y + cx, y: sin * x + cos * y + cy });
  }
}

export function flattenPathData(d: string, tolerance = 0.35): Subpath[] {
  const tokens = tokenize(d);
  const subpaths: Subpath[] = [];
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let prevCubic: Vec2 | null = null;
  let prevQuad: Vec2 | null = null;
  let current: Subpath | null = null;

  const startSub = (x: number, y: number): Subpath => {
    const subpath: Subpath = { points: [{ x, y }], closed: false };
    subpaths.push(subpath);
    cx = x;
    cy = y;
    sx = x;
    sy = y;
    return subpath;
  };

  const lineTo = (x: number, y: number) => {
    if (!current) current = startSub(cx, cy);
    current!.points.push({ x, y });
    cx = x;
    cy = y;
  };

  const read = (): number => {
    const t = tokens[i++];
    if (!t || t.kind !== 'num') throw new Error('SVG path is missing a number.');
    return Number(t.value);
  };

  const hasNum = () => i < tokens.length && tokens[i].kind === 'num';

  while (i < tokens.length) {
    if (tokens[i].kind === 'cmd') {
      cmd = tokens[i].value;
      i++;
    } else if (!cmd) {
      throw new Error('SVG path does not start with a command.');
    }
    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toUpperCase();

    if (c === 'M') {
      let first = true;
      while (hasNum()) {
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        if (first) {
          current = startSub(x, y);
          first = false;
        } else lineTo(x, y);
      }
      cmd = rel ? 'l' : 'L';
      prevCubic = null;
      prevQuad = null;
      continue;
    }
    if (c === 'Z') {
      if (current && current.points.length) {
        current.closed = true;
        const p0 = current.points[0];
        const last = current.points[current.points.length - 1];
        if (Math.hypot(p0.x - last.x, p0.y - last.y) > 1e-6) current.points.push({ ...p0 });
        cx = sx;
        cy = sy;
      }
      current = null;
      prevCubic = null;
      prevQuad = null;
      continue;
    }
    if (c === 'L') {
      while (hasNum()) {
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        lineTo(x, y);
      }
      prevCubic = null;
      prevQuad = null;
      continue;
    }
    if (c === 'H') {
      while (hasNum()) {
        const x = read() + (rel ? cx : 0);
        lineTo(x, cy);
      }
      prevCubic = null;
      prevQuad = null;
      continue;
    }
    if (c === 'V') {
      while (hasNum()) {
        const y = read() + (rel ? cy : 0);
        lineTo(cx, y);
      }
      prevCubic = null;
      prevQuad = null;
      continue;
    }
    if (c === 'C') {
      while (hasNum()) {
        const x1 = read() + (rel ? cx : 0);
        const y1 = read() + (rel ? cy : 0);
        const x2 = read() + (rel ? cx : 0);
        const y2 = read() + (rel ? cy : 0);
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        if (!current) current = startSub(cx, cy);
        const before = current!.points.length;
        flattenCubic(current!.points[before - 1], { x: x1, y: y1 }, { x: x2, y: y2 }, { x, y }, tolerance, current!.points);
        cx = x;
        cy = y;
        prevCubic = { x: x2, y: y2 };
        prevQuad = null;
      }
      continue;
    }
    if (c === 'S') {
      while (hasNum()) {
        const reflected = prevCubic
          ? { x: 2 * cx - prevCubic.x, y: 2 * cy - prevCubic.y }
          : { x: cx, y: cy };
        const x2 = read() + (rel ? cx : 0);
        const y2 = read() + (rel ? cy : 0);
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        if (!current) current = startSub(cx, cy);
        flattenCubic(current!.points[current!.points.length - 1], reflected, { x: x2, y: y2 }, { x, y }, tolerance, current!.points);
        cx = x;
        cy = y;
        prevCubic = { x: x2, y: y2 };
        prevQuad = null;
      }
      continue;
    }
    if (c === 'Q') {
      while (hasNum()) {
        const x1 = read() + (rel ? cx : 0);
        const y1 = read() + (rel ? cy : 0);
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        const c1 = { x: cx + (2 / 3) * (x1 - cx), y: cy + (2 / 3) * (y1 - cy) };
        const c2 = { x: x + (2 / 3) * (x1 - x), y: y + (2 / 3) * (y1 - y) };
        if (!current) current = startSub(cx, cy);
        flattenCubic(current!.points[current!.points.length - 1], c1, c2, { x, y }, tolerance, current!.points);
        cx = x;
        cy = y;
        prevQuad = { x: x1, y: y1 };
        prevCubic = null;
      }
      continue;
    }
    if (c === 'T') {
      while (hasNum()) {
        const reflected = prevQuad ? { x: 2 * cx - prevQuad.x, y: 2 * cy - prevQuad.y } : { x: cx, y: cy };
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        const c1 = { x: cx + (2 / 3) * (reflected.x - cx), y: cy + (2 / 3) * (reflected.y - cy) };
        const c2 = { x: x + (2 / 3) * (reflected.x - x), y: y + (2 / 3) * (reflected.y - y) };
        if (!current) current = startSub(cx, cy);
        flattenCubic(current!.points[current!.points.length - 1], c1, c2, { x, y }, tolerance, current!.points);
        cx = x;
        cy = y;
        prevQuad = reflected;
        prevCubic = null;
      }
      continue;
    }
    if (c === 'A') {
      while (hasNum()) {
        const rx = read();
        const ry = read();
        const rot = read();
        const large = read();
        const sweepFlag = read();
        const x = read() + (rel ? cx : 0);
        const y = read() + (rel ? cy : 0);
        if (!current) current = startSub(cx, cy);
        flattenArc(
          { x: cx, y: cy },
          rx,
          ry,
          rot,
          large !== 0,
          sweepFlag !== 0,
          { x, y },
          tolerance,
          current!.points,
        );
        cx = x;
        cy = y;
        prevCubic = null;
        prevQuad = null;
      }
      continue;
    }
    throw new Error(`Unsupported SVG path command “${cmd}”.`);
  }

  return subpaths.filter((s) => s.points.length >= 2);
}
