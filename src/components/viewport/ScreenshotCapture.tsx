import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLetters } from '../../letters/lettersStore';
import { useProject } from '../../state/store';
import { LIT_LEVEL, type Appearance, type LitLevel } from '../../types/project';
import { THEMES } from '../../theme/themes';

/**
 * Product screenshot — module-level runner (not tied to useFrame / rAF).
 * Forces neon ON, keeps EffectComposer bloom (parıldama), then restores lighting.
 * Never call raw gl.render while bloom is mounted — it wipes the glow buffer.
 */

const BG = '#0b0d11';
const SETTLE_MS = 48;
const SETTLE_STEPS = 12;
/** Full-HD floor: short edge ≥1080, long edge ≥1920 when aspect allows. */
const MIN_SHORT_EDGE = 1080;
const MIN_LONG_EDGE = 1920;
const MAX_EDGE = 3840;

type R3F = {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  controls: unknown;
  invalidate: () => void;
  size: { width: number; height: number };
  /** R3F root advance — runs EffectComposer; do not replace with raw gl.render. */
  advance?: (timestamp?: number, runGlobalEffects?: boolean) => void;
};

type CamSnap = {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  up: THREE.Vector3;
  zoom: number;
  isOrtho: boolean;
};

type LitSnap = {
  ledOn: boolean;
  brightness: number;
  glowIntensity: number;
  litLevel: LitLevel | undefined;
  silicone: boolean;
};

let watermark: HTMLImageElement | null = null;
let shotSeq = 0;
/** True while a shot is mid-flight — remount must not clear screenshotClean. */
let capturing = false;
let savedPr: number | null = null;
let camSnap: CamSnap | null = null;
let litSnap: LitSnap | null = null;
let lettersLitSnap: { ledOn: boolean; brightness: number } | null = null;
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

function getGeneratorR3F(): R3F | null {
  return (globalThis as unknown as { __neonmatikR3F?: R3F }).__neonmatikR3F ?? null;
}

function getLettersR3F(): R3F | null {
  return (globalThis as unknown as { __neonmatikLettersR3F?: R3F }).__neonmatikLettersR3F ?? null;
}

/** Pixel ratio so the drawing buffer is at least 1080p (≈1920×1080). */
function shotPixelRatio(cssW: number, cssH: number, current: number): number {
  const w = Math.max(1, cssW);
  const h = Math.max(1, cssH);
  const short = Math.min(w, h);
  const long = Math.max(w, h);
  const needShort = MIN_SHORT_EDGE / short;
  const needLong = MIN_LONG_EDGE / long;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const want = Math.max(1, needShort, needLong, current, dpr * 0.9);
  return Math.min(want, MAX_EDGE / long);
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

function afterPaint(cb: () => void) {
  // Two rAFs ≈ after React commit + browser paint, then a short settle.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      setTimeout(cb, SETTLE_MS);
    });
  });
}

function forceGeneratorLit() {
  const appearance = useProject.getState().appearance;
  litSnap = {
    ledOn: appearance.ledOn,
    brightness: appearance.brightness,
    glowIntensity: appearance.glowIntensity,
    litLevel: appearance.litLevel,
    silicone: appearance.show.silicone !== false,
  };
  const mid = LIT_LEVEL.mid;
  const patch: Partial<Appearance> = {
    ledOn: true,
    litLevel: 'mid',
    brightness: Math.max(appearance.brightness || 0, mid.brightness),
    glowIntensity: Math.max(appearance.glowIntensity || 0, mid.glowIntensity),
    show: { ...appearance.show, silicone: true, led: true, channel: true },
  };
  useProject.getState().patchAppearance(patch);
}

function restoreGeneratorLit() {
  if (!litSnap) return;
  const appearance = useProject.getState().appearance;
  useProject.getState().patchAppearance({
    ledOn: litSnap.ledOn,
    brightness: litSnap.brightness,
    glowIntensity: litSnap.glowIntensity,
    litLevel: litSnap.litLevel,
    show: { ...appearance.show, silicone: litSnap.silicone },
  });
  litSnap = null;
}

function forceLettersLit() {
  const look = useLetters.getState().look;
  lettersLitSnap = { ledOn: look.ledOn, brightness: look.brightness };
  if (!look.ledOn || look.brightness < 40) {
    useLetters.getState().setLook({
      ledOn: true,
      brightness: Math.max(55, look.brightness || 0),
    });
  }
}

function restoreLettersLit() {
  if (!lettersLitSnap) return;
  useLetters.getState().setLook(lettersLitSnap);
  lettersLitSnap = null;
}

