/** Single-stroke glyph paths in a 0–100 unit box (baseline ~80). Used for monoline text designs. */
const GLYPHS: Record<string, string> = {
  ' ': '',
  A: 'M10 80 L50 10 L90 80 M25 50 L75 50',
  B: 'M20 10 L20 80 L65 80 Q85 80 85 65 L85 55 Q85 45 65 45 L20 45 M20 45 L60 45 Q80 45 80 30 L80 20 Q80 10 60 10 L20 10',
  C: 'M80 25 Q65 10 45 10 Q15 10 15 45 Q15 80 45 80 Q65 80 80 65',
  D: 'M20 10 L20 80 L55 80 Q85 80 85 45 Q85 10 55 10 L20 10',
  E: 'M75 10 L20 10 L20 80 L75 80 M20 45 L60 45',
  F: 'M75 10 L20 10 L20 80 M20 45 L60 45',
  G: 'M80 25 Q65 10 45 10 Q15 10 15 45 Q15 80 45 80 Q70 80 80 60 L55 60',
  H: 'M20 10 L20 80 M80 10 L80 80 M20 45 L80 45',
  I: 'M35 10 L65 10 M50 10 L50 80 M35 80 L65 80',
  J: 'M70 10 L90 10 L90 55 Q90 80 55 80 Q30 80 30 55',
  K: 'M20 10 L20 80 M80 10 L20 45 L80 80',
  L: 'M20 10 L20 80 L75 80',
  M: 'M15 80 L15 10 L50 50 L85 10 L85 80',
  N: 'M20 80 L20 10 L80 80 L80 10',
  O: 'M50 10 Q20 10 20 45 Q20 80 50 80 Q80 80 80 45 Q80 10 50 10',
  P: 'M20 80 L20 10 L60 10 Q85 10 85 30 Q85 50 60 50 L20 50',
  Q: 'M50 10 Q20 10 20 45 Q20 80 50 80 Q80 80 80 45 Q80 10 50 10 M60 60 L85 85',
  R: 'M20 80 L20 10 L60 10 Q85 10 85 30 Q85 50 60 50 L20 50 M50 50 L85 80',
  S: 'M75 25 Q75 10 50 10 Q25 10 25 30 Q25 45 50 45 Q75 45 75 65 Q75 80 50 80 Q25 80 25 65',
  T: 'M15 10 L85 10 M50 10 L50 80',
  U: 'M20 10 L20 55 Q20 80 50 80 Q80 80 80 55 L80 10',
  V: 'M15 10 L50 80 L85 10',
  W: 'M10 10 L30 80 L50 30 L70 80 L90 10',
  X: 'M20 10 L80 80 M80 10 L20 80',
  Y: 'M20 10 L50 45 L80 10 M50 45 L50 80',
  Z: 'M20 10 L80 10 L20 80 L80 80',
  '0': 'M50 10 Q20 10 20 45 Q20 80 50 80 Q80 80 80 45 Q80 10 50 10',
  '1': 'M35 25 L50 10 L50 80 M35 80 L65 80',
  '2': 'M25 30 Q25 10 50 10 Q75 10 75 30 Q75 50 25 80 L80 80',
  '3': 'M25 20 Q25 10 50 10 Q75 10 75 30 Q75 45 55 45 Q75 45 75 65 Q75 80 50 80 Q25 80 25 70',
  '4': 'M65 80 L65 10 L20 55 L80 55',
  '5': 'M75 10 L25 10 L25 40 L55 40 Q80 40 80 60 Q80 80 50 80 Q25 80 25 65',
  '6': 'M70 20 Q50 10 30 25 Q20 40 20 55 Q20 80 50 80 Q80 80 80 55 Q80 40 50 40 Q30 40 25 55',
  '7': 'M20 10 L80 10 L40 80',
  '8': 'M50 10 Q20 10 20 30 Q20 45 50 45 Q80 45 80 30 Q80 10 50 10 M50 45 Q20 45 20 65 Q20 80 50 80 Q80 80 80 65 Q80 45 50 45',
  '9': 'M30 70 Q50 80 70 65 Q80 50 80 35 Q80 10 50 10 Q20 10 20 35 Q20 50 50 50 Q70 50 75 35',
  '-': 'M25 45 L75 45',
  '.': 'M48 72 L52 72',
  ',': 'M50 70 L48 85',
  '!': 'M50 10 L50 55 M50 70 L50 80',
  '?': 'M30 25 Q30 10 50 10 Q75 10 75 30 Q75 45 50 50 L50 60 M50 72 L50 80',
  '&': 'M70 80 L30 35 Q20 20 35 12 Q55 12 55 28 Q55 42 30 55 L55 80 Q70 88 82 70',
  "'": 'M50 10 L50 28',
  ':': 'M50 30 L50 38 M50 60 L50 68',
};

export type TextStyle = 'block' | 'rounded' | 'condensed';

