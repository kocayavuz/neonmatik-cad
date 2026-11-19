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

/** Target pixel ratio for product PNGs — live view stays light; shots go hi-res. */
function screenshotPixelRatio(current: number): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(3, Math.max(2.5, Math.max(current, dpr) * 2));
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
    const tileW = 56 * dpr;
    const tileH = Math.max(1, (img.naturalHeight / Math.max(1, img.naturalWidth)) * tileW);
    ctx.globalAlpha = 0.14;
    for (let y = 14 * dpr; y < out.height + tileH; y += tileH) {
      for (let x = 18 * dpr; x < out.width + tileW; x += tileW) {
        ctx.drawImage(img, x, y, tileW, tileH);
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
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, scene, invalidate, size } = useThree();
  const lastNonce = useRef<number | null>(null);
  // -1 = idle. Must NOT start at 0 — the after-render capture frame treats 0 as "ready".
  const waitFrames = useRef(-1);
  const nameRef = useRef(name);
  const busy = useRef(false);
  const restorePr = useRef<number | null>(null);
  nameRef.current = name;

  useEffect(() => {
    if (lastNonce.current === null) {
      lastNonce.current = nonce ?? 0;
      return;
    }
    const next = nonce ?? 0;
    // Only fire when the menu button bumps nonce above the last seen value.
    if (next <= 0 || next === lastNonce.current) return;
    lastNonce.current = next;

    // Transparent clear — empty pixels stay clear so we can composite logos underneath.
    scene.background = null;
    gl.setClearColor(new THREE.Color(0x0b0d11), 0);
    gl.setClearAlpha(0);

    // Live DPR is capped ~1–1.5; screenshots need a larger drawing buffer.
    if (restorePr.current == null) restorePr.current = gl.getPixelRatio();
    const w = Math.max(1, size.width || gl.domElement.clientWidth);
    const h = Math.max(1, size.height || gl.domElement.clientHeight);
    gl.setPixelRatio(screenshotPixelRatio(restorePr.current));
    gl.setSize(w, h, false);

    const store = useProject.getState();
    store.setScreenshotClean(true);
    // Reframe with dimension padding so W×H labels are inside the PNG.
    store.patchAppearance({
      fitNonce: (store.appearance.fitNonce || 0) + 1,
    });
    // Cotas Text + EffectComposer need settle time after DPR bump.
    waitFrames.current = 16;
    invalidate();
  }, [nonce, invalidate, gl, scene, size.width, size.height]);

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

    const restoreLiveDpr = () => {
      const prev = restorePr.current;
      restorePr.current = null;
      if (prev != null) {
        const w = Math.max(1, size.width || gl.domElement.clientWidth);
        const h = Math.max(1, size.height || gl.domElement.clientHeight);
        gl.setPixelRatio(prev);
        gl.setSize(w, h, false);
      }
      scene.background = null;
      gl.setClearColor(new THREE.Color(liveClearColor()), 0);
      gl.setClearAlpha(0);
      const store = useProject.getState();
      store.setScreenshotClean(false);
      // Restore live framing (drops temporary dimension padding).
      store.patchAppearance({
        fitNonce: (store.appearance.fitNonce || 0) + 1,
      });
      busy.current = false;
      invalidate();
    };

    void captureWithBrandLogos(gl, '#0b0d11')
      .then((url) => downloadPng(url, `${safe}-${stamp}.png`))
      .catch(() => {
        try {
          downloadPng(gl.domElement.toDataURL('image/png'), `${safe}-${stamp}.png`);
        } catch {
          /* ignore */
        }
      })
      .finally(restoreLiveDpr);
  }, -1);

  return null;
}
