import { Html, Line, OrbitControls, Text } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import * as THREE from 'three';
import { resolveNeonLook } from '../controls/NeonColors';
import type { ResultMesh } from '../../geometry/modelTypes';
import { useT } from '../../i18n/useT';
import { EMPTY_ARRAY } from '../../state/emptyRefs';
import { activePrinter, useProject } from '../../state/store';
import { THEMES } from '../../theme/themes';
import { continuousLitParams, type SurfaceMode } from '../../types/project';
import { AdaptiveBloom } from './AdaptiveBloom';
import { BridgeBars } from './BridgeBars';
import { LightDock } from './LightDock';
import { ScreenshotCapture } from './ScreenshotCapture';
import { TunnelGuides } from './TunnelGuides';
import { ViewCube } from './ViewCube';

/** Stable no-op so React doesn't thrash mesh.raycast every render. */
const noopRaycast = () => {};

/** Shared empty clip list — fresh `[]` every render defeats memo(Solid). */
const EMPTY_CLIP: THREE.Plane[] = [];

type SolidPickMode = 'mount' | 'paint' | null;

function isLitMeshRole(role: ResultMesh['role'] | 'glow'): boolean {
  return role === 'silicone' || role === 'led' || role === 'chip' || role === 'glow';
}

/** Compare Solid props without treating fresh onClick closures as changes. */
function solidPropsEqual(
  prev: {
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
    productShot?: boolean;
    clipping: THREE.Plane[];
    position: [number, number, number];
    pickMode?: SolidPickMode;
    pathId?: string | null;
    scale?: number;
    transparentHoles?: boolean;
    selected?: boolean;
    blockPick?: boolean;
  },
  next: typeof prev,
): boolean {
  if (prev.mesh.id !== next.mesh.id) return false;
  if (prev.mesh.positions !== next.mesh.positions) return false;
  if (prev.mesh.indices !== next.mesh.indices) return false;
  if (prev.color !== next.color) return false;
  if (prev.wireframe !== next.wireframe) return false;
  if (prev.finish !== next.finish) return false;
  if (prev.role !== next.role) return false;
  if (prev.meshId !== next.meshId) return false;
  if (prev.surfaceMode !== next.surfaceMode) return false;
  if (prev.selected !== next.selected) return false;
  if (prev.blockPick !== next.blockPick) return false;
  if (prev.transparentHoles !== next.transparentHoles) return false;
  if ((prev.scale ?? 1) !== (next.scale ?? 1)) return false;
  if (prev.pickMode !== next.pickMode) return false;
  if (prev.pathId !== next.pathId) return false;
  if (
    prev.position[0] !== next.position[0] ||
    prev.position[1] !== next.position[1] ||
    prev.position[2] !== next.position[2]
  ) {
    return false;
  }
  if (prev.clipping !== next.clipping) {
    if (prev.clipping.length !== next.clipping.length) return false;
    for (let i = 0; i < prev.clipping.length; i++) {
      if (prev.clipping[i] !== next.clipping[i]) return false;
    }
  }
  // Brightness / glow / LED only affect lit roles — skip thrashing channel/part/cover meshes.
  if (isLitMeshRole(prev.role) || isLitMeshRole(next.role)) {
    if (prev.led !== next.led) return false;
    if (prev.ledOn !== next.ledOn) return false;
    if (prev.brightness !== next.brightness) return false;
    if ((prev.glowIntensity ?? 1) !== (next.glowIntensity ?? 1)) return false;
    if (!!prev.productShot !== !!next.productShot) return false;
  }
  return true;
}

/**
 * Live tool check — Canvas children often miss Zustand re-renders, so Orbit
 * mode must be read from getState() at raycast time, not from a stale prop.
 */
function cadMeshRaycast(this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
  const s = useProject.getState();
  if (s.uiTool === 'orbit') return;
  THREE.Mesh.prototype.raycast.call(this, raycaster, intersects);
}

/** Apply ACES exposure without remounting Canvas when lit level changes. */
function ToneExposure({ value }: { value: number }) {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMappingExposure = value;
  }, [gl, value]);
  return null;
}

/**
 * Live: transparent clear so CSS brand tiles show under the solid.
 * Screenshots: opaque studio clear (no watermark bleed into the PNG).
 */
function ClearColorSync({ color, opaque }: { color: string; opaque: boolean }) {
  const { gl, invalidate, scene } = useThree();
  const parsed = useMemo(() => new THREE.Color(color), [color]);
  useEffect(() => {
    if (opaque) {
      scene.background = parsed;
      gl.setClearColor(parsed, 1);
      gl.setClearAlpha(1);
    } else {
      scene.background = null;
      gl.setClearColor(parsed, 0);
      gl.setClearAlpha(0);
    }
    invalidate();
  }, [gl, parsed, opaque, scene, invalidate]);
  return null;
}

/**
 * One-shot wake for demand frameloop: mark root active, bind live store, paint once.
 * Do NOT force frameloop="always" or interval invalidate — that froze Chrome ("page not responding").
 */
function RenderLoopGuard() {
  const get = useThree((s) => s.get);
  const set = useThree((s) => s.set);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    set((s) => ({ internal: { ...s.internal, active: true } }));
    (globalThis as unknown as { __neonmatikR3F?: ReturnType<typeof get> }).__neonmatikR3F = get();
    gl.render(scene, camera);
    invalidate();
  }, [get, set, invalidate, gl, scene, camera]);

  return null;
}

/** Adaptive pixel ratio: sharp on desktop, lighter on weak/mobile GPUs. */
function useViewportDpr(): [number, number] {
  return useMemo(() => {
    if (typeof window === 'undefined') return [1, 1];
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const weak = cores <= 4 || (typeof mem === 'number' && mem > 0 && mem <= 4);
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (weak || touch) return [1, 1];
    return [1, Math.min(1.5, window.devicePixelRatio || 1)];
  }, []);
}

