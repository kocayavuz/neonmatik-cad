import { textToDesignSvg } from '../design/fontEngine';
import { textToMonolineSvg, type TextStyle } from '../design/textToSvg';
import { uid, type Pt, type Stroke } from './types';

const MONO: Record<string, TextStyle> = {
  'mono-block': 'block',
  'mono-rounded': 'rounded',
  'mono-condensed': 'condensed',
};

/** Neon-friendly fonts available in the workshop text tool. */
export const WORKSHOP_FONTS: { id: string; name: string; monoline?: boolean }[] = [
  { id: 'mono-block', name: 'Neonmatik Block', monoline: true },
  { id: 'mono-rounded', name: 'Neonmatik Rounded', monoline: true },
  { id: 'mono-condensed', name: 'Neonmatik Condensed', monoline: true },
  { id: 'righteous', name: 'Righteous' },
  { id: 'teko', name: 'Teko' },
  { id: 'pacifico', name: 'Pacifico' },
];

/** Turn a text string into monoline path strokes at an origin (mm). */
export async function bakeWorkshopText(options: {
  text: string;
  fontId: string;
  sizeMm: number;
  origin: Pt;
}): Promise<Stroke[]> {
  const text = options.text.trim();
  if (!text) return [];
  const style = MONO[options.fontId];
  let svg: string;
  if (style) {
    svg = textToMonolineSvg(text, { sizeMm: options.sizeMm, style, letterSpacing: 0.08, gapMm: options.sizeMm * 0.08 });
  } else {
    const result = await textToDesignSvg({
      fontId: options.fontId,
      text,
      sizeMm: options.sizeMm,
      letterSpacing: 0.06,
      lineHeight: 1.2,
      align: 'left',
      neonStrokeMode: 'single',
    });
    svg = result.svg;
  }
  return svgPathsToStrokes(svg, options.origin.x, options.origin.y);
}

function svgPathsToStrokes(svg: string, ox: number, oy: number): Stroke[] {
  const strokes: Stroke[] = [];
  const re = /d="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(svg))) {
    const polylines = pathDToPolylines(match[1]!);
    for (const points of polylines) {
      if (points.length < 2) continue;
      strokes.push({
        id: uid('txt'),
        kind: 'path',
        closed: false,
        points: points.map((p) => ({ x: p.x + ox, y: p.y + oy })),
      });
    }
  }
  return strokes;
}

function pathDToPolylines(d: string): Pt[][] {
  const tokens = d.match(/[MmLlHhVvCcQqTtSsAaZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let x = 0;
  let y = 0;
  let i = 0;
  const num = () => Number(tokens[i++] ?? 0);

  const push = (nx: number, ny: number) => {
    x = nx;
    y = ny;
    cur.push({ x, y });
  };

  while (i < tokens.length) {
    const raw = tokens[i++]!;
    if (/^[Mm]$/.test(raw)) {
      if (cur.length >= 2) out.push(cur);
      cur = [];
      const rel = raw === 'm';
      const nx = rel ? x + num() : num();
      const ny = rel ? y + num() : num();
      push(nx, ny);
      // Implicit line-tos after moveto
      while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)) {
        const lx = rel ? x + num() : num();
        const ly = rel ? y + num() : num();
        push(lx, ly);
      }
      continue;
    }
    if (/^[Ll]$/.test(raw)) {
      const rel = raw === 'l';
      do {
        const nx = rel ? x + num() : num();
        const ny = rel ? y + num() : num();
        push(nx, ny);
      } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!));
      continue;
    }
    if (/^[Hh]$/.test(raw)) {
      const rel = raw === 'h';
      do {
        const nx = rel ? x + num() : num();
        push(nx, y);
      } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!));
      continue;
    }
    if (/^[Vv]$/.test(raw)) {
      const rel = raw === 'v';
      do {
        const ny = rel ? y + num() : num();
        push(x, ny);
      } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!));
      continue;
    }
    if (/^[Qq]$/.test(raw)) {
      const rel = raw === 'q';
      do {
        const cx = rel ? x + num() : num();
        const cy = rel ? y + num() : num();
        const nx = rel ? x + num() : num();
        const ny = rel ? y + num() : num();
        for (let s = 1; s <= 6; s++) {
          const t = s / 6;
          const ox = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * nx;
          const oy = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * ny;
          cur.push({ x: ox, y: oy });
        }
        x = nx;
        y = ny;
      } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!));
      continue;
    }
    if (/^[Cc]$/.test(raw)) {
      const rel = raw === 'c';
      do {
        const c1x = rel ? x + num() : num();
        const c1y = rel ? y + num() : num();
        const c2x = rel ? x + num() : num();
        const c2y = rel ? y + num() : num();
        const nx = rel ? x + num() : num();
        const ny = rel ? y + num() : num();
        for (let s = 1; s <= 8; s++) {
          const t = s / 8;
          const u = 1 - t;
          const ox = u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * nx;
          const oy = u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ny;
          cur.push({ x: ox, y: oy });
        }
        x = nx;
        y = ny;
      } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!));
      continue;
    }
    if (/^[Zz]$/.test(raw)) {
      if (cur.length >= 2) out.push(cur);
      cur = [];
      continue;
    }
    // Unknown command — skip
  }
  if (cur.length >= 2) out.push(cur);
  return out;
}
