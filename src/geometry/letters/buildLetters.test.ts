import { describe, expect, it } from 'vitest';
import { buildLetters, SAMPLE_LETTERS_SVG } from './buildLetters';

const base = {
  svgText: SAMPLE_LETTERS_SVG,
  faceMm: 2,
  ledPlateMm: 1.2,
  lipMm: 2,
  fitClearanceMm: 0.2,
  ledHoleMm: 3,
  ledPitchMm: 12,
  draftDeg: 0,
  baseMarginMm: 0,
  baseHeightMm: 0,
};

describe('buildLetters', () => {
  it('builds outer + front as three export parts', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 1.6,
      coverFit: 'outer',
      lighting: 'front',
      targetWidthMm: 120,
    });
    expect(result.parts.map((p) => p.role).sort()).toEqual(['back', 'face', 'led']);
    expect(result.parts.every((p) => p.export && p.mesh.positions.length > 9)).toBe(true);
    expect(result.coverFit).toBe('outer');
    expect(result.lighting).toBe('front');
    expect(result.size.z).toBeGreaterThan(20);
    expect(result.warnings.some((w) => w.includes('60/40'))).toBe(true);
  }, 30000);

  it('builds inner + back-lit with three parts', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 2,
      coverFit: 'inner',
      lighting: 'back',
      targetWidthMm: 100,
    });
    expect(result.parts).toHaveLength(3);
    expect(result.parts.some((p) => p.role === 'led')).toBe(true);
    expect(result.lighting).toBe('back');
    expect(result.coverFit).toBe('inner');
  }, 30000);

  it('migrates legacy acrylic style to cover+lighting', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 1.6,
      coverFit: 'outer',
      lighting: 'front',
      style: 'acrylic_printed_back',
      targetWidthMm: 80,
    });
    // Explicit coverFit/lighting win over legacy style when both present.
    expect(result.parts).toHaveLength(3);
  }, 30000);
});
