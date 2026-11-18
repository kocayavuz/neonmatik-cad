import { describe, expect, it } from 'vitest';
import {
  defaultArtBody,
  defaultGen1,
  defaultGen2,
  defaultGen3,
  defaultManufacturing,
  normalizeArtBody,
} from '../../types/project';
import type { BuildInput } from '../modelTypes';
import {
  artContourShell,
  buildArtBody,
  estimateArtSignSize,
  resolveArtShell,
  suggestArtShellMode,
} from './buildArtBody';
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

function netArea(polys: { x: number; y: number }[][]) {
  return Math.abs(polys.reduce((sum, poly) => sum + signedArea(poly), 0));
}

describe('sectionArt', () => {
  it('stacks walls on top of the floor (total = bottom + walls)', () => {
    const section = sectionArt({
      ...defaultArtBody(),
      channelDepthMm: 11,
      bottomFillMm: 2.4,
    });
    expect(section.nominal.floorZ).toBeCloseTo(2.4, 5);
    expect(section.nominal.channelDepth).toBeCloseTo(11, 5);
    expect(section.nominal.outerHeight).toBeCloseTo(13.4, 5);
    expect(section.nominal.bottomThickness).toBeCloseTo(2.4, 5);
  });
});

describe('normalizeArtBody', () => {
  it('migrates legacy fill toggles to shellMode', () => {
    expect(normalizeArtBody({ fillInside: false, fillOutside: true }).shellMode).toBe('contour');
    expect(normalizeArtBody({ fillInside: true, fillOutside: true }).shellMode).toBe('shape');
    expect(normalizeArtBody({ shellMode: 'block' }).shellMode).toBe('block');
  });
});

describe('suggestArtShellMode', () => {
  it('picks letter shell (shape) for a VIYOLED-like multi-letter word', () => {
    const paths = Array.from({ length: 7 }, (_, i) => ({
      points: [
        { x: i * 18, y: 0 },
        { x: i * 18, y: 40 },
        { x: i * 18 + 10, y: 40 },
      ],
      closed: false,
    }));
    expect(suggestArtShellMode(paths)).toBe('shape');
  });

  it('picks contour for a closed heart-like shape', () => {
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
    expect(suggestArtShellMode(diamond)).toBe('contour');
  });

  it('picks contour for a single open S-like stroke', () => {
    const s = [
      {
        closed: false,
        points: [
          { x: 20, y: 0 },
          { x: 0, y: 5 },
          { x: 20, y: 15 },
          { x: 0, y: 25 },
          { x: 20, y: 30 },
        ],
      },
    ];
    expect(suggestArtShellMode(s)).toBe('contour');
  });
});

