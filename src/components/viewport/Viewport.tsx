import { Html, Line, OrbitControls, Text } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { LitLevelKeys } from '../controls/LitLevelKeys';
import { resolveNeonLook } from '../controls/NeonColors';
import type { ResultMesh } from '../../geometry/modelTypes';
import { useT } from '../../i18n/useT';
import { activePrinter, useProject } from '../../state/store';
import { THEMES } from '../../theme/themes';
import {
  appearanceForPresentation,
  LED_PRESETS,
  LIT_LEVEL,
  litLevelFromAppearance,
  type PresentationMode,
  type SurfaceMode,
} from '../../types/project';
import { EMPTY_ARRAY } from '../../state/emptyRefs';
import { AdaptiveBloom } from './AdaptiveBloom';
import { BridgeBars } from './BridgeBars';
import { ScreenshotCapture } from './ScreenshotCapture';

/** Stable no-op so React doesn't thrash mesh.raycast every render. */
const noopRaycast = () => {};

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

function ToolGroup({
  label,
  children,
  pinned,
  open,
  onToggle,
}: {
  label: string;
  children: ReactNode;
  pinned?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  if (pinned) {
    return (
      <div className="tool-group tool-group-pinned" role="group" aria-label={label}>
        <span className="tool-group-label">{label}</span>
        <div className="tool-group-buttons">{children}</div>
      </div>
    );
  }
  const expanded = !!open;
  return (
    <div className={`tool-group ${expanded ? 'is-open' : 'is-closed'}`} role="group" aria-label={label}>
      <button type="button" className="tool-group-toggle" aria-expanded={expanded} onClick={onToggle}>
        <span>{label}</span>
        <span className="tool-group-chevron" aria-hidden>
          {expanded ? '▾' : '▸'}
        </span>
      </button>
      <div className="tool-group-buttons" hidden={!expanded} inert={!expanded ? true : undefined}>
        {children}
      </div>
    </div>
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
  const appearance = useProject((state) => state.appearance);
  const result = useProject((state) => state.result);
  const status = useProject((state) => state.status);
  const buildError = useProject((state) => state.error);
  const placing = useProject((state) => state.manufacturing.mountDefaults.placing);
  const bridgePlacing = useProject((state) => state.manufacturing.bridges.placing);
  const uiTool = useProject((state) => state.uiTool);
  const manufacturing = useProject((state) => state.manufacturing);
  const drawing = useProject((state) => state.drawing);
  const selectedMountId = useProject((state) => state.selectedMountId);
  const selectedBridgeId = useProject((state) => state.selectedBridgeId);
  const selectedPathId = useProject((state) => state.selectedPathId);
  const posePreview = useProject((state) => state.posePreview);
  const screenshotClean = useProject((state) => state.screenshotClean);
  // LMB orbit unless placing bridges/holes (those need LMB clicks on the bed).
  // Select/paint use click, not drag — OrbitControls ignores tiny movements as clicks.
  const canOrbit =
    uiTool !== 'bridge' && uiTool !== 'hole' && uiTool !== 'cut' && uiTool !== 'pin' && !placing && !bridgePlacing;
  const [cutAxis, setCutAxis] = useState<'x' | 'y'>('x');
  // Stable reference — recreating mouseButtons every render hitch OrbitControls mid-damping.
  const mouseButtons = useMemo(
    () => ({
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }),
    [],
  );
  const generation = useProject((state) => state.generation);
  const setGeneration = useProject((state) => state.setGeneration);
  const uiTheme = useProject((state) => state.uiTheme);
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
  const themeVars = THEMES[uiTheme].vars;
  const bg = appearance.ledOn
    ? studio
      ? themeVars['--chrome-top']
      : themeVars['--panel']
    : studio
      ? themeVars['--bg']
      : themeVars['--surface'];
  const litLevel = litLevelFromAppearance(appearance);
  const litPreset = LIT_LEVEL[litLevel];
  const gridMajor = appearance.ledOn ? themeVars['--grid-major-led'] : themeVars['--grid-major'];
  const gridMinor = appearance.ledOn ? themeVars['--grid-minor-led'] : themeVars['--grid-minor'];
  const showGrid =
    !screenshotClean &&
    (appearance.background === 'grid' || presentation === 'manufacturing' || presentation === 'exploded');

  const setPresentation = (mode: PresentationMode) => {
    useProject.getState().patchAppearance(appearanceForPresentation(mode, useProject.getState().appearance));
  };

  const [openPanel, setOpenPanel] = useState<string | null>(null);
  const togglePanel = (id: string) => setOpenPanel((cur) => (cur === id ? null : id));
  const chromeLeftRef = useRef<HTMLDivElement>(null);
  const dpr = useViewportDpr();

  useEffect(() => {
    if (!openPanel) return;
    // Close on click (not mousedown) so controls still receive their click.
    const onClick = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null;
      if (!el) return;
      const openGroup = chromeLeftRef.current?.querySelector('.tool-group.is-open');
      if (openGroup?.contains(el)) return;
      // Let another group's toggle switch panels without a lost-click race.
      if (el.closest('.tool-group-toggle')) return;
      setOpenPanel(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPanel(null);
    };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [openPanel]);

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

  // Wake the demand-loop when meshes / camera / build status change.
  useEffect(() => {
    const r3f = (globalThis as unknown as { __neonmatikR3F?: { invalidate: () => void } }).__neonmatikR3F;
    r3f?.invalidate();
  }, [
    result,
    status,
    appearance.view,
    appearance.fitNonce,
    appearance.ledOn,
    appearance.brightness,
    appearance.glowIntensity,
    canOrbit,
    bg,
  ]);

  return (
    <div
      className={`viewport ${placing || bridgePlacing ? 'placing' : ''} ${uiTool === 'select' ? 'tool-select' : ''}`}
      style={{ background: bg }}
    >
      {/* Under the canvas — transparent WebGL clear lets tiles show only where the solid isn't. */}
      <div className="viewport-brand-mark" aria-hidden />
      <div className="view-chrome">
        <div className="view-chrome-left" ref={chromeLeftRef}>
        <div className="tool-box" aria-label={t('toolbar')}>
            <ToolGroup label={t('toolbarTools')} pinned>
              <button
                type="button"
                className={`tool-mode ${uiTool === 'select' ? 'on' : ''}`}
                title={t('selectToolTip')}
                onClick={() => useProject.getState().setUiTool('select')}
              >
                {t('selectTool')}
              </button>
              <button
                type="button"
                className={`tool-mode ${uiTool === 'orbit' ? 'on' : ''}`}
                title={t('orbitToolTip')}
                onClick={() => useProject.getState().setUiTool('orbit')}
              >
                {t('orbitTool')}
              </button>
              <button
                type="button"
                className={uiTool === 'hole' || placing ? 'on' : ''}
                title={t('holeToolTip')}
                onClick={() => useProject.getState().setUiTool(uiTool === 'hole' ? 'select' : 'hole')}
              >
                {t('holeTool')}
              </button>
              <button
                type="button"
                className={uiTool === 'bridge' || bridgePlacing ? 'on' : ''}
                title={t('bridgeToolTip')}
                onClick={() => useProject.getState().setUiTool(uiTool === 'bridge' ? 'select' : 'bridge')}
              >
                {t('bridgeTool')}
              </button>
              <button
                type="button"
                className={uiTool === 'cut' ? 'on' : ''}
                title={t('cutToolTip')}
                onClick={() => useProject.getState().setUiTool(uiTool === 'cut' ? 'select' : 'cut')}
              >
                {t('cutTool')}
              </button>
              <button
                type="button"
                className={uiTool === 'pin' ? 'on' : ''}
                title={t('pinToolTip')}
                onClick={() => useProject.getState().setUiTool(uiTool === 'pin' ? 'select' : 'pin')}
              >
                {t('pinTool')}
              </button>
              <button
                type="button"
                className={manufacturing.paintByPath ? 'on' : ''}
                title={t('paintByPathTip')}
                onClick={() =>
                  useProject.getState().setPaintByPath(!useProject.getState().manufacturing.paintByPath)
                }
              >
                {t('paintByPath')}
              </button>
            </ToolGroup>

            <ToolGroup label={t('toolbarBuild')} open={openPanel === 'build'} onToggle={() => togglePanel('build')}>
              <button
                type="button"
                className={show.bridges ? 'on' : ''}
                title={t('layerBridges')}
                onClick={() => {
                  const on = !show.bridges;
                  useProject.getState().patchAppearance({
                    show: { ...show, bridges: on, tunnels: on || show.tunnels },
                  });
                }}
              >
                {t('bridge')}
              </button>
              <button
                type="button"
                title={t('clearBridgesTip')}
                disabled={
                  !manufacturing.bridges.manual.length &&
                  !manufacturing.bridges.enabledIds.length &&
                  !(drawing?.bridges.length)
                }
                onClick={() => useProject.getState().clearBridges()}
              >
                {t('clearBridges')}
              </button>
              <button type="button" title={t('autoAnchorsReplaceTip')} onClick={() => useProject.getState().autoAnchors()}>
                {t('autoAnchors')}
              </button>
              <button
                type="button"
                title={t('clearMountsTip')}
                disabled={!manufacturing.mounts.length}
                onClick={() => useProject.getState().clearMounts()}
              >
                {t('clearMounts')}
              </button>
              <button
                type="button"
                title={t('deleteSelectionTip')}
                disabled={!selectedMountId && !selectedBridgeId}
                onClick={() => useProject.getState().deleteSelection()}
              >
                {t('deleteSelection')}
              </button>
              <button
                type="button"
                className={manufacturing.cover.mode === 'rear' ? 'on' : ''}
                onClick={() =>
                  useProject.getState().patchMfg((mfg) => ({
                    ...mfg,
                    cover: { ...mfg.cover, mode: mfg.cover.mode === 'rear' ? 'none' : 'rear' },
                  }))
                }
              >
                {t('rearCover')}
              </button>
              <button
                type="button"
                className={manufacturing.wiring.enabled ? 'on' : ''}
                title={t('cableTunnelTip')}
                onClick={() =>
                  useProject.getState().patchMfg((mfg) => {
                    const enabled = !mfg.wiring.enabled;
                    return {
                      ...mfg,
                      wiring: {
                        ...mfg.wiring,
                        enabled,
                        entries: enabled ? true : mfg.wiring.entries,
                        linkIds: enabled
                          ? Array.from(new Set([...mfg.wiring.linkIds, ...mfg.bridges.enabledIds]))
                          : mfg.wiring.linkIds,
                      },
                    };
                  })
                }
              >
                {t('cableTunnel')}
              </button>
              <button
                type="button"
                className={manufacturing.separatorPins ? 'on' : ''}
                onClick={() => useProject.getState().patchMfg((mfg) => ({ ...mfg, separatorPins: !mfg.separatorPins }))}
              >
                {t('separatorPins')}
              </button>
              <button
                type="button"
                className={manufacturing.scaleAccessories !== false ? 'on' : ''}
                onClick={() =>
                  useProject.getState().patchMfg((mfg) => ({
                    ...mfg,
                    scaleAccessories: mfg.scaleAccessories === false,
                  }))
                }
              >
                {t('scaleAccessories')}
              </button>
            </ToolGroup>

            <ToolGroup label={t('toolbarView')} open={openPanel === 'view'} onToggle={() => togglePanel('view')}>
              <button type="button" className={presentation === 'product' ? 'on' : ''} onClick={() => setPresentation('product')}>
                {t('viewProduct')}
              </button>
              <button type="button" className={presentation === 'manufacturing' ? 'on' : ''} onClick={() => setPresentation('manufacturing')}>
                {t('viewManufacturing')}
              </button>
              <button type="button" className={presentation === 'exploded' ? 'on' : ''} onClick={() => setPresentation('exploded')}>
                {t('viewExploded')}
              </button>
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
              <LitLevelKeys compact />
            </ToolGroup>

            <ToolGroup label={t('toolbarCamera')} open={openPanel === 'camera'} onToggle={() => togglePanel('camera')}>
              {views.map((view) => (
                <button
                  type="button"
                  key={view.id}
                  className={appearance.view === view.id ? 'on' : ''}
                  onClick={() =>
                    useProject.getState().patchAppearance({
                      view: view.id,
                      // Always bump fitNonce so the Canvas camera rig cannot miss the change.
                      fitNonce: (useProject.getState().appearance.fitNonce || 0) + 1,
                    })
                  }
                >
                  {view.label}
                </button>
              ))}
              <button type="button" className={appearance.projection === 'ortho' ? 'on' : ''} onClick={() => useProject.getState().patchAppearance({ projection: appearance.projection === 'ortho' ? 'perspective' : 'ortho' })}>
                {appearance.projection === 'ortho' ? t('ortho') : t('persp')}
              </button>
              <button type="button" onClick={() => useProject.getState().patchAppearance({ fitNonce: (appearance.fitNonce || 0) + 1 })}>
                {t('fitView')}
              </button>
              <button
                type="button"
                title={t('screenshotTip')}
                onClick={() =>
                  useProject.getState().patchAppearance({
                    screenshotNonce: (appearance.screenshotNonce ?? 0) + 1,
                  })
                }
              >
                {t('screenshot')}
              </button>
            </ToolGroup>

            <ToolGroup label={t('toolbarLayers')} open={openPanel === 'layers'} onToggle={() => togglePanel('layers')}>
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
            </ToolGroup>

            <ToolGroup label={t('toolbarDisplay')} open={openPanel === 'display'} onToggle={() => togglePanel('display')}>
              {(['3d', '2d', 'cotas'] as const).map((layout) => (
                <button
                  type="button"
                  key={layout}
                  className={(appearance.viewLayout ?? '3d') === layout ? 'on' : ''}
                  onClick={() =>
                    useProject.getState().patchAppearance({
                      viewLayout: layout,
                      ...(layout === '2d' || layout === 'cotas'
                        ? { view: 'top' as const, projection: 'ortho' as const, show: { ...show, design: true } }
                        : {}),
                    })
                  }
                >
                  {t(layout === '3d' ? 'view3d' : layout === '2d' ? 'view2d' : 'viewCotas')}
                </button>
              ))}
              <button
                type="button"
                className={(appearance.bedMode ?? 'modelo') === 'bed' ? 'on' : ''}
                title={t('bedSizeHint')}
                onClick={() =>
                  useProject.getState().patchAppearance({
                    bedMode: (appearance.bedMode ?? 'modelo') === 'bed' ? 'modelo' : 'bed',
                  })
                }
              >
                {t('bedPrinter')}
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
              <button
                type="button"
                className={appearance.showBendMarkers !== false ? 'on' : ''}
                onClick={() => useProject.getState().patchAppearance({ showBendMarkers: appearance.showBendMarkers === false })}
              >
                {t('bendMarkers')}
              </button>
              <button
                type="button"
                className={appearance.transparentHoles ? 'on' : ''}
                onClick={() => useProject.getState().patchAppearance({ transparentHoles: !appearance.transparentHoles })}
              >
                {t('transparentHoles')}
              </button>
            </ToolGroup>
        </div>
        <ToolContextBar cutAxis={cutAxis} setCutAxis={setCutAxis} />
        <SelectionDock />
        {(appearance.bedMode ?? 'modelo') === 'bed' && <BedSizeDock />}
        </div>
        <div className="view-chrome-right">
          <div className="measure">
            {result?.material ? `${result.material.size.x.toFixed(1)} × ${result.material.size.y.toFixed(1)} × ${result.material.size.z.toFixed(1)} mm` : t('noSolid')}
          </div>
        </div>
      </div>
      {/* Cover only when there is nothing to draw — never hide a solid behind an error sheet. */}
      {empty && (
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
      <Canvas
        key="viewport-live-v1"
        dpr={dpr}
        camera={{ position: [180, -220, 140], fov: 35, up: [0, 0, 1], near: 0.1, far: 8000 }}
        gl={{
          // Alpha true so brand watermark tiles remain visible through empty pixels.
          alpha: true,
          antialias: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
          localClippingEnabled: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
        }}
        // Demand loop — continuous always-rAF froze MacBooks ("Sayfa yanıt vermiyor").
        // Paint works because ScreenshotCapture no longer steals render with priority>0.
        frameloop="demand"
        onCreated={(state) => {
          state.camera.up.set(0, 0, 1);
          state.gl.setPixelRatio(Math.min(dpr[1], window.devicePixelRatio || 1));
          // Transparent clear — CSS brand tiles sit under the solid, not over it.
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
        <ToneExposure value={screenshotClean ? litPreset.exposure * 1.1 : litPreset.exposure} />
        {/* Always transparent clear — screenshots composite brand logos under the solid. */}
        <ClearColorSync color={screenshotClean ? '#0b0d11' : bg} opaque={false} />
        <RenderLoopGuard />
        <ambientLight intensity={screenshotClean ? (appearance.ledOn ? 0.14 : 0.42) : appearance.ledOn ? 0.22 : 0.48} />
        <hemisphereLight
          args={['#c5d0dc', '#10141a', screenshotClean ? (appearance.ledOn ? 0.16 : 0.45) : appearance.ledOn ? 0.2 : 0.48]}
        />
        <directionalLight
          position={[90, -70, 140]}
          intensity={screenshotClean ? (appearance.ledOn ? 0.32 : 0.85) : appearance.ledOn ? 0.45 : 0.85}
          castShadow={false}
        />
        <directionalLight
          position={[-70, 50, 90]}
          intensity={screenshotClean ? (appearance.ledOn ? 0.12 : 0.32) : appearance.ledOn ? 0.18 : 0.35}
        />
        {showGrid && (
          <gridHelper args={[600, 40, gridMajor, gridMinor]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.05]} />
        )}
        {/* Props from outside Canvas — Zustand hooks inside R3F were missing updates (blank/frozen view). */}
        <Scene
          result={result}
          appearance={appearance}
          drawing={drawing}
          placing={placing}
          paintByPath={manufacturing.paintByPath}
          selectedPathId={selectedPathId}
          posePreview={posePreview}
          screenshotClean={screenshotClean}
          bridgeThickness={manufacturing.bridges.thickness}
          uiTool={uiTool}
          cutAxis={cutAxis}
        />
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.12}
          enableRotate={canOrbit}
          enablePan
          enableZoom
          rotateSpeed={1}
          zoomSpeed={1}
          panSpeed={1}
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
              ? `${result.meshes.length}:${result.meshes[0]?.id}:${appearance.fitNonce}:${appearance.view}`
              : `0:${appearance.fitNonce}`
          }
        />
        <ScreenshotCapture />
        <SelectionMissClear />
        <AdaptiveBloom
          enabled={appearance.ledOn || screenshotClean}
          beauty={screenshotClean}
          intensity={
            appearance.brightness * appearance.glowIntensity * (screenshotClean ? 1.1 : 0.85)
          }
        />
      </Canvas>
      <NeonPaintDock />
    </div>
  );
}

/** Floating swatches only after a NeonFlex tube is selected — no empty hint box. */
function NeonPaintDock() {
  const t = useT();
  const paintOn = useProject((s) => s.manufacturing.paintByPath);
  const selectedPathId = useProject((s) => s.selectedPathId);
  const paths = useProject((s) => s.drawing?.paths ?? EMPTY_ARRAY);
  const pathColors = useProject((s) => s.appearance.pathColors);
  const led = useProject((s) => s.appearance.led);
  if (!paintOn || !selectedPathId) return null;
  const index = paths.findIndex((p) => p.id === selectedPathId);
  if (index < 0) return null;
  const current = pathColors[selectedPathId] ?? led;
  return (
    <div className="neon-paint-dock" role="toolbar" aria-label={t('paintByPath')}>
      <span className="neon-paint-title">{t('pathLetter', { n: index + 1 })}</span>
      <div className="neon-swatches path-neon-swatches" role="listbox">
        {LED_PRESETS.map((color) => (
          <button
            type="button"
            key={color.name}
            title={color.name}
            aria-selected={current.toLowerCase() === color.hex.toLowerCase()}
            className={current.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
            style={{
              background: color.hex,
              ['--swatch' as string]: color.glow ?? color.hex,
              boxShadow: `0 0 10px ${(color.glow ?? color.hex)}88`,
            }}
            onClick={() => useProject.getState().setPathColor(selectedPathId, color.hex)}
          />
        ))}
      </div>
      <input
        type="color"
        value={/^#([0-9a-fA-F]{6})$/.test(current) ? current : '#FFB86B'}
        aria-label={t('pathColorPick')}
        onChange={(event) => useProject.getState().setPathColor(selectedPathId, event.target.value)}
      />
    </div>
  );
}

function SelectionDock() {
  const t = useT();
  const drawing = useProject((s) => s.drawing);
  const bridges = useProject((s) => s.manufacturing.bridges);
  const mounts = useProject((s) => s.manufacturing.mounts);
  const selectedBridge = useProject((s) => s.selectedBridgeId);
  const selectedMount = useProject((s) => s.selectedMountId);
  const uiTool = useProject((s) => s.uiTool);
  const dismissed = new Set(bridges.dismissedIds ?? []);
  const suggested = (drawing?.bridges ?? []).filter((b) => !dismissed.has(b.id));
  const bridgeItems = [
    ...suggested.map((b, i) => ({ id: b.id, label: `${t('bridge')} ${i + 1}` })),
    ...bridges.manual.map((b, i) => ({ id: b.id, label: `${t('manualBridge')} ${i + 1}` })),
  ];

  return (
    <div className="bridge-pick-strip selection-dock" role="listbox" aria-label={t('selectTool')}>
      <span className="bridge-size-title">{t('selectTool')}</span>
      {bridgeItems.length === 0 && mounts.length === 0 ? (
        <button
          type="button"
          className={uiTool === 'bridge' ? 'on' : ''}
          onClick={() => useProject.getState().setUiTool('bridge')}
        >
          {t('placeBarHint')}
        </button>
      ) : (
        <>
          {bridgeItems.map((item) => (
            <button
              type="button"
              key={item.id}
              role="option"
              aria-selected={selectedBridge === item.id}
              className={
                selectedBridge === item.id ? 'on' : bridges.enabledIds.includes(item.id) ? 'enabled' : ''
              }
              onClick={() => {
                useProject.getState().setUiTool('select');
                useProject.getState().selectBridge(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          {mounts.map((mount, i) => (
            <button
              type="button"
              key={mount.id}
              role="option"
              aria-selected={selectedMount === mount.id}
              className={selectedMount === mount.id ? 'on' : ''}
              onClick={() => {
                useProject.getState().setUiTool('select');
                useProject.getState().selectMount(mount.id);
              }}
            >
              {`${t('holeTool')} ${i + 1}`}
            </button>
          ))}
        </>
      )}
      {(selectedBridge || selectedMount) && (
        <button type="button" className="danger" onClick={() => useProject.getState().deleteSelection()}>
          {t('deleteSelection')}
        </button>
      )}
    </div>
  );
}

function BedSizeDock() {
  const t = useT();
  const printer = useProject((s) => activePrinter(s));
  const updatePrinter = useProject((s) => s.updatePrinter);
  return (
    <div className="bridge-pick-strip bed-size-dock" role="group" aria-label={t('bedSize')}>
      <span className="bridge-size-title">{t('bedSize')}</span>
      <label className="bridge-slider">
        <span>X</span>
        <input
          type="number"
          min={40}
          step={1}
          value={printer.x}
          onChange={(e) => updatePrinter({ x: Math.max(40, Number(e.target.value) || 40) })}
        />
        <em>mm</em>
      </label>
      <label className="bridge-slider">
        <span>Y</span>
        <input
          type="number"
          min={40}
          step={1}
          value={printer.y}
          onChange={(e) => updatePrinter({ y: Math.max(40, Number(e.target.value) || 40) })}
        />
        <em>mm</em>
      </label>
    </div>
  );
}

/** Context controls follow the active tool — bridge size vs hole size, not a sticky bridge bar. */
function ToolContextBar({
  cutAxis,
  setCutAxis,
}: {
  cutAxis: 'x' | 'y';
  setCutAxis: (axis: 'x' | 'y') => void;
}) {
  const t = useT();
  const uiTool = useProject((s) => s.uiTool);
  const bridges = useProject((s) => s.manufacturing.bridges);
  const mounts = useProject((s) => s.manufacturing.mounts);
  const mountDefaults = useProject((s) => s.manufacturing.mountDefaults);
  const selectedBridge = useProject((s) => s.selectedBridgeId);
  const selectedMount = useProject((s) => s.selectedMountId);
  const split = useProject((s) => s.manufacturing.split);

  // Active tool wins over leftover selection from the previous tool.
  const showHole = uiTool === 'hole' || (!!selectedMount && uiTool !== 'bridge' && uiTool !== 'cut' && uiTool !== 'pin');
  const showBridge =
    uiTool === 'bridge' || (!!selectedBridge && uiTool !== 'hole' && uiTool !== 'cut' && uiTool !== 'pin' && !showHole);

  if (uiTool === 'cut') {
    return (
      <div className="bridge-size-bar tool-context-bar" role="group" aria-label={t('cutTool')}>
        <span className="bridge-size-title">{t('cutTool')}</span>
        <button type="button" className={cutAxis === 'x' ? 'on' : ''} onClick={() => setCutAxis('x')}>
          {t('cutAxisX')}
        </button>
        <button type="button" className={cutAxis === 'y' ? 'on' : ''} onClick={() => setCutAxis('y')}>
          {t('cutAxisY')}
        </button>
        <span className="bridge-size-hint">{t('cutPlaceHint')}</span>
        {(split.cutsX.length > 0 || split.cutsY.length > 0) && (
          <em>
            {split.cutsX.map((c) => `X${c}`).join(' ')} {split.cutsY.map((c) => `Y${c}`).join(' ')}
          </em>
        )}
      </div>
    );
  }
  if (uiTool === 'pin') {
    const pins = split.pins ?? [];
    return (
      <div className="bridge-size-bar tool-context-bar" role="group" aria-label={t('pinTool')}>
        <span className="bridge-size-title">{t('pinTool')}</span>
        <span className="bridge-size-hint">{t('pinPlaceHint')}</span>
        <em>{pins.length ? t('pinCount', { n: pins.length }) : t('pinNone')}</em>
      </div>
    );
  }

  if (!showBridge && !showHole) return null;

  if (showHole) {
    const selected = mounts.find((m) => m.id === selectedMount);
    const diameter = selected?.diameter ?? mountDefaults.diameter;
    const countersink = selected?.countersinkDiameter ?? mountDefaults.countersinkDiameter;
    const patchHole = (key: 'diameter' | 'countersinkDiameter', value: number) => {
      const state = useProject.getState();
      if (selectedMount) {
        state.updateMount(selectedMount, { [key]: value });
        state.requestRebuild();
        return;
      }
      state.softPatchMfg((mfg) => ({
        ...mfg,
        mountDefaults: { ...mfg.mountDefaults, [key]: value },
      }));
    };
    return (
      <div className="bridge-size-bar tool-context-bar" role="group" aria-label={t('holeTool')}>
        <span className="bridge-size-title">{t('holeTool')}</span>
        <label className="bridge-slider" title={t('holeDiameter')}>
          <span>{t('holeDiameterShort')}</span>
          <input
            type="range"
            min={1}
            max={12}
            step={0.5}
            value={diameter}
            onChange={(e) => patchHole('diameter', Number(e.target.value))}
          />
          <em>{diameter.toFixed(1)}</em>
        </label>
        <label className="bridge-slider" title={t('countersinkDiameter')}>
          <span>{t('countersinkShort')}</span>
          <input
            type="range"
            min={2}
            max={16}
            step={0.5}
            value={countersink}
            onChange={(e) => patchHole('countersinkDiameter', Number(e.target.value))}
          />
          <em>{countersink.toFixed(1)}</em>
        </label>
        <span className="bridge-size-hint">{t('holePlaceHint')}</span>
      </div>
    );
  }

  const patchBridge = (key: 'width' | 'thickness', value: number) => {
    const state = useProject.getState();
    state.patchBridgesLive({ [key]: value, elevation: 0 });
    if (bridges.enabledIds.length) state.requestRebuild();
  };
  const enabled = selectedBridge ? bridges.enabledIds.includes(selectedBridge) : false;

  return (
    <div className="bridge-size-bar tool-context-bar" role="group" aria-label={t('bridgeSize')}>
      <span className="bridge-size-title">{t('bridgeTool')}</span>
      <label className="bridge-slider" title={t('bridgeWidth')}>
        <span>{t('bridgeWidthShort')}</span>
        <input
          type="range"
          min={1}
          max={16}
          step={0.5}
          value={bridges.width}
          onChange={(e) => patchBridge('width', Number(e.target.value))}
        />
        <em>{bridges.width.toFixed(1)}</em>
      </label>
      <label className="bridge-slider" title={t('bridgeFloorTip')}>
        <span>{t('bridgeThicknessShort')}</span>
        <input
          type="range"
          min={0.6}
          max={4}
          step={0.2}
          value={bridges.thickness}
          onChange={(e) => patchBridge('thickness', Number(e.target.value))}
        />
        <em>{bridges.thickness.toFixed(1)}</em>
      </label>
      {selectedBridge && (
        <button
          type="button"
          className={enabled ? 'on' : ''}
          title={t('bridgeUseTip')}
          onClick={() => useProject.getState().toggleBridge(selectedBridge)}
        >
          {enabled ? t('bridgeInModel') : t('bridgeUse')}
        </button>
      )}
      {uiTool === 'bridge' && <span className="bridge-size-hint">{t('bridgePlaceHint')}</span>}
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
  const litPreset = LIT_LEVEL[litLevelFromAppearance(appearance)];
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

      {/* Cotas stay on during product screenshots (drei Text → WebGL, not CSS Html). */}
      {(appearance.viewLayout === 'cotas' || appearance.viewLayout === '2d') &&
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
              clipping={clip}
              position={[0, 0, zLift]}
              transparentHoles={appearance.transparentHoles}
              selected={pathSelected}
              blockPick={blockPick}
              onClick={
                mountPick
                  ? (point) => {
                      if (useProject.getState().uiTool === 'orbit') return;
                      useProject.getState().toggleMountAt(point.x, point.y);
                    }
                  : paintPick
                    ? () => {
                        const tool = useProject.getState().uiTool;
                        if (tool === 'orbit' || tool === 'bridge' || tool === 'hole') return;
                        useProject.getState().selectPath(mesh.pathId!);
                      }
                    : undefined
              }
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
            (screenshotClean ? 1.25 : 1)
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

function PathLine({ points, closed, z, color }: { points: { x: number; y: number }[]; closed: boolean; z: number; color: string }) {
  const pts = useMemo(() => {
    const list = points.map((p) => new THREE.Vector3(p.x, p.y, z));
    if (closed && points.length > 1) list.push(new THREE.Vector3(points[0].x, points[0].y, z));
    return list;
  }, [points, closed, z]);
  if (pts.length < 2) return null;
  return <Line points={pts} color={color} lineWidth={1.5} />;
}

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
  const pad = Math.max(10, Math.min(28, span * 0.06));
  const tick = Math.max(3.5, Math.min(8, pad * 0.45));
  const fontSize = Math.max(4.2, Math.min(11, span * 0.045));
  const labelGap = fontSize * 1.15;
  const color = '#f5c84a';
  const outline = '#0b0d11';

  const widthMain = useMemo(
    () => [new THREE.Vector3(x0, y0 - pad, z), new THREE.Vector3(x1, y0 - pad, z)],
    [x0, x1, y0, z, pad],
  );
  const widthTickL = useMemo(
    () => [new THREE.Vector3(x0, y0 - pad - tick / 2, z), new THREE.Vector3(x0, y0 - pad + tick / 2, z)],
    [x0, y0, z, pad, tick],
  );
  const widthTickR = useMemo(
    () => [new THREE.Vector3(x1, y0 - pad - tick / 2, z), new THREE.Vector3(x1, y0 - pad + tick / 2, z)],
    [x1, y0, z, pad, tick],
  );
  const widthExtL = useMemo(
    () => [new THREE.Vector3(x0, y0, z), new THREE.Vector3(x0, y0 - pad, z)],
    [x0, y0, z, pad],
  );
  const widthExtR = useMemo(
    () => [new THREE.Vector3(x1, y0, z), new THREE.Vector3(x1, y0 - pad, z)],
    [x1, y0, z, pad],
  );

  const heightMain = useMemo(
    () => [new THREE.Vector3(x0 - pad, y0, z), new THREE.Vector3(x0 - pad, y1, z)],
    [x0, y0, y1, z, pad],
  );
  const heightTickB = useMemo(
    () => [new THREE.Vector3(x0 - pad - tick / 2, y0, z), new THREE.Vector3(x0 - pad + tick / 2, y0, z)],
    [x0, y0, z, pad, tick],
  );
  const heightTickT = useMemo(
    () => [new THREE.Vector3(x0 - pad - tick / 2, y1, z), new THREE.Vector3(x0 - pad + tick / 2, y1, z)],
    [x0, y1, z, pad, tick],
  );
  const heightExtB = useMemo(
    () => [new THREE.Vector3(x0, y0, z), new THREE.Vector3(x0 - pad, y0, z)],
    [x0, y0, z, pad],
  );
  const heightExtT = useMemo(
    () => [new THREE.Vector3(x0, y1, z), new THREE.Vector3(x0 - pad, y1, z)],
    [x0, y1, z, pad],
  );

  const wLabel = `${size.x.toFixed(1)} mm`;
  const hLabel = `${size.y.toFixed(1)} mm`;

  return (
    <group>
      <Line points={widthExtL} color={color} lineWidth={1.2} />
      <Line points={widthExtR} color={color} lineWidth={1.2} />
      <Line points={widthMain} color={color} lineWidth={2} />
      <Line points={widthTickL} color={color} lineWidth={2} />
      <Line points={widthTickR} color={color} lineWidth={2} />
      <Text
        position={[(x0 + x1) / 2, y0 - pad - labelGap, z + 0.15]}
        fontSize={fontSize}
        color={color}
        anchorX="center"
        anchorY="middle"
        outlineWidth={fontSize * 0.08}
        outlineColor={outline}
        renderOrder={20}
        depthOffset={-2}
      >
        {wLabel}
      </Text>

      <Line points={heightExtB} color={color} lineWidth={1.2} />
      <Line points={heightExtT} color={color} lineWidth={1.2} />
      <Line points={heightMain} color={color} lineWidth={2} />
      <Line points={heightTickB} color={color} lineWidth={2} />
      <Line points={heightTickT} color={color} lineWidth={2} />
      <Text
        position={[x0 - pad - labelGap, (y0 + y1) / 2, z + 0.15]}
        fontSize={fontSize}
        color={color}
        anchorX="center"
        anchorY="middle"
        rotation={[0, 0, Math.PI / 2]}
        outlineWidth={fontSize * 0.08}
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
  clipping: THREE.Plane[];
  position: [number, number, number];
  onClick?: (point: THREE.Vector3) => void;
  scale?: number;
  transparentHoles?: boolean;
  selected?: boolean;
  /** Skip raycasts (e.g. channel while painting NeonFlex). */
  blockPick?: boolean;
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
    // Outer corona — soft bloom source, not a hard tube edge.
    const halo = Boolean(meshId?.includes('halo'));
    materialColor = look.glow;
    emissive = look.glow;
    emissiveIntensity = glow * (halo ? 0.7 : 1.85);
    opacity = halo ? 0.1 : 0.26;
    roughness = 0.45;
    toneMapped = false;
  } else if (isSilicone) {
    // Lit tube: bright core + translucent silicone body that reads as neon.
    const isDiffuser = meshId === 'silicone' || Boolean(meshId?.startsWith('silicone:'));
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
  } else if (isChip) {
    // Unlit: cream SMD package + phosphor window. Lit: package becomes the emitter.
    materialColor = lit ? look.core : '#E8E4D8';
    emissive = lit ? look.glow : '#C8B896';
    emissiveIntensity = lit ? Math.max(3.6, glow * 4.2) : 0.08;
    opacity = 1;
    roughness = lit ? 0.12 : 0.48;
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
  const pickHandlers = onClick
    ? {
        onClick: (event: { stopPropagation: () => void; point: THREE.Vector3 }) => {
          event.stopPropagation();
          onClick(event.point);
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
}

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
  view: 'top' | 'front' | 'back' | 'side' | 'iso',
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
  const span = Math.max(size.x, size.y, 40);
  const dist = span * 1.35;
  const positions = {
    top: [cx, cy, dist] as const,
    front: [cx, cy - dist, cz] as const,
    back: [cx, cy + dist, cz] as const,
    side: [cx + dist, cy, cz] as const,
    iso: [cx + dist * 0.8, cy - dist * 0.9, dist * 0.75] as const,
  };
  const next = positions[view] ?? positions.iso;

  camera.up.set(0, 0, 1);
  camera.position.set(next[0], next[1], next[2]);
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
    const ortho = camera as THREE.OrthographicCamera;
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