/** Demand-loop wake on orbit/pan/zoom — damping keeps invalidating until settle; bloom stays mounted. */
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
  // Granular store picks — whole `appearance` / `manufacturing` objects re-render the Canvas on every brightness tick.
  const result = useProject((state) => state.result);
  const status = useProject((state) => state.status);
  const buildError = useProject((state) => state.error);
  const placing = useProject((state) => state.manufacturing.mountDefaults.placing);
  const bridgePlacing = useProject((state) => state.manufacturing.bridges.placing);
  const bridgeThickness = useProject((state) => state.manufacturing.bridges.thickness);
  const paintByPath = useProject((state) => state.manufacturing.paintByPath);
  const uiTool = useProject((state) => state.uiTool);
  const drawing = useProject((state) => state.drawing);
  const selectedPathId = useProject((state) => state.selectedPathId);
  const posePreview = useProject((state) => state.posePreview);
  const screenshotClean = useProject((state) => state.screenshotClean);
  const cutAxis = useProject((state) => state.cutAxis);
  const generation = useProject((state) => state.generation);
  const bodyStyle = useProject((state) => state.bodyStyle ?? 'channel');
  const setGeneration = useProject((state) => state.setGeneration);
  const uiTheme = useProject((state) => state.uiTheme);
  const ledOn = useProject((state) => state.appearance.ledOn);
  const brightness = useProject((state) => state.appearance.brightness);
  const glowIntensity = useProject((state) => state.appearance.glowIntensity);
  const view = useProject((state) => state.appearance.view);
  const fitNonce = useProject((state) => state.appearance.fitNonce);
  const presentation = useProject((state) => state.appearance.presentation ?? 'product');
  const background = useProject((state) => state.appearance.background);
  const appearance = useProject((state) => state.appearance);

  const tunnelPlacing = useProject((state) => state.manufacturing.wiring.placing);
  const canOrbit =
    uiTool !== 'bridge' &&
    uiTool !== 'tunnel' &&
    uiTool !== 'hole' &&
    uiTool !== 'cut' &&
    uiTool !== 'pin' &&
    !placing &&
    !bridgePlacing &&
    !tunnelPlacing;
  const mouseButtons = useMemo(
    () => ({
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }),
    [],
  );

  const empty = !result?.meshes?.length;
  const studio = background === 'studio' || presentation === 'product';
  const themeVars = THEMES[uiTheme].vars;
  const bg = ledOn
    ? studio
      ? themeVars['--chrome-top']
      : themeVars['--panel']
    : studio
      ? themeVars['--bg']
      : themeVars['--surface'];
  const litPreset = continuousLitParams({ ledOn, brightness, glowIntensity });
  const gridMajor = ledOn ? themeVars['--grid-major-led'] : themeVars['--grid-major'];
  const gridMinor = ledOn ? themeVars['--grid-minor-led'] : themeVars['--grid-minor'];
  const showGrid =
    !screenshotClean &&
    (background === 'grid' || presentation === 'manufacturing' || presentation === 'exploded');
  const dpr = useViewportDpr();
  const bloomIntensity = brightness * glowIntensity * (screenshotClean ? 1.1 : 0.85);
  const measureLabel = result?.material
    ? `${result.material.size.x.toFixed(1)} × ${result.material.size.y.toFixed(1)} × ${result.material.size.z.toFixed(1)} mm`
    : t('noSolid');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const state = useProject.getState();
      if (!state.selectedBridgeId && !state.selectedMountId) return;
      event.preventDefault();
      state.deleteSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Only wake the canvas when something that actually changes pixels lands — not on canOrbit toggles alone.
  useEffect(() => {
    const r3f = (globalThis as unknown as { __neonmatikR3F?: { invalidate: () => void } }).__neonmatikR3F;
    r3f?.invalidate();
  }, [result, status, view, fitNonce, ledOn, brightness, glowIntensity, bg, screenshotClean]);

  return (
    <div
      className={`viewport ${placing || bridgePlacing || tunnelPlacing ? 'placing' : ''} ${uiTool === 'select' ? 'tool-select' : ''}`}
      style={{ background: bg }}
    >
      <div className="viewport-brand-mark" aria-hidden />
      <div className="view-chrome">
        <div className="view-chrome-left" />
        <div className="view-chrome-right">
          <LightDock />
          <ViewCube />
          <div className="measure">{measureLabel}</div>
        </div>
      </div>
      {empty && (
        <div className="viewport-empty" role="status">
          {status === 'building'
            ? t('building')
            : status === 'error'
              ? buildError || t('fault')
              : t('noSolidHint')}
        </div>
      )}
      {bodyStyle !== 'art' && (
        <div className="viewport-gen-rail" role="group" aria-label={t('generation')}>
          <button type="button" className={generation === 1 ? 'on' : ''} onClick={() => setGeneration(1)} title={t('gen1')}>
            1
          </button>
          <button type="button" className={generation === 2 ? 'on' : ''} onClick={() => setGeneration(2)} title={t('gen2')}>
            2
          </button>
        </div>
      )}
      <Canvas
        key="viewport-live-v1"
        dpr={dpr}
        camera={{ position: [180, -220, 140], fov: 35, up: [0, 0, 1], near: 0.1, far: 8000 }}
        gl={{
          // Alpha true so brand watermark tiles remain visible through empty pixels.
          alpha: true,
          antialias: false,
          powerPreference: 'high-performance',
          // false = big orbit win on Apple Silicon WebGL. Screenshots capture after-render (priority -1).
          preserveDrawingBuffer: false,
          localClippingEnabled: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        // Demand loop — continuous always-rAF froze MacBooks ("Sayfa yanıt vermiyor").
        frameloop="demand"
        onCreated={(state) => {
          state.camera.up.set(0, 0, 1);
          state.gl.setPixelRatio(Math.min(dpr[1], window.devicePixelRatio || 1));
          state.scene.background = null;
          state.gl.setClearColor(new THREE.Color(bg), 0);
          state.gl.setClearAlpha(0);
          state.setFrameloop('demand');
          (globalThis as unknown as { __neonmatikR3F?: typeof state }).__neonmatikR3F = state;
          state.invalidate();
          requestAnimationFrame(() => {
            state.gl.render(state.scene, state.camera);
            state.invalidate();
          });
        }}
        onPointerMissed={() => {
          useProject.getState().selectBridge(null);
          useProject.getState().selectMount(null);
          useProject.getState().selectPath(null);
        }}
      >
        <ToneExposure value={screenshotClean ? litPreset.exposure * 1.05 : litPreset.exposure} />
        <ClearColorSync color={screenshotClean ? '#0b0d11' : bg} opaque={false} />
        <RenderLoopGuard />
        {/* Product PNGs: enough fill for the channel, not so much that neon emissive clips to white. */}
        <ambientLight intensity={screenshotClean ? (ledOn ? 0.28 : 0.5) : ledOn ? 0.22 : 0.48} />
        <hemisphereLight
          args={['#c5d0dc', '#10141a', screenshotClean ? (ledOn ? 0.3 : 0.5) : ledOn ? 0.2 : 0.48]}
        />
        <directionalLight
          position={[90, -70, 140]}
          intensity={screenshotClean ? (ledOn ? 0.55 : 0.95) : ledOn ? 0.45 : 0.85}
          castShadow={false}
        />
        <directionalLight
          position={[-70, 50, 90]}
          intensity={screenshotClean ? (ledOn ? 0.2 : 0.4) : ledOn ? 0.18 : 0.35}
        />
        {showGrid && (
          <gridHelper args={[600, 40, gridMajor, gridMinor]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.05]} />
        )}
        <Scene
          result={result}
          appearance={appearance}
          drawing={drawing}
          placing={placing}
          paintByPath={paintByPath}
          selectedPathId={selectedPathId}
          posePreview={posePreview}
          screenshotClean={screenshotClean}
          bridgeThickness={bridgeThickness}
          uiTool={uiTool}
          cutAxis={cutAxis}
        />
        <OrbitControlsLive
          makeDefault
          enableDamping
          // Faster settle → fewer bloom multipass frames while the camera coasts.
          dampingFactor={0.14}
          enableRotate={canOrbit}
          enablePan
          enableZoom
          rotateSpeed={0.85}
          zoomSpeed={1.05}
          panSpeed={0.9}
          minPolarAngle={0}
          maxPolarAngle={Math.PI}
          minDistance={20}
          maxDistance={4000}
          mouseButtons={mouseButtons}
          touches={{
            ONE: THREE.TOUCH.ROTATE,
            TWO: THREE.TOUCH.DOLLY_PAN,
          }}
        />
        <ProjectionCamera />
        <CameraRig />
        <RenderKick
          meshRevision={
            result?.meshes?.length
              ? `${result.meshes.length}:${result.meshes[0]?.id}:${fitNonce}:${view}`
              : `0:${fitNonce}`
          }
        />
        <ScreenshotCapture />
        <SelectionMissClear />
        {/* Product shots keep bloom (parıldama); beauty mode raises threshold so channel plastic stays solid. */}
        <AdaptiveBloom
          enabled={ledOn}
          beauty={screenshotClean}
          intensity={bloomIntensity}
        />
      </Canvas>
    </div>
  );
}

