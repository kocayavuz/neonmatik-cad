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
 * then composite brand tiles under the WebGL pixels (toDataURL alone cannot see CSS).
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, scene, invalidate } = useThree();
  const lastNonce = useRef<number | null>(null);
  const waitFrames = useRef(0);
  const nameRef = useRef(name);
  const busy = useRef(false);
  nameRef.current = name;

  useEffect(() => {
    if (lastNonce.current === null) {
      lastNonce.current = nonce ?? 0;
      return;
    }
    const next = nonce ?? 0;
    if (!next || next === lastNonce.current) return;
    lastNonce.current = next;

    // Transparent clear — empty pixels stay clear so we can composite logos underneath.
    scene.background = null;
    gl.setClearColor(new THREE.Color(0x0b0d11), 0);
    gl.setClearAlpha(0);
    useProject.getState().setScreenshotClean(true);
    waitFrames.current = 6;
    invalidate();
  }, [nonce, invalidate, gl, scene]);

  // Priority MUST stay 0 — priority>0 disables R3F auto-render.
  useFrame(() => {
    if (waitFrames.current <= 0 || busy.current) return;
    waitFrames.current -= 1;
    if (waitFrames.current > 0) {
      invalidate();
      return;
    }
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
        scene.background = null;
        gl.setClearColor(new THREE.Color(liveClearColor()), 0);
        gl.setClearAlpha(0);
        useProject.getState().setScreenshotClean(false);
        busy.current = false;
        invalidate();
      });
  });

  return null;
}