export function textToMonolineSvg(
  text: string,
  options: {
    sizeMm?: number;
    letterSpacing?: number;
    lineHeight?: number;
    style?: TextStyle;
    align?: 'left' | 'center' | 'right';
    /** Absolute gap between glyph ink boxes in mm (channel-safe). Overrides em tracking when set. */
    gapMm?: number;
  } = {},
): string {
  const size = Math.max(4, options.sizeMm ?? 40);
  const unit = size / 100;
  const spacingEm = options.letterSpacing ?? 0.12;
  const gapUnits = options.gapMm != null ? Math.max(0, options.gapMm) / unit : null;
  const lineHeight = options.lineHeight ?? 1.35;
  const align = options.align ?? 'left';
  const style = options.style ?? 'block';
  const scaleX = style === 'condensed' ? 0.72 : style === 'rounded' ? 0.95 : 1;
  const scaleY = style === 'rounded' ? 1.05 : 1;
  const lines = text.replace(/\r/g, '').split('\n');
  const lineLayouts: { width: number; paths: string[] }[] = [];
  let maxX = 0;

  lines.forEach((line, lineIndex) => {
    let cursor = 0;
    const baseline = lineIndex * 100 * lineHeight;
    const paths: string[] = [];
    let prevMaxX: number | null = null;

    for (const raw of line.toUpperCase()) {
      const glyph = GLYPHS[raw];
      if (glyph === undefined) {
        const fallback = GLYPHS['?'];
        const placed = placeGlyph(fallback, cursor, baseline, scaleX, scaleY, prevMaxX, gapUnits, spacingEm);
        paths.push(...placed.paths);
        cursor = placed.cursor;
        prevMaxX = placed.maxX;
        continue;
      }
      if (!glyph) {
        // Space: advance by half em + gap so words stay clear of channel walls.
        const spaceAdvance = gapUnits != null ? 55 * scaleX + gapUnits : 55 * scaleX * (1 + spacingEm);
        cursor += spaceAdvance;
        prevMaxX = null;
        continue;
      }
      const placed = placeGlyph(glyph, cursor, baseline, scaleX, scaleY, prevMaxX, gapUnits, spacingEm);
      paths.push(...placed.paths);
      cursor = placed.cursor;
      prevMaxX = placed.maxX;
    }

    maxX = Math.max(maxX, cursor);
    lineLayouts.push({ width: cursor, paths });
  });

  const unitPaths: string[] = [];
  lineLayouts.forEach((layout) => {
    let shift = 0;
    if (align === 'center') shift = (maxX - layout.width) / 2;
    if (align === 'right') shift = maxX - layout.width;
    layout.paths.forEach((d) => unitPaths.push(shift ? remapGlyph(d, shift, 0, 1, 1) : d));
  });

  const width = Math.max(20, maxX * unit);
  const height = Math.max(20, lines.length * 100 * lineHeight * unit);
  const content = unitPaths
    .map((d) => `<path fill="none" stroke="#111" stroke-width="${(0.9 * unit).toFixed(3)}" d="${scalePath(d, unit)}"/>`)
    .join('\n  ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}">
  ${content}
</svg>`;
}

function placeGlyph(
  glyph: string,
  cursor: number,
  baseline: number,
  scaleX: number,
  scaleY: number,
  prevMaxX: number | null,
  gapUnits: number | null,
  spacingEm: number,
): { paths: string[]; cursor: number; maxX: number } {
  const bounds = pathBounds(glyph);
  let originX: number;
  if (gapUnits != null) {
    // Channel-safe: left ink edge sits gapUnits past the previous right ink edge.
    originX = (prevMaxX != null ? prevMaxX + gapUnits : cursor) - bounds.minX * scaleX;
  } else {
    originX = cursor;
  }
  const d = remapGlyph(glyph, originX, baseline, scaleX, scaleY);
  const placedBounds = pathBounds(d);
  const advance = gapUnits != null ? placedBounds.maxX : originX + 100 * scaleX * (1 + spacingEm);
  return { paths: [d], cursor: advance, maxX: placedBounds.maxX };
}

function pathBounds(d: string): { minX: number; maxX: number; minY: number; maxY: number } {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    minX = Math.min(minX, nums[i]);
    maxX = Math.max(maxX, nums[i]);
    minY = Math.min(minY, nums[i + 1]);
    maxY = Math.max(maxY, nums[i + 1]);
  }
  if (!Number.isFinite(minX)) return { minX: 10, maxX: 90, minY: 10, maxY: 80 };
  return { minX, maxX, minY, maxY };
}

function remapGlyph(d: string, ox: number, oy: number, sx: number, sy: number): string {
  const tokens = d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g) ?? [];
  let out = '';
  let isX = true;
  for (const token of tokens) {
    if (/^[MLQCZ]$/.test(token)) {
      out += `${token} `;
      isX = true;
      continue;
    }
    const value = Number(token);
    out += `${(isX ? value * sx + ox : value * sy + oy).toFixed(2)} `;
    isX = !isX;
  }
  return out.trim();
}

function scalePath(d: string, scale: number): string {
  return d.replace(/-?\d+(?:\.\d+)?/g, (num) => (Number(num) * scale).toFixed(3));
}
