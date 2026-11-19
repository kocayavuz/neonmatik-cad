import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useProject } from '../../state/store';
import { THEMES } from '../../theme/themes';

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

let watermarkImg: HTMLImageElement | null = null;
let watermarkLoading: Promise<HTMLImageElement> | null = null;

function loadWatermark(): Promise<HTMLImageElement> {
  if (watermarkImg?.complete) return Promise.resolve(watermarkImg);
  if (watermarkLoading) return watermarkLoading;
  watermarkLoading = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      watermarkImg = img;
      resolve(img);
    };
    img.onerror = () => reject(new Error('watermark'));
    img.src = '/brand-watermark.webp';
  });
  return watermarkLoading;
}

/** Cap DPR so retina + large viewports don't allocate multi‑megapixel buffers (main-thread freeze). */
function screenshotPixelRatio(cssW: number, cssH: number, current: number): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const want = Math.min(2, Math.max(1.25, Math.max(current, dpr)));
  const maxEdge = 1920;
  const edge = Math.max(cssW, cssH, 1);
  return Math.min(want, maxEdge / edge);
}

/** Composite theme bg + brand tiles UNDER the WebGL buffer (logos never land on the solid). */
async function captureWithBrandLogos(gl: THREE.WebGLRenderer, bg: string): Promise<string> {
  const src = gl.domElement;
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  if (!ctx) return src.toDataURL('image/png');

  ctx.fillStyle = bg || '#0b0d11';
  ctx.fillRect(0, 0, out.width, out.height);

  try {
    const img = await loadWatermark();
    const dpr = src.width / Math.max(1, src.clientWidth);
    const tileW = Math.max(48, 56 * dpr);
    const tileH = Math.max(48, (img.naturalHeight / Math.max(1, img.naturalWidth)) * tileW);
    // Hard cap iterations — a bad asset must not freeze the page.
    const maxTiles = 400;
    let drawn = 0;
    ctx.globalAlpha = 0.14;
    outer: for (let y = 14 * dpr; y < out.height + tileH; y += tileH) {
      for (let x = 18 * dpr; x < out.width + tileW; x += tileW) {
        ctx.drawImage(img, x, y, tileW, tileH);
        if (++drawn >= maxTiles) break outer;
      }
    }
    ctx.globalAlpha = 1;
  } catch {
    /* logos optional if asset missing */
  }

  ctx.drawImage(src, 0, 0);
  return out.toDataURL('image/png');
}