describe('resolveArtShell', () => {
  it('builds an AABB block plate', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 30 }], closed: false }];
    const shell = resolveArtShell(paths, {
      ...defaultArtBody(),
      shellMode: 'block',
      bodyOffsetMm: 12,
      bodyMarginXMm: 12,
      bodyMarginYMm: 12,
      cornerFilletMm: 6,
    });
    expect(shell.mode).toBe('block');
    expect(shell.polys).toHaveLength(1);
    expect(shell.width).toBeCloseTo(124, 0); // 100 + 2*12
    expect(shell.height).toBeCloseTo(54, 0); // 30 + 2*12
    expect(shell.polys[0]!.length).toBeGreaterThan(4); // filleted
  });

  it('supports independent X/Y margins and square fit', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }], closed: false }];
    const rect = resolveArtShell(paths, {
      ...defaultArtBody(),
      shellMode: 'block',
      marginLinked: false,
      bodyMarginXMm: 20,
      bodyMarginYMm: 5,
      cornerFilletMm: 0,
      blockFit: 'rect',
    });
    expect(rect.width).toBeCloseTo(140, 0);
    expect(rect.height).toBeCloseTo(30, 0);
    const square = resolveArtShell(paths, {
      ...defaultArtBody(),
      shellMode: 'block',
      bodyOffsetMm: 10,
      bodyMarginXMm: 10,
      bodyMarginYMm: 10,
      blockFit: 'square',
      cornerFilletMm: 0,
    });
    expect(square.width).toBeCloseTo(square.height, 5);
  });

  it('merge gap fuses nearby contour islands', () => {
    const paths = [
      { points: [{ x: 0, y: 0 }, { x: 20, y: 0 }], closed: false },
      { points: [{ x: 28, y: 0 }, { x: 48, y: 0 }], closed: false },
    ];
    const separate = resolveArtShell(paths, {
      ...defaultArtBody(),
      shellMode: 'contour',
      bodyOffsetMm: 2,
      mergeGapMm: 0,
      cornerFilletMm: 0,
    });
    const merged = resolveArtShell(paths, {
      ...defaultArtBody(),
      shellMode: 'contour',
      bodyOffsetMm: 2,
      mergeGapMm: 8,
      cornerFilletMm: 0,
    });
    expect(merged.polys.length).toBeLessThanOrEqual(separate.polys.length);
    expect(merged.mergeGap).toBeCloseTo(8, 5);
  });

  it('solid-fills contour interior so a closed O is not a hollow ring', () => {
    // Large ring + modest contour so a counter hole still exists before solidify.
    const circle: { x: number; y: number }[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      circle.push({ x: Math.cos(a) * 40, y: Math.sin(a) * 40 });
    }
    const paths = [{ points: circle, closed: true }];
    const hollow = artContourShell(paths, {
      grooveHalfMm: 2.4,
      contourMm: 8,
      filletMm: 0,
      fillInside: false,
      fillOutside: true,
      fillCounters: false,
    });
    const solid = artContourShell(paths, {
      grooveHalfMm: 2.4,
      contourMm: 8,
      filletMm: 0,
      fillInside: false,
      fillOutside: true,
      fillCounters: true,
    });
    // Hollow keeps a counter hole (negative ring); solid drops holes → outer-only slab.
    expect(hollow.polys.some((p) => signedArea(p) < 0)).toBe(true);
    expect(solid.polys.every((p) => signedArea(p) > 0)).toBe(true);
    expect(solid.polys.length).toBeLessThan(hollow.polys.length);
  });

  it('defaults use auto shell and 20 mm margin', () => {
    expect(defaultArtBody().bodyOffsetMm).toBe(20);
    expect(defaultArtBody().shellMode).toBe('auto');
    expect(defaultArtBody().cornerFilletMm).toBe(0);
  });

  it('estimates overall sign en × boy from paths + margin', () => {
    const paths = [{ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }], closed: false }];
    const size = estimateArtSignSize(paths, {
      ...defaultArtBody(),
      shellMode: 'block',
      bodyOffsetMm: 20,
      bodyMarginXMm: 20,
      bodyMarginYMm: 20,
      cornerFilletMm: 0,
    });
    expect(size.widthMm).toBeCloseTo(140, 0);
    expect(size.heightMm).toBeCloseTo(80, 0);
    expect(size.depthMm).toBeCloseTo(2.4 + 10, 5);
  });

  it('shape records filled closed loops', () => {
    const diamond = [
      {
        closed: true,
        points: [
          { x: 0, y: 25 },
          { x: 25, y: 0 },
          { x: 0, y: -25 },
          { x: -25, y: 0 },
        ],
      },
    ];
    const shape = resolveArtShell(diamond, {
      ...defaultArtBody(),
      shellMode: 'shape',
      bodyOffsetMm: 4,
      cornerFilletMm: 0,
    });
    expect(shape.filledLoops).toBe(1);
    expect(netArea(shape.polys)).toBeGreaterThan(1000);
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
});

describe('buildArtBody', () => {
  it('builds a block plate with recessed neon preview', async () => {
    const result = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), shellMode: 'block', bodyOffsetMm: 10, cornerFilletMm: 3 },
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
    expect(result.warnings.some((w) => w.includes('ART shell block'))).toBe(true);
  }, 30000);

  it('auto picks letter shell for many open letter paths', async () => {
    const paths = Array.from({ length: 7 }, (_, i) => ({
      id: `L${i}`,
      closed: false,
      points: [
        { x: i * 20, y: 0 },
        { x: i * 20 + 5, y: 35 },
        { x: i * 20 + 12, y: 0 },
      ],
    }));
    const result = await buildArtBody(
      artInput({
        art: { ...defaultArtBody(), shellMode: 'auto' },
        paths,
        pathLength: 400,
      }),
    );
    expect(result.warnings.some((w) => w.includes('auto→shape'))).toBe(true);
    expect(result.meshes.filter((m) => m.export)).toHaveLength(1);
  }, 30000);
});
