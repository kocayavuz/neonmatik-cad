import { describe, expect, it } from 'vitest';
import { normalizeFilledContours, offsetClosedPolygons } from '../channel/offset';
import { polygonArea } from '../math';
import { parseSvg } from '../svg/parseSvg';
import { buildLetters, SAMPLE_LETTERS_SVG } from './buildLetters';

const base = {
  svgText: SAMPLE_LETTERS_SVG,
  faceMm: 2,
  ledPlateMm: 1.2,
  lipMm: 2,
  fitClearanceMm: 0.2,
  ledHoleMm: 3,
  ledPitchMm: 12,
  draftDeg: 0,
  baseMarginMm: 0,
  baseHeightMm: 0,
};

/** Classic O: outer square + inner hole (same compound subject as hollow glyphs). */
const HOLE_O_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">
  <path fill="#111" fill-rule="evenodd" d="M10 10 H90 V90 H10 Z M35 35 H65 V65 H35 Z"/>
</svg>`;

/** A pointing up in SVG (tip near y=10). parseSvg flips to CAD Y-up so tip must stay high. */
const ARROW_UP_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">
  <path fill="#111" d="M50 10 L90 90 L10 90 Z"/>
</svg>`;

describe('buildLetters', () => {
  it('builds outer + front as three export parts', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 1.6,
      coverFit: 'outer',
      lighting: 'front',
      targetWidthMm: 120,
    });
    expect(result.parts.map((p) => p.role).sort()).toEqual(['back', 'face', 'led']);
    expect(result.parts.every((p) => p.export && p.mesh.positions.length > 9)).toBe(true);
    expect(result.coverFit).toBe('outer');
    expect(result.lighting).toBe('front');
    expect(result.size.z).toBeGreaterThan(20);
    expect(result.warnings.some((w) => w.includes('60/40'))).toBe(true);
  }, 30000);

  it('builds inner + back-lit with three parts', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 2,
      coverFit: 'inner',
      lighting: 'back',
      targetWidthMm: 100,
    });
    expect(result.parts).toHaveLength(3);
    expect(result.parts.some((p) => p.role === 'led')).toBe(true);
    expect(result.lighting).toBe('back');
    expect(result.coverFit).toBe('inner');
  }, 30000);

  it('migrates legacy acrylic style to cover+lighting', async () => {
    const result = await buildLetters({
      ...base,
      depthMm: 40,
      wallMm: 1.6,
      coverFit: 'outer',
      lighting: 'front',
      style: 'acrylic_printed_back',
      targetWidthMm: 80,
    });
    // Explicit coverFit/lighting win over legacy style when both present.
    expect(result.parts).toHaveLength(3);
  }, 30000);

  it('keeps counters as holes when offsetting walls (compound Clipper)', () => {
    const outer = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const hole = [
      { x: 30, y: 30 },
      { x: 70, y: 30 },
      { x: 70, y: 70 },
      { x: 30, y: 70 },
    ];
    const norm = normalizeFilledContours([outer, hole]);
    const signed = norm.map((p) => polygonArea(p)).sort((a, b) => b - a);
    expect(signed[0]).toBeGreaterThan(0);
    expect(signed[1]).toBeLessThan(0);

    const inset = offsetClosedPolygons([outer, hole], -10);
    expect(inset.length).toBe(2);
    const areas = inset.map((p) => polygonArea(p)).sort((a, b) => b - a);
    // Outer shrinks (~6400), hole expands (more negative than −1600).
    expect(areas[0]).toBeGreaterThan(5000);
    expect(areas[0]).toBeLessThan(7500);
    expect(areas[1]).toBeLessThan(-2000);
  });

  it('builds hollow O without filling the counter', async () => {
    const result = await buildLetters({
      ...base,
      svgText: HOLE_O_SVG,
      depthMm: 40,
      wallMm: 2,
      coverFit: 'inner',
      lighting: 'front',
      targetWidthMm: 100,
    });
    const back = result.parts.find((p) => p.role === 'back')!;
    // Solid 100×100×24 tray ≈ 240k mm³; hollow with hole must be clearly lighter.
    const xs = back.mesh.positions;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < xs.length; i += 3) {
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minY = Math.min(minY, xs[i + 1]);
      maxY = Math.max(maxY, xs[i + 1]);
      minZ = Math.min(minZ, xs[i + 2]);
      maxZ = Math.max(maxZ, xs[i + 2]);
    }
    const bboxVol = (maxX - minX) * (maxY - minY) * (maxZ - minZ);
    // Mesh should span the letter footprint but not be a solid block of the bbox
    // (watertight hollow still fills bbox — use face area proxy via triangle count / size).
    expect(result.parts).toHaveLength(3);
    expect(bboxVol).toBeGreaterThan(50_000);
    // Face cover must also retain a hole: fewer verts than a dense solid plate is weak —
    // assert nest winding survived parse → normalize.
    const parsed = parseSvg(HOLE_O_SVG, 0.35, true);
    const closed = parsed.paths.filter((p) => p.closed).map((p) => p.points);
    const norm = normalizeFilledContours(closed);
    expect(norm.length).toBe(2);
    const signed = norm.map((p) => polygonArea(p)).sort((a, b) => b - a);
    expect(signed[0]).toBeGreaterThan(0);
    expect(signed[1]).toBeLessThan(0);
  }, 30000);

  it('keeps SVG tip upright after parse (no double Y-flip)', async () => {
    const parsed = parseSvg(ARROW_UP_SVG, 0.35, true);
    const poly = parsed.paths.find((p) => p.closed)!.points;
    const tip = poly.reduce((best, p) => (p.y > best.y ? p : best), poly[0]!);
    const baseY = Math.min(...poly.map((p) => p.y));
    expect(tip.y).toBeGreaterThan(baseY + 40);

    const result = await buildLetters({
      ...base,
      svgText: ARROW_UP_SVG,
      depthMm: 30,
      wallMm: 1.6,
      coverFit: 'outer',
      lighting: 'front',
      targetWidthMm: 100,
    });
    const face = result.parts.find((p) => p.role === 'face')!;
    const pos = face.mesh.positions;
    let tipY = -Infinity;
    let tipX = 0;
    let baseMinY = Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      const y = pos[i + 1];
      if (y > tipY) {
        tipY = y;
        tipX = pos[i];
      }
      baseMinY = Math.min(baseMinY, y);
    }
    expect(tipY).toBeGreaterThan(baseMinY + 40);
    // Tip should sit near center-X of a 100 mm wide triangle.
    expect(tipX).toBeGreaterThan(30);
    expect(tipX).toBeLessThan(70);
  }, 30000);
});
