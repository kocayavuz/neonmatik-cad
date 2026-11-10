import { Line, OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { resolveNeonLook } from '../controls/NeonColors';
import type { ResultMesh } from '../../geometry/modelTypes';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { appearanceForPresentation, type PresentationMode, type SurfaceMode } from '../../types/project';
import { ProfileSketch } from '../panels/ProfileSketch';

let layerTex: THREE.CanvasTexture | null = null;
function fdmLayerTexture() {
  if (layerTex) return layerTex;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 128; y++) {
      const band = y % 5;
      const v = band === 0 ? 168 : band < 3 ? 210 : 188;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, 8, 1);
    }
  }
  layerTex = new THREE.CanvasTexture(canvas);
  layerTex.wrapS = THREE.RepeatWrapping;
  layerTex.wrapT = THREE.RepeatWrapping;
  layerTex.repeat.set(2, 48);
  layerTex.colorSpace = THREE.NoColorSpace;
  return layerTex;
}

/**
 * Three synced layers in this viewport:
 * 1. Design — centerline paths (never exported)
 * 2. Physical product — channel / LED / silicone meshes from the builder
 * 3. Light appearance — emissive materials + optional glow shell + bloom (never exported)
 */
export function Viewport() {
  const t = useT();
  const appearance = useProject((state) => state.appearance);
  const result = useProject((state) => state.result);
  const status = useProject((state) => state.status);
  const buildError = useProject((state) => state.error);
  const placing = useProject((state) => state.manufacturing.mountDefaults.placing);
  const generation = useProject((state) => state.generation);
  const setGeneration = useProject((state) => state.setGeneration);
  const show = appearance.show;
  const views = [
    { id: 'top' as const, label: t('viewTop') },
    { id: 'front' as const, label: t('viewFront') },
    { id: 'back' as const, label: t('viewBack') },
    { id: 'side' as const, label: t('viewSide') },
    { id: 'iso' as const, label: t('viewIso') },
  ];

  const setShow = (key: keyof typeof show, value: boolean) => {
    useProject.getState().patchAppearance({ show: { ...show, [key]: value } });
  };

  const empty = !result?.meshes?.length;
  const presentation = appearance.presentation ?? 'product';
  const studio = appearance.background === 'studio' || presentation === 'product';
  const bg = appearance.ledOn
    ? studio
      ? '#12151a'
      : '#151a20'
    : studio
      ? '#1c2128'
      : '#1a1f26';
  const gridMajor = appearance.ledOn ? '#3a4450' : '#4a5560';
  const gridMinor = appearance.ledOn ? '#222830' : '#2e343d';
  const showGrid = appearance.background === 'grid' || presentation === 'manufacturing' || presentation === 'exploded';

  const setPresentation = (mode: PresentationMode) => {
    useProject.getState().patchAppearance(appearanceForPresentation(mode, useProject.getState().appearance));
  };

  return (
    <div className={`viewport ${placing ? 'placing' : ''}`}>
      <div className="view-chrome">
        <div className="view-tools" aria-label={t('view')}>
          <button type="button" className={presentation === 'product' ? 'on' : ''} onClick={() => setPresentation('product')}>
            {t('viewProduct')}
          </button>
          <button type="button" className={presentation === 'manufacturing' ? 'on' : ''} onClick={() => setPresentation('manufacturing')}>
            {t('viewManufacturing')}
          </button>
          <button type="button" className={presentation === 'exploded' ? 'on' : ''} onClick={() => setPresentation('exploded')}>
            {t('viewExploded')}
          </button>
          <span className="tool-sep" />
          <button
            type="button"
            className={(appearance.surfaceMode ?? 'cad') === 'cad' ? 'on' : ''}
            onClick={() => useProject.getState().patchAppearance({ surfaceMode: 'cad' as SurfaceMode })}
          >
            {t('viewCad')}
          </button>
          <button
            type="button"
            className={(appearance.surfaceMode ?? 'cad') === 'printed' ? 'on' : ''}
            onClick={() => useProject.getState().patchAppearance({ surfaceMode: 'printed' as SurfaceMode })}
          >
            {t('viewPrinted')}
          </button>
          <span className="tool-sep" />
          {views.map((view) => (
            <button type="button" key={view.id} className={appearance.view === view.id ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ view: view.id })}>
              {view.label}
            </button>
          ))}
          <span className="tool-sep" />
          <button type="button" className={appearance.projection === 'ortho' ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ projection: appearance.projection === 'ortho' ? 'perspective' : 'ortho' })}>
            {appearance.projection === 'ortho' ? t('ortho') : t('persp')}
          </button>
          <button type="button" onClick={() => useProject.getState().patchAppearance({ fitNonce: appearance.fitNonce + 1 })}>
            {t('fitView')}
          </button>
          <button type="button" className={appearance.wireframe ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ wireframe: !appearance.wireframe })}>
            {t('wire')}
          </button>
          <button type="button" className={appearance.section ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ section: !appearance.section })}>
            {t('section')}
          </button>
          {appearance.section && (
            <>
              {(['x', 'y', 'z'] as const).map((axis) => (
                <button type="button" key={axis} className={appearance.sectionAxis === axis ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ sectionAxis: axis })}>
                  {t(axis === 'x' ? 'axisX' : axis === 'y' ? 'axisY' : 'axisZ')}
                </button>
              ))}
              <label className="section-slider">
                {t('cut')}
                <input type="range" min={0.05} max={0.95} step={0.01} value={appearance.sectionPos} onChange={(event) => useProject.getState().patchAppearance({ sectionPos: Number(event.target.value) })} />
              </label>
            </>
          )}
          <span className="tool-sep" />
          <button
            type="button"
            className={appearance.ledOn ? 'on' : ''}
            onClick={() => {
              const ledOn = !appearance.ledOn;
              useProject.getState().patchAppearance({
                ledOn,
                ...(ledOn && appearance.glowIntensity <= 0.02 ? { glowIntensity: 1 } : {}),
                ...(ledOn && appearance.brightness <= 0.2 ? { brightness: 1.35 } : {}),
              });
            }}
          >
            {appearance.ledOn ? 'LED ON' : 'LED OFF'}
          </button>
          <span className="tool-sep" />
          <button type="button" className={show.design !== false ? 'on' : ''} onClick={() => setShow('design', show.design === false)}>
            {t('layerDesign')}
          </button>
          <button type="button" className={show.channel ? 'on' : ''} onClick={() => setShow('channel', !show.channel)}>
            {t('layerChannel')}
          </button>
          <button type="button" className={show.silicone ? 'on' : ''} onClick={() => setShow('silicone', !show.silicone)}>
            {t('layerNeon')}
          </button>
          <button
            type="button"
            className={show.channel && show.silicone && show.design !== false ? 'on' : ''}
            onClick={() =>
              useProject.getState().patchAppearance({
                show: { ...show, design: true, channel: true, silicone: true, led: true, cover: true, parts: true },
              })
            }
          >
            {t('layerAll')}
          </button>
        </div>
        <div className="measure">
          {result?.material ? `${result.material.size.x.toFixed(1)} × ${result.material.size.y.toFixed(1)} × ${result.material.size.z.toFixed(1)} mm` : t('noSolid')}
        </div>
      </div>
      {(empty || status === 'error') && (
        <div className="viewport-empty" role="status">
          {status === 'building'
            ? t('building')
            : status === 'error'
              ? buildError || t('fault')
              : t('noSolidHint')}
        </div>
      )}
      <div className="viewport-gen-rail" role="group" aria-label={t('generation')}>
        <button type="button" className={generation === 1 ? 'on' : ''} onClick={() => setGeneration(1)} title={t('gen1')}>
          1
        </button>
        <button type="button" className={generation === 2 ? 'on' : ''} onClick={() => setGeneration(2)} title={t('gen2')}>
          2
        </button>
      </div>
      <aside className="viewport-perfil" aria-label={t('crossSection')}>
        <ProfileSketch compact />
      </aside>
      <Canvas
        key={appearance.projection}
        orthographic={appearance.projection === 'ortho'}
        camera={{ position: [180, -220, 140], fov: 35, up: [0, 0, 1], near: 0.1, far: 8000, zoom: appearance.projection === 'ortho' ? 3 : 1 }}
        gl={{
          antialias: true,
          localClippingEnabled: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: appearance.ledOn ? 1.18 : 0.95,
        }}
        onCreated={({ camera }) => {
          camera.up.set(0, 0, 1);
        }}
      >
        <color attach="background" args={[bg]} />
        <ambientLight intensity={appearance.ledOn ? 0.1 : 0.38} />
        <hemisphereLight args={['#c5d0dc', '#10141a', appearance.ledOn ? 0.12 : 0.42]} />
        <directionalLight position={[90, -70, 140]} intensity={appearance.ledOn ? 0.32 : 0.78} castShadow={false} />
        <directionalLight position={[-70, 50, 90]} intensity={appearance.ledOn ? 0.1 : 0.28} />
        <directionalLight position={[20, 30, 40]} intensity={appearance.ledOn ? 0.06 : 0.16} color="#d8e2ec" />
        {showGrid && (
          <gridHelper args={[600, 40, gridMajor, gridMinor]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.05]} />
        )}
        <Scene />
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} />
        <CameraRig />
        <EffectComposer multisampling={0} enabled={appearance.ledOn && appearance.glowIntensity > 0.02}>
          <Bloom
            intensity={appearance.ledOn ? appearance.brightness * appearance.glowIntensity * 0.42 : 0}
            luminanceThreshold={0.42}
            luminanceSmoothing={0.55}
            mipmapBlur
          />
        </EffectComposer>
      </Canvas>
    </div>
  );
}

