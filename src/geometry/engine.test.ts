import { describe, expect, it } from 'vitest';
import { buildModel } from './buildModel';
import { meshToStl } from './export/files';
import {
  areParallelPassSiblings,
  expandParallelPasses,
  filletPolyline,
  parallelOffsets,
  parallelOffsetsSides,
  prepareDrawing,
} from './paths/process';
import { migrateParallelSides } from '../types/project';
import { analyzeManufacture } from './paths/manufactureCheck';
import { offsetStroke } from './channel/offset';
import { buildSection, sectionArea } from './profiles/section';
import { flattenPathData } from './svg/pathData';
import { parseSvg } from './svg/parseSvg';
import { channelOuterWidth, LETTER_CLEARANCE_MM, minCenterlineGapMm } from '../design/spacing';
import { defaultGen1, defaultGen2, defaultGen3, defaultManufacturing } from '../types/project';
import type { BuildInput } from './modelTypes';
import { validateMesh } from './validation/validate';

function loopPerimeter(loop: { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

function line(length: number, y = 0): BuildInput['paths'] {
  return [{ id: 'p', points: [{ x: 0, y }, { x: length, y }], closed: false }];
}

function input(over: Partial<BuildInput> = {}): BuildInput {
  const mfg = defaultManufacturing();
  return {
    generation: 1,
    bodyStyle: 'channel',
    art: {
      shellMode: 'auto',
      bodyOffsetMm: 20,
      bodyMarginXMm: 20,
      bodyMarginYMm: 20,
      marginLinked: true,
      cornerFilletMm: 0,
      blockFit: 'rect',
      mergeGapMm: 0,
      fillCounters: true,
      shellJoin: 'round',
      bodyHeightMm: 12.4,
      channelWidthMm: 4.8,
      channelDepthMm: 10,
      bottomFillMm: 2.4,
      cableHoleMm: 3.8,
    },
    paths: line(100),
    gen1: { ...defaultGen1(), neonWidth: 6, neonHeight: 6, insertionClearance: 0, printingTolerance: 0, channelDepth: 6, wallThickness: 1.2, bottomThickness: 1.5, lips: false, openTop: true, internalMode: 'auto', baseMargin: 0, baseHeight: 0 },
    gen2: { ...defaultGen2(), rails: false, lipWidth: 0, lipHeight: 0, lipZ: 0, baseMargin: 0, baseHeight: 0 },
    gen3: defaultGen3(),
    pathLength: 100,
    warnings: [],
    cover: { ...mfg.cover, mode: 'none' },
    wiring: { ...mfg.wiring, enabled: false },
    bridgeSegments: [],
    linkSegments: [],
    bridgeWidth: 4,
    bridgeThickness: 2,
    bridgeElevation: 0,
    mounts: [],
    split: { ...mfg.split, enabled: false },
    printer: { name: 'Test bed', x: 220, y: 220, z: 250 },
    density: 1.24,
    fdm: { nozzleDiameter: 0.4, layerHeight: 0.2, minWallThickness: 0.8 },
    ...over,
  };
}

describe('svg and paths', () => {
  it('reads lines, curves, arcs, and transforms', () => {
    const linePath = flattenPathData('M0 0 H100 V20');
    expect(linePath[0].points.at(-1)).toEqual({ x: 100, y: 20 });
    const arc = flattenPathData('M0 0 A10 10 0 0 1 10 10', 0.1);
    const length = arc[0].points.reduce((sum, point, index, points) => (index ? sum + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) : 0), 0);
    expect(length).toBeGreaterThan(15);
    expect(length).toBeLessThan(16.4);
    const svg = parseSvg('<svg width="20mm" height="10mm" viewBox="0 0 10 5"><g transform="translate(1,0)"><path d="M0 0 L9 0" fill="none" stroke="#000"/></g><text>Hi</text><rect width="2" height="2"/></svg>');
    expect(svg.paths.filter((p) => p.role === 'stroke')).toHaveLength(1);
    expect(svg.paths.some((p) => p.role === 'outline')).toBe(true);
    expect(svg.warnings.some((warning) => warning.message.includes('Text'))).toBe(true);
    const filled = parseSvg('<svg><path d="M0 0 L10 0 L10 10 Z"/></svg>');
    expect(filled.paths).toHaveLength(1);
    expect(filled.paths[0].role).toBe('outline');
  });

  it('collapses nested filled outlines into a centerline', () => {
    const drawing = prepareDrawing(
      '<svg viewBox="0 0 40 40"><path d="M2 2 H38 V38 H2 Z" fill="#000"/><path d="M10 10 H30 V30 H10 Z" fill="#000"/></svg>',
      {
        resolution: 0.4,
        cornerRadius: 0,
        cleanup: false,
        minSegment: 0.2,
        includeFilled: false,
        minBendRadius: 2,
        maxGap: 20,
        splitClosed: false,
      },
    );
    expect(drawing.paths.length).toBeGreaterThanOrEqual(1);
    expect(drawing.warnings.some((w) => w.code === 'svgCollapsed' || w.message.includes('Collapsed'))).toBe(true);
  });

  it('keeps a sharp corner while dropping a tiny segment', () => {
    const drawing = prepareDrawing('<svg><path d="M0 0 L10 0 L10.05 0 L10 10" fill="none" stroke="#000"/></svg>', {
      resolution: 0.4,
      cornerRadius: 0,
      cleanup: true,
      minSegment: 0.2,
      includeFilled: false,
      minBendRadius: 2,
      maxGap: 20,
    });
    const points = drawing.paths[0].points;
    expect(points.some((point) => Math.abs(point.x - 10) < 0.2 && Math.abs(point.y) < 0.2)).toBe(true);
    expect(Math.max(...points.map((point) => point.y)) - Math.min(...points.map((point) => point.y))).toBeGreaterThan(9);
  });

  it('fillets a right angle at the requested radius', () => {
    const filleted = filletPolyline([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }], 4, false);
    const corner = filleted.points.reduce((best, point) => (Math.hypot(point.x - 20, point.y) < Math.hypot(best.x - 20, best.y) ? point : best));
    expect(Math.hypot(corner.x - 20, corner.y)).toBeGreaterThan(1);
    expect(filleted.points[0]).toEqual({ x: 0, y: 0 });
  });

  it('samples a curved monoline denser at fine curve resolution', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="48mm" height="48mm" viewBox="0 0 48 48">' +
      '<path d="M24 4 C36 4 44 12 44 24 C44 36 36 44 24 44 C12 44 4 36 4 24 C4 12 12 4 24 4" fill="none" stroke="#000" stroke-width="1"/>' +
      '</svg>';
    const coarse = prepareDrawing(svg, {
      resolution: 0.35,
      cornerRadius: 0,
      cleanup: true,
      minSegment: 0.2,
      includeFilled: false,
      minBendRadius: 2,
      maxGap: 20,
    });
    const fine = prepareDrawing(svg, {
      resolution: 0.12,
      cornerRadius: 0,
      cleanup: true,
      minSegment: 0.12,
      includeFilled: false,
      minBendRadius: 2,
      maxGap: 20,
    });
    expect(fine.paths[0].points.length).toBeGreaterThan(coarse.paths[0].points.length * 1.4);
    expect(fine.paths[0].points.length).toBeGreaterThan(40);
  });
});

