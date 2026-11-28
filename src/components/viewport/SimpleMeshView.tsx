import { Line, OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef, type ComponentProps } from 'react';
import * as THREE from 'three';
import type { MeshData } from '../../geometry/math';
import { meshBounds } from '../../geometry/math';
import { LettersScreenshotBridge } from './ScreenshotCapture';

export type ViewPart = {
  id: string;
  mesh: MeshData;
  color: string;
  visible?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  /** Exploded offset along Z (mm). */
  offsetZ?: number;
  /** Extra translation (mm) — used by slicer bed packing. */
  position?: [number, number, number];
};

export type BedView = {
  x: number;
  y: number;
  /** Build volume height (mm) — drawn as a ghost box. */
  z: number;
  /** Grid step in mm. */
  grid?: number;
  /** Highlight when parts overflow. */
  overflow?: boolean;
};

function PartMesh({ part, lit }: { part: ViewPart; lit: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(part.mesh.positions, 3));
    g.setIndex(new THREE.BufferAttribute(part.mesh.indices, 1));
    g.computeVertexNormals();
    return g;
  }, [part.mesh]);

  useEffect(() => () => geo.dispose(), [geo]);

  if (part.visible === false) return null;
  const emissive = part.emissive ?? (lit ? part.color : '#000000');
  const emissiveIntensity = part.emissiveIntensity ?? (lit ? 1.2 : 0);
  const opacity = part.opacity ?? 1;
  const z = part.offsetZ ?? 0;
  const pos = part.position ?? [0, 0, 0];
  return (
    <mesh geometry={geo} position={[pos[0], pos[1], pos[2] + z]}>
      <meshStandardMaterial
        color={part.color}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
        roughness={lit ? 0.28 : 0.55}
        metalness={0.05}
        transparent={opacity < 1}
        opacity={opacity}
        side={THREE.DoubleSide}
        toneMapped={!lit}
      />
    </mesh>
  );
}

