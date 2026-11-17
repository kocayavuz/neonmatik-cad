import { describe, expect, it } from 'vitest';
import { defaultArtBody, defaultGen1, defaultGen2, defaultGen3, defaultManufacturing } from '../../types/project';
import type { BuildInput } from '../modelTypes';
import { artPlateRect, buildArtBody, roundedRectPoly } from './buildArtBody';
import { sectionArt } from '../profiles/section';

function artInput(over: Partial<BuildInput> = {}): BuildInput {
  const mfg = defaultManufacturing();
  return {
    generation: 1,
    bodyStyle: 'art',
    art: defaultArtBody(),
    paths: [{ id: 'p', points: [{ x: 0, y: 0 }, { x: 80, y: 0 }], closed: false }],
    gen1: defaultGen1(),
    gen2: defaultGen2(),
    gen3: defaultGen3(),
    pathLength: 80,
    warnings: [],
    cover: { ...mfg.cover, mode: 'none' },
    wiring: mfg.wiring,
    bridgeSegments: [],
    linkSegments: [],
    bridgeWidth: 4,
    bridgeThickness: 2,
    bridgeElevation: 0,
    mounts: [],
    split: { ...mfg.split, enabled: false },
    printer: { name: 'Test', x: 220, y: 220, z: 250 },
    density: 1.24,
    fdm: { nozzleDiameter: 0.4, layerHeight: 0.2, minWallThickness: 0.8 },
    ...over,
  };
}

describe('sectionArt', () => {
  it('clamps channel depth to leave bottom fill', () => {
    const section = sectionArt({
      ...defaultArtBody(),
      bodyHeightMm: 12,
      channelDepthMm: 20,
      bottomFillMm: 2,
    });
    expect(section.nominal.channelDepth).toBeCloseTo(10, 5);
    expect(section.nominal.floorZ).toBeCloseTo(2, 5);
    expect(section.warnings.some((w) => w.includes('clamped'))).toBe(true);
  });
});

describe('artPlateRect', () => {
  it('applies independent X/Y margins around content', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }] }];
    const plate = artPlateRect(paths, 20, 10, 2.4, 0);
    expect(plate.contentW).toBeCloseTo(100, 5);
    expect(plate.contentH).toBeCloseTo(40, 5);
    expect(plate.width).toBeCloseTo(140, 5);
    expect(plate.height).toBeCloseTo(60, 5);
    expect(plate.marginX).toBeCloseTo(20, 5);
    expect(plate.marginY).toBeCloseTo(10, 5);
  });

  it('fillets corners when radius > 0', () => {
    const sharp = roundedRectPoly(0, 0, 100, 50, 0);
    const round = roundedRectPoly(0, 0, 100, 50, 8);
    expect(sharp).toHaveLength(4);
    expect(round.length).toBeGreaterThan(16);
  });
});

describe('buildArtBody', () => {
  it('builds a filled plate with X/Y margins and neon preview', async () => {
    const result = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), bodyMarginXMm: 12, bodyMarginYMm: 8, cornerFilletMm: 5 },
        paths: [
          { id: 'a', points: [{ x: 0, y: 10 }, { x: 60, y: 10 }], closed: false },
          { id: 'b', points: [{ x: 0, y: 0 }, { x: 60, y: 0 }], closed: false },
        ],
        pathLength: 120,
      }),
    );
    const exported = result.meshes.filter((m) => m.export);
    expect(exported).toHaveLength(1);
    expect(result.nominal.outerWidth).toBeCloseTo(84, 0); // 60 + 2*12
    expect(result.material.size.x).toBeGreaterThan(result.material.size.y);
    expect(result.meshes.some((m) => m.role === 'silicone' && !m.export)).toBe(true);
    expect(result.validation.every((v) => v.watertight)).toBe(true);
    expect(result.warnings.some((w) => w.includes('ART plate'))).toBe(true);
  }, 30000);

  it('adds cable holes for closed paths', async () => {
    const closed = await buildArtBody(
      artInput({
        paths: [
          {
            id: 'o',
            closed: true,
            points: [
              { x: 0, y: 0 },
              { x: 40, y: 0 },
              { x: 40, y: 30 },
              { x: 0, y: 30 },
            ],
          },
        ],
        pathLength: 140,
      }),
    );
    expect(closed.material.solidVolumeMm3).toBeGreaterThan(100);
    expect(closed.meshes.filter((m) => m.export)).toHaveLength(1);
  }, 30000);
});
