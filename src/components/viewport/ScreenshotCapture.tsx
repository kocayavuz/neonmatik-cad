import { useThree } from '@react-three/fiber';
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

/** Renders once per screenshotNonce bump and downloads a PNG of the WebGL view. */
export function ScreenshotCapture() {
  const nonce = useProject((s) => s.appearance.screenshotNonce);
  const name = useProject((s) => s.name);
  const { gl, scene, camera } = useThree();
  const lastNonce = useRef(0);

  useEffect(() => {
    // Only fire when the user clicks Screenshot — ignore camera/scene/name churn.
    if (!nonce || nonce === lastNonce.current) return;
    lastNonce.current = nonce;
    // Force a fresh frame into the buffer, then grab pixels.
    gl.render(scene, camera);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safe = (name || 'neonmatik').replace(/[^\w\-]+/g, '_').slice(0, 40);
    try {
      const url = gl.domElement.toDataURL('image/png');
      downloadPng(url, `${safe}-${stamp}.png`);
    } catch {
      /* ignore tainted canvas */
    }
  }, [nonce, gl, scene, camera, name]);

  return null;
}