function Scene({
  result,
  appearance,
  drawing,
  placing,
  paintByPath,
  selectedPathId,
  posePreview,
  screenshotClean,
  bridgeThickness,
  uiTool,
  cutAxis,
}: {
  result: ReturnType<typeof useProject.getState>['result'];
  appearance: ReturnType<typeof useProject.getState>['appearance'];
  drawing: ReturnType<typeof useProject.getState>['drawing'];
  placing: boolean;
  paintByPath: boolean;
  selectedPathId: string | null;
  posePreview: ReturnType<typeof useProject.getState>['posePreview'];
  screenshotClean: boolean;
  bridgeThickness: number;
  uiTool: ReturnType<typeof useProject.getState>['uiTool'];
  cutAxis: 'x' | 'y';
}) {
  const litPreset = continuousLitParams(appearance);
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
  const clip = appearance.section ? [plane] : EMPTY_CLIP;
  const cx = origin.x + size.x / 2;
  const cy = origin.y + size.y / 2;
  const floorZ = result?.nominal.floorZ ?? result?.nominal.bottomThickness ?? 1;
  const designZ = floorZ + (result?.nominal.channelDepth ?? 6) + 0.6;
  // Preview matches CAD: bar lives in the floor slab, top never reaches neon start (floorZ).
  const bridgeThick = Math.min(Math.max(0.6, bridgeThickness), Math.max(0.6, floorZ - 0.15));
  const bridgeZ = floorZ - bridgeThick / 2;
  const preview = posePreview ?? { x: 0, y: 0, z: 0 };

  return (
    <>
    <group position={[preview.x, preview.y, preview.z]}>
      {/* Layer 1 — Design paths (CAD overlay; hidden in product screenshots) */}
      {!screenshotClean &&
        show.design !== false &&
        drawing?.paths.map((path) => (
          <PathLine
            key={path.id}
            points={path.points}
            closed={path.closed}
            z={designZ}
            color={
              (paintByPath && appearance.pathColors?.[path.id]) ||
              (selectedPathId === path.id ? '#ff7a59' : appearance.ledOn ? '#9eb0c2' : '#6fc4b6')
            }
          />
        ))}

      {!screenshotClean &&
        appearance.showBendMarkers !== false &&
        drawing?.tightBends?.map((bend, index) => (
          <mesh key={`bend-${bend.path}-${index}`} position={[bend.x, bend.y, designZ + 0.4]}>
            <sphereGeometry args={[1.1, 12, 12]} />
            <meshStandardMaterial color="#e85d4c" emissive="#e85d4c" emissiveIntensity={0.35} roughness={0.45} />
          </mesh>
        ))}

      {!screenshotClean && (appearance.bedMode ?? 'modelo') === 'bed' && <PrinterBedOutline />}

      {/* Cotas + product screenshots: W×H bake into WebGL (drei Text, not CSS Html). */}
      {(screenshotClean ||
        appearance.viewLayout === 'cotas' ||
        appearance.viewLayout === '2d') &&
        result?.material && (
          <DimensionOverlay
            origin={origin}
            size={size}
            z={designZ + Math.max(1.2, size.z + 0.6)}
          />
        )}

      {!screenshotClean && result?.material && (
        <CutPlanesOverlay origin={origin} size={size} z={designZ + 1.2} />
      )}
      {!screenshotClean && result?.material && (
        <CutPinPickLayer
          origin={origin}
          size={size}
          z={designZ + 1.4}
          cutAxis={cutAxis}
          uiTool={uiTool}
        />
      )}

      {!screenshotClean && show.mounts !== false && (
        <MountHandles
          z={(result?.nominal.outerHeight ?? 12) + designZ + 6}
          placing={placing}
          pickable={uiTool === 'select' || uiTool === 'hole' || placing}
        />
      )}
      {!screenshotClean && placing && show.mounts !== false && <HoleCandidates z={designZ + 1.6} />}
      <BridgeBars z={bridgeZ} thickness={bridgeThick} />
      {!screenshotClean && (
        <TunnelGuides z={designZ + Math.max(0.6, (result?.nominal.bottomThickness ?? 1.2) * 0.5)} />
      )}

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
        // Paint mode off → every NeonFlex uses the single global LED color.
        const pathLed =
          paintByPath && mesh.pathId && appearance.pathColors?.[mesh.pathId]
            ? appearance.pathColors[mesh.pathId]!
            : appearance.led;
        const pathSelected = paintByPath && !!mesh.pathId && mesh.pathId === selectedPathId;
        const paintPick =
          paintByPath &&
          !!mesh.pathId &&
          (mesh.role === 'silicone' || mesh.role === 'chip' || mesh.role === 'led');
        const mountPick = placing && (mesh.role === 'channel' || mesh.role === 'part');
        const pickMode: SolidPickMode = mountPick ? 'mount' : paintPick ? 'paint' : null;
        // Paint: channel must not cover NeonFlex. Orbit is gated inside cadMeshRaycast.
        const blockPick =
          paintByPath && (mesh.role === 'channel' || mesh.role === 'part' || mesh.role === 'cover');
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
              led={pathLed}
              ledOn={appearance.ledOn}
              brightness={appearance.brightness * (pathSelected ? 1.15 : 1)}
              glowIntensity={appearance.glowIntensity * (pathSelected ? 1.25 : 1)}
              productShot={false}
              clipping={clip}
              position={[0, 0, zLift]}
              transparentHoles={appearance.transparentHoles}
              selected={pathSelected}
              blockPick={blockPick}
              pickMode={pickMode}
              pathId={mesh.pathId ?? null}
            />
          </group>
        );
      })}

      {appearance.ledOn && show.silicone && litPreset.pointMul > 0 && (
        <pointLight
          position={[cx, cy, size.z + 8]}
          intensity={
            appearance.brightness *
            Math.max(0.35, appearance.glowIntensity) *
            litPreset.pointMul *
            (screenshotClean ? 1.05 : 1)
          }
          distance={Math.max(160, size.x * 1.15)}
          color={appearance.led}
          decay={2}
        />
      )}
    </group>
    {!screenshotClean && uiTool === 'select' && (
      <MoveGizmo
        origin={origin}
        size={size}
        zBase={designZ + (result?.nominal.outerHeight ?? 10) + 4}
      />
    )}
    </>
  );
}

