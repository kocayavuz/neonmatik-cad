import ClipperLib from 'clipper-lib';
import * as opentypeNs from 'opentype.js';
import type { Font, Path as OtPath } from 'opentype.js';
import { FONT_CATALOG, type FontEntry } from './fontCatalog';
import { textToMonolineSvg, type TextStyle } from './textToSvg';
import { analyzePathSvg, type FontManufactureReport } from './fontAnalyze';
import { minCenterlineGapMm } from './spacing';
import { add2, dist2, mul2, type Vec2 } from '../geometry/math';

const opentype = (opentypeNs as unknown as { default?: typeof opentypeNs }).default ?? opentypeNs;
const cache = new Map<string, Font>();
const SCALE = 1000;

/** single = one NeonFlex along the glyph stroke centerline; double = letter outline (both edges). */
export type NeonStrokeMode = 'single' | 'double';

export interface TextDesignOptions {
  fontId: string;
  text: string;
  sizeMm: number;
  letterSpacing: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  customFont?: Font | null;
  customFontName?: string;
  /** Absolute ink-to-ink gap in mm (preferred for Neon channel clearance). */
  gapMm?: number;
  /** Channel outer width — used to warn / space outline fonts. */
  channelOuterMm?: number;
  /** Outline fonts only. Default single (centerline). */
  neonStrokeMode?: NeonStrokeMode;
}

