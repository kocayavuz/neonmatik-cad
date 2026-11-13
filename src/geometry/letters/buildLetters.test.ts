import { describe, expect, it } from 'vitest';
import { buildLetters, SAMPLE_LETTERS_SVG } from './buildLetters';

const base = {
  svgText: SAMPLE_LETTERS_SVG,
  faceMm: 2,
  fitClearanceMm: 0.2,
  ledHoleMm: 3,
  ledPitchMm: 12,
  draftDeg: 0,
};

describe('buildLetters', () => {
  it('extrudes sample filled SVG into an exportable mesh', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 12,
      wallMm: 2,
      style: 'solid',
      baseMarginMm: 4,
      baseHeightMm: 2,
      targetWidthMm: 100,
    });
    expect(result.parts.length).toBeGreaterThan(0);
    expect(result.parts[0]!.mesh.positions.length).toBeGreaterThan(9);
    expect(result.size.x).toBeGreaterThan(50);
    expect(result.size.z).toBeGreaterThan(10);
  }, 30000);

  it('builds a hollow shell when requested', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 16,
      wallMm: 2.5,
      style: 'shell',
      baseMarginMm: 0,
      baseHeightMm: 0,
      targetWidthMm: 80,
    });
    expect(result.parts[0]!.mesh.indices.length).toBeGreaterThan(0);
  }, 30000);

  it('builds acrylic + printed back as multiple parts', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 1.6,
      style: 'acrylic_printed_back',
      baseMarginMm: 0,
      baseHeightMm: 0,
      targetWidthMm: 120,
    });
    expect(result.parts.some((p) => p.role === 'body')).toBe(true);
    expect(result.parts.some((p) => p.role === 'face')).toBe(true);
  }, 30000);
});
