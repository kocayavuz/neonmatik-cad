import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/store';
import { THEMES } from '../../theme/themes';

/**
 * Product screenshot — module-level runner (not tied to useFrame / rAF).
 * Fixes: blank PNG (async gap before read), dead 2nd click (stale restore / remount),
 * background-tab stalls (rAF throttling).
 */

const BG = '#0b0d11';
const SETTLE_MS = 40;
const SETTLE_STEPS = 8;
const MAX_EDGE = 1600;

type R3F = {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  controls: unknown;
  invalidate: () => void;
  size: { width: number; height: number };
};

type CamSnap = {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  up: THREE.Vector3;
  zoom: number;
  isOrtho: boolean;
};

let watermark: HTMLImageElement | null = null;
let shotSeq = 0;
let savedPr: number | null = null;
let camSnap: CamSnap | null = null;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

function preloadWatermark() {
  if (watermark?.complete) return;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    watermark = img;
  };
  img.src = '/brand-watermark.webp';
}
if (typeof window !== 'undefined') preloadWatermark();

function downloadPng(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function liveClearColor(): string {
  const state = useProject.getState();
  const theme = THEMES[state.uiTheme]?.vars;
  const appearance = state.appearance;
  const presentation = appearance.presentation ?? 'product';
  const studio = appearance.background === 'studio' || presentation === 'product';
  if (!theme) return '#1e1226';
  if (appearance.ledOn) {
    return studio ? theme['--chrome-top'] : theme['--panel'];
  }
  return studio ? theme['--bg'] : theme['--surface'];
}

function getR3F(): R3F | null {
  return (
    (globalThis as unknown as { __neonmatikR3F?: R3F }).__neonmatikR3F ?? null
  );
}

function shotPixelRatio(cssW: number, cssH: number, current: number): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const want = Math.min(1.75, Math.max(1, Math.max(current, dpr * 0.9)));
  return Math.min(want, MAX_EDGE / Math.max(cssW, cssH, 1));
}

function bakePng(gl: THREE.WebGLRenderer): string {
  const src = gl.domElement;
  const out = document.createElement('canvas');
  out.width = Math.max(1, src.width);
  out.height = Math.max(1, src.height);
  const ctx = out.getContext('2d');
  if (!ctx) return src.toDataURL('image/png');

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, out.width, out.height);

  if (watermark?.complete && watermark.naturalWidth > 0) {
    const scale = src.width / Math.max(1, src.clientWidth);
    const tileW = Math.max(40, 52 * scale);
    const tileH = Math.max(40, (watermark.naturalHeight / watermark.naturalWidth) * tileW);
    let n = 0;
    ctx.globalAlpha = 0.12;
    outer: for (let y = 12 * scale; y < out.height; y += tileH) {
      for (let x = 16 * scale; x < out.width; x += tileW) {
        ctx.drawImage(watermark, x, y, tileW, tileH);
        if (++n >= 300) break outer;
      }
    }
    ctx.globalAlpha = 1;
  }

  ctx.drawImage(src, 0, 0);
  return out.toDataURL('image/png');
}

function clearSafety() {
  if (safetyTimer != null) {
    clearTimeout(safetyTimer);
    safetyTimer = null;
  }
}

function restoreShot(id: number) {
  if (id !== shotSeq) return;
  clearSafety();
  const r3f = getR3F();

  try {
    if (r3f && savedPr != null) {
      const w = Math.max(1, r3f.size?.width || r3f.gl.domElement.clientWidth);
      const h = Math.max(1, r3f.size?.height || r3f.gl.domElement.clientHeight);
      r3f.gl.setPixelRatio(savedPr);
      r3f.gl.setSize(w, h, false);
    }
    savedPr = null;

    if (r3f) {
      r3f.scene.background = null;
      r3f.gl.setClearColor(new THREE.Color(liveClearColor()), 0);
      r3f.gl.setClearAlpha(0);

      const snap = camSnap;
      camSnap = null;
      if (snap) {
        r3f.camera.position.copy(snap.pos);
        r3f.camera.up.copy(snap.up);
        if (snap.isOrtho && (r3f.camera as THREE.OrthographicCamera).isOrthographicCamera) {
          const ortho = r3f.camera as THREE.OrthographicCamera;
          ortho.zoom = snap.zoom;
          ortho.updateProjectionMatrix();
        }
        r3f.camera.lookAt(snap.target);
        r3f.camera.updateMatrixWorld();
        const ctrl = r3f.controls as { target?: THREE.Vector3; update?: () => void } | null;
        if (ctrl?.target?.copy) {
          ctrl.target.copy(snap.target);
          ctrl.update?.();
        }
      }
      r3f.invalidate();
    } else {
      camSnap = null;
    }
  } catch {
    savedPr = null;
    camSnap = null;
  }

  useProject.getState().setScreenshotClean(false);
}

