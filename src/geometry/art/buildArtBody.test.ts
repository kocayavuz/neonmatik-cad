import { describe, expect, it } from 'vitest';
import { defaultArtBody, defaultGen1, defaultGen2, defaultGen3, defaultManufacturing } from '../../types/project';
import type { BuildInput } from '../modelTypes';
import { artContourShell, buildArtBody } from './buildArtBody';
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

describe('artContourShell', () => {
  it('follows an L-shaped path instead of filling a rectangle', () => {
    const L = [
      {
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 40 },
          { x: 30, y: 40 },
        ],
        closed: false,
      },
    ];
    const shell = artContourShell(L, 2.4, 10, 0);
    expect(shell.polys.length).toBeGreaterThan(0);
    // Contour around L is not a solid 40×30+margins rectangle — leave a missing corner void.
    // Bounding box still covers the L, but polygon area is well below the AABB of a plate.
    const b = shell.polys[0]!;
    expect(b.length).toBeGreaterThan(8);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of b) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const boxArea = (maxX - minX) * (maxY - minY);
    // Approx polygon area (shoelace).
    let area = 0;
    for (let i = 0; i < b.length; i++) {
      const a = b[i]!;
      const c = b[(i + 1) % b.length]!;
      area += a.x * c.y - c.x * a.y;
    }
    area = Math.abs(area) / 2;
    expect(area).toBeLessThan(boxArea * 0.85);
  });

  it('merges nearby strokes into one contour shell', () => {
    const paths = [
      { points: [{ x: 0, y: 0 }, { x: 40, y: 0 }], closed: false },
      { points: [{ x: 8, y: 6 }, { x: 40, y: 6 }], closed: false },
    ];
    const shell = artContourShell(paths, 2.4, 8, 2);
    expect(shell.polys.length).toBe(1);
    expect(shell.contour).toBeCloseTo(8, 5);
  });
});

describe('buildArtBody', () => {
  it('builds a contour shell with recessed neon preview', async () => {
    const result = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), bodyOffsetMm: 10, cornerFilletMm: 3 },
        paths: [
          { id: 'a', points: [{ x: 0, y: 10 }, { x: 60, y: 10 }], closed: false },
          { id: 'b', points: [{ x: 0, y: 0 }, { x: 60, y: 0 }], closed: false },
        ],
        pathLength: 120,
      }),
    );
    const exported = result.meshes.filter((m) => m.export);
    expect(exported).toHaveLength(1);
    expect(result.material.size.x).toBeGreaterThan(60);
    expect(result.meshes.some((m) => m.role === 'silicone' && !m.export)).toBe(true);
    expect(result.validation.every((v) => v.watertight)).toBe(true);
    expect(result.warnings.some((w) => w.includes('ART contour'))).toBe(true);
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