describe('channel remates', () => {
  it('round end caps outline longer than butt ends', () => {
    const pts = [{ x: 0, y: 0 }, { x: 40, y: 0 }];
    const round = offsetStroke(pts, 4, false, 'round');
    const butt = offsetStroke(pts, 4, false, 'butt');
    expect(round.length).toBeGreaterThan(0);
    expect(butt.length).toBeGreaterThan(0);
    const roundLen = round.reduce((sum, loop) => sum + loopPerimeter(loop), 0);
    const buttLen = butt.reduce((sum, loop) => sum + loopPerimeter(loop), 0);
    expect(roundLen).toBeGreaterThan(buttLen);
  });

  it('round joins yield denser L-corner outline than miter', () => {
    const L = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 30 },
    ];
    const round = offsetStroke(L, 4, false, 'round', 'round');
    const miter = offsetStroke(L, 4, false, 'round', 'miter');
    expect(round.length).toBeGreaterThan(0);
    expect(miter.length).toBeGreaterThan(0);
    const roundVerts = round.reduce((sum, loop) => sum + loop.length, 0);
    const miterVerts = miter.reduce((sum, loop) => sum + loop.length, 0);
    const roundLen = round.reduce((sum, loop) => sum + loopPerimeter(loop), 0);
    const miterLen = miter.reduce((sum, loop) => sum + loopPerimeter(loop), 0);
    expect(roundVerts).toBeGreaterThan(miterVerts);
    expect(roundLen).toBeGreaterThan(miterLen * 0.98);
  });

  it('defaults base margin to 0 with walls on floor (no flange)', () => {
    expect(defaultGen1().baseMargin).toBe(0);
    expect(defaultGen1().baseHeight).toBe(0);
    expect(defaultGen1().bottomThickness).toBe(2.4);
    expect(defaultGen1().wallThickness).toBe(1.6);
    expect(defaultGen1().channelDepth).toBe(10);
    expect(defaultGen2().baseMargin).toBe(0);
    expect(defaultGen2().baseHeight).toBe(0);
    const section = buildSection(1, defaultGen1(), defaultGen2(), defaultGen3());
    expect(section.nominal.floorZ).toBeCloseTo(2.4, 5);
    expect(section.nominal.channelDepth).toBe(10);
    expect(section.nominal.outerHeight).toBeCloseTo(12.4, 5);
  });

  it('builds a floor lip from base margin alone (no flange height)', () => {
    const section = buildSection(
      1,
      { ...defaultGen1(), baseMargin: 6, baseHeight: 0, bottomThickness: 2.4 },
      defaultGen2(),
      defaultGen3(),
    );
    expect(section.nominal.baseMargin).toBe(6);
    expect(section.nominal.baseHeight).toBe(0);
    const ys = section.loops[0]!.map((p) => p.y);
    const halfOuter = section.nominal.outerWidth / 2;
    expect(Math.max(...ys)).toBeGreaterThan(halfOuter + 5);
  });
});

