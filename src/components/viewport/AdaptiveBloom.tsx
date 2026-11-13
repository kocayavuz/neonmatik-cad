import { useThree } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useEffect, useState } from 'react';

/**
 * Bloom that stays cheap on large / HiDPI viewports (e.g. Mac Mini + external display).
 * Disables while the pointer is down on the canvas so orbit/pan stay responsive.
 */
export function AdaptiveBloom({
  enabled,
  intensity,
  beauty,
}: {
  enabled: boolean;
  intensity: number;
  /** Screenshot path — full-res bloom, ignore drag pause. */
  beauty?: boolean;
}) {
  const { gl, size, invalidate } = useThree();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = gl.domElement;
    const down = () => setDragging(true);
    const up = () => {
      setDragging(false);
      invalidate();
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [gl, invalidate]);

  if (!enabled) return null;

  const pixels = size.width * size.height;
  // Large canvas → lower bloom RT; beauty shots always full quality.
  let resolutionScale = 0.4;
  if (beauty) resolutionScale = 1;
  else if (pixels > 2_200_000) resolutionScale = 0.22;
  else if (pixels > 1_400_000) resolutionScale = 0.3;

  const active = beauty || !dragging;

  return (
    <EffectComposer multisampling={0} enabled={active} resolutionScale={resolutionScale}>
      <Bloom
        intensity={beauty ? Math.max(0.55, intensity * 1.35) : intensity}
        luminanceThreshold={beauty ? 0.26 : 0.38}
        luminanceSmoothing={0.7}
        mipmapBlur
        radius={beauty ? 0.7 : 0.5}
      />
    </EffectComposer>
  );
}
