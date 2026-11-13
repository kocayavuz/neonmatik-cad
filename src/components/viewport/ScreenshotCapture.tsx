import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useProject } from '../../state/store';

function downloadPng(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Captures the WebGL canvas after EffectComposer (bloom / glow), not a raw
 * gl.render which would skip neon lights.
 *
 * Only fires when screenshotNonce *increases* after mount — never on refresh,
 * Canvas remount, or generator tab switches.
 * Hides CAD helpers (XYZ gizmo, grid, dimensions) for a clean product shot.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, invalidate } = useThree();
  /** null = not armed yet (ignore current nonce on mount/remount). */
  const lastNonce = useRef<number | null>(null);
  /** Frames left to wait after helpers hide (React + composer). */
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
    useProject.getState().setScreenshotClean(true);
    waitFrames.current = 3;
    invalidate();
  }, [nonce, invalidate]);

  // Priority above EffectComposer (default 1) so we read the post-processed pixels.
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
    useProject.getState().setScreenshotClean(false);
    invalidate();
  }, 1000);

  return null;
}