describe('solids', () => {
  it('builds a dimensionally accurate generation 1 channel', async () => {
    const section = buildSection(1, input().gen1, input().gen2, input().gen3);
    expect(sectionArea(section.loops)).toBeCloseTo(27, 1);
    const result = await buildModel(input());
    expect(result.printability.ready).toBe(true);
    expect(result.meshes.some((mesh) => mesh.role === 'silicone')).toBe(true);
    expect(result.meshes.filter((mesh) => mesh.role === 'led')).toHaveLength(0);
    const channel = result.meshes.find((mesh) => mesh.role === 'channel')!;
    const report = validateMesh('channel', channel);
    expect(report.watertight).toBe(true);
    expect(report.volume).toBeGreaterThan(2700);
    expect(report.volume).toBeLessThan(3000);
    const size = result.material.size;
    // Round open ends (SignFlex remates) extend past the centerline by ~outer half-width each side.
    expect(size.x).toBeGreaterThan(107);
    expect(size.x).toBeLessThan(110);
    expect(size.y).toBeGreaterThan(8.2);
    expect(size.y).toBeLessThan(8.6);
    expect(size.z).toBeGreaterThan(7.3);
    expect(size.z).toBeLessThan(7.7);
    const stl = meshToStl(channel);
    expect(stl.byteLength).toBe(84 + (channel.indices.length / 3) * 50);
  });

  it('handles a sharp corner, a closed path, generations 2 and 3, and a crossing', async () => {
    const corner = await buildModel(input({ paths: [{ id: 'l', points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }], closed: false }], pathLength: 70 }));
    expect(validateMesh('corner', corner.meshes.find((mesh) => mesh.export)!).watertight).toBe(true);
    const closed = await buildModel(input({
      paths: [{ id: 'o', points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }], closed: true }],
      pathLength: 140,
    }));
    const closedMesh = closed.meshes.find((mesh) => mesh.export)!;
    expect(validateMesh('closed', closedMesh).watertight).toBe(true);
    expect(closed.material.solidVolumeMm3).toBeLessThan(40 * 30 * 8);
    const gen2 = await buildModel(input({ generation: 2, gen2: { ...defaultGen2(), rails: true, lipWidth: 0.8, lipHeight: 1 } }));
    expect(validateMesh('gen2', gen2.meshes.find((mesh) => mesh.role === 'channel')!).watertight).toBe(true);
    expect(gen2.meshes.some((mesh) => mesh.role === 'led')).toBe(true);
    expect(gen2.meshes.some((mesh) => mesh.role === 'silicone')).toBe(true);
    // Sharp "N" diagonal — bead must stay wall-local (no Clipper spike past outer half-width).
    const nPaths: BuildInput['paths'] = [
      {
        id: 'n',
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 60 },
          { x: 36, y: 0 },
          { x: 36, y: 60 },
        ],
        closed: false,
      },
    ];
    const gen2N = await buildModel(
      input({
        generation: 2,
        paths: nPaths,
        pathLength: 60 + Math.hypot(36, 60) + 60,
        gen2: { ...defaultGen2(), rails: true, lipWidth: 0.7, lipHeight: 0.8 },
      }),
    );
    const nChannel = gen2N.meshes.find((mesh) => mesh.role === 'channel')!;
    expect(validateMesh('gen2-n', nChannel).watertight).toBe(true);
    const pos = nChannel.positions;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      minX = Math.min(minX, pos[i]!);
      maxX = Math.max(maxX, pos[i]!);
      minY = Math.min(minY, pos[i + 1]!);
      maxY = Math.max(maxY, pos[i + 1]!);
    }
    const oh = gen2N.nominal.outerWidth / 2;
    // Path bbox is 0..36 × 0..60; allow outer half-width + small bevel slack only.
    expect(minX).toBeGreaterThan(-oh - 1.5);
    expect(maxX).toBeLessThan(36 + oh + 1.5);
    expect(minY).toBeGreaterThan(-oh - 1.5);
    expect(maxY).toBeLessThan(60 + oh + 1.5);
    const gen3 = await buildModel(input({ generation: 3, paths: line(80), pathLength: 80 }));
    expect(validateMesh('gen3', gen3.meshes.find((mesh) => mesh.export)!).watertight).toBe(true);
    expect(gen3.nominal.outerWidth).not.toBe(input().gen1.neonWidth + 2.4);
    const crossing = await buildModel(input({
      paths: [{ id: 'x', points: [{ x: 0, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }, { x: 40, y: 0 }], closed: false }],
      warnings: ['cross'],
    }));
    expect(crossing.meshes.some((mesh) => mesh.export)).toBe(true);
  });

  it('splits an oversized sign, cuts a mount, and exports a cover', async () => {
    const split = await buildModel(input({
      paths: line(300),
      pathLength: 300,
      split: {
        ...defaultManufacturing().split,
        enabled: true,
        margin: 0,
        keys: true,
        cutsX: [110],
        cutsY: [],
      },
      printer: { name: 'Creality K1C', x: 220, y: 220, z: 250 },
    }));
    const parts = split.meshes.filter((mesh) => mesh.role === 'part');
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => validateMesh(part.name, part).watertight)).toBe(true);
    const plain = await buildModel(input());
    const drilled = await buildModel(input({
      mounts: [{ id: 'm', kind: 'hole', x: 50, y: 0, diameter: 3, countersinkDiameter: 6, tabWidth: 8, tabLength: 8 }],
    }));
    expect(drilled.material.solidVolumeMm3).toBeLessThan(plain.material.solidVolumeMm3);
    expect(drilled.material.screws).toBe(1);
    const cover = await buildModel(input({ cover: { mode: 'external', thickness: 1.2, clearance: 0.3, wallHeight: 3, overhang: 1 } }));
    expect(cover.meshes.some((mesh) => mesh.role === 'cover')).toBe(true);
    expect(cover.coverOutline.length).toBeGreaterThan(0);
    const wired = await buildModel(input({
      wiring: { ...defaultManufacturing().wiring, enabled: true, diameter: 4, centered: true, entries: false },
      linkSegments: [{ x1: 5, y1: 0, x2: 95, y2: 0 }],
    }));
    expect(wired.warnings.some((warning) => warning.toLowerCase().includes('tunnel'))).toBe(true);
    const withEnds = await buildModel(input({
      wiring: { ...defaultManufacturing().wiring, enabled: false, diameter: 3, entries: true },
    }));
    const noEnds = await buildModel(input({
      wiring: { ...defaultManufacturing().wiring, enabled: false, diameter: 3, entries: false },
    }));
    expect(withEnds.material.solidVolumeMm3).toBeLessThan(noEnds.material.solidVolumeMm3);
    expect(withEnds.meshes.some((mesh) => mesh.id === 'cable-ends')).toBe(true);
    const manual = await buildModel(
      input({
        wiring: {
          ...defaultManufacturing().wiring,
          enabled: true,
          mode: 'manual',
          diameter: 2.2,
          centered: true,
          entries: true,
          manual: [{ id: 't1', x1: 10, y1: 0, x2: 90, y2: 0 }],
        },
        linkSegments: [{ x1: 10, y1: 0, x2: 90, y2: 0 }],
      }),
    );
    expect(manual.meshes.some((mesh) => mesh.role === 'tunnel')).toBe(true);
    expect(manual.material.solidVolumeMm3).toBeLessThan(plain.material.solidVolumeMm3);
  });
});