const PathLine = memo(function PathLine({
  points,
  closed,
  z,
  color,
}: {
  points: { x: number; y: number }[];
  closed: boolean;
  z: number;
  color: string;
}) {
  const pts = useMemo(() => {
    const list = points.map((p) => new THREE.Vector3(p.x, p.y, z));
    if (closed && points.length > 1) list.push(new THREE.Vector3(points[0].x, points[0].y, z));
    return list;
  }, [points, closed, z]);
  if (pts.length < 2) return null;
  return <Line points={pts} color={color} lineWidth={1.5} />;
});

/** Print bed footprint only — no nozzle / printer branding, size from user bed settings. */
function PrinterBedOutline() {
  const printer = useProject((state) => activePrinter(state));
  const x = printer?.x ?? 220;
  const y = printer?.y ?? 220;
  const pts = useMemo(
    () => [
      new THREE.Vector3(0, 0, -0.15),
      new THREE.Vector3(x, 0, -0.15),
      new THREE.Vector3(x, y, -0.15),
      new THREE.Vector3(0, y, -0.15),
      new THREE.Vector3(0, 0, -0.15),
    ],
    [x, y],
  );
  return (
    <group>
      <mesh position={[x / 2, y / 2, -0.35]} rotation={[0, 0, 0]}>
        <planeGeometry args={[x, y]} />
        <meshBasicMaterial color="#4a6fa5" transparent opacity={0.18} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <Line points={pts} color="#7eb6ff" lineWidth={2} dashed dashSize={5} gapSize={3} />
      <Html position={[x / 2, -8, 0]} center style={{ pointerEvents: 'none' }}>
        <div className="dim-label">{`${x.toFixed(0)} × ${y.toFixed(0)} mm`}</div>
      </Html>
    </group>
  );
}

/** Shared unit box — DimSeg only scales/rotates; avoids allocating geometry every overlay render. */
const DIM_BOX = new THREE.BoxGeometry(1, 1, 1);
const dimMatCache = new Map<string, THREE.MeshBasicMaterial>();
function dimMaterial(color: string) {
  let mat = dimMatCache.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, depthTest: false });
    dimMatCache.set(color, mat);
  }
  return mat;
}

/** Solid XY segment — mesh boxes survive bloom/DPR better than drei Line in product PNGs. */
function DimSeg({
  ax,
  ay,
  bx,
  by,
  z,
  color,
  thick = 0.55,
}: {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  z: number;
  color: string;
  thick?: number;
}) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return null;
  const angle = Math.atan2(dy, dx);
  return (
    <mesh
      geometry={DIM_BOX}
      material={dimMaterial(color)}
      position={[(ax + bx) / 2, (ay + by) / 2, z]}
      rotation={[0, 0, angle]}
      scale={[len, thick, thick * 0.35]}
      renderOrder={18}
      raycast={noopRaycast}
    />
  );
}

