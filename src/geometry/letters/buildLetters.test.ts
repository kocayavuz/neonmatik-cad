import { describe, expect, it } from 'vitest';
import { buildLetters, SAMPLE_LETTERS_SVG } from './buildLetters';

describe('buildLetters', () => {
  it('extrudes sample filled SVG into an exportable mesh', async () => {
    const result = await buildLetters({
      svgText: SAMPLE_LETTERS_SVG,
      depthMm: 12,
      wallMm: 2,
      hollow: false,
      baseMarginMm: 4,
      baseHeightMm: 2,
      draftDeg: 0,
      targetWidthMm: 100,
    });
    expect(result.parts.length).toBeGreaterThan(0);
    expect(result.parts[0]!.mesh.positions.length).toBeGreaterThan(9);
    expect(result.size.x).toBeGreaterThan(50);
    expect(result.size.z).toBeGreaterThan(10);
  }, 30000);

  it('builds a hollow shell when requested', async () => {
    const result = await buildLetters({
      svgText: SAMPLE_LETTERS_SVG,
      depthMm: 16,
      wallMm: 2.5,
      hollow: true,
      baseMarginMm: 0,
      baseHeightMm: 0,
      draftDeg: 0,
      targetWidthMm: 80,
    });
    expect(result.parts[0]!.mesh.indices.length).toBeGreaterThan(0);
  }, 30000);
});