function PrintBed({ bed }: { bed: BedView }) {
  const grid = Math.max(5, bed.grid ?? 10);
  const overflow = !!bed.overflow;
  const plateColor = overflow ? '#6a3030' : '#3a4a62';
  const lineColor = overflow ? '#ff8a8a' : '#8eb6ff';
  const gridSegments = useMemo(() => {
    const segs: THREE.Vector3[][] = [];
    for (let x = 0; x <= bed.x + 0.01; x += grid) {
      segs.push([new THREE.Vector3(x, 0, 0.02), new THREE.Vector3(x, bed.y, 0.02)]);
    }
    for (let y = 0; y <= bed.y + 0.01; y += grid) {
      segs.push([new THREE.Vector3(0, y, 0.02), new THREE.Vector3(bed.x, y, 0.02)]);
    }
    return segs;
  }, [bed.x, bed.y, grid]);
  const outline = useMemo(
    () => [
      new THREE.Vector3(0, 0, 0.05),
      new THREE.Vector3(bed.x, 0, 0.05),
      new THREE.Vector3(bed.x, bed.y, 0.05),
      new THREE.Vector3(0, bed.y, 0.05),
      new THREE.Vector3(0, 0, 0.05),
    ],
    [bed.x, bed.y],
  );

  return (
    <group>
      <mesh position={[bed.x / 2, bed.y / 2, -0.4]}>
        <planeGeometry args={[bed.x, bed.y]} />
        <meshStandardMaterial
          color={plateColor}
          transparent
          opacity={0.55}
          roughness={0.9}
          metalness={0.05}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {gridSegments.map((pts, i) => (
        <Line key={`g-${i}`} points={pts} color={lineColor} lineWidth={1} transparent opacity={0.35} />
      ))}
      <Line points={outline} color={lineColor} lineWidth={2} />
      {bed.z > 1 && (
        <mesh position={[bed.x / 2, bed.y / 2, bed.z / 2]}>
          <boxGeometry args={[bed.x, bed.y, bed.z]} />
          <meshBasicMaterial
            color={overflow ? '#ff6b6b' : '#7eb6ff'}
            wireframe
            transparent
            opacity={0.22}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

/** Fit once per geometry identity — not on every parent re-render / status flip. */
function fitKey(parts: ViewPart[], bed?: BedView | null): string {
  const partKey = parts
    .filter((p) => p.visible !== false)
    .map(
      (p) =>
        `${p.id}:${p.mesh.positions.length}:${p.mesh.indices.length}:${p.offsetZ ?? 0}:${p.position?.join(',') ?? ''}`,
    )
    .join('|');
  const bedKey = bed ? `bed:${bed.x}x${bed.y}x${bed.z}:${bed.overflow ? 1 : 0}` : '';
  return `${partKey}|${bedKey}`;
}

function FitCamera({ parts, bed, mode }: { parts: ViewPart[]; bed?: BedView | null; mode: 'assembly' | 'slicer' }) {
  const { camera, controls, invalidate } = useThree();
  const key = fitKey(parts, bed);
  const fitted = useRef('');
  useEffect(() => {
    if (!key || key === fitted.current) return;
    fitted.current = key;
    const visible = parts.filter((p) => p.visible !== false);
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    if (bed) {
      minX = 0;
      minY = 0;
      minZ = 0;
      maxX = bed.x;
      maxY = bed.y;
      maxZ = Math.max(bed.z * 0.35, 40);
    }
    for (const p of visible) {
      const b = meshBounds(p.mesh);
      const oz = p.offsetZ ?? 0;
      const px = p.position?.[0] ?? 0;
      const py = p.position?.[1] ?? 0;
      const pz = (p.position?.[2] ?? 0) + oz;
      minX = Math.min(minX, b.min.x + px);
      minY = Math.min(minY, b.min.y + py);
      minZ = Math.min(minZ, b.min.z + pz);
      maxX = Math.max(maxX, b.max.x + px);
      maxY = Math.max(maxY, b.max.y + py);
      maxZ = Math.max(maxZ, b.max.z + pz);
    }
    if (!Number.isFinite(minX)) return;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 40);
    const dist = span * (mode === 'slicer' ? 1.35 : 1.6);
    if (mode === 'slicer') {
      // Slicer-like: look down onto the plate from the front-right.
      camera.position.set(cx + dist * 0.55, cy - dist * 0.95, cz + dist * 0.85);
    } else {
      camera.position.set(cx + dist * 0.7, cy - dist * 0.85, cz + dist * 0.65);
    }
    camera.near = Math.max(0.1, span / 200);
    camera.far = Math.max(2000, span * 20);
    camera.lookAt(cx, cy, Math.max(0, cz * 0.2));
    camera.updateProjectionMatrix();
    const orbit = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
    if (orbit?.target) {
      orbit.target.set(cx, cy, Math.max(0, cz * 0.15));
      orbit.update?.();
    }
    invalidate();
  }, [key, parts, bed, mode, camera, controls, invalidate]);
  return null;
}

/** Demand-loop wake on orbit — same pattern as the main Viewport. */
function OrbitControlsLive(props: ComponentProps<typeof OrbitControls>) {
  const invalidate = useThree((s) => s.invalidate);
  return (
    <OrbitControls
      {...props}
      onChange={(e) => {
        props.onChange?.(e);
        invalidate();
      }}
    />
  );
}

export function SimpleMeshView({
  parts,
  lit = false,
  lightColor = '#fff2d6',
  brightness = 55,
  bed = null,
  mode = 'assembly',
}: {
  parts: ViewPart[];
  lit?: boolean;
  lightColor?: string;
  /** 0–100 preview light power. */
  brightness?: number;
  /** When set, draw a slicer-style print bed under the parts. */
  bed?: BedView | null;
  mode?: 'assembly' | 'slicer';
}) {
  const slicer = mode === 'slicer' || !!bed;
  const t = Math.max(0, Math.min(100, brightness)) / 100;
  const pointI = !slicer && lit ? 1.2 + t * 3.2 : 0;
  const bloomI = !slicer && lit ? 0.25 + t * 0.9 : 0;
  const exposure = slicer ? 1.05 : lit ? 0.95 + t * 0.2 : 0.95;
  const bg = slicer ? '#0e1116' : '#12161c';
  const dpr = useMemo((): [number, number] => {
    if (typeof window === 'undefined') return [1, 1];
    return [1, Math.min(1.5, window.devicePixelRatio || 1)];
  }, []);

  useEffect(() => {
    const r3f = (globalThis as unknown as { __neonmatikLettersR3F?: { invalidate: () => void } }).__neonmatikLettersR3F;
    r3f?.invalidate();
  }, [parts, lit, brightness, bed, mode, bg]);

  return (
    <div className={`simple-mesh-view ${slicer ? 'simple-mesh-slicer' : ''}`}>
      <Canvas
        dpr={dpr}
        frameloop="demand"
        camera={{ position: [200, -240, 160], fov: 40, near: 0.1, far: 8000 }}
        style={{ width: '100%', height: '100%' }}
        gl={{
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: exposure,
        }}
        onCreated={(state) => {
          state.setFrameloop('demand');
          (globalThis as unknown as { __neonmatikLettersR3F?: typeof state }).__neonmatikLettersR3F = state;
          state.invalidate();
        }}
      >
        <color attach="background" args={[bg]} />
        <ambientLight intensity={slicer ? 0.85 : lit ? 0.16 : 0.7} />
        <directionalLight position={[160, -120, 220]} intensity={slicer ? 0.9 : lit ? 0.3 : 1.1} />
        <directionalLight position={[-80, 100, 80]} intensity={slicer ? 0.35 : lit ? 0.1 : 0.35} />
        {!slicer && lit && (
          <pointLight position={[0, 0, 50]} intensity={pointI} color={lightColor} distance={520} decay={2} />
        )}
        <group>
          {bed ? <PrintBed bed={bed} /> : null}
          {parts.map((p) => (
            <PartMesh key={p.id} part={p} lit={!slicer && lit} />
          ))}
        </group>
        <FitCamera parts={parts} bed={bed} mode={slicer ? 'slicer' : 'assembly'} />
        <OrbitControlsLive
          makeDefault
          enableDamping
          dampingFactor={0.14}
        />
        <LettersScreenshotBridge />
        {!slicer && lit && (
          <EffectComposer multisampling={0} enabled>
            <Bloom intensity={bloomI} luminanceThreshold={0.35} luminanceSmoothing={0.7} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}
