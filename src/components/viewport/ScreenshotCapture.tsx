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

/**
 * Product screenshot: hide CAD helpers, opaque studio clear, capture after bloom.
 * Only fires when screenshotNonce *increases* after mount — never on refresh.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, invalidate } = useThree();
  /** null = not armed yet (ignore current nonce on mount/remount). */
  const lastNonce = useRef<number | null>(null);
  const waitFrames = useRef(0);
  const nameRef = useRef(name);
  nameRef.current = name;

  useEffect(() => {
    if (lastNonce.current === null) {
      lastNonce.current = nonce ?? 0;
      return;
    }
    const next = nonce ?? 0;
    if (!next || next === lastNonce.current) return;
    lastNonce.current = next;

    gl.setClearColor(new THREE.Color(0x0b0d11), 1);
    useProject.getState().setScreenshotClean(true);
    waitFrames.current = 5;
    invalidate();
  }, [nonce, invalidate, gl]);

  // Priority MUST stay 0. Any useFrame priority > 0 sets R3F internal.priority and
  // disables automatic gl.render — the live viewport then never paints (blank/frozen).
  useFrame(() => {
    if (waitFrames.current <= 0) return;
    waitFrames.current -= 1;
    if (waitFrames.current > 0) {
      invalidate();
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (nameRef.current || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);
    try {
      const url = gl.domElement.toDataURL('image/png');
      downloadPng(url, `${safe}-${stamp}.png`);
    } catch {
      /* ignore tainted canvas */
    }
    // Restore the live theme clear — never leave alpha 0 (watermark-only dead view).
    gl.setClearColor(new THREE.Color(liveClearColor()), 1);
    gl.setClearAlpha(1);
    useProject.getState().setScreenshotClean(false);
    invalidate();
  });

  return null;
}