describe('report', () => {
  it('records a watertight straight channel', async () => {
    const straight = await buildModel(input());
    const report = validateMesh('straight-6mm', straight.meshes[0]);
    expect(report.watertight).toBe(true);
    expect(report.volume).toBeGreaterThan(2600);
  });
});

describe('print-first geometry suite', () => {
  it('builds a circle, a curve letter path, and multiple open paths', async () => {
    const circlePts = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      return { x: 40 + Math.cos(a) * 30, y: 40 + Math.sin(a) * 30 };
    });
    const circle = await buildModel(input({ paths: [{ id: 'c', points: circlePts, closed: true }], pathLength: 188 }));
    expect(circle.printability.ready).toBe(true);
    expect(validateMesh('circle', circle.meshes.find((m) => m.export)!).watertight).toBe(true);
    expect(circle.nominal.innerWidth).toBeCloseTo(6, 1);
    expect(circle.nominal.channelDepth).toBe(6);
    expect(circle.nominal.wallThickness).toBeCloseTo(1.2, 1);

    const script = await buildModel(input({
      paths: [{ id: 's', points: [{ x: 0, y: 0 }, { x: 20, y: 10 }, { x: 40, y: -5 }, { x: 60, y: 12 }, { x: 80, y: 0 }], closed: false }],
      pathLength: 95,
    }));
    expect(validateMesh('script', script.meshes.find((m) => m.export)!).watertight).toBe(true);
    expect(meshToStl(script.meshes.find((m) => m.export)!).byteLength).toBeGreaterThan(84);

    const multi = await buildModel(input({
      paths: [
        { id: 'a', points: [{ x: 0, y: 0 }, { x: 50, y: 0 }], closed: false },
        { id: 'b', points: [{ x: 0, y: 25 }, { x: 50, y: 25 }], closed: false },
      ],
      pathLength: 100,
    }));
    expect(multi.material.pathCount).toBe(2);
    expect(validateMesh('multi', multi.meshes.find((m) => m.export)!).watertight).toBe(true);

    const section = buildSection(1, { ...defaultGen1(), neonWidth: 6, neonHeight: 11, insertionClearance: 0.2, printingTolerance: 0, channelDepth: 10, wallThickness: 1.5, bottomThickness: 1, baseMargin: 0, baseHeight: 0, internalMode: 'auto', lips: false, openTop: true, fit: 'standard', lipWidth: 0, lipHeight: 0, topThickness: 1.2, internalChannelWidth: 6.2 }, defaultGen2(), defaultGen3());
    expect(section.nominal.innerWidth).toBeCloseTo(6.2, 5);
    expect(section.preview.neon?.height).toBe(11);
    expect(section.preview.neon!.height).toBeGreaterThan(section.nominal.channelDepth);
    expect(section.preview.neon!.width).toBeLessThan(section.nominal.innerWidth);

    const gen2Section = buildSection(2, defaultGen1(), { ...defaultGen2(), diffuserHeight: 5.8, ledThickness: 1, channelDepth: 6.5, insertionClearance: 0.2, printingTolerance: 0, baseMargin: 0, baseHeight: 0 }, defaultGen3());
    expect(gen2Section.nominal.innerWidth).toBeCloseTo(8, 5);
    expect(gen2Section.preview.silicone!.height).toBe(5.8);
    expect(gen2Section.preview.led!.z + gen2Section.preview.led!.height + gen2Section.preview.silicone!.height).toBeGreaterThan(
      gen2Section.nominal.floorZ + gen2Section.nominal.channelDepth,
    );
  });
});

