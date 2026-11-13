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
 * Beauty product capture: opaque studio clear, higher DPR, full-res bloom,
 * CAD helpers hidden. Reads the canvas *after* EffectComposer.
 *
 * Only fires when screenshotNonce *increases* after mount — never on refresh,
 * Canvas remount, or generator tab switches.
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, size, invalidate } = useThree();
  /** null = not armed yet (ignore current nonce on mount/remount). */
  const lastNonce = useRef<number | null>(null);
  /** Frames left to wait after helpers hide + quality bump (React + composer). */
  const waitFrames = useRef(0);
  const prevPixelRatio = useRef(1);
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

    prevPixelRatio.current = gl.getPixelRatio();
    const pr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2);
    gl.setPixelRatio(pr);
    gl.setSize(size.width, size.height, false);
    // Opaque studio backdrop so the PNG is a full product render (not transparent watermark).
    gl.setClearColor(0x0b0d11, 1);

    useProject.getState().setScreenshotClean(true);
    waitFrames.current = 8;
    invalidate();
  }, [nonce, invalidate, gl, size.width, size.height]);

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
    gl.setPixelRatio(prevPixelRatio.current);
    gl.setSize(size.width, size.height, false);
    gl.setClearColor(0x000000, 0);
    useProject.getState().setScreenshotClean(false);
    invalidate();
  }, 1000);

  return null;
}