function Scene() {
  const result = useProject((state) => state.result);
  const appearance = useProject((state) => state.appearance);
  const drawing = useProject((state) => state.drawing);
  const placing = useProject((state) => state.manufacturing.mountDefaults.placing);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), []);
  const size = result?.material.size ?? { x: 100, y: 60, z: 10 };
  const origin = result?.material.origin ?? { x: 0, y: 0, z: 0 };
  useEffect(() => {
    const axis = appearance.sectionAxis;
    const pos = appearance.sectionPos;
    if (axis === 'x') plane.set(new THREE.Vector3(-1, 0, 0), origin.x + size.x * pos);
    else if (axis === 'z') plane.set(new THREE.Vector3(0, 0, -1), origin.z + size.z * pos);
    else plane.set(new THREE.Vector3(0, -1, 0), origin.y + size.y * pos);
  }, [appearance.sectionAxis, appearance.sectionPos, plane, size.x, size.y, size.z, origin.x, origin.y, origin.z]);
  const show = appearance.show;
  const clip = appearance.section ? [plane] : [];
  const cx = origin.x + size.x / 2;
  const cy = origin.y + size.y / 2;
  const floorZ = result?.nominal.floorZ ?? result?.nominal.bottomThickness ?? 1;
  const designZ = floorZ + (result?.nominal.channelDepth ?? 6) + 0.6;

  return (
    <group>
      {/* Layer 1 — Design paths */}
      {show.design !== false &&
        drawing?.paths.map((path) => (
          <PathLine
            key={path.id}
            points={path.points}
            closed={path.closed}
            z={designZ}
            color={appearance.ledOn ? '#9eb0c2' : '#6fc4b6'}
          />
        ))}

      {/* Layer 2 + 3 — Physical meshes with light materials */}
      {(result?.meshes ?? []).map((mesh) => {
        if (mesh.role === 'channel' || mesh.role === 'part') {
          if (!show.channel || (mesh.role === 'part' && !show.parts)) return null;
        }
        if (mesh.role === 'cover' && !show.cover) return null;
        if (mesh.role === 'tunnel' && !show.tunnels) return null;
        if (mesh.role === 'bridge' && !show.bridges) return null;
        if (mesh.role === 'marker' && !show.mounts) return null;
        if ((mesh.role === 'led' || mesh.role === 'chip') && !show.led) return null;
        if (mesh.role === 'silicone' && !show.silicone) return null;
        // Product lit view: hide discrete chips under diffuser unless dotted LEDs is on.
        if (
          mesh.role === 'chip' &&
          appearance.ledOn &&
          show.silicone &&
          !appearance.dotted &&
          (appearance.presentation ?? 'product') === 'product'
        ) {
          return null;
        }
        const zLift = appearance.exploded
          ? mesh.role === 'cover'
            ? 18
            : mesh.role === 'silicone'
              ? 14
              : mesh.role === 'chip'
                ? 9
                : mesh.role === 'led'
                  ? 7
                  : 0
          : 0;
        return (
          <group key={mesh.id}>
            <Solid
              mesh={mesh}
              wireframe={appearance.wireframe}
              color={mesh.role === 'channel' || mesh.role === 'part' ? appearance.channel : mesh.color || appearance.channel}
              finish={appearance.channelFinish}
              role={mesh.role}
              meshId={mesh.id}
              surfaceMode={appearance.surfaceMode ?? 'cad'}
              led={appearance.led}
              ledOn={appearance.ledOn}
              brightness={appearance.brightness}
              glowIntensity={appearance.glowIntensity}
              clipping={clip}
              position={[0, 0, zLift]}
              onClick={placing && (mesh.role === 'channel' || mesh.role === 'part') ? (point) => useProject.getState().addMount(point.x, point.y) : undefined}
            />
            {/* Soft glow shell — visual only, never exported */}
            {mesh.role === 'silicone' && appearance.ledOn && appearance.glowIntensity > 0.08 && !appearance.wireframe && (
              <Solid
                mesh={mesh}
                wireframe={false}
                color={appearance.led}
                finish="clear"
                role="glow"
                meshId={mesh.id}
                surfaceMode={appearance.surfaceMode ?? 'cad'}
                led={appearance.led}
                ledOn
                brightness={appearance.brightness}
                glowIntensity={appearance.glowIntensity}
                clipping={clip}
                position={[0, 0, zLift]}
                scale={1.025}
              />
            )}
          </group>
        );
      })}

      {appearance.ledOn && show.silicone && (
        <>
          <pointLight
            position={[cx, cy, floorZ + (result?.nominal.channelDepth ?? 6) * 0.55]}
            intensity={appearance.brightness * Math.max(0.25, appearance.glowIntensity) * 7.5}
            distance={Math.max(80, size.x * 0.85)}
            color={appearance.led}
            decay={2}
          />
          <pointLight
            position={[cx, cy, size.z + 8]}
            intensity={appearance.brightness * Math.max(0.2, appearance.glowIntensity) * 4.5}
            distance={Math.max(140, size.x * 1.1)}
            color={appearance.led}
            decay={2}
          />
        </>
      )}
    </group>
  );
}

