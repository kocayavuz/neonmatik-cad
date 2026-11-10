import earcut from 'earcut';
import { meshVolume, type MeshData, type Vec2 } from '../math';
import type { ProfilePoint } from '../profiles/section';

interface Frame {
  x: number;
  y: number;
  rx: number;
  ry: number;
  miter: number;
}

function framesFor(points: Vec2[], closed: boolean, preserveSection = false): Frame[] {
  const n = points.length;
  const segCount = closed ? n : n - 1;
  if (segCount < 1) return [];
  const tangents: Vec2[] = [];
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    tangents.push({ x: dx / len, y: dy / len });
  }
  const frames: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    const point = points[i];
    if (hasPrev && hasNext) {
      const prev = tangents[(i - 1 + segCount) % segCount];
      const next = tangents[i % segCount];
      const n0 = { x: prev.y, y: -prev.x };
      const n1 = { x: next.y, y: -next.x };
      const bx = n0.x + n1.x;
      const by = n0.y + n1.y;
      const bl = Math.hypot(bx, by);

      if (preserveSection) {
        // Parallel-transport style: never insert dual frames at one vertex (that twists tubes).
        if (bl < 0.35) {
          frames.push({ x: point.x, y: point.y, rx: n0.x, ry: n0.y, miter: 1 });
        } else {
          frames.push({ x: point.x, y: point.y, rx: bx / bl, ry: by / bl, miter: 1 });
        }
        continue;
      }

      const dot = Math.max(0.25, ((bx / (bl || 1)) * n0.x + (by / (bl || 1)) * n0.y));
      const scale = 1 / dot;
      if (scale > 3.2) {
        // Channel walls: bevel sharp corners with two frames; acceptable for offset solids.
        frames.push({ x: point.x, y: point.y, rx: n0.x, ry: n0.y, miter: 1 });
        frames.push({ x: point.x, y: point.y, rx: n1.x, ry: n1.y, miter: 1 });
      } else {
        frames.push({ x: point.x, y: point.y, rx: bx / bl, ry: by / bl, miter: scale });
      }
    } else {
      const tangent = hasNext ? tangents[i % segCount] : tangents[(i - 1 + segCount) % segCount];
      frames.push({ x: point.x, y: point.y, rx: tangent.y, ry: -tangent.x, miter: 1 });
    }
  }
  if (closed && frames.length) frames.push({ ...frames[0] });
  return frames;
}

function flipMesh(mesh: MeshData): MeshData {
  const indices = new Uint32Array(mesh.indices);
  for (let i = 0; i < indices.length; i += 3) {
    const tmp = indices[i + 1];
    indices[i + 1] = indices[i + 2];
    indices[i + 2] = tmp;
  }
  return { positions: mesh.positions, indices };
}

export function sweepProfile(
  points: Vec2[],
  closed: boolean,
  loops: ProfilePoint[][],
  options: { preserveSection?: boolean } = {},
): MeshData {
  const preserve = options.preserveSection === true;
  const frames = framesFor(points, closed, preserve).filter((frame, index, all) => {
    if (!index) return true;
    const prev = all[index - 1];
    // Keep orientation changes even at the same point for channel bevels; drop exact duplicates.
    return Math.hypot(frame.x - prev.x, frame.y - prev.y) > 1e-5 || Math.hypot(frame.rx - prev.rx, frame.ry - prev.ry) > 1e-4;
  });
  if (frames.length < 2 || !loops.length || loops[0].length < 3) return { positions: new Float32Array(), indices: new Uint32Array() };

  const positions: number[] = [];
  const indices: number[] = [];
  const rings: number[][][] = [];

  for (const frame of frames) {
    const miter = preserve ? 1 : frame.miter;
    const ring = loops.map((loop) => {
      const ids: number[] = [];
      for (const point of loop) {
        const y = point.y * miter;
        positions.push(frame.x + frame.rx * y, frame.y + frame.ry * y, point.z);
        ids.push(positions.length / 3 - 1);
      }
      return ids;
    });
    rings.push(ring);
  }

  const coords: number[] = [];
  const holes: number[] = [];
  loops.forEach((loop, index) => {
    if (index) holes.push(coords.length / 2);
    for (const point of loop) coords.push(point.y, point.z);
  });
  const cap = earcut(coords, holes.length ? holes : null, 2);

  const connect = (a: number[][], b: number[][]) => {
    for (let loop = 0; loop < a.length; loop++) {
      const ringA = a[loop];
      const ringB = b[loop];
      for (let i = 0; i < ringA.length; i++) {
        const j = (i + 1) % ringA.length;
        indices.push(ringA[i], ringA[j], ringB[j], ringA[i], ringB[j], ringB[i]);
      }
    }
  };

  for (let i = 0; i < rings.length - 1; i++) connect(rings[i], rings[i + 1]);

  if (!closed) {
    const flat = (ring: number[][]) => ring.flat();
    const start = flat(rings[0]);
    const end = flat(rings[rings.length - 1]);
    for (let i = 0; i < cap.length; i += 3) {
      indices.push(start[cap[i]], start[cap[i + 2]], start[cap[i + 1]]);
      indices.push(end[cap[i]], end[cap[i + 1]], end[cap[i + 2]]);
    }
  }

  const mesh = {
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
  };
  return meshVolume(mesh) < 0 ? flipMesh(mesh) : mesh;
}