function bakeAndFinish(id: number, projectName: string) {
  if (id !== shotSeq) return;
  const r3f = getR3F();
  if (!r3f) {
    restoreShot(id);
    return;
  }

  try {
    r3f.gl.render(r3f.scene, r3f.camera);
    const url = bakePng(r3f.gl);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (projectName || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);
    downloadPng(url, `${safe}-${stamp}.png`);
  } catch {
    try {
      r3f.gl.render(r3f.scene, r3f.camera);
      downloadPng(r3f.gl.domElement.toDataURL('image/png'), 'neonmatik.png');
    } catch {
      /* still restore */
    }
  }
  restoreShot(id);
}

/** Public entry — also used if you bump screenshotNonce from the header button. */
export function runProductScreenshot(projectName?: string) {
  const r3f = getR3F();
  if (!r3f?.gl) return;

  const id = ++shotSeq;
  clearSafety();
  preloadWatermark();

  const { gl, scene, camera, controls, invalidate, size } = r3f;
  const name = projectName ?? useProject.getState().name;

  scene.background = null;
  gl.setClearColor(new THREE.Color(BG), 0);
  gl.setClearAlpha(0);

  const ctrl = controls as { target?: THREE.Vector3 } | null;
  const target = ctrl?.target?.clone?.() ?? new THREE.Vector3();
  const isOrtho = !!(camera as THREE.OrthographicCamera).isOrthographicCamera;
  camSnap = {
    pos: camera.position.clone(),
    target,
    up: camera.up.clone(),
    zoom: isOrtho ? (camera as THREE.OrthographicCamera).zoom : 1,
    isOrtho,
  };
  try {
    if (isOrtho) {
      const ortho = camera as THREE.OrthographicCamera;
      ortho.zoom = Math.max(0.4, ortho.zoom * 0.85);
      ortho.updateProjectionMatrix();
    } else {
      const away = camera.position.clone().sub(target);
      if (away.lengthSq() > 1e-6) {
        camera.position.copy(target).add(away.multiplyScalar(1.15));
        camera.lookAt(target);
        camera.updateMatrixWorld();
      }
    }
  } catch {
    /* framing optional */
  }

  if (savedPr == null) savedPr = gl.getPixelRatio();
  const w = Math.max(1, size?.width || gl.domElement.clientWidth);
  const h = Math.max(1, size?.height || gl.domElement.clientHeight);
  gl.setPixelRatio(shotPixelRatio(w, h, savedPr));
  gl.setSize(w, h, false);

  useProject.getState().setScreenshotClean(true);
  invalidate();

  safetyTimer = setTimeout(() => {
    if (shotSeq === id) restoreShot(id);
  }, 4000);

  // setTimeout settle — works in background tabs (rAF does not).
  let left = SETTLE_STEPS;
  const step = () => {
    if (shotSeq !== id) return;
    getR3F()?.invalidate();
    left -= 1;
    if (left > 0) {
      setTimeout(step, SETTLE_MS);
      return;
    }
    setTimeout(() => bakeAndFinish(id, name), SETTLE_MS);
  };
  setTimeout(step, SETTLE_MS);
}

/**
 * Thin React bridge: keep __neonmatikR3F fresh + watch screenshotNonce.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const three = useThree();
  const lastNonce = useRef(0);

  // Publish live R3F handle (CameraRig / button also use this).
  useEffect(() => {
    (globalThis as unknown as { __neonmatikR3F?: unknown }).__neonmatikR3F = three;
    (window as unknown as { __runProductScreenshot?: typeof runProductScreenshot }).__runProductScreenshot =
      runProductScreenshot;
  });

  useEffect(() => {
    preloadWatermark();
    // Clear a leftover clean flag from a previous crashed session only.
    if (useProject.getState().screenshotClean) {
      useProject.getState().setScreenshotClean(false);
    }
  }, []);

  // Keep nonce bridge for any old callers that still bump screenshotNonce.
  useEffect(() => {
    const next = nonce ?? 0;
    if (next <= 0 || next === lastNonce.current) return;
    lastNonce.current = next;
    runProductScreenshot(name);
  }, [nonce, name]);

  return null;
}
