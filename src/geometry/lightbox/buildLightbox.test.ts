import { describe, expect, it } from 'vitest';
import { buildLightbox, defaultLightboxParams, faceCutSvg } from './buildLightbox';

describe('buildLightbox', () => {
  it('builds a round double-sided box with export parts', async () => {
    const result = await buildLightbox({
      ...defaultLightboxParams(),
      shape: 'round',
      widthMm: 120,
      ringDepthMm: 40,
      separateMm: 0,
      text: '', // skip font network in unit test
    });
    const ids = result.parts.map((p) => p.id);
    expect(ids).toContain('ring');
    expect(ids).toContain('face');
    expect(ids).toContain('base');
    expect(result.size.x).toBeGreaterThan(50);
  }, 30000);

  it('exports an acrylic cut SVG', () => {
    const svg = faceCutSvg(defaultLightboxParams());
    expect(svg).toContain('<svg');
    expect(svg).toContain('path');
  });
});