export function circleLoop(y: number, z: number, radius: number, segments = 16): ProfilePoint[] {
  const points: ProfilePoint[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push({ y: y + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius });
  }
  return points;
}

export function rectLoop(y: number, z: number, width: number, height: number): ProfilePoint[] {
  const hy = width / 2;
  const hz = height / 2;
  return [
    { y: y - hy, z: z - hz },
    { y: y + hy, z: z - hz },
    { y: y + hy, z: z + hz },
    { y: y - hy, z: z + hz },
  ];
}

/**
 * Gen1 solid NeonFlex — physical silicone cross-section.
 * Flatter seating bottom (channel floor), vertical-ish sides, soft light face on top.
 * Not a cylinder; not a hard rectangle.
 */
export function neonBodyLoop(width: number, height: number, zFloor: number, segments = 10): ProfilePoint[] {
  const w = Math.max(0.6, width);
  const h = Math.max(0.6, height);
  const half = w / 2;
  // Seat radius smaller than light-face radius → D-ish commercial NeonFlex silhouette.
  const rBot = Math.min(half * 0.42, h * 0.24);
  const rTop = Math.min(half * 0.98, h * 0.5);
  const hyBot = Math.max(0, half - rBot);
  const hyTop = Math.max(0, half - rTop);
  const z0 = zFloor;
  const z1 = zFloor + h;
  const cy0 = z0 + rBot;
  const cy1 = z1 - rTop;
  const points: ProfilePoint[] = [];
  const pushArc = (cx: number, cz: number, r: number, a0: number, a1: number) => {
    for (let i = 0; i <= segments; i++) {
      const t = a0 + ((a1 - a0) * i) / segments;
      points.push({ y: cx + Math.cos(t) * r, z: cz + Math.sin(t) * r });
    }
  };
  pushArc(-hyBot, cy0, rBot, Math.PI, Math.PI * 1.5);
  pushArc(hyBot, cy0, rBot, Math.PI * 1.5, Math.PI * 2);
  if (cy1 > cy0 + 0.05) {
    points.push({ y: half, z: cy0 });
    points.push({ y: half, z: cy1 });
  }
  pushArc(hyTop, cy1, rTop, 0, Math.PI * 0.5);
  pushArc(-hyTop, cy1, rTop, Math.PI * 0.5, Math.PI);
  if (cy1 > cy0 + 0.05) {
    points.push({ y: -half, z: cy1 });
    points.push({ y: -half, z: cy0 });
  }
  return points;
}

/**
 * Gen2 silicone diffuser — flat foot over the LED strip + domed light face.
 * Foot seats under mid-channel retention beads; dome is the lit face.
 */
export function diffuserLoop(width: number, height: number, zFloor: number, segments = 12): ProfilePoint[] {
  const w = Math.max(0.8, width);
  const h = Math.max(0.8, height);
  const hy = w / 2;
  const foot = Math.min(1.1, h * 0.28);
  const domeH = Math.max(0.6, h - foot);
  const zDome = zFloor + foot;
  const points: ProfilePoint[] = [
    { y: -hy, z: zFloor },
    { y: hy, z: zFloor },
    { y: hy, z: zDome },
  ];
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * Math.PI;
    points.push({
      y: Math.cos(t) * hy,
      z: zDome + Math.sin(t) * domeH,
    });
  }
  return points;
}

/**
 * SMD LED package cross-section (visual only): plastic body + raised phosphor window.
 * Not a sphere/dot — reads as an electronic component when LED is off.
 */
export function ledChipLoop(width: number, height: number, zFloor: number): ProfilePoint[] {
  const hy = Math.max(0.45, width / 2);
  const body = Math.max(0.28, height * 0.58);
  const lens = Math.max(0.18, height - body);
  const inset = Math.min(hy * 0.28, 0.45);
  return [
    { y: -hy, z: zFloor },
    { y: hy, z: zFloor },
    { y: hy, z: zFloor + body },
    { y: hy - inset, z: zFloor + body },
    { y: hy - inset, z: zFloor + body + lens },
    { y: -hy + inset, z: zFloor + body + lens },
    { y: -hy + inset, z: zFloor + body },
    { y: -hy, z: zFloor + body },
  ];
}

/** Sample centerline points at a fixed pitch for discrete LED chips. */
export function samplePathPitch(
  points: Vec2[],
  closed: boolean,
  pitch: number,
): { x: number; y: number; tx: number; ty: number }[] {
  if (points.length < 2 || pitch < 1) return [];
  const samples: { x: number; y: number; tx: number; ty: number }[] = [];
  const count = closed ? points.length : points.length - 1;
  let leftover = pitch * 0.5;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const tx = dx / len;
    const ty = dy / len;
    let d = leftover;
    while (d <= len) {
      samples.push({ x: a.x + tx * d, y: a.y + ty * d, tx, ty });
      d += pitch;
    }
    leftover = d - len;
  }
  return samples;
}
