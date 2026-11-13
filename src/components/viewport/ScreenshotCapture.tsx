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
 */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, invalidate } = useThree();
  const lastNonce = useRef(0);
  const pending = useRef(false);
  const nameRef = useRef(name);
  nameRef.current = name;

  useEffect(() => {
    if (!nonce || nonce === lastNonce.current) return;
    lastNonce.current = nonce;
    pending.current = true;
    // Demand another composed frame so bloom is in the drawing buffer.
    invalidate();
  }, [nonce, invalidate]);

  // Priority above EffectComposer (default 1) so we read the post-processed pixels.
  useFrame(() => {
    if (!pending.current) return;
    pending.current = false;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (nameRef.current || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);
    try {
      const url = gl.domElement.toDataURL('image/png');
      downloadPng(url, `${safe}-${stamp}.png`);
    } catch {
      /* ignore tainted canvas */
    }
  }, 1000);

  return null;
}
