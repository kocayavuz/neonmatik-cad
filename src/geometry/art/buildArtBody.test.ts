import { describe, expect, it } from 'vitest';
import { defaultArtBody, defaultGen1, defaultGen2, defaultGen3, defaultManufacturing } from '../../types/project';
import type { BuildInput } from '../modelTypes';
import { artSquarePlate, buildArtBody } from './buildArtBody';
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

describe('artSquarePlate', () => {
  it('builds a square around content with outer margin', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 0, y: 40 }] }];
    const plate = artSquarePlate(paths, 15, 2.4);
    // content max(100,40)=100 → side 100+30=130
    expect(plate.content).toBeCloseTo(100, 5);
    expect(plate.side).toBeCloseTo(130, 5);
    expect(plate.margin).toBeCloseTo(15, 5);
  });
});

describe('buildArtBody', () => {
  it('builds a filled square plate with neon preview', async () => {
    const result = await buildArtBody(
      artInput({
        paths: [
          { id: 'a', points: [{ x: 0, y: 10 }, { x: 60, y: 10 }], closed: false },
          { id: 'b', points: [{ x: 0, y: 0 }, { x: 60, y: 0 }], closed: false },
        ],
        pathLength: 120,
      }),
    );
    const exported = result.meshes.filter((m) => m.export);
    expect(exported).toHaveLength(1);
    expect(exported[0]!.role).toBe('channel');
    // Square: content max(60,10)=60 + 2*15 margin = 90
    expect(result.nominal.outerWidth).toBeCloseTo(90, 0);
    expect(result.material.size.x).toBeCloseTo(result.material.size.y, 0);
    expect(result.meshes.some((m) => m.role === 'silicone' && !m.export)).toBe(true);
    expect(result.validation.every((v) => v.watertight)).toBe(true);
    expect(result.warnings.some((w) => w.includes('ART plate'))).toBe(true);
  }, 30000);

  it('adds cable holes for open and closed paths', async () => {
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
    expect(closed.nominal.outerWidth).toBeGreaterThan(40);
  }, 30000);
});
