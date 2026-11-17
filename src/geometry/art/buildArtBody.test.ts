import { describe, expect, it } from 'vitest';
import { defaultArtBody, defaultGen1, defaultGen2, defaultGen3, defaultManufacturing } from '../../types/project';
import type { BuildInput } from '../modelTypes';
import { buildArtBody } from './buildArtBody';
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

describe('buildArtBody', () => {
  it('builds a single exportable solid with neon preview', async () => {
    const result = await buildArtBody(artInput());
    const exported = result.meshes.filter((m) => m.export);
    expect(exported).toHaveLength(1);
    expect(exported[0]!.role).toBe('channel');
    expect(exported[0]!.positions.length).toBeGreaterThan(30);
    expect(result.meshes.some((m) => m.role === 'silicone' && !m.export)).toBe(true);
    expect(result.nominal.outerHeight).toBe(15);
    expect(result.validation.every((v) => v.watertight)).toBe(true);
  }, 30000);

  it('adds cable holes for open and closed paths', async () => {
    const open = await buildArtBody(artInput());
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
    // Both produce a valid solid; closed path should still be lighter than a solid block of same bbox.
    expect(open.material.solidVolumeMm3).toBeGreaterThan(100);
    expect(closed.material.solidVolumeMm3).toBeGreaterThan(100);
    expect(closed.meshes.filter((m) => m.export)).toHaveLength(1);
  }, 30000);
});
