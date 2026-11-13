import { Bloom, EffectComposer } from '@react-three/postprocessing';

/**
 * Cheap, static bloom — no drag toggling / resolution thrash (those caused stutter).
 * Live view stays at a low RT scale; beauty screenshots bump intensity only.
 */
export function AdaptiveBloom({
  enabled,
  intensity,
  beauty,
}: {
  enabled: boolean;
  intensity: number;
  beauty?: boolean;
}) {
  if (!enabled) return null;
  return (
    <EffectComposer multisampling={0} enabled resolutionScale={beauty ? 0.75 : 0.28}>
      <Bloom
        intensity={beauty ? Math.max(0.5, intensity * 1.25) : intensity}
        luminanceThreshold={beauty ? 0.28 : 0.45}
        luminanceSmoothing={0.75}
        mipmapBlur
      />
    </EffectComposer>
  );
}
