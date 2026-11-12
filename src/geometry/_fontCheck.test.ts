import { describe, it, expect } from 'vitest';
import { prepareDrawing, filletPolyline } from './paths/process';
import { textToMonolineSvg } from '../design/textToSvg';
import { flattenPathData } from './svg/pathData';

describe('font fillet', () => {
  it('fillets N corners at text scale', () => {
    const svg = textToMonolineSvg('N', { sizeMm: 48 });
    const dMatch = /d="([^"]+)"/.exec(svg)!;
    const subs = flattenPathData(dMatch[1], 0.12);
    console.log('N raw', subs[0].points);
    const f = filletPolyline(subs[0].points, 8, false);
    console.log('filleted', f.points.length, 'skipped', f.skipped);
    expect(f.skipped).toBe(0);
    expect(f.points.length).toBeGreaterThan(subs[0].points.length);
  });

  it('O stays one open path not two', () => {
    const svg = textToMonolineSvg('O', { sizeMm: 48 });
    const d = prepareDrawing(svg, {
      resolution: 0.12, cornerRadius: 2, cleanup: true, minSegment: 0.12,
      includeFilled: false, minBendRadius: 8, maxGap: 20, splitClosed: true,
    });
    console.log('O paths', d.paths.length, d.paths.map(p => ({ closed: p.closed, n: p.points.length })));
    expect(d.paths.length).toBe(1);
  });
});
