import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { MeshData } from '../../geometry/math';
import { meshBounds } from '../../geometry/math';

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
  return (
    <mesh geometry={geo} position={[0, 0, z]}>
      <meshStandardMaterial
        color={part.color}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
        roughness={lit ? 0.28 : 0.5}
        metalness={0.05}
        transparent={opacity < 1}
        opacity={opacity}
        side={THREE.DoubleSide}
        toneMapped={!lit}
      />
    </mesh>
  );
}

/** Fit once per geometry identity — not on every parent re-render / status flip. */
function fitKey(parts: ViewPart[]): string {
  return parts
    .filter((p) => p.visible !== false)
    .map((p) => `${p.id}:${p.mesh.positions.length}:${p.mesh.indices.length}:${p.offsetZ ?? 0}`)
    .join('|');
}

function FitCamera({ parts }: { parts: ViewPart[] }) {
  const { camera, controls } = useThree();
  const key = fitKey(parts);
  const fitted = useRef('');
  useEffect(() => {
    if (!key || key === fitted.current) return;
    fitted.current = key;
    const visible = parts.filter((p) => p.visible !== false);
    if (!visible.length) return;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const p of visible) {
      const b = meshBounds(p.mesh);
      const oz = p.offsetZ ?? 0;
      minX = Math.min(minX, b.min.x);
      minY = Math.min(minY, b.min.y);
      minZ = Math.min(minZ, b.min.z + oz);
      maxX = Math.max(maxX, b.max.x);
      maxY = Math.max(maxY, b.max.y);
      maxZ = Math.max(maxZ, b.max.z + oz);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 40);
    const dist = span * 1.6;
    camera.position.set(cx + dist * 0.7, cy - dist * 0.85, cz + dist * 0.65);
    camera.near = Math.max(0.1, span / 200);
    camera.far = Math.max(2000, span * 20);
    camera.lookAt(cx, cy, cz);
    camera.updateProjectionMatrix();
    const orbit = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
    if (orbit?.target) {
      orbit.target.set(cx, cy, cz);
      orbit.update?.();
    }
  }, [key, parts, camera, controls]);
  return null;
}

export function SimpleMeshView({
  parts,
  lit = false,
  lightColor = '#fff2d6',
  brightness = 55,
}: {
  parts: ViewPart[];
  lit?: boolean;
  lightColor?: string;
  /** 0–100 preview light power. */
  brightness?: number;
}) {
  const t = Math.max(0, Math.min(100, brightness)) / 100;
  const pointI = lit ? 1.2 + t * 3.2 : 0;
  const bloomI = lit ? 0.25 + t * 0.9 : 0;
  const exposure = lit ? 0.95 + t * 0.2 : 0.95;

  return (
    <div className="simple-mesh-view">
      <Canvas
        camera={{ position: [200, -240, 160], fov: 40, near: 0.1, far: 8000 }}
        style={{ width: '100%', height: '100%' }}
        gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: exposure }}
      >
        <color attach="background" args={['#12161c']} />
        <ambientLight intensity={lit ? 0.16 : 0.7} />
        <directionalLight position={[160, -120, 220]} intensity={lit ? 0.3 : 1.1} />
        <directionalLight position={[-80, 100, 80]} intensity={lit ? 0.1 : 0.35} />
        {lit && <pointLight position={[0, 0, 50]} intensity={pointI} color={lightColor} distance={520} decay={2} />}
        <group>
          {parts.map((p) => (
            <PartMesh key={p.id} part={p} lit={lit} />
          ))}
        </group>
        <FitCamera parts={parts} />
        <OrbitControls makeDefault />
        <EffectComposer multisampling={0} enabled={lit}>
          <Bloom intensity={bloomI} luminanceThreshold={0.35} luminanceSmoothing={0.7} mipmapBlur />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
