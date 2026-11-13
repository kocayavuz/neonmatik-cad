import { XMLParser } from 'fast-xml-parser';
import { flattenPathData } from './pathData';
import type { Vec2 } from '../math';

export interface ParsedPath {
  id: string;
  points: Vec2[];
  closed: boolean;
  /** stroke = monoline; outline = filled contour (may collapse to centerline) */
  role: 'stroke' | 'outline';
}

export interface SvgWarning {
  level: 'info' | 'warn' | 'error';
  /** Stable key for i18n (DesignPanel maps these). */
  code?: string;
  message: string;
  vars?: Record<string, string | number>;
}

export interface ParsedSvg {
  paths: ParsedPath[];
  warnings: SvgWarning[];
  width: number;
  height: number;
  length: number;
  openCount: number;
  closedCount: number;
  unitNote: string;
}

type Mat = [number, number, number, number, number, number];
type Style = { fill: string; stroke: string };
type CssMap = Record<string, Partial<Style>>;
type XmlNode = Record<string, unknown>;

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

function mul(a: Mat, b: Mat): Mat {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function apply(m: Mat, p: Vec2): Vec2 {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

function attrs(node: XmlNode): Record<string, string> {
  const raw = (node[':@'] ?? {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) out[key.replace(/^@_/, '')] = String(value);
  return out;
}

function tagOf(node: XmlNode): string | null {
  const key = Object.keys(node).find((item) => item !== ':@');
  return key ?? null;
}

function childNodes(node: XmlNode, tag: string): XmlNode[] {
  const body = node[tag];
  return Array.isArray(body) ? (body as XmlNode[]) : [];
}

function textOf(node: XmlNode, tag: string): string {
  return childNodes(node, tag)
    .map((child) => (typeof child['#text'] === 'string' ? child['#text'] : ''))
    .join(' ');
}

function parseLength(value?: string): { mm: number; unit: string } | null {
  if (!value) return null;
  const trimmed = value.trim();
  // Percent / auto sizes are not physical — ignore so viewBox units stay mm.
  if (/%|auto/i.test(trimmed)) return null;
  const match = /([-+0-9.]+)\s*(mm|cm|in|px|pt|pc)?/i.exec(trimmed);
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return null;
  const unit = (match[2] || 'user').toLowerCase();
  const mm =
    unit === 'mm' ? n : unit === 'cm' ? n * 10 : unit === 'in' ? n * 25.4 : unit === 'pt' ? (n * 25.4) / 72 : unit === 'pc' ? (n * 25.4) / 6 : n;
  return { mm, unit };
}

function parseTransform(value?: string): Mat {
  if (!value) return IDENTITY;
  let out = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    const nums = (match[2].match(/[-+]?(?:\d+\.\d+|\d+\.|\.\d+|\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    const kind = match[1];
    let local = IDENTITY;
    if (kind === 'matrix' && nums.length >= 6) local = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    if (kind === 'translate') local = [1, 0, 0, 1, nums[0] || 0, nums[1] || 0];
    if (kind === 'scale') local = [nums[0] || 1, 0, 0, nums.length > 1 ? nums[1] : nums[0] || 1, 0, 0];
    if (kind === 'skewX') local = [1, 0, Math.tan((nums[0] * Math.PI) / 180), 1, 0, 0];
    if (kind === 'skewY') local = [1, Math.tan((nums[0] * Math.PI) / 180), 0, 1, 0, 0];
    if (kind === 'rotate') {
      const a = ((nums[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const rot: Mat = [cos, sin, -sin, cos, 0, 0];
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        local = mul(mul([1, 0, 0, 1, cx, cy], rot), [1, 0, 0, 1, -cx, -cy]);
      } else local = rot;
    }
    out = mul(out, local);
  }
  return out;
}

function parseCss(css: string): CssMap {
  const map: CssMap = {};
  const re = /\.([A-Za-z0-9_-]+)\s*\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css))) {
    const body = match[2];
    const fill = /fill\s*:\s*([^;]+)/.exec(body)?.[1]?.trim();
    const stroke = /stroke\s*:\s*([^;]+)/.exec(body)?.[1]?.trim();
    map[match[1]] = { ...(fill ? { fill } : {}), ...(stroke ? { stroke } : {}) };
  }
  return map;
}

function classStyleMerge(a: Record<string, string>, css: CssMap): Partial<Style> {
  if (!a.class) return {};
  const out: Partial<Style> = {};
  for (const name of a.class.split(/\s+/)) {
    const part = css[name];
    if (!part) continue;
    if (part.fill) out.fill = part.fill;
    if (part.stroke) out.stroke = part.stroke;
  }
  return out;
}

type ResolvedStyle = Style & { fillExplicit: boolean; strokeExplicit: boolean };

function styleFromAttrs(a: Record<string, string>, inherited: Style, css: CssMap): ResolvedStyle {
  const styleText = a.style || '';
  const styleFill = /fill\s*:\s*([^;]+)/.exec(styleText)?.[1]?.trim();
  const styleStroke = /stroke\s*:\s*([^;]+)/.exec(styleText)?.[1]?.trim();
  const classStyle = classStyleMerge(a, css);
  const fillExplicit = !!(styleFill || a.fill || classStyle.fill);
  const strokeExplicit = !!(styleStroke || a.stroke || classStyle.stroke);
  return {
    fill: styleFill || a.fill || classStyle.fill || inherited.fill,
    stroke: styleStroke || a.stroke || classStyle.stroke || inherited.stroke,
    fillExplicit,
    strokeExplicit,
  };
}

function isNone(value: string): boolean {
  const v = value.trim().toLowerCase();
  return !v || v === 'none' || v === 'transparent';
}

/** SVG default fill is black; stroke-only exports often omit fill="none". */
function isEffectiveFill(style: ResolvedStyle): boolean {
  if (isNone(style.fill)) return false;
  if (style.fillExplicit) return true;
  // Inherited/default fill + real stroke → treat as stroke monoline.
  if (!isNone(style.stroke)) return false;
  return true;
}

function isEffectiveStroke(style: ResolvedStyle): boolean {
  return !isNone(style.stroke);
}

function localTag(tag: string): string {
  const bare = tag.includes(':') ? tag.slice(tag.lastIndexOf(':') + 1) : tag;
  return bare.toLowerCase();
}

function pointsOf(raw: string): Vec2[] {
  const nums = raw.match(/[-+]?(?:\d+\.\d+|\d+\.|\.\d+|\d+)(?:[eE][-+]?\d+)?/g)?.map(Number) ?? [];
  const points: Vec2[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i], y: nums[i + 1] });
  return points;
}

function viewportMatrix(a: Record<string, string>, warnings: SvgWarning[]): { matrix: Mat; note: string } {
  const vb = a.viewBox?.trim().split(/[\s,]+/).map(Number);
  const width = parseLength(a.width);
  const height = parseLength(a.height);
  let note = 'Coordinates are millimeters.';
  if (vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0 && width && height) {
    // Uniform scale (meet) — non-uniform sx/sy was squashing letters.
    const s = Math.min(width.mm / vb[2], height.mm / vb[3]);
    if (width.unit === 'user' || height.unit === 'user' || width.unit === 'px' || height.unit === 'px') {
      note = 'The SVG has no physical unit. After viewBox scaling, 1 unit is treated as 1 mm. Set width and height in millimeters to lock the scale.';
      warnings.push({ level: 'warn', code: 'svgNoPhysicalUnit', message: note });
    }
    return { matrix: [s, 0, 0, s, -vb[0] * s, -vb[1] * s], note };
  }
  if (vb && vb.length === 4) {
    note = 'The SVG has a viewBox but no width or height. User units are treated as millimeters.';
    warnings.push({ level: 'warn', code: 'svgViewBoxOnly', message: note });
    return { matrix: [1, 0, 0, 1, -(vb[0] || 0), -(vb[1] || 0)], note };
  }
  note = 'The SVG has no viewBox. User units are treated as millimeters.';
  warnings.push({ level: 'info', code: 'svgNoViewBox', message: note });
  return { matrix: IDENTITY, note };
}

const OUTLINE_FIX =
  'Export a single open centerline stroke along the tube path, with fill set to none. Filled text and filled outlines are not NeonFlex centerlines. Convert lettering to a monoline stroke before saving the SVG.';

export function parseSvg(source: string, tolerance = 0.6, includeFilled = false): ParsedSvg {
  const warnings: SvgWarning[] = [];
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    trimValues: true,
    // Keep xmlns tags readable as local names where possible.
    removeNSPrefix: true,
  });
  let root: XmlNode[];
  try {
    root = parser.parse(source) as XmlNode[];
  } catch {
    return empty('The file is not valid SVG.', 'svgInvalid');
  }
  const svgNode = root.find((node) => localTag(tagOf(node) || '') === 'svg');
  if (!svgNode) return empty('No <svg> element was found.', 'svgNoElement');
  const svgAttrs = attrs(svgNode);
  const view = viewportMatrix(svgAttrs, warnings);
  const flip: Mat = [1, 0, 0, -1, 0, 0];
  const paths: ParsedPath[] = [];
  let seq = 1;
  let outlineSeen = 0;

  const addPath = (local: Vec2[], closed: boolean, matrix: Mat, role: ParsedPath['role']) => {
    const points = local.map((point) => apply(matrix, point));
    if (points.length >= 2) paths.push({ id: `path-${seq++}`, points, closed, role });
  };

  const walk = (nodes: XmlNode[], matrix: Mat, inherited: Style, css: CssMap) => {
    for (const node of nodes) {
      if (typeof node['#text'] === 'string') continue;
      const rawTag = tagOf(node);
      if (!rawTag) continue;
      const tag = localTag(rawTag);
      const a = attrs(node);
      const next = mul(matrix, parseTransform(a.transform));
      if (tag === 'style') {
        Object.assign(css, parseCss(textOf(node, rawTag)));
        continue;
      }
      if (tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'pattern' || tag === 'symbol') continue;
      if (tag === 'use') {
        warnings.push({
          level: 'warn',
          code: 'svgUseSkipped',
          message: 'A <use> reference was skipped. Expand symbols to real path data before importing.',
        });
        continue;
      }
      if (tag === 'text' || tag === 'tspan') {
        const sample = textOf(node, rawTag).trim().slice(0, 32) || 'text';
        warnings.push({
          level: 'error',
          code: 'svgTextIgnored',
          vars: { sample },
          message: `Text (“${sample}”) was ignored. ${OUTLINE_FIX}`,
        });
        continue;
      }
      if (tag === 'image') {
        warnings.push({
          level: 'warn',
          code: 'svgShapeIgnored',
          vars: { tag },
          message: `<${tag}> is a filled shape, not a centerline, and was ignored. ${OUTLINE_FIX}`,
        });
        continue;
      }
      const style = styleFromAttrs(a, inherited, css);
      const filled = isEffectiveFill(style);
      const stroked = isEffectiveStroke(style);

      if (tag === 'circle' || tag === 'ellipse') {
        const cx = Number(a.cx || 0);
        const cy = Number(a.cy || 0);
        const rx = tag === 'circle' ? Number(a.r || 0) : Number(a.rx || 0);
        const ry = tag === 'circle' ? Number(a.r || 0) : Number(a.ry || 0);
        if (rx > 0 && ry > 0 && (stroked || filled)) {
          const steps = Math.max(24, Math.ceil((Math.PI * (rx + ry)) / Math.max(0.2, tolerance)));
          const pts: Vec2[] = [];
          for (let i = 0; i < steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            pts.push({ x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry });
          }
          if (stroked) addPath(pts, true, next, 'stroke');
          else {
            outlineSeen += 1;
            addPath(pts, true, next, 'outline');
          }
        }
        continue;
      }
      if (tag === 'rect') {
        const x = Number(a.x || 0);
        const y = Number(a.y || 0);
        const w = Number(a.width || 0);
        const h = Number(a.height || 0);
        if (w > 0 && h > 0 && (stroked || filled)) {
          const pts = [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
          ];
          if (stroked) addPath(pts, true, next, 'stroke');
          else {
            outlineSeen += 1;
            addPath(pts, true, next, 'outline');
          }
        }
        continue;
      }

      if (tag === 'path' && a.d) {
        const scale = (Math.hypot(next[0], next[1]) + Math.hypot(next[2], next[3])) / 2 || 1;
        let subpaths;
        try {
          subpaths = flattenPathData(a.d, tolerance / scale);
        } catch (error) {
          warnings.push({
            level: 'error',
            code: 'svgPathReadError',
            message: error instanceof Error ? error.message : 'A path could not be read.',
          });
          continue;
        }
        for (const sub of subpaths) {
          if (sub.closed && filled && !stroked) {
            outlineSeen += 1;
            // Keep outlines for later collapse / optional includeFilled — do not drop them here.
            addPath(sub.points, sub.closed, next, 'outline');
            continue;
          }
          if (sub.closed && filled && stroked) {
            warnings.push({
              level: 'info',
              code: 'svgFillAndStroke',
              message: 'A path is both filled and stroked. NEONMATIK follows the path centerline and ignores the fill.',
            });
          }
          if (!stroked && !filled) continue;
          addPath(sub.points, sub.closed, next, 'stroke');
        }
        continue;
      }
      if ((tag === 'polyline' || tag === 'polygon') && a.points) {
        const local = pointsOf(a.points);
        const closed = tag === 'polygon';
        if (closed && filled && !stroked) {
          outlineSeen += 1;
          addPath(local, closed, next, 'outline');
          continue;
        }
        if (!stroked && !filled && !closed) continue;
        addPath(local, closed, next, stroked || !closed ? 'stroke' : 'outline');
        continue;
      }
      if (tag === 'line') {
        addPath(
          [
            { x: Number(a.x1 || 0), y: Number(a.y1 || 0) },
            { x: Number(a.x2 || 0), y: Number(a.y2 || 0) },
          ],
          false,
          next,
          'stroke',
        );
        continue;
      }
      if (tag === 'g' || tag === 'svg' || tag === 'a') {
        walk(childNodes(node, rawTag), next, { fill: style.fill, stroke: style.stroke }, css);
      }
    }
  };

  const svgBodyKey = tagOf(svgNode) || 'svg';
  walk(childNodes(svgNode, svgBodyKey), mul(flip, view.matrix), { fill: '#000000', stroke: 'none' }, {});

  // includeFilled=false: still return outlines so prepareDrawing can collapse pairs.
  // Filter policy lives in prepareDrawing.
  if (!includeFilled) {
    const strokes = paths.filter((p) => p.role === 'stroke');
    const outlines = paths.filter((p) => p.role === 'outline');
    if (!strokes.length && outlines.length) {
      warnings.push({
        level: 'info',
        code: 'svgOutlineOnly',
        message:
          'Only filled outlines were found. NEONMATIK will try to collapse nested outline pairs into NeonFlex centerlines.',
      });
    } else if (outlineSeen && strokes.length) {
      warnings.push({
        level: 'info',
        code: 'svgOutlineExtra',
        message: 'Filled outline paths were kept for centerline collapse; stroke paths are preferred when both exist.',
      });
    }
  }

  if (!paths.length) {
    warnings.push({
      level: 'error',
      code: 'svgNoCenterline',
      message: `No usable centerline was found. ${OUTLINE_FIX}`,
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let length = 0;
  for (const path of paths) {
    for (let i = 0; i < path.points.length; i++) {
      const p = path.points[i];
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
      if (i) length += Math.hypot(p.x - path.points[i - 1].x, p.y - path.points[i - 1].y);
    }
    if (path.closed && path.points.length > 1) {
      const a = path.points[0];
      const b = path.points[path.points.length - 1];
      length += Math.hypot(a.x - b.x, a.y - b.y);
    }
  }
  const openCount = paths.filter((path) => !path.closed).length;
  return {
    paths,
    warnings,
    width: paths.length ? maxX - minX : 0,
    height: paths.length ? maxY - minY : 0,
    length,
    openCount,
    closedCount: paths.length - openCount,
    unitNote: view.note,
  };
}

function empty(message: string, code?: string): ParsedSvg {
  return {
    paths: [],
    warnings: [{ level: 'error', code, message }],
    width: 0,
    height: 0,
    length: 0,
    openCount: 0,
    closedCount: 0,
    unitNote: '',
  };
}