function PathLine({ points, closed, z, color }: { points: { x: number; y: number }[]; closed: boolean; z: number; color: string }) {
  const pts = useMemo(() => {
    const list = points.map((p) => new THREE.Vector3(p.x, p.y, z));
    if (closed && points.length > 1) list.push(new THREE.Vector3(points[0].x, points[0].y, z));
    return list;
  }, [points, closed, z]);
  if (pts.length < 2) return null;
  return <Line points={pts} color={color} lineWidth={1.5} />;
}

function Solid({
  mesh,
  color,
  wireframe,
  finish,
  role,
  meshId,
  surfaceMode = 'cad',
  led,
  ledOn,
  brightness,
  glowIntensity = 1,
  clipping,
  position,
  onClick,
  scale = 1,
}: {
  mesh: ResultMesh;
  color: string;
  wireframe: boolean;
  finish: 'matte' | 'satin' | 'clear';
  role: ResultMesh['role'] | 'glow';
  meshId?: string;
  surfaceMode?: SurfaceMode;
  led: string;
  ledOn: boolean;
  brightness: number;
  glowIntensity?: number;
  clipping: THREE.Plane[];
  position: [number, number, number];
  onClick?: (point: THREE.Vector3) => void;
  scale?: number;
}) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geo.computeVertexNormals();
    // Z-aligned UVs so FDM layer maps follow print height without authored UVs.
    const pos = geo.getAttribute('position');
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.04 + pos.getY(i) * 0.04;
      uvs[i * 2 + 1] = pos.getZ(i) * 4.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }, [mesh]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const center = useMemo(() => {
    const pos = mesh.positions;
    if (!pos.length) return new THREE.Vector3();
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      minX = Math.min(minX, pos[i]);
      maxX = Math.max(maxX, pos[i]);
      minY = Math.min(minY, pos[i + 1]);
      maxY = Math.max(maxY, pos[i + 1]);
      minZ = Math.min(minZ, pos[i + 2]);
      maxZ = Math.max(maxZ, pos[i + 2]);
    }
    return new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
  }, [mesh]);

  const look = resolveNeonLook(led);
  const isSilicone = role === 'silicone';
  const isLed = role === 'led';
  const isChip = role === 'chip';
  const isGlow = role === 'glow';
  const lit = ledOn && (isSilicone || isLed || isChip || isGlow);
  const glow = brightness * glowIntensity;

  let materialColor = color;
  let emissive = '#000000';
  let emissiveIntensity = 0;
  let opacity = 1;
  let roughness = finish === 'matte' ? 0.88 : finish === 'clear' ? 0.2 : 0.5;
  let metalness = 0.02;
  let toneMapped = true;

  if (isGlow) {
    // Soft corona only — avoid blown-out neon lines.
    materialColor = look.glow;
    emissive = look.glow;
    emissiveIntensity = glow * 1.15;
    opacity = 0.18;
    roughness = 0.35;
    toneMapped = false;
  } else if (isSilicone) {
    // Gen1 solid tube stays denser; Gen2 diffuser stays more see-through when unlit so PCB/chips read.
    const isDiffuser = meshId === 'silicone';
    materialColor = lit ? led : look.off;
    emissive = lit ? look.glow : '#d8dde4';
    emissiveIntensity = lit ? Math.max(0.95, glow * 1.35) : 0.04;
    opacity = lit ? (isDiffuser ? 0.78 : 0.88) : isDiffuser ? 0.42 : 0.92;
    roughness = lit ? 0.32 : 0.62;
    metalness = 0;
    toneMapped = !lit;
  } else if (isChip) {
    // Unlit: cream SMD package + phosphor window. Lit: package becomes the emitter.
    materialColor = lit ? look.glow : '#E8E4D8';
    emissive = lit ? look.glow : '#C8B896';
    emissiveIntensity = lit ? Math.max(2.2, glow * 2.8) : 0.08;
    opacity = 1;
    roughness = lit ? 0.18 : 0.48;
    metalness = lit ? 0 : 0.04;
    toneMapped = !lit;
  } else if (isLed) {
    // FR4 / solder-mask PCB — always a circuit board, never a glowing tube.
    materialColor = '#1B2A22';
    emissive = '#000000';
    emissiveIntensity = 0;
    opacity = 1;
    roughness = 0.86;
    metalness = 0.14;
    toneMapped = true;
  } else if (role === 'tunnel') {
    opacity = 0.35;
  } else if (finish === 'clear' && (role === 'channel' || role === 'part')) {
    opacity = 0.42;
  } else if (role === 'channel' || role === 'part') {
    // CAD: clean technical plastic. Printed: FDM grain via layer roughness map.
    materialColor = color || '#141414';
    if (surfaceMode === 'printed') {
      roughness = finish === 'matte' ? 0.92 : finish === 'satin' ? 0.7 : 0.45;
      metalness = 0.02;
    } else {
      roughness = finish === 'matte' ? 0.78 : finish === 'satin' ? 0.48 : 0.28;
      metalness = finish === 'satin' ? 0.04 : 0.01;
    }
  } else if (role === 'cover') {
    materialColor = '#c5d0da';
    opacity = 0.5;
    roughness = 0.35;
  }

  const printedChannel = surfaceMode === 'printed' && (role === 'channel' || role === 'part') && !wireframe;
  const material = (
    <meshStandardMaterial
      color={materialColor}
      emissive={emissive}
      emissiveIntensity={emissiveIntensity}
      roughness={roughness}
      metalness={metalness}
      wireframe={wireframe}
      transparent={opacity < 1}
      opacity={opacity}
      side={THREE.DoubleSide}
      clippingPlanes={clipping}
      depthWrite={!isGlow}
      toneMapped={toneMapped}
      roughnessMap={printedChannel ? fdmLayerTexture() : undefined}
      bumpMap={printedChannel ? fdmLayerTexture() : undefined}
      bumpScale={printedChannel ? 0.12 : 0}
    />
  );

  if (Math.abs(scale - 1) > 1e-4) {
    return (
      <group position={[position[0] + center.x, position[1] + center.y, position[2] + center.z]} scale={scale}>
        <mesh geometry={geometry} position={[-center.x, -center.y, -center.z]} onClick={(event) => {
          if (!onClick) return;
          event.stopPropagation();
          onClick(event.point);
        }}>
          {material}
        </mesh>
      </group>
    );
  }

  return (
    <mesh
      geometry={geometry}
      position={position}
      onClick={(event) => {
        if (!onClick) return;
        event.stopPropagation();
        onClick(event.point);
      }}
    >
      {material}
    </mesh>
  );
}

