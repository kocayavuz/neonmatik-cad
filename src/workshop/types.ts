export type Pt = { x: number; y: number };

export type WorkshopTool =
  | 'select'
  | 'shape'
  | 'pen'
  | 'text'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'measure'
  | 'hand'
  | 'image'
  | 'led'
  | 'erase';

export type Stroke =
  | { id: string; kind: 'path'; points: Pt[]; closed: boolean }
  | { id: string; kind: 'line'; a: Pt; b: Pt }
  | { id: string; kind: 'rect'; x: number; y: number; w: number; h: number }
  | { id: string; kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { id: string; kind: 'polygon'; cx: number; cy: number; r: number; sides: number };

export type WorkshopDoc = {
  strokes: Stroke[];
  selectedId: string | null;
  thicknessMm: number;
  bedW: number;
  bedH: number;
  bgImage: string | null;
  bgOpacity: number;
  polygonSides: number;
  ledRunMm: number;
  textValue: string;
  textFontId: string;
  /** Letter height (mm). */
  textSizeMm: number;
  /** Tracking between letters (em). */
  textLetterSpacing: number;
  /** Horizontal letter scale (1 = normal, <1 condensed, >1 wide). */
  textLetterWidth: number;
};

export function uid(prefix = 's'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function emptyDoc(): WorkshopDoc {
  return {
    strokes: [],
    selectedId: null,
    thicknessMm: 6.2,
    bedW: 220,
    bedH: 220,
    bgImage: null,
    bgOpacity: 0.45,
    polygonSides: 6,
    ledRunMm: 500,
    textValue: 'VIYOLED', // SAMPLE_SIGN_TEXT
    textFontId: 'mono-rounded',
    textSizeMm: 36,
    textLetterSpacing: 0.08,
    textLetterWidth: 1,
  };
}

export function polygonPoints(cx: number, cy: number, r: number, sides: number): Pt[] {
  const n = Math.max(3, Math.round(sides));
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}
