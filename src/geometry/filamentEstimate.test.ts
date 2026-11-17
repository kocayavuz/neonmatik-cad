import { describe, expect, it } from 'vitest';
import { estimatePetgFilament, PETG_DENSITY_G_CM3, PETG_FILAMENT_DIAMETER_MM } from './filamentEstimate';

describe('estimatePetgFilament', () => {
  it('converts solid volume to PETG mass and Ø1.75 length', () => {
    const volumeMm3 = 1000; // 1 cm³
    const est = estimatePetgFilament(volumeMm3);
    expect(est.massG).toBeCloseTo(PETG_DENSITY_G_CM3, 5);
    const area = Math.PI * (PETG_FILAMENT_DIAMETER_MM / 2) ** 2;
    expect(est.lengthMm).toBeCloseTo(volumeMm3 / area, 5);
    expect(est.lengthM).toBeCloseTo(est.lengthMm / 1000, 8);
  });
});
