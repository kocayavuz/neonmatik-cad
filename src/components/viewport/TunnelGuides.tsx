import { Line } from '@react-three/drei';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/store';

type Seg = { id: string; points: { x: number; y: number }[]; kind: 'path' | 'link' | 'manual' | 'preview' };

/**
 * Marker-pen style tunnel preview: where the cable runs and where it exits.
 * Shown whenever tunnels are on / guides are on / user is drawing a tunnel.
 */
export function TunnelGuides({ z }: { z: number }) {
  const drawing = useProject((s) => s.drawing);
  const wiring = useProject((s) => s.manufacturing.wiring);
  const bridges = useProject((s) => s.manufacturing.bridges);
  const showLayer = useProject((s) => s.appearance.show.tunnels !== false);
  const uiTool = useProject((s) => s.uiTool);
  const placing = wiring.placing || uiTool === 'tunnel';
  const guidesOn = wiring.showGuides !== false;
  const mode = wiring.mode ?? 'auto';

  const segs = useMemo((): Seg[] => {
    if (!wiring.enabled && !placing) return [];
    const out: Seg[] = [];
    if (mode === 'manual' || placing) {
      for (const m of wiring.manual ?? []) {
        out.push({
          id: m.id,
          kind: 'manual',
          points: [
            { x: m.x1, y: m.y1 },
            { x: m.x2, y: m.y2 },
          ],
        });
      }
    }
    if (mode === 'auto' && wiring.enabled) {
      for (const path of drawing?.paths ?? []) {
        if (path.points.length < 2) continue;
        out.push({ id: `path-${path.id}`, kind: 'path', points: path.points });
      }
      const linked = new Set(wiring.linkIds);
      const enabled = new Set(bridges.enabledIds);
      const placements = bridges.placements ?? {};
      for (const b of drawing?.bridges ?? []) {
        if (!linked.has(b.id) || !enabled.has(b.id)) continue;
        const p = placements[b.id];
        out.push({
          id: `link-${b.id}`,
          kind: 'link',
          points: [
            { x: p?.x1 ?? b.x1, y: p?.y1 ?? b.y1 },
            { x: p?.x2 ?? b.x2, y: p?.y2 ?? b.y2 },
          ],
        });
      }
      for (const b of bridges.manual) {
        if (!linked.has(b.id) || !enabled.has(b.id)) continue;
        const p = placements[b.id];
        out.push({
          id: `link-${b.id}`,
          kind: 'link',
          points: [
            { x: p?.x1 ?? b.x1, y: p?.y1 ?? b.y1 },
            { x: p?.x2 ?? b.x2, y: p?.y2 ?? b.y2 },
          ],
        });
      }
    }
    return out;
  }, [
    wiring.enabled,
    wiring.mode,
    wiring.manual,
    wiring.linkIds,
    drawing?.paths,
    drawing?.bridges,
    bridges.enabledIds,
    bridges.manual,
    bridges.placements,
    placing,
  ]);

  const exits = useMemo(() => {
    if (!wiring.enabled || wiring.entries === false) return [] as { x: number; y: number }[];
    const seen: { x: number; y: number }[] = [];
    const r = Math.max(0.45, (wiring.diameter || 2.2) / 2);
    for (const path of drawing?.paths ?? []) {
      if (path.closed || path.points.length < 2) continue;
      for (const end of [path.points[0]!, path.points[path.points.length - 1]!]) {
        if (seen.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < r * 1.5)) continue;
        seen.push({ x: end.x, y: end.y });
      }
    }
    // Manual segment endpoints also read as exits.
    if (mode === 'manual') {
      for (const m of wiring.manual ?? []) {
        for (const end of [
          { x: m.x1, y: m.y1 },
          { x: m.x2, y: m.y2 },
        ]) {
          if (seen.some((p) => Math.hypot(p.x - end.x, p.y - end.y) < r * 1.5)) continue;
          seen.push(end);
        }
      }
    }
    return seen;
  }, [wiring.enabled, wiring.entries, wiring.diameter, wiring.manual, wiring.mode, drawing?.paths, mode]);

  if ((!guidesOn && !placing) || (!wiring.enabled && !placing)) return null;
  if (!showLayer && !placing && !guidesOn) return null;

  const ink = '#ff6b4a';
  const inkSoft = '#ff9a7a';

  return (
    <group>
      {placing && <TunnelPlaceClicks z={z} />}
      {segs.map((seg) => (
        <MarkerStroke key={seg.id} points={seg.points} z={z} color={seg.kind === 'manual' ? ink : inkSoft} />
      ))}
      {exits.map((p, i) => (
        <group key={`exit-${i}`} position={[p.x, p.y, z + 0.35]}>
          <mesh>
            <ringGeometry args={[1.1, 2.05, 20]} />
            <meshBasicMaterial color={ink} transparent opacity={0.9} depthTest={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0, 0.05]}>
            <circleGeometry args={[0.55, 14]} />
            <meshBasicMaterial color="#ffe6de" depthTest={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function MarkerStroke({
  points,
  z,
  color,
}: {
  points: { x: number; y: number }[];
  z: number;
  color: string;
}) {
  const linePts = useMemo(
    () => points.map((p) => new THREE.Vector3(p.x, p.y, z + 0.25)),
    [points, z],
  );
  if (linePts.length < 2) return null;
  return (
    <group>
      {/* Soft under-stroke like marker bleed */}
      <Line points={linePts} color={color} lineWidth={6} transparent opacity={0.22} depthTest={false} />
      <Line points={linePts} color={color} lineWidth={2.6} transparent opacity={0.92} depthTest={false} />
    </group>
  );
}

function TunnelPlaceClicks({ z }: { z: number }) {
  const pending = useRef<{ x: number; y: number } | null>(null);
  const [preview, setPreview] = useState<{ x: number; y: number } | null>(null);

  return (
    <>
      <mesh
        position={[0, 0, z - 1]}
        onPointerMove={(event) => {
          if (!pending.current) return;
          event.stopPropagation();
          setPreview({ x: event.point.x, y: event.point.y });
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          const point = { x: event.point.x, y: event.point.y };
          if (!pending.current) {
            pending.current = point;
            setPreview(point);
            return;
          }
          const a = pending.current;
          pending.current = null;
          setPreview(null);
          if (Math.hypot(point.x - a.x, point.y - a.y) < 1.5) return;
          useProject.getState().addManualTunnel(a.x, a.y, point.x, point.y);
        }}
      >
        <planeGeometry args={[4000, 4000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {pending.current && (
        <mesh position={[pending.current.x, pending.current.y, z + 0.45]}>
          <sphereGeometry args={[1.6, 12, 12]} />
          <meshBasicMaterial color="#ff6b4a" depthTest={false} />
        </mesh>
      )}
      {pending.current && preview && (
        <MarkerStroke
          points={[pending.current, preview]}
          z={z}
          color="#ff6b4a"
        />
      )}
    </>
  );
}