/** Width × height on the sign plane (XY). Text is WebGL so it bakes into screenshots. */
function DimensionOverlay({
  origin,
  size,
  z,
}: {
  origin: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  z: number;
}) {
  const x0 = origin.x;
  const y0 = origin.y;
  const x1 = origin.x + size.x;
  const y1 = origin.y + size.y;
  const span = Math.max(size.x, size.y, 40);
  const pad = Math.max(12, Math.min(32, span * 0.07));
  const tick = Math.max(4, Math.min(9, pad * 0.45));
  const fontSize = Math.max(5, Math.min(12, span * 0.048));
  const labelGap = fontSize * 1.35;
  const color = '#f5c84a';
  const outline = '#0b0d11';
  const zLine = z + 0.2;

  const wLabel = `${size.x.toFixed(1)} mm`;
  const hLabel = `${size.y.toFixed(1)} mm`;

  return (
    <group>
      <DimSeg ax={x0} ay={y0} bx={x0} by={y0 - pad} z={zLine} color={color} thick={0.4} />
      <DimSeg ax={x1} ay={y0} bx={x1} by={y0 - pad} z={zLine} color={color} thick={0.4} />
      <DimSeg ax={x0} ay={y0 - pad} bx={x1} by={y0 - pad} z={zLine} color={color} thick={0.7} />
      <DimSeg ax={x0} ay={y0 - pad - tick / 2} bx={x0} by={y0 - pad + tick / 2} z={zLine} color={color} />
      <DimSeg ax={x1} ay={y0 - pad - tick / 2} bx={x1} by={y0 - pad + tick / 2} z={zLine} color={color} />
      <Text
        position={[(x0 + x1) / 2, y0 - pad - labelGap, zLine + 0.2]}
        fontSize={fontSize}
        color={color}
        anchorX="center"
        anchorY="middle"
        outlineWidth={fontSize * 0.1}
        outlineColor={outline}
        renderOrder={20}
        depthOffset={-2}
      >
        {wLabel}
      </Text>

      <DimSeg ax={x0} ay={y0} bx={x0 - pad} by={y0} z={zLine} color={color} thick={0.4} />
      <DimSeg ax={x0} ay={y1} bx={x0 - pad} by={y1} z={zLine} color={color} thick={0.4} />
      <DimSeg ax={x0 - pad} ay={y0} bx={x0 - pad} by={y1} z={zLine} color={color} thick={0.7} />
      <DimSeg ax={x0 - pad - tick / 2} ay={y0} bx={x0 - pad + tick / 2} by={y0} z={zLine} color={color} />
      <DimSeg ax={x0 - pad - tick / 2} ay={y1} bx={x0 - pad + tick / 2} by={y1} z={zLine} color={color} />
      {/* Sit in the extension gap (not outside the dim line) so landscape PNGs don't clip it. */}
      <Text
        position={[x0 - pad * 0.5, (y0 + y1) / 2, zLine + 0.25]}
        fontSize={fontSize}
        color={color}
        anchorX="center"
        anchorY="middle"
        outlineWidth={fontSize * 0.1}
        outlineColor={outline}
        renderOrder={20}
        depthOffset={-2}
      >
        {hLabel}
      </Text>
    </group>
  );
}

function CutPlanesOverlay({
  origin,
  size,
  z,
}: {
  origin: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  z: number;
}) {
  const cutsX = useProject((s) => s.manufacturing.split.cutsX);
  const cutsY = useProject((s) => s.manufacturing.split.cutsY);
  const pins = useProject((s) => s.manufacturing.split.pins ?? []);
  return (
    <group>
      {cutsX.map((cut) => (
        <Line
          key={`cx-${cut}`}
          points={[
            new THREE.Vector3(cut, origin.y - 4, z),
            new THREE.Vector3(cut, origin.y + size.y + 4, z),
          ]}
          color="#ff7a59"
          lineWidth={2}
        />
      ))}
      {cutsY.map((cut) => (
        <Line
          key={`cy-${cut}`}
          points={[
            new THREE.Vector3(origin.x - 4, cut, z),
            new THREE.Vector3(origin.x + size.x + 4, cut, z),
          ]}
          color="#ff7a59"
          lineWidth={2}
        />
      ))}
      {pins.map((pin, i) => (
        <mesh
          key={`pin-${i}`}
          position={pin.axis === 'x' ? [pin.cut, pin.along, z + 0.8] : [pin.along, pin.cut, z + 0.8]}
        >
          <sphereGeometry args={[1.4, 12, 12]} />
          <meshBasicMaterial color="#7ef0c0" />
        </mesh>
      ))}
    </group>
  );
}