function restoreShot(id: number, kind: 'generator' | 'letters') {
  if (id !== shotSeq) return;
  clearSafety();
  const r3f = kind === 'generator' ? getGeneratorR3F() : getLettersR3F();

  try {
    if (r3f && savedPr != null) {
      const w = Math.max(1, r3f.size?.width || r3f.gl.domElement.clientWidth);
      const h = Math.max(1, r3f.size?.height || r3f.gl.domElement.clientHeight);
      r3f.gl.setPixelRatio(savedPr);
      r3f.gl.setSize(w, h, false);
    }
    savedPr = null;

    if (r3f) {
      if (kind === 'generator') {
        r3f.scene.background = null;
        r3f.gl.setClearColor(new THREE.Color(liveClearColor()), 0);
        r3f.gl.setClearAlpha(0);
      }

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

  if (kind === 'generator') {
    restoreGeneratorLit();
    useProject.getState().setScreenshotClean(false);
  } else {
    restoreLettersLit();
  }
  capturing = false;
}

function composeFrame(r3f: R3F) {
  // EffectComposer owns the frame while bloom is mounted — raw gl.render would wipe the glow.
  try {
    r3f.advance?.(performance.now(), true);
  } catch {
    r3f.invalidate();
  }
}

function bakeAndFinish(id: number, projectName: string, kind: 'generator' | 'letters') {
  if (id !== shotSeq) return;
  const r3f = kind === 'generator' ? getGeneratorR3F() : getLettersR3F();
  if (!r3f) {
    restoreShot(id, kind);
    return;
  }

  try {
    composeFrame(r3f);
    const url = bakePng(r3f.gl);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (projectName || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);
    downloadPng(url, `${safe}-${stamp}.png`);
  } catch {
    try {
      composeFrame(r3f);
      downloadPng(r3f.gl.domElement.toDataURL('image/png'), 'neonmatik.png');
    } catch {
      /* still restore */
    }
  }
  restoreShot(id, kind);
}

function frameCamera(r3f: R3F) {
  const { camera, controls } = r3f;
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
}

function bumpPixelRatio(r3f: R3F) {
  const { gl, size } = r3f;
  if (savedPr == null) savedPr = gl.getPixelRatio();
  const w = Math.max(1, size?.width || gl.domElement.clientWidth);
  const h = Math.max(1, size?.height || gl.domElement.clientHeight);
  const pr = shotPixelRatio(w, h, savedPr);
  gl.setPixelRatio(pr);
  gl.setSize(w, h, false);
}

function settleThenBake(id: number, name: string, kind: 'generator' | 'letters') {
  let left = SETTLE_STEPS;
  const step = () => {
    if (shotSeq !== id) return;
    const r3f = kind === 'generator' ? getGeneratorR3F() : getLettersR3F();
    if (r3f) composeFrame(r3f);
    // Wait until lit (+ clean chrome) actually landed so bloom has emissive neon to bloom.
    if (kind === 'generator') {
      const a = useProject.getState().appearance;
      const clean = useProject.getState().screenshotClean;
      if (!clean || !a.ledOn) {
        left = Math.max(left, 4);
      }
    } else {
      const look = useLetters.getState().look;
      if (!look.ledOn) left = Math.max(left, 4);
    }
    left -= 1;
    if (left > 0) {
      setTimeout(step, SETTLE_MS);
      return;
    }
    // One last composed frame, then read the canvas (no raw gl.render).
    afterPaint(() => bakeAndFinish(id, name, kind));
  };
  afterPaint(() => {
    if (shotSeq !== id) return;
    step();
  });
}

function beginShot(kind: 'generator' | 'letters', projectName?: string) {
  const r3f = kind === 'generator' ? getGeneratorR3F() : getLettersR3F();
  if (!r3f?.gl) return;

  const id = ++shotSeq;
  capturing = true;
  clearSafety();
  preloadWatermark();

  const name =
    projectName ??
    (kind === 'generator' ? useProject.getState().name : 'letters');

  if (kind === 'generator') {
    r3f.scene.background = null;
    r3f.gl.setClearColor(new THREE.Color(BG), 0);
    r3f.gl.setClearAlpha(0);
    forceGeneratorLit();
    useProject.getState().setScreenshotClean(true);
  } else {
    forceLettersLit();
  }

  frameCamera(r3f);
  bumpPixelRatio(r3f);
  r3f.invalidate();

  safetyTimer = setTimeout(() => {
    if (shotSeq === id) restoreShot(id, kind);
  }, 5000);

  settleThenBake(id, name, kind);
}

/** Generator product PNG — forces neon light on for the bake. */
export function runProductScreenshot(projectName?: string) {
  beginShot('generator', projectName);
}

/** 3D letters viewport PNG — forces LED on for the bake. */
export function runLettersScreenshot(projectName?: string) {
  beginShot('letters', projectName ?? 'letters');
}

/**
 * Thin React bridge: keep __neonmatikR3F fresh + watch screenshotNonce.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const three = useThree();
  const lastNonce = useRef(0);

  useEffect(() => {
    (globalThis as unknown as { __neonmatikR3F?: unknown }).__neonmatikR3F = three;
    (window as unknown as { __runProductScreenshot?: typeof runProductScreenshot }).__runProductScreenshot =
      runProductScreenshot;
  });

  useEffect(() => {
    preloadWatermark();
    // Only clear a leftover clean flag when no shot is running (remount mid-shot used to kill light).
    if (!capturing && useProject.getState().screenshotClean) {
      useProject.getState().setScreenshotClean(false);
    }
  }, []);

  useEffect(() => {
    const next = nonce ?? 0;
    if (next <= 0 || next === lastNonce.current) return;
    lastNonce.current = next;
    runProductScreenshot(name);
  }, [nonce, name]);

  return null;
}

/** Publish letters Canvas R3F handle for runLettersScreenshot. */
export function LettersScreenshotBridge() {
  const three = useThree();
  useEffect(() => {
    (globalThis as unknown as { __neonmatikLettersR3F?: unknown }).__neonmatikLettersR3F = three;
  });
  return null;
}