function resolveAssetUrl(url: string): string {
  if (!url || url.startsWith('http') || url.startsWith('data:') || url.startsWith('blob:')) return url;
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${url.replace(/^\//, '')}`;
}

export async function loadCatalogFont(entry: FontEntry): Promise<Font | null> {
  if (entry.monoline || !entry.url) return null;
  if (cache.has(entry.id)) return cache.get(entry.id)!;
  const buffer = await fetch(resolveAssetUrl(entry.url)).then((response) => {
    if (!response.ok) throw new Error(`Could not download font ${entry.name}`);
    return response.arrayBuffer();
  });
  const font = opentype.parse(buffer);
  cache.set(entry.id, font);
  return font;
}

export async function loadCustomFont(file: File): Promise<{ font: Font; name: string }> {
  const buffer = await file.arrayBuffer();
  const font = opentype.parse(buffer);
  const name = font.names.fullName?.en || font.names.fontFamily?.en || file.name;
  return { font, name };
}

/** Filled glyph outlines for 3D corporea / LetraMaker-style letters (not NeonFlex strokes). */
export async function textToFilledLetterSvg(options: TextDesignOptions): Promise<{ svg: string; entry: FontEntry | null }> {
  const entry = FONT_CATALOG.find((item) => item.id === options.fontId) ?? null;
  const font = options.customFont ?? (entry && !entry.monoline ? await loadCatalogFont(entry) : null);
  if (!font) {
    // Fall back to block monoline sample if font missing — caller should prefer outline fonts.
    const { textToMonolineSvg } = await import('./textToSvg');
    const svg = textToMonolineSvg(options.text, {
      sizeMm: options.sizeMm,
      letterSpacing: options.letterSpacing,
      lineHeight: options.lineHeight,
      align: options.align,
      style: 'block',
    });
    return { svg, entry };
  }

  const lines = options.text.replace(/\r/g, '').split('\n');
  const size = options.sizeMm;
  const tracking = options.letterSpacing * size;
  const leading = options.lineHeight;
  const scale = size / font.unitsPerEm;
  const paths: string[] = [];
  let maxWidth = 0;
  const lineWidths: number[] = [];

  lines.forEach((line) => {
    let width = 0;
    for (let i = 0; i < line.length; i++) {
      const glyph = font.charToGlyph(line[i]);
      width += (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      if (i < line.length - 1) width += tracking;
    }
    lineWidths.push(width);
    maxWidth = Math.max(maxWidth, width);
  });

  const ascent = (font.ascender || font.unitsPerEm * 0.8) * scale;
  const lineStep = size * leading;

  lines.forEach((line, lineIndex) => {
    let x = 0;
    if (options.align === 'center') x = (maxWidth - lineWidths[lineIndex]) / 2;
    if (options.align === 'right') x = maxWidth - lineWidths[lineIndex];
    const baseline = ascent + lineIndex * lineStep;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === ' ') {
        const glyph = font.charToGlyph(ch);
        x += (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale + (i < line.length - 1 ? tracking : 0);
        continue;
      }
      const glyph = font.charToGlyph(ch);
      const otPath = glyph.getPath(x, baseline, size);
      const d = otPath.toPathData(2);
      if (d && d !== 'M0 0Z' && d.length > 4) {
        paths.push(`<path fill="#111" fill-rule="evenodd" stroke="none" d="${d}"/>`);
      }
      const advance = (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      x += advance + (i < line.length - 1 ? tracking : 0);
    }
  });

  const height = ascent + Math.max(0, lines.length - 1) * lineStep + size * 0.35;
  const width = Math.max(20, maxWidth + size * 0.2);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}">
  ${paths.join('\n  ')}
</svg>`;
  return { svg, entry };
}

export async function textToDesignSvg(options: TextDesignOptions): Promise<{ svg: string; report: FontManufactureReport; entry: FontEntry | null }> {
  const entry = FONT_CATALOG.find((item) => item.id === options.fontId) ?? null;
  if (entry?.monoline) {
    const style: TextStyle = entry.id === 'mono-rounded' ? 'rounded' : entry.id === 'mono-condensed' ? 'condensed' : 'block';
    const svg = textToMonolineSvg(options.text, {
      sizeMm: options.sizeMm,
      letterSpacing: options.letterSpacing,
      lineHeight: options.lineHeight,
      align: options.align,
      style,
      gapMm: options.gapMm,
    });
    return { svg, report: analyzePathSvg(svg, { monoline: true, fontName: entry.name }), entry };
  }

  const font = options.customFont ?? (entry ? await loadCatalogFont(entry) : null);
  if (!font) throw new Error('Font could not be loaded.');
  const mode = options.neonStrokeMode ?? 'single';
  const svg = outlineTextToSvg(font, options, mode);
  const name = options.customFontName || entry?.name || 'Custom font';
  const report = analyzePathSvg(svg, { monoline: mode === 'single', fontName: name });
  if (mode === 'double') {
    report.issues.unshift({
      level: 'warn',
      code: 'outline-double',
      message: 'Double neon follows both edges of the letter outline.',
      suggestion: 'Switch to Single neon for one tube along the main stroke centerline.',
    });
  } else {
    report.issues.unshift({
      level: 'info',
      code: 'outline-single',
      message: 'Single neon approximates the font stroke centerline (not a hand-drawn monoline).',
      suggestion: 'Use Double neon if you want the full letter perimeter, or a Neonmatik monoline font for exact single-stroke glyphs.',
    });
  }
  return { svg, report, entry };
}

function outlineTextToSvg(font: Font, options: TextDesignOptions, mode: NeonStrokeMode): string {
  const lines = options.text.replace(/\r/g, '').split('\n');
  const size = options.sizeMm;
  const outer = options.channelOuterMm ?? 9.2;
  const gap = options.gapMm ?? minCenterlineGapMm(outer);
  const tracking = Math.max(options.letterSpacing * size, gap);
  const leading = options.lineHeight;
  const scale = size / font.unitsPerEm;
  const paths: string[] = [];
  let maxWidth = 0;
  const lineWidths: number[] = [];

  lines.forEach((line) => {
    let width = 0;
    for (let i = 0; i < line.length; i++) {
      const glyph = font.charToGlyph(line[i]);
      width += (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      if (i < line.length - 1) width += tracking;
    }
    lineWidths.push(width);
    maxWidth = Math.max(maxWidth, width);
  });

  const ascent = (font.ascender || font.unitsPerEm * 0.8) * scale;
  const lineStep = size * leading;
  const strokeW = Math.max(0.35, size * 0.012);

  lines.forEach((line, lineIndex) => {
    let x = 0;
    if (options.align === 'center') x = (maxWidth - lineWidths[lineIndex]) / 2;
    if (options.align === 'right') x = maxWidth - lineWidths[lineIndex];
    const baseline = ascent + lineIndex * lineStep;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === ' ') {
        const glyph = font.charToGlyph(ch);
        x += (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale + (i < line.length - 1 ? tracking : 0);
        continue;
      }
      const glyph = font.charToGlyph(ch);
      const otPath = glyph.getPath(x, baseline, size);
      if (mode === 'double') {
        const d = otPath.toPathData(2);
        if (d && d !== 'M0 0Z' && d.length > 4) {
          paths.push(`<path fill="none" stroke="#111" stroke-width="${strokeW.toFixed(3)}" d="${d}"/>`);
        }
      } else {
        const centerlines = glyphPathToCenterlines(otPath, size);
        for (const poly of centerlines) {
          if (poly.length < 2) continue;
          paths.push(`<path fill="none" stroke="#111" stroke-width="${strokeW.toFixed(3)}" d="${polylineToPath(poly)}"/>`);
        }
      }
      const advance = (glyph.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      x += advance + (i < line.length - 1 ? tracking : 0);
    }
  });

  const height = ascent + Math.max(0, lines.length - 1) * lineStep + size * 0.35;
  const width = Math.max(20, maxWidth + size * 0.2);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}">
  ${paths.join('\n  ')}
</svg>`;
}

function polylineToPath(points: Vec2[]): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
}

/** Flatten opentype path → closed contours, then erode to approximate stroke centerlines. */
function glyphPathToCenterlines(path: OtPath, sizeMm: number): Vec2[][] {
  const contours = pathToContours(path, Math.max(0.06, sizeMm * 0.0015));
  if (!contours.length) return [];
  const half = estimateStrokeHalfWidth(contours, sizeMm);
  const filled = unionContours(contours);
  if (!filled.length) return contours.map((c) => openLongestArc(c)).filter((c) => c.length >= 2);

  let eroded = offsetPolygons(filled, -half);
  // If first inset wiped everything, try a gentler inset.
  if (!eroded.length) eroded = offsetPolygons(filled, -half * 0.55);
  if (!eroded.length) {
    // Fallback: one open arc per outer contour (still single tube, not both edges).
    return filled.map((c) => openLongestArc(c)).filter((c) => c.length >= 2);
  }

  // Further collapse very fat leftovers once.
  const area0 = eroded.reduce((sum, poly) => sum + Math.abs(polygonArea(poly)), 0);
  const areaF = filled.reduce((sum, poly) => sum + Math.abs(polygonArea(poly)), 0);
  if (areaF > 1e-3 && area0 / areaF > 0.45) {
    const again = offsetPolygons(eroded, -half * 0.45);
    if (again.length) eroded = again;
  }

  return eroded.map((poly) => thinPolygonToSpine(poly)).filter((c) => c.length >= 2);
}

function pathToContours(path: OtPath, flatness: number): Vec2[][] {
  const contours: Vec2[][] = [];
  let current: Vec2[] = [];
  let cx = 0;
  let cy = 0;
  const commands = (path as unknown as { commands: PathCmd[] }).commands ?? [];
  for (const cmd of commands) {
    if (cmd.type === 'M') {
      if (current.length >= 3) contours.push(current);
      current = [{ x: cmd.x, y: cmd.y }];
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'L') {
      current.push({ x: cmd.x, y: cmd.y });
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Q') {
      const x1 = cmd.x1 ?? cx;
      const y1 = cmd.y1 ?? cy;
      const steps = Math.max(4, Math.ceil(10 / Math.max(0.08, flatness)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        current.push(quadPoint(cx, cy, x1, y1, cmd.x, cmd.y, t));
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      const x1 = cmd.x1 ?? cx;
      const y1 = cmd.y1 ?? cy;
      const x2 = cmd.x2 ?? cmd.x;
      const y2 = cmd.y2 ?? cmd.y;
      const steps = Math.max(6, Math.ceil(14 / Math.max(0.08, flatness)));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        current.push(cubicPoint(cx, cy, x1, y1, x2, y2, cmd.x, cmd.y, t));
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Z') {
      if (current.length >= 3) contours.push(current);
      current = [];
    }
  }
  if (current.length >= 3) contours.push(current);
  return contours.map(dedupeClosed).filter((c) => c.length >= 3 && Math.abs(polygonArea(c)) > 0.05);
}

interface PathCmd {
  type: string;
  x: number;
  y: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

function quadPoint(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * x1 + t * t * x2,
    y: u * u * y0 + 2 * u * t * y1 + t * t * y2,
  };
}

function cubicPoint(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
    y: u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
  };
}

function dedupeClosed(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || dist2(last, point) > 0.04) out.push(point);
  }
  if (out.length >= 2 && dist2(out[0], out[out.length - 1]) < 0.06) out.pop();
  return out;
}

