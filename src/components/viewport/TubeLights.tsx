import { useMemo } from 'react';

type PathLike = { points: { x: number; y: number }[]; closed?: boolean };

/** Soft point lights sampled along neon centerlines for a tube-like wash. */
export function TubeLights({
  paths,
  z,
  color,
  brightness,
  glowIntensity,
  maxLights = 28,
}: {
  paths: PathLike[] | undefined;
  z: number;
  color: string;
  brightness: number;
  glowIntensity: number;
  maxLights?: number;
}) {
  const samples = useMemo(() => {
    if (!paths?.length) return [] as { x: number; y: number; z: number }[];
    const totalLen = paths.reduce((sum, p) => sum + Math.max(1, pathLen(p)), 0);
    const spacing = Math.max(12, totalLen / maxLights);
    const out: { x: number; y: number; z: number }[] = [];
    for (const path of paths) {
      let acc = 0;
      let next = spacing * 0.5;
      const pts = path.points;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        const seg = Math.hypot(b.x - a.x, b.y - a.y);
        while (acc + seg >= next && out.length < maxLights) {
          const t = (next - acc) / (seg || 1);
          out.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z,
          });
          next += spacing;
        }
        acc += seg;
      }
      if (path.closed && pts.length > 2) {
        const a = pts[pts.length - 1]!;
        const b = pts[0]!;
        const seg = Math.hypot(b.x - a.x, b.y - a.y);
        while (acc + seg >= next && out.length < maxLights) {
          const t = (next - acc) / (seg || 1);
          out.push({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            z,
          });
          next += spacing;
        }
      }
    }
    return out;
  }, [paths, z, maxLights]);

  const intensity = brightness * Math.max(0.35, glowIntensity) * 1.35;
  const distance = 28 + brightness * 10;

  return (
    <group>
      {samples.map((p, i) => (
        <pointLight
          key={i}
          position={[p.x, p.y, p.z]}
          color={color}
          intensity={intensity}
          distance={distance}
          decay={2}
        />
      ))}
    </group>
  );
}

function pathLen(path: { points: { x: number; y: number }[]; closed?: boolean }): number {
  const pts = path.points;
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  }
  if (path.closed && pts.length > 2) {
    len += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y);
  }
  return len;
}
