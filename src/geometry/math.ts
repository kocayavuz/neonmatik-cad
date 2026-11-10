export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MeshData {
  positions: Float32Array;
  indices: Uint32Array;
}

export function dist2(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function sub2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function add2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function mul2(a: Vec2, s: number): Vec2 {
  return { x: a.x * s, y: a.y * s };
}

export function norm2(a: Vec2): Vec2 {
  const l = Math.hypot(a.x, a.y);
  if (l < 1e-12) return { x: 1, y: 0 };
  return { x: a.x / l, y: a.y / l };
}

export function dot2(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function cross2(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

export function right2(tangent: Vec2): Vec2 {
  return { x: tangent.y, y: -tangent.x };
}

export function lerp2(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function polygonArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function ensureWinding(pts: Vec2[], ccw: boolean): Vec2[] {
  const positive = polygonArea(pts) > 0;
  if (positive === ccw) return pts;
  return [...pts].reverse();
}

export function pointInPoly(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function bboxOf(pts: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

export function polylineLength(pts: Vec2[], closed = false): number {
  let l = 0;
  for (let i = 0; i < pts.length - 1; i++) l += dist2(pts[i], pts[i + 1]);
  if (closed && pts.length > 1) l += dist2(pts[pts.length - 1], pts[0]);
  return l;
}

export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const r = sub2(b, a);
  const s = sub2(d, c);
  const den = cross2(r, s);
  if (Math.abs(den) < 1e-12) return false;
  const t = cross2(sub2(c, a), s) / den;
  const u = cross2(sub2(c, a), r) / den;
  const eps = 1e-9;
  return t > eps && t < 1 - eps && u > eps && u < 1 - eps;
}

export function pathSelfIntersects(pts: Vec2[], closed: boolean): boolean {
  const n = pts.length;
  if (n < 4) return false;
  const segs: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) segs.push([i, i + 1]);
  if (closed) segs.push([n - 1, 0]);
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const [a, b] = segs[i];
      const [c, d] = segs[j];
      if (a === c || a === d || b === c || b === d) continue;
      if (closed && Math.abs(i - j) === 1) continue;
      if (segmentsIntersect(pts[a], pts[b], pts[c], pts[d])) return true;
    }
  }
  return false;
}

export function pathsIntersect(a: Vec2[], b: Vec2[]): boolean {
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      if (segmentsIntersect(a[i], a[i + 1], b[j], b[j + 1])) return true;
    }
  }
  return false;
}

export function resampleByAngle(center: Vec2, from: Vec2, to: Vec2, steps: number): Vec2[] {
  const a0 = Math.atan2(from.y, from.x);
  let a1 = Math.atan2(to.y, to.x);
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const out: Vec2[] = [];
  const n = Math.max(1, steps);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const a = a0 + d * t;
    out.push({ x: center.x + Math.cos(a), y: center.y + Math.sin(a) });
  }
  return out;
}

export function meshVolume(mesh: MeshData): number {
  const p = mesh.positions;
  const ix = mesh.indices;
  let v = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3;
    const b = ix[i + 1] * 3;
    const c = ix[i + 2] * 3;
    const ax = p[a];
    const ay = p[a + 1];
    const az = p[a + 2];
    const bx = p[b];
    const by = p[b + 1];
    const bz = p[b + 2];
    const cx = p[c];
    const cy = p[c + 1];
    const cz = p[c + 2];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function meshBounds(mesh: MeshData): { min: Vec3; max: Vec3 } {
  const p = mesh.positions;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (let i = 0; i < p.length; i += 3) {
    min.x = Math.min(min.x, p[i]);
    min.y = Math.min(min.y, p[i + 1]);
    min.z = Math.min(min.z, p[i + 2]);
    max.x = Math.max(max.x, p[i]);
    max.y = Math.max(max.y, p[i + 1]);
    max.z = Math.max(max.z, p[i + 2]);
  }
  if (!p.length) return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } };
  return { min, max };
}

export function emptyMesh(): MeshData {
  return { positions: new Float32Array(), indices: new Uint32Array() };
}

export function mergeMeshes(meshes: MeshData[]): MeshData {
  let vCount = 0;
  let iCount = 0;
  for (const m of meshes) {
    vCount += m.positions.length;
    iCount += m.indices.length;
  }
  const positions = new Float32Array(vCount);
  const indices = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  let base = 0;
  for (const m of meshes) {
    positions.set(m.positions, vo);
    for (let i = 0; i < m.indices.length; i++) indices[io + i] = m.indices[i] + base;
    vo += m.positions.length;
    io += m.indices.length;
    base += m.positions.length / 3;
  }
  return { positions, indices };
}

export function translateMesh(mesh: MeshData, z: number): MeshData {
  const positions = new Float32Array(mesh.positions);
  for (let i = 2; i < positions.length; i += 3) positions[i] += z;
  return { positions, indices: mesh.indices };
}

export function countEdgeUses(mesh: MeshData): Map<string, number> {
  const map = new Map<string, number>();
  const ix = mesh.indices;
  const add = (a: number, b: number) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    map.set(key, (map.get(key) ?? 0) + 1);
  };
  for (let i = 0; i < ix.length; i += 3) {
    add(ix[i], ix[i + 1]);
    add(ix[i + 1], ix[i + 2]);
    add(ix[i + 2], ix[i]);
  }
  return map;
}
