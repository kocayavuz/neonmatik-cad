import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { memo } from 'react';

/**
 * Live neon bloom when LEDs are on; stronger beauty pass for product screenshots.
 * EffectComposer owns rendering (priority>0) — only mount while bloom is needed.
 * Memoized so brightness slider ticks don't remount the composer graph.
 */
export const AdaptiveBloom = memo(
  function AdaptiveBloom({
    enabled,
    intensity,
    beauty,
  }: {
    enabled: boolean;
    intensity: number;
    beauty?: boolean;
  }) {
    if (!enabled) return null;
    const strength = beauty
      ? Math.max(1.0, intensity * 1.2)
      : Math.max(0.7, Math.min(1.55, intensity * 0.9));
    return (
      <EffectComposer multisampling={0} enabled resolutionScale={beauty ? 0.85 : 0.6}>
        <Bloom
          intensity={strength}
          luminanceThreshold={beauty ? 0.2 : 0.26}
          luminanceSmoothing={0.65}
          mipmapBlur
          radius={beauty ? 0.78 : 0.65}
        />
      </EffectComposer>
    );
  },
  (prev, next) =>
    prev.enabled === next.enabled &&
    prev.beauty === next.beauty &&
    Math.abs(prev.intensity - next.intensity) < 0.02,
);