/**
 * Product screenshot: hide CAD helpers, keep transparent clear so solid covers logos,
 * bump drawing-buffer DPR for a sharp PNG, then composite brand tiles under WebGL pixels.
 *
 * Must never leave screenshotClean / high DPR stuck — that freezes the live viewport.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, scene, invalidate, size, camera, controls } = useThree();
  const lastNonce = useRef<number | null>(null);
  // -1 = idle. Must NOT start at 0 — the after-render capture frame treats 0 as "ready".
  const waitFrames = useRef(-1);
  const nameRef = useRef(name);
  const busy = useRef(false);
  const restorePr = useRef<number | null>(null);
  const safetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const camSnapshot = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    zoom: number;
    up: THREE.Vector3;
  } | null>(null);
  nameRef.current = name;

  const clearSafety = () => {
    if (safetyTimer.current != null) {
      clearTimeout(safetyTimer.current);
      safetyTimer.current = null;
    }
  };

  const restoreLive = () => {
    clearSafety();
    const prev = restorePr.current;
    restorePr.current = null;
    try {
      if (prev != null) {
        const w = Math.max(1, size.width || gl.domElement.clientWidth);
        const h = Math.max(1, size.height || gl.domElement.clientHeight);
        gl.setPixelRatio(prev);
        gl.setSize(w, h, false);
      }
      scene.background = null;
      gl.setClearColor(new THREE.Color(liveClearColor()), 0);
      gl.setClearAlpha(0);

      // Restore camera without a Zustand fitNonce bump (that was re-entering React mid-capture).
      const snap = camSnapshot.current;
      camSnapshot.current = null;
      if (snap) {
        camera.position.copy(snap.pos);
        camera.up.copy(snap.up);
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
          (camera as THREE.OrthographicCamera).zoom = snap.zoom;
          (camera as THREE.OrthographicCamera).updateProjectionMatrix();
        }
        camera.lookAt(snap.target);
        camera.updateMatrixWorld();
        const ctrl = controls as unknown as { target?: THREE.Vector3; update?: () => void } | null;
        if (ctrl?.target && typeof ctrl.target.copy === 'function') {
          ctrl.target.copy(snap.target);
          ctrl.update?.();
        }
      }
    } catch {
      /* restore best-effort */
    }
    useProject.getState().setScreenshotClean(false);
    waitFrames.current = -1;
    busy.current = false;
    invalidate();
  };

  // Clear leftover clean-mode from a previous crashed shot (high DPR / frozen UI).
  useEffect(() => {
    if (useProject.getState().screenshotClean && waitFrames.current < 0 && !busy.current) {
      useProject.getState().setScreenshotClean(false);
    }
  }, []);

  useEffect(() => {
    if (lastNonce.current === null) {
      lastNonce.current = nonce ?? 0;
      return;
    }
    const next = nonce ?? 0;
    // Only fire when the menu button bumps nonce above the last seen value.
    if (next <= 0 || next === lastNonce.current) return;
    lastNonce.current = next;

    // Previous shot stuck? Force clean slate so the button always works.
    clearSafety();
    if (busy.current || waitFrames.current >= 0 || restorePr.current != null) {
      restoreLive();
    }

    // Transparent clear — empty pixels stay clear so we can composite logos underneath.
    scene.background = null;
    gl.setClearColor(new THREE.Color(0x0b0d11), 0);
    gl.setClearAlpha(0);

    // Snapshot camera, then pull back slightly so W×H labels fit — no fitNonce React storm.
    const ctrl = controls as unknown as { target?: THREE.Vector3 } | null;
    const target = ctrl?.target?.clone?.() ?? new THREE.Vector3(0, 0, 0);
    camSnapshot.current = {
      pos: camera.position.clone(),
      target,
      zoom: (camera as THREE.OrthographicCamera).isOrthographicCamera
        ? (camera as THREE.OrthographicCamera).zoom
        : 1,
      up: camera.up.clone(),
    };
    try {
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const ortho = camera as THREE.OrthographicCamera;
        ortho.zoom = Math.max(0.35, ortho.zoom * 0.82);
        ortho.updateProjectionMatrix();
      } else {
        const away = camera.position.clone().sub(target);
        camera.position.copy(target).add(away.multiplyScalar(1.18));
        camera.lookAt(target);
        camera.updateMatrixWorld();
      }
    } catch {
      /* framing optional */
    }

    // Live DPR is capped ~1–1.5; screenshots need a modestly larger buffer — not 3× retina.
    if (restorePr.current == null) restorePr.current = gl.getPixelRatio();
    const w = Math.max(1, size.width || gl.domElement.clientWidth);
    const h = Math.max(1, size.height || gl.domElement.clientHeight);
    gl.setPixelRatio(screenshotPixelRatio(w, h, restorePr.current));
    gl.setSize(w, h, false);

    useProject.getState().setScreenshotClean(true);
    waitFrames.current = 8;
    busy.current = false;
    // Hard abort if capture never finishes (toDataURL / GPU stall).
    safetyTimer.current = setTimeout(() => {
      if (busy.current || waitFrames.current >= 0 || restorePr.current != null) {
        restoreLive();
      }
    }, 4000);
    invalidate();
  }, [nonce, invalidate, gl, scene, size.width, size.height, camera, controls]);

  // Countdown at priority 0 (before render). Capture at -1 (after render) so
  // preserveDrawingBuffer can stay false during live orbit without blank PNGs.
  useFrame(() => {
    if (waitFrames.current <= 0 || busy.current) return;
    waitFrames.current -= 1;
    if (waitFrames.current > 0) invalidate();
  });

  useFrame(() => {
    if (waitFrames.current !== 0 || busy.current) return;
    // Latch so we only fire once after the countdown lands on 0.
    waitFrames.current = -1;
    busy.current = true;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (nameRef.current || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);

    void captureWithBrandLogos(gl, '#0b0d11')
      .then((url) => downloadPng(url, `${safe}-${stamp}.png`))
      .catch(() => {
        try {
          downloadPng(gl.domElement.toDataURL('image/png'), `${safe}-${stamp}.png`);
        } catch {
          /* ignore */
        }
      })
      .finally(() => {
        restoreLive();
      });
  }, -1);

  useEffect(() => () => {
    clearSafety();
    // Unmount mid-shot must not leave high DPR / clean mode on.
    if (restorePr.current != null || useProject.getState().screenshotClean) {
      try {
        const prev = restorePr.current;
        restorePr.current = null;
        if (prev != null) {
          gl.setPixelRatio(prev);
        }
      } catch {
        /* ignore */
      }
      useProject.getState().setScreenshotClean(false);
    }
    busy.current = false;
    waitFrames.current = -1;
  }, [gl]);

  return null;
}
