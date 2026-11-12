import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/store';

type Bar = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'suggested' | 'manual';
};

/** Connecting bars — lie on the channel-floor Z; whole bar is pickable. */
export function BridgeBars({ z, thickness }: { z: number; thickness: number }) {
  const drawing = useProject((s) => s.drawing);
  const bridges = useProject((s) => s.manufacturing.bridges);
  const links = useProject((s) => s.manufacturing.wiring.linkIds);
  const wiringOn = useProject((s) => s.manufacturing.wiring.enabled);
  const show = useProject((s) => s.appearance.show.bridges !== false);
  const uiTool = useProject((s) => s.uiTool);
  const placing = bridges.placing || uiTool === 'bridge';
  const selectMode = uiTool === 'select';
  const paintByPath = useProject((s) => s.manufacturing.paintByPath);
  const width = bridges.width;
  const selectedBridgeId = useProject((s) => s.selectedBridgeId);

  const bars = useMemo((): Bar[] => {
    const placements = bridges.placements ?? {};
    const dismissed = new Set(bridges.dismissedIds ?? []);
    const suggested = (drawing?.bridges ?? [])
      .filter((b) => !dismissed.has(b.id))
      .map((b) => {
        const p = placements[b.id];
        return {
          id: b.id,
          x1: p?.x1 ?? b.x1,
          y1: p?.y1 ?? b.y1,
          x2: p?.x2 ?? b.x2,
          y2: p?.y2 ?? b.y2,
          kind: 'suggested' as const,
        };
      });
    const manual = bridges.manual.map((b) => {
      const p = placements[b.id];
      return {
        id: b.id,
        x1: p?.x1 ?? b.x1,
        y1: p?.y1 ?? b.y1,
        x2: p?.x2 ?? b.x2,
        y2: p?.y2 ?? b.y2,
        kind: 'manual' as const,
      };
    });
    return [...suggested, ...manual];
  }, [drawing?.bridges, bridges.manual, bridges.placements, bridges.dismissedIds]);

  if (!show && !placing && !selectMode) return null;

  return (
    <group>
      {placing && <BridgePlaceClicks z={z} />}
      {bars.map((bar) => (
        <BridgeBarMesh
          key={bar.id}
          bar={bar}
          z={z}
          width={width}
          thickness={thickness}
          enabled={bridges.enabledIds.includes(bar.id)}
          tunnel={wiringOn && links.includes(bar.id)}
          selected={selectedBridgeId === bar.id}
          // NeonFlex paint mode: don’t let bridge handles eat letter clicks.
          pickable={!placing && !paintByPath}
        />
      ))}
    </group>
  );
}

function BridgePlaceClicks({ z }: { z: number }) {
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
          useProject.getState().addManualBridge(a.x, a.y, point.x, point.y);
        }}
      >
        <planeGeometry args={[4000, 4000]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {pending.current && (
        <mesh position={[pending.current.x, pending.current.y, z + 0.4]}>
          <sphereGeometry args={[2, 10, 10]} />
          <meshBasicMaterial color="#f0c040" />
        </mesh>
      )}
      {pending.current && preview && (
        <mesh
          position={[
            (pending.current.x + preview.x) / 2,
            (pending.current.y + preview.y) / 2,
            z + 0.3,
          ]}
          rotation={[0, 0, Math.atan2(preview.y - pending.current.y, preview.x - pending.current.x)]}
        >
          <boxGeometry
            args={[Math.hypot(preview.x - pending.current.x, preview.y - pending.current.y) || 0.1, 1, 0.5]}
          />
          <meshBasicMaterial color="#f0c040" transparent opacity={0.75} />
        </mesh>
      )}
    </>
  );
}

function BridgeBarMesh({
  bar,
  z,
  width,
  thickness,
  enabled,
  tunnel,
  selected,
  pickable,
}: {
  bar: Bar;
  z: number;
  width: number;
  thickness: number;
  enabled: boolean;
  tunnel: boolean;
  selected: boolean;
  pickable: boolean;
}) {
  const dragging = useRef(false);
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0, x1: 0, y1: 0, x2: 0, y2: 0 });
  const liveRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [live, setLive] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const seg = live ?? bar;
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const mx = (seg.x1 + seg.x2) / 2;
  const my = (seg.y1 + seg.y2) / 2;
  const hitW = Math.max(6, width + 4);
  const barH = Math.max(1.2, thickness);
  const color = selected ? '#ff7a59' : !enabled ? '#8a96a6' : tunnel ? '#5ec8ff' : '#f0c040';

  const begin = (event: {
    stopPropagation: () => void;
    point: { x: number; y: number };
    pointerId: number;
    target: EventTarget | null;
  }) => {
    if (!pickable) return;
    event.stopPropagation();
    moved.current = false;
    dragging.current = true;
    start.current = { x: event.point.x, y: event.point.y, x1: bar.x1, y1: bar.y1, x2: bar.x2, y2: bar.y2 };
    useProject.getState().selectBridge(bar.id);
    (event.target as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  };

  const move = (event: { stopPropagation: () => void; point: { x: number; y: number } }) => {
    if (!dragging.current) return;
    event.stopPropagation();
    const ox = event.point.x - start.current.x;
    const oy = event.point.y - start.current.y;
    if (Math.hypot(ox, oy) > 1) moved.current = true;
    if (!moved.current) return;
    const next = {
      x1: start.current.x1 + ox,
      y1: start.current.y1 + oy,
      x2: start.current.x2 + ox,
      y2: start.current.y2 + oy,
    };
    liveRef.current = next;
    setLive(next);
  };

  const end = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (!dragging.current) return;
    dragging.current = false;
    const wasDrag = moved.current;
    moved.current = false;
    const next = liveRef.current;
    liveRef.current = null;
    setLive(null);
    const state = useProject.getState();
    if (wasDrag && next) {
      state.selectBridge(bar.id);
      if (bar.kind === 'manual') state.updateManualBridge(bar.id, next);
      else state.setBridgePlacement(bar.id, next);
      return;
    }
    // Click = select + enable (+ tunnel) so the bar is clearly “chosen”.
    state.enableBridgeWithTunnel(bar.id, true);
  };

  return (
    <group>
      {/* Visual bar — same Z plane as the printed bridge (channel floor). */}
      <mesh position={[mx, my, z]} rotation={[0, 0, angle]} renderOrder={30}>
        <boxGeometry args={[len, Math.max(2.5, width), barH]} />
        <meshBasicMaterial color={color} transparent opacity={selected ? 0.95 : 0.85} depthTest={false} />
      </mesh>
      {/* Tall hit volume + handle above the floor so channel walls don’t block picks. */}
      <mesh
        position={[mx, my, z + barH / 2 + 2]}
        rotation={[0, 0, angle]}
        renderOrder={35}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onDoubleClick={(event) => {
          event.stopPropagation();
          useProject.getState().removeBridge(bar.id);
        }}
      >
        <boxGeometry args={[len + 2, hitW, Math.max(6, barH + 4)]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} depthTest={false} />
      </mesh>
      <mesh
        position={[mx, my, z + barH / 2 + 3.2]}
        renderOrder={36}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onDoubleClick={(event) => {
          event.stopPropagation();
          useProject.getState().removeBridge(bar.id);
        }}
      >
        <sphereGeometry args={[selected ? 4.2 : 3.6, 12, 12]} />
        <meshBasicMaterial color="#ffffff" depthTest={false} />
      </mesh>
    </group>
  );
}