function CameraRig() {
  const view = useProject((state) => state.appearance.view);
  const fitNonce = useProject((state) => state.appearance.fitNonce);
  const result = useProject((state) => state.result);
  const drawing = useProject((state) => state.drawing);
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    let size = result?.material.size ?? { x: 120, y: 70, z: 12 };
    let origin = result?.material.origin ?? { x: 0, y: 0, z: 0 };
    if ((!result || size.x < 1) && drawing && drawing.width > 0) {
      size = { x: Math.max(20, drawing.width), y: Math.max(20, drawing.height), z: 12 };
      origin = { x: 0, y: 0, z: 0 };
    }
    const cx = origin.x + size.x / 2;
    const cy = origin.y + size.y / 2;
    const cz = origin.z + size.z / 2;
    const span = Math.max(size.x, size.y, 40);
    const dist = span * 1.35;
    const positions = {
      top: [cx, cy, dist],
      front: [cx, cy - dist, cz],
      back: [cx, cy + dist, cz],
      side: [cx + dist, cy, cz],
      iso: [cx + dist * 0.8, cy - dist * 0.9, dist * 0.75],
    } as const;
    const next = positions[view];
    camera.up.set(0, 0, 1);
    camera.position.set(next[0], next[1], next[2]);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const ortho = camera as THREE.OrthographicCamera;
      ortho.zoom = 280 / span;
      ortho.updateProjectionMatrix();
    }
    camera.lookAt(cx, cy, cz);
    controls?.target.set(cx, cy, cz);
    controls?.update();
  }, [view, fitNonce, result, drawing, camera, controls]);
  return null;
}
