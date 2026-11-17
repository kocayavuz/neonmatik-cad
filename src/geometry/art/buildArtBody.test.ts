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

function signedArea(poly: { x: number; y: number }[]) {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const c = poly[(i + 1) % poly.length]!;
    area += a.x * c.y - c.x * a.y;
  }
  return area / 2;
}

function polyArea(poly: { x: number; y: number }[]) {
  return Math.abs(signedArea(poly));
}

/** Net filled area (outers − holes) after Clipper winding. */
function netArea(polys: { x: number; y: number }[][]) {
  return Math.abs(polys.reduce((sum, poly) => sum + signedArea(poly), 0));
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
  const baseOpts = {
    grooveHalfMm: 2.4,
    contourMm: 10,
    filletMm: 0,
    fillInside: false,
    fillOutside: true,
  };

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
    const shell = artContourShell(L, baseOpts);
    expect(shell.polys.length).toBeGreaterThan(0);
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
    expect(polyArea(b)).toBeLessThan(boxArea * 0.85);
  });

  it('merges nearby strokes into one contour shell', () => {
    const paths = [
      { points: [{ x: 0, y: 0 }, { x: 40, y: 0 }], closed: false },
      { points: [{ x: 8, y: 6 }, { x: 40, y: 6 }], closed: false },
    ];
    const shell = artContourShell(paths, { ...baseOpts, contourMm: 8, filletMm: 2 });
    expect(shell.polys.length).toBe(1);
    expect(shell.contour).toBeCloseTo(8, 5);
  });

  it('fillInside solid-fills a closed heart-like loop', () => {
    // Diamond closed loop — hollow ribbon vs filled interior.
    const diamond = [
      {
        closed: true,
        points: [
          { x: 0, y: 20 },
          { x: 20, y: 0 },
          { x: 0, y: -20 },
          { x: -20, y: 0 },
        ],
      },
    ];
    const hollow = artContourShell(diamond, {
      ...baseOpts,
      contourMm: 4,
      fillInside: false,
      fillOutside: false,
    });
    const filled = artContourShell(diamond, {
      ...baseOpts,
      contourMm: 4,
      fillInside: true,
      fillOutside: false,
    });
    expect(filled.filledLoops).toBe(1);
    expect(hollow.filledLoops).toBe(0);
    expect(netArea(filled.polys)).toBeGreaterThan(netArea(hollow.polys) * 1.5);
  });

  it('fillOutside false keeps contour distance at 0', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 50, y: 0 }], closed: false }];
    const shell = artContourShell(paths, { ...baseOpts, fillOutside: false });
    expect(shell.contour).toBe(0);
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

  it('fills closed path interior when fillInside is on', async () => {
    const hollow = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), fillInside: false, fillOutside: false, bodyOffsetMm: 4 },
        paths: [
          {
            id: 'heart',
            closed: true,
            points: [
              { x: 0, y: 25 },
              { x: 25, y: 0 },
              { x: 0, y: -25 },
              { x: -25, y: 0 },
            ],
          },
        ],
        pathLength: 140,
      }),
    );
    const filled = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), fillInside: true, fillOutside: false, bodyOffsetMm: 4 },
        paths: [
          {
            id: 'heart',
            closed: true,
            points: [
              { x: 0, y: 25 },
              { x: 25, y: 0 },
              { x: 0, y: -25 },
              { x: -25, y: 0 },
            ],
          },
        ],
        pathLength: 140,
      }),
    );
    expect(filled.material.solidVolumeMm3).toBeGreaterThan(hollow.material.solidVolumeMm3 * 1.4);
  }, 30000);
});