function CutPinPickLayer({
  origin,
  size,
  z,
  cutAxis,
  uiTool,
}: {
  origin: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  z: number;
  cutAxis: 'x' | 'y';
  uiTool: ReturnType<typeof useProject.getState>['uiTool'];
}) {
  if (uiTool !== 'cut' && uiTool !== 'pin') return null;
  return (
    <mesh
      position={[origin.x + size.x / 2, origin.y + size.y / 2, z]}
      onClick={(event) => {
        event.stopPropagation();
        const { x, y } = event.point;
        if (uiTool === 'cut') useProject.getState().addCutAt(cutAxis, cutAxis === 'x' ? x : y);
        else useProject.getState().addPinAt(x, y);
      }}
    >
      <planeGeometry args={[Math.max(40, size.x + 48), Math.max(40, size.y + 48)]} />
      <meshBasicMaterial transparent opacity={0.001} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function proposeAnchorSpots(paths: readonly { points: { x: number; y: number }[]; closed: boolean }[]): { x: number; y: number }[] {
  const spots: { x: number; y: number }[] = [];
  for (const path of paths) {
    if (!path.points.length) continue;
    const ends = path.closed ? [path.points[0]] : [path.points[0], path.points[path.points.length - 1]];
    let cx = 0;
    let cy = 0;
    for (const p of path.points) {
      cx += p.x;
      cy += p.y;
    }
    cx /= path.points.length;
    cy /= path.points.length;
    for (const spot of [...ends, { x: cx, y: cy }]) {
      if (spots.some((s) => Math.hypot(s.x - spot.x, s.y - spot.y) < 12)) continue;
      spots.push(spot);
    }
  }
  return spots;
}

function HoleCandidates({ z }: { z: number }) {
  const paths = useProject((state) => state.drawing?.paths ?? EMPTY_ARRAY);
  const mounts = useProject((state) => state.manufacturing.mounts);
  const spots = useMemo(() => proposeAnchorSpots(paths), [paths]);
  if (!spots.length) return null;
  return (
    <group>
      {spots.map((spot, index) => {
        const taken = mounts.some((m) => Math.hypot(m.x - spot.x, m.y - spot.y) < 6);
        return (
          <mesh
            key={`cand-${index}`}
            position={[spot.x, spot.y, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={(event) => {
              event.stopPropagation();
              useProject.getState().toggleMountAt(spot.x, spot.y, 8);
            }}
          >
            <ringGeometry args={[taken ? 1.1 : 1.8, taken ? 2.4 : 2.8, 24]} />
            <meshBasicMaterial
              color={taken ? '#f0c040' : '#7eb6ff'}
              transparent
              opacity={taken ? 0.85 : 0.55}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function MoveGizmo({
  origin,
  size,
  zBase,
}: {
  origin: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
  zBase: number;
}) {
  const setPosePreview = useProject((state) => state.setPosePreview);
  const dragging = useRef<'x' | 'y' | 'z' | null>(null);
  const start = useRef({ pointer: 0, ox: 0, oy: 0, oz: 0 });
  const live = useRef({ x: 0, y: 0, z: 0 });
  const [, bump] = useState(0);
  const cx = origin.x + size.x / 2;
  const cy = origin.y + size.y / 2;
  const cz = zBase;
  const len = Math.max(24, Math.min(48, Math.max(size.x, size.y) * 0.16));

  const begin = (axis: 'x' | 'y' | 'z', event: { stopPropagation: () => void; point: THREE.Vector3 }) => {
    event.stopPropagation();
    const state = useProject.getState();
    dragging.current = axis;
    start.current = {
      pointer: axis === 'x' ? event.point.x : axis === 'y' ? event.point.y : event.point.z,
      ox: state.pathOptions.offsetX,
      oy: state.pathOptions.offsetY,
      oz: state.pathOptions.offsetZ ?? 0,
    };
    live.current = { x: 0, y: 0, z: 0 };
    bump((n) => n + 1);
  };

  const finish = () => {
    if (!dragging.current) return;
    dragging.current = null;
    const delta = live.current;
    const store = useProject.getState();
    store.setPosePreview(null);
    store.patchPath({
      offsetX: Math.round((start.current.ox + delta.x) * 10) / 10,
      offsetY: Math.round((start.current.oy + delta.y) * 10) / 10,
      offsetZ: Math.round((start.current.oz + delta.z) * 10) / 10,
    });
    bump((n) => n + 1);
  };

  return (
    <group position={[cx, cy, cz]}>
      {dragging.current && (
        <mesh
          onPointerMove={(event) => {
            const axis = dragging.current;
            if (!axis) return;
            event.stopPropagation();
            const now = axis === 'x' ? event.point.x : axis === 'y' ? event.point.y : event.point.z;
            const delta = Math.round((now - start.current.pointer) * 10) / 10;
            const next = {
              x: axis === 'x' ? delta : live.current.x,
              y: axis === 'y' ? delta : live.current.y,
              z: axis === 'z' ? delta : live.current.z,
            };
            live.current = next;
            setPosePreview(next);
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            finish();
          }}
        >
          <planeGeometry args={[12000, 12000]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <AxisHandle color="#e85d4c" direction={[1, 0, 0]} length={len} onPointerDown={(e) => begin('x', e)} />
      <AxisHandle color="#4caf50" direction={[0, 1, 0]} length={len} onPointerDown={(e) => begin('y', e)} />
      <AxisHandle color="#5b8def" direction={[0, 0, 1]} length={len} onPointerDown={(e) => begin('z', e)} />
    </group>
  );
}

function AxisHandle({
  color,
  direction,
  length,
  onPointerDown,
}: {
  color: string;
  direction: [number, number, number];
  length: number;
  onPointerDown: (event: { stopPropagation: () => void; point: THREE.Vector3 }) => void;
}) {
  const quat = useMemo(() => {
    const dir = new THREE.Vector3(...direction).normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  }, [direction]);
  return (
    <group quaternion={quat}>
      <mesh position={[0, length / 2, 0]} onPointerDown={onPointerDown}>
        <cylinderGeometry args={[0.9, 0.9, length, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
      </mesh>
      <mesh position={[0, length + 2.1, 0]} onPointerDown={onPointerDown}>
        <coneGeometry args={[2.2, 4.2, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
      </mesh>
    </group>
  );
}

function SelectionMissClear() {
  useEffect(() => {
    const onMiss = () => {
      const state = useProject.getState();
      if (state.selectedBridgeId || state.selectedMountId) {
        state.selectBridge(null);
        state.selectMount(null);
      }
    };
    // R3F canvas miss is handled below via a transparent catcher when needed;
    // also clear when Escape is pressed.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onMiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return null;
}

function MountHandles({
  z,
  placing,
  pickable,
}: {
  z: number;
  placing: boolean;
  pickable: boolean;
}) {
  const mounts = useProject((state) => state.manufacturing.mounts);
  const selected = useProject((state) => state.selectedMountId);
  const dragging = useRef<string | null>(null);
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const [, bump] = useState(0);
  if (!mounts.length) return null;
  return (
    <group>
      {pickable && dragging.current && (
        <mesh
          position={[0, 0, z]}
          renderOrder={40}
          onPointerMove={(event) => {
            const id = dragging.current;
            if (!id) return;
            event.stopPropagation();
            const dx = event.point.x - start.current.x;
            const dy = event.point.y - start.current.y;
            if (Math.hypot(dx, dy) > 0.8) moved.current = true;
            if (!moved.current) return;
            useProject.getState().updateMount(id, { x: event.point.x, y: event.point.y });
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            if (moved.current) useProject.getState().requestRebuild();
            dragging.current = null;
            moved.current = false;
            bump((n) => n + 1);
          }}
        >
          <planeGeometry args={[8000, 8000]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} depthTest={false} />
        </mesh>
      )}
      {mounts.map((mount) => (
        <mesh
          key={mount.id}
          position={[mount.x, mount.y, z]}
          renderOrder={41}
          raycast={pickable ? undefined : noopRaycast}
          onPointerDown={
            pickable
              ? (event) => {
                  event.stopPropagation();
                  if (placing) {
                    useProject.getState().removeMount(mount.id);
                    return;
                  }
                  moved.current = false;
                  start.current = { x: event.point.x, y: event.point.y };
                  dragging.current = mount.id;
                  useProject.getState().selectMount(mount.id);
                  bump((n) => n + 1);
                }
              : undefined
          }
          onDoubleClick={
            pickable
              ? (event) => {
                  event.stopPropagation();
                  useProject.getState().removeMount(mount.id);
                }
              : undefined
          }
        >
          <sphereGeometry args={[selected === mount.id ? 4.2 : 3.4, 16, 16]} />
          <meshStandardMaterial
            color={selected === mount.id ? '#f0c040' : '#5b8def'}
            emissive={selected === mount.id ? '#f0c040' : '#1a3a6a'}
            emissiveIntensity={0.45}
            roughness={0.35}
            depthTest={false}
          />
        </mesh>
      ))}
    </group>
  );
}

const Solid = memo(function Solid({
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
  productShot = false,
  clipping,
  position,
  pickMode = null,
  pathId = null,
  scale = 1,
  transparentHoles = false,
  selected = false,
  blockPick = false,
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
  /** Product PNG: no bloom — keep neon saturated instead of HDR-white. */
  productShot?: boolean;
  clipping: THREE.Plane[];
  position: [number, number, number];
  pickMode?: SolidPickMode;
  pathId?: string | null;
  scale?: number;
  transparentHoles?: boolean;
  selected?: boolean;
  /** Skip raycasts (e.g. channel while painting NeonFlex). */
  blockPick?: boolean;
}) {
  // Key on buffer identity — fresh ResultMesh wrappers must not rebuild GPU geometry.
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
  }, [mesh.id, mesh.positions, mesh.indices]);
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
  }, [mesh.positions]);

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
    // Outer corona — soft bloom source, not a hard tube edge.
    const halo = Boolean(meshId?.includes('halo'));
    materialColor = look.glow;
    emissive = look.glow;
    // Product shots skip bloom: keep a tinted halo, not a white flash.
    emissiveIntensity = productShot
      ? (halo ? 0.35 : 0.85)
      : glow * (halo ? 0.7 : 1.85);
    opacity = productShot ? (halo ? 0.08 : 0.22) : halo ? 0.1 : 0.26;
    roughness = 0.45;
    toneMapped = false;
  } else if (isSilicone) {
    // Lit tube: bright core + translucent silicone body that reads as neon.
    const isDiffuser = meshId === 'silicone' || Boolean(meshId?.startsWith('silicone:'));
    if (lit && productShot) {
      // No bloom → use saturated glow as albedo+emissive; cap intensity so ACES doesn't crush to white.
      materialColor = look.glow;
      emissive = look.glow;
      emissiveIntensity = Math.min(1.65, Math.max(0.95, glow * 1.15)) * (selected ? 1.1 : 1);
      opacity = isDiffuser ? 0.9 : 0.96;
      roughness = 0.22;
      metalness = 0;
      toneMapped = false;
    } else {
      materialColor = lit ? look.core : look.off;
      emissive = lit ? look.glow : selected ? look.glow : '#d8dde4';
      emissiveIntensity = lit
        ? Math.max(2.8, glow * 3.2) * (selected ? 1.2 : 1)
        : selected
          ? 0.35
          : 0.04;
      opacity = lit ? (isDiffuser ? 0.82 : 0.92) : isDiffuser ? 0.42 : 0.92;
      roughness = lit ? 0.14 : 0.62;
      metalness = 0;
      toneMapped = !lit;
    }
  } else if (isChip) {
    // Unlit: cream SMD package + phosphor window. Lit: package becomes the emitter.
    if (lit && productShot) {
      materialColor = look.glow;
      emissive = look.glow;
      emissiveIntensity = Math.min(1.8, Math.max(1.0, glow * 1.25));
      opacity = 1;
      roughness = 0.2;
      metalness = 0;
      toneMapped = false;
    } else {
      materialColor = lit ? look.core : '#E8E4D8';
      emissive = lit ? look.glow : '#C8B896';
      emissiveIntensity = lit ? Math.max(3.6, glow * 4.2) : 0.08;
      opacity = 1;
      roughness = lit ? 0.12 : 0.48;
      metalness = lit ? 0 : 0.04;
      toneMapped = !lit;
    }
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

  // Completa inspection: soften covers / tunnels so holes read through.
  if (transparentHoles && (role === 'cover' || role === 'tunnel' || role === 'marker')) {
    opacity = Math.min(opacity, 0.28);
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

  // Use click (not pointerdown) so a drag can still reach OrbitControls when raycast isn't blocked.
  // Stable pickMode/pathId props — Scene must not pass fresh closures (defeats memo).
  const pickHandlers = pickMode
    ? {
        onClick: (event: { stopPropagation: () => void; point: THREE.Vector3 }) => {
          event.stopPropagation();
          const tool = useProject.getState().uiTool;
          if (tool === 'orbit') return;
          if (pickMode === 'mount') {
            useProject.getState().toggleMountAt(event.point.x, event.point.y);
            return;
          }
          if (pickMode === 'paint' && pathId) {
            if (tool === 'bridge' || tool === 'hole') return;
            useProject.getState().selectPath(pathId);
          }
        },
      }
    : {};

  const raycast = blockPick ? noopRaycast : cadMeshRaycast;

  if (Math.abs(scale - 1) > 1e-4) {
    return (
      <group position={[position[0] + center.x, position[1] + center.y, position[2] + center.z]} scale={scale}>
        <mesh
          geometry={geometry}
          position={[-center.x, -center.y, -center.z]}
          renderOrder={selected || role === 'silicone' ? 20 : 0}
          raycast={raycast}
          {...pickHandlers}
        >
          {material}
        </mesh>
      </group>
    );
  }

  return (
    <mesh
      geometry={geometry}
      position={position}
      renderOrder={selected || role === 'silicone' ? 20 : 0}
      raycast={raycast}
      {...pickHandlers}
    >
      {material}
    </mesh>
  );
}, solidPropsEqual);

type OrbitLike = {
  target: THREE.Vector3;
  update: () => void;
  enabled: boolean;
  enableRotate: boolean;
  object: THREE.Camera;
};

function frameCamera(
  camera: THREE.Camera,
  controls: OrbitLike | null,
  view: 'top' | 'bottom' | 'front' | 'back' | 'side' | 'left' | 'iso',
) {
  const state = useProject.getState();
  const result = state.result;
  const drawing = state.drawing;
  let size = result?.material.size ?? { x: 120, y: 70, z: 12 };
  let origin = result?.material.origin ?? { x: 0, y: 0, z: 0 };
  if ((!result || size.x < 1) && drawing && drawing.width > 0) {
    size = { x: Math.max(20, drawing.width), y: Math.max(20, drawing.height), z: 12 };
    origin = { x: 0, y: 0, z: 0 };
  }
  const cx = origin.x + size.x / 2;
  const cy = origin.y + size.y / 2;
  const cz = origin.z + size.z / 2;
  const layout = state.appearance.viewLayout;
  const showDims =
    state.screenshotClean || layout === 'cotas' || layout === '2d';
  // Cotas hang outside the solid; landscape viewports clip the height label unless
  // we fit against the camera aspect (width needs more world span than height).
  const dimHang = showDims ? Math.max(40, Math.max(size.x, size.y) * 0.18) : 0;
  const frameW = size.x + dimHang * 2;
  const frameH = size.y + dimHang * 2;
  const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera
    ? (camera as THREE.OrthographicCamera)
    : null;
  const aspect = ortho
    ? Math.max(0.5, Math.abs((ortho.right - ortho.left) / Math.max(1e-6, ortho.top - ortho.bottom)))
    : 1.35;
  const span = Math.max(frameH, frameW / aspect, size.z, 40);
  const dist = span * 1.35;
  const positions = {
    top: [cx, cy, cz + dist] as const,
    bottom: [cx, cy, cz - dist] as const,
    front: [cx, cy - dist, cz] as const,
    back: [cx, cy + dist, cz] as const,
    side: [cx + dist, cy, cz] as const,
    left: [cx - dist, cy, cz] as const,
    iso: [cx + dist * 0.8, cy - dist * 0.9, cz + dist * 0.75] as const,
  };
  const next = positions[view] ?? positions.iso;

  camera.up.set(0, 0, 1);
  camera.position.set(next[0], next[1], next[2]);
  if (ortho) {
    ortho.zoom = 280 / span;
    ortho.updateProjectionMatrix();
  }
  camera.lookAt(cx, cy, cz);
  camera.updateMatrixWorld();

  // OrbitControls keeps its own spherical state — must sync target THEN update,
  // or the next dampened frame snaps the camera back to the old angle.
  try {
    const target = controls && 'target' in controls ? (controls as OrbitLike).target : null;
    if (target && typeof (target as THREE.Vector3).set === 'function') {
      (target as THREE.Vector3).set(cx, cy, cz);
      (controls as OrbitLike).update?.();
    }
  } catch {
    /* controls may be unavailable mid-remount */
  }
}

/** Swap perspective/ortho without remounting the whole Canvas. */
function ProjectionCamera() {
  const projection = useProject((state) => state.appearance.projection);
  const { set, size, camera, controls } = useThree();
  const mode = useRef(projection);

  useEffect(() => {
    if (mode.current === projection) return;
    mode.current = projection;
    const position = camera.position.clone();
    const up = camera.up.clone();
    const ctrl = controls as unknown as OrbitLike | null;
    const target = ctrl?.target?.clone?.() ?? new THREE.Vector3(0, 0, 0);
    const aspect = size.width / Math.max(1, size.height);
    const next =
      projection === 'ortho'
        ? new THREE.OrthographicCamera(-140 * aspect, 140 * aspect, 140, -140, 0.1, 8000)
        : new THREE.PerspectiveCamera(35, aspect, 0.1, 8000);
    next.position.copy(position);
    next.up.copy(up);
    next.lookAt(target);
    if (projection === 'ortho') (next as THREE.OrthographicCamera).zoom = 3;
    next.updateProjectionMatrix();
    set({ camera: next });
    if (ctrl) {
      ctrl.object = next;
      ctrl.target.copy(target);
      ctrl.update();
    }
  }, [projection, set, size.width, size.height, camera, controls]);

  return null;
}

/** Nudge a paint after async mesh swaps — never fights OrbitControls. */
function RenderKick({ meshRevision }: { meshRevision: string }) {
  const { invalidate } = useThree();
  useEffect(() => {
    const id = requestAnimationFrame(() => invalidate());
    return () => cancelAnimationFrame(id);
  }, [meshRevision, invalidate]);
  return null;
}

/**
 * Drive camera from the render loop — Zustand subscriptions inside R3F Canvas
 * were missing updates, so Üst/Ön/Arka and Fit never moved the view.
 */
function CameraRig() {
  const lastFit = useRef(-1);
  const lastView = useRef<string>('');
  const fittedSvg = useRef<string | null>(null);
  const { get } = useThree();

  useFrame((r3f) => {
    const state = useProject.getState();
    const view = state.appearance.view;
    const fitNonce = state.appearance.fitNonce || 0;
    const svgName = state.svgName;
    const hasMesh = !!state.result?.meshes?.length;
    const cam = r3f.camera;
    // Prefer live store controls — onCreated snapshot.controls stays null.
    const ctrl =
      (get().controls as unknown as OrbitLike | null) ??
      (r3f.controls as unknown as OrbitLike | null) ??
      null;

    const viewChanged = lastView.current !== view;
    const fitChanged = lastFit.current !== fitNonce;
    if (viewChanged || fitChanged) {
      lastView.current = view;
      lastFit.current = fitNonce;
      fittedSvg.current = svgName;
      frameCamera(cam, ctrl, view);
      r3f.invalidate();
      return;
    }

    if (!hasMesh) {
      fittedSvg.current = null;
      return;
    }
    if (fittedSvg.current === svgName) return;
    fittedSvg.current = svgName;
    frameCamera(cam, ctrl, view);
    r3f.invalidate();
  });

  return null;
}