describe('channel-safe spacing', () => {
  it('computes outer channel width and centerline gap', () => {
    const outer = channelOuterWidth(1, defaultGen1(), defaultGen2());
    expect(outer).toBeGreaterThan(7);
    const gap = minCenterlineGapMm(outer);
    expect(gap).toBeGreaterThan(outer);
    expect(LETTER_CLEARANCE_MM).toBeGreaterThan(0);
  });
});

describe('parallel neon passes', () => {
  const opts = {
    resolution: 0.5,
    cornerRadius: 0,
    cleanup: true,
    minSegment: 0.2,
    includeFilled: false,
    minBendRadius: 2,
    maxGap: 20,
  };

  it('centers N offsets and expands path ids with -pN', () => {
    expect(parallelOffsets(1, 10)).toEqual([0]);
    expect(parallelOffsets(2, 10)).toEqual([-5, 5]);
    expect(parallelOffsets(3, 10)).toEqual([-10, 0, 10]);
    expect(parallelOffsets(5, 8)).toEqual([-16, -8, 0, 8, 16]);
    const expanded = expandParallelPasses(
      [{ id: 'path-1', points: [{ x: 0, y: 0 }, { x: 40, y: 0 }], closed: false }],
      3,
      10,
    );
    expect(expanded).toHaveLength(3);
    expect(expanded.map((p) => p.id)).toEqual(['path-1-p1', 'path-1-p2', 'path-1-p3']);
    const ys = expanded.map((p) => p.points[0].y).sort((a, b) => a - b);
    expect(ys[1] - ys[0]).toBeCloseTo(10, 5);
    expect(ys[2] - ys[1]).toBeCloseTo(10, 5);
  });

  it('builds independent inner / outer offsets', () => {
    expect(parallelOffsetsSides(0, 0, 10)).toEqual([0]);
    expect(parallelOffsetsSides(1, 0, 10)).toEqual([-10, 0]);
    expect(parallelOffsetsSides(0, 1, 10)).toEqual([0, 10]);
    expect(parallelOffsetsSides(2, 1, 8)).toEqual([-16, -8, 0, 8]);
    expect(migrateParallelSides({ parallelPasses: 1 })).toEqual({ parallelInner: 0, parallelOuter: 0 });
    expect(migrateParallelSides({ parallelPasses: 3 })).toEqual({ parallelInner: 1, parallelOuter: 1 });
    expect(migrateParallelSides({ parallelPasses: 5 })).toEqual({ parallelInner: 2, parallelOuter: 2 });
    expect(migrateParallelSides({ parallelInner: 2, parallelOuter: 0 })).toEqual({
      parallelInner: 2,
      parallelOuter: 0,
    });
    const onlyInner = expandParallelPasses(
      [{ id: 'path-1', points: [{ x: 0, y: 0 }, { x: 40, y: 0 }], closed: false }],
      2,
      10,
      0,
    );
    expect(onlyInner).toHaveLength(3);
    // offsetCurve uses right-normal: negative distance → +Y on a left-to-right segment.
    expect(onlyInner.map((p) => p.points[0].y)).toEqual([20, 10, 0]);
  });

  it('detects parallel-pass siblings', () => {
    expect(areParallelPassSiblings('path-1-p1', 'path-1-p2')).toBe(true);
    expect(areParallelPassSiblings('path-1-p1', 'path-2-p1')).toBe(false);
    expect(areParallelPassSiblings('path-1', 'path-1-p1')).toBe(false);
  });

  it('expands prepareDrawing and grows bounds without sibling clearance warnings', () => {
    const svg = '<svg width="40mm" height="2mm" viewBox="0 0 40 2"><path d="M0 1 L40 1" fill="none" stroke="#000"/></svg>';
    const single = prepareDrawing(svg, { ...opts, parallelInner: 0, parallelOuter: 0, parallelSpacing: 10, minChannelClearance: 9.5 });
    const triple = prepareDrawing(svg, { ...opts, parallelInner: 1, parallelOuter: 1, parallelSpacing: 10, minChannelClearance: 9.5 });
    const innerOnly = prepareDrawing(svg, { ...opts, parallelInner: 2, parallelOuter: 0, parallelSpacing: 10, minChannelClearance: 9.5 });
    expect(single.paths).toHaveLength(1);
    expect(triple.paths).toHaveLength(3);
    expect(innerOnly.paths).toHaveLength(3);
    expect(triple.height).toBeGreaterThan(single.height + 18);
    expect(triple.warnings.some((w) => w.message.includes('parallel NeonFlex'))).toBe(true);
    expect(triple.warnings.some((w) => /closer than the/.test(w.message))).toBe(false);

    const outer = 9;
    const issues = analyzeManufacture(triple, {
      minBendRadius: 10,
      outerChannelWidth: outer,
      wallThickness: 1.2,
      currentCornerRadius: 0,
      currentScale: 1,
    });
    expect(issues.some((i) => i.kind === 'channel_clearance')).toBe(false);
    expect(minCenterlineGapMm(outer)).toBeCloseTo(outer + LETTER_CLEARANCE_MM, 5);
  });
});