function polygonArea(points: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function estimateStrokeHalfWidth(contours: Vec2[][], sizeMm: number): number {
  const areas = contours.map((c) => ({ c, area: Math.abs(polygonArea(c)) })).sort((a, b) => b.area - a.area);
  if (areas.length >= 2) {
    // Outer vs first hole: sample min edge distance ≈ stroke width.
    const outer = areas[0].c;
    const hole = areas[1].c;
    let minD = Infinity;
    const step = Math.max(1, Math.floor(hole.length / 24));
    for (let i = 0; i < hole.length; i += step) {
      const p = hole[i];
      for (let j = 0; j < outer.length; j++) {
        const d = dist2(p, outer[j]);
        if (d < minD) minD = d;
      }
    }
    if (Number.isFinite(minD) && minD > 0.2) {
      return Math.max(0.35, Math.min(sizeMm * 0.18, minD * 0.48));
    }
  }
  return Math.max(0.4, sizeMm * 0.055);
}

function unionContours(contours: Vec2[][]): Vec2[][] {
  const clipper = new ClipperLib.Clipper();
  const sorted = [...contours].sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
  clipper.AddPaths(
    sorted.map((poly) => toClipper(poly)),
    ClipperLib.PolyType.ptSubject,
    true,
  );
  const solution: { X: number; Y: number }[][] = [];
  clipper.Execute(ClipperLib.ClipType.ctUnion, solution, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return solution.map(fromClipper).filter((c) => c.length >= 3);
}

function offsetPolygons(polys: Vec2[][], delta: number): Vec2[][] {
  if (!polys.length || Math.abs(delta) < 0.05) return polys;
  const offset = new ClipperLib.ClipperOffset(2, 0.04 * SCALE);
  for (const poly of polys) {
    offset.AddPath(toClipper(poly), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  }
  const solution: { X: number; Y: number }[][] = [];
  offset.Execute(solution, delta * SCALE);
  return solution.map(fromClipper).filter((c) => c.length >= 3 && Math.abs(polygonArea(c)) > 0.08);
}

function toClipper(poly: Vec2[]): { X: number; Y: number }[] {
  return poly.map((p) => ({ X: Math.round(p.x * SCALE), Y: Math.round(p.y * SCALE) }));
}

function fromClipper(poly: { X: number; Y: number }[]): Vec2[] {
  return poly.map((p) => ({ x: p.X / SCALE, y: p.Y / SCALE }));
}

/** Collapse a thin eroded polygon to a single open spine between its farthest ends. */
function thinPolygonToSpine(poly: Vec2[]): Vec2[] {
  if (poly.length < 3) return poly;
  let bestI = 0;
  let bestJ = 1;
  let bestD = -1;
  for (let i = 0; i < poly.length; i++) {
    for (let j = i + 1; j < poly.length; j++) {
      const d = dist2(poly[i], poly[j]);
      if (d > bestD) {
        bestD = d;
        bestI = i;
        bestJ = j;
      }
    }
  }
  const arcA = walkArc(poly, bestI, bestJ);
  const arcB = walkArc(poly, bestJ, bestI);
  if (arcA.length < 2) return openLongestArc(poly);
  if (arcB.length < 2) return arcA;

  // Average the two boundary chains → medial stroke.
  const n = Math.max(arcA.length, arcB.length);
  const spine: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = arcA[Math.min(arcA.length - 1, Math.round((i / Math.max(1, n - 1)) * (arcA.length - 1)))];
    const b = arcB[Math.min(arcB.length - 1, Math.round((1 - i / Math.max(1, n - 1)) * (arcB.length - 1)))];
    spine.push(mul2(add2(a, b), 0.5));
  }
  return dedupeOpen(spine);
}

function walkArc(poly: Vec2[], from: number, to: number): Vec2[] {
  const out: Vec2[] = [poly[from]];
  let i = from;
  const guard = poly.length + 2;
  for (let step = 0; step < guard; step++) {
    i = (i + 1) % poly.length;
    out.push(poly[i]);
    if (i === to) break;
  }
  return out;
}

function openLongestArc(poly: Vec2[]): Vec2[] {
  let bestI = 0;
  let bestJ = Math.floor(poly.length / 2);
  let bestD = -1;
  for (let i = 0; i < poly.length; i++) {
    for (let j = i + 1; j < poly.length; j++) {
      const d = dist2(poly[i], poly[j]);
      if (d > bestD) {
        bestD = d;
        bestI = i;
        bestJ = j;
      }
    }
  }
  const a = walkArc(poly, bestI, bestJ);
  const b = walkArc(poly, bestJ, bestI);
  return a.length >= b.length ? dedupeOpen(a) : dedupeOpen(b);
}

function dedupeOpen(points: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || dist2(last, point) > 0.05) out.push(point);
  }
  return out;
}

export function getFontEntry(id: string): FontEntry | undefined {
  return FONT_CATALOG.find((item) => item.id === id);
}
