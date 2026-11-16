import { flattenPathData } from '../geometry/svg/pathData';
import { polylineLength } from '../geometry/math';

export interface FontManufactureIssue {
  level: 'info' | 'warn' | 'error';
  code: string;
  message: string;
  suggestion: string;
}

export interface FontManufactureReport {
  fontName: string;
  monoline: boolean;
  pathCount: number;
  closedCount: number;
  openCount: number;
  lengthMm: number;
  issues: FontManufactureIssue[];
}

export function analyzePathSvg(svgText: string, meta: { monoline: boolean; fontName: string }): FontManufactureReport {
  const pathMatches = [...svgText.matchAll(/d="([^"]+)"/g)].map((match) => match[1]);
  let pathCount = 0;
  let closedCount = 0;
  let openCount = 0;
  let lengthMm = 0;
  const issues: FontManufactureIssue[] = [];
  const componentSizes: number[] = [];

  for (const d of pathMatches) {
    const subs = flattenPathData(d, 0.45);
    for (const sub of subs) {
      if (sub.points.length < 2) continue;
      pathCount += 1;
      if (sub.closed) closedCount += 1;
      else openCount += 1;
      const len = polylineLength(sub.points, sub.closed);
      lengthMm += len;
      componentSizes.push(len);

      // Tight corners
      for (let i = 1; i < sub.points.length - 1; i++) {
        const a = sub.points[i - 1];
        const b = sub.points[i];
        const c = sub.points[i + 1];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const bcx = c.x - b.x;
        const bcy = c.y - b.y;
        const ab = Math.hypot(abx, aby);
        const bc = Math.hypot(bcx, bcy);
        if (ab < 0.05 || bc < 0.05) continue;
        const dot = (abx / ab) * (bcx / bc) + (aby / ab) * (bcy / bc);
        const turn = Math.acos(Math.max(-1, Math.min(1, dot)));
        if (turn > 2.2) {
          issues.push({
            level: 'warn',
            code: 'sharp-corner',
            message: `A sharp corner (~${((Math.PI - turn) * (180 / Math.PI)).toFixed(0)}° interior) may be hard to bend NeonFlex around.`,
            suggestion: 'Increase letter height, add a corner radius on the path, or choose a softer font.',
          });
          break;
        }
        // Approximate local bend radius
        const cross = abx * bcy - aby * bcx;
        const radius = (ab * bc) / Math.max(1e-6, Math.abs(cross)) * Math.sin(turn);
        if (turn > 0.5 && radius < 4) {
          issues.push({
            level: 'warn',
            code: 'tight-curve',
            message: `A curve about ${radius.toFixed(1)} mm radius is tighter than a typical 6–8 mm NeonFlex bend.`,
            suggestion: 'Scale the text up or switch to a monoline Neonmatik stroke font for continuous tubing.',
          });
          break;
        }
      }

      // Narrow passages / tiny segments
      for (let i = 1; i < sub.points.length; i++) {
        const seg = Math.hypot(sub.points[i].x - sub.points[i - 1].x, sub.points[i].y - sub.points[i - 1].y);
        if (seg > 0 && seg < 0.35) {
          issues.push({
            level: 'info',
            code: 'tiny-segment',
            message: 'Very short path segments were found after flattening.',
            suggestion: 'Raise curve resolution slightly or simplify the glyph.',
          });
          break;
        }
      }

      // Small enclosed loops (closed short paths)
      if (sub.closed && len < 18) {
        issues.push({
          level: 'warn',
          code: 'small-enclosure',
          message: `A closed loop is only ${len.toFixed(1)} mm around — counters and bowls may be too small for a physical tube.`,
          suggestion: 'Increase letter height or prefer open monoline lettering for NeonFlex.',
        });
      }
    }
  }

  if (!meta.monoline && closedCount > 0) {
    issues.push({
      level: 'info',
      code: 'outline-mode',
      message: 'This font was converted as glyph outlines (closed contours), not a single continuous NeonFlex centerline.',
      suggestion: 'For continuous tubing, use a Neonmatik monoline font. Outline mode suits channel letters that follow the letter perimeter.',
    });
  }

  // Excessively thin strokes / hard details (heuristic from path density)
  if (pathCount > 0 && lengthMm / pathCount < 12 && !meta.monoline) {
    issues.push({
      level: 'warn',
      code: 'thin-detail',
      message: 'Glyph paths are dense relative to their length — thin strokes or ornate details may not survive NeonFlex manufacturing.',
      suggestion: 'Increase letter height, simplify the word, or switch to a heavier / monoline face. Artwork is left unchanged.',
    });
  }

  // Disconnected components
  if (componentSizes.length > 1 && meta.monoline === false) {
    const short = componentSizes.filter((len) => len < lengthMm * 0.08);
    if (short.length) {
      issues.push({
        level: 'warn',
        code: 'disconnected',
        message: `${short.length} small disconnected path component(s) detected (dots, accents, or islands).`,
        suggestion: 'Confirm bridges or omit tiny accents that cannot be formed in NeonFlex.',
      });
    }
  }

  if (pathCount === 0) {
    issues.push({
      level: 'error',
      code: 'empty',
      message: 'No drawable paths were produced from this text.',
      suggestion: 'Check the characters are supported by the font, or try a monoline Neonmatik font.',
    });
  }

  // Deduplicate by code+message
  const unique: FontManufactureIssue[] = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    const key = `${issue.code}:${issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(issue);
  }

  return {
    fontName: meta.fontName,
    monoline: meta.monoline,
    pathCount,
    closedCount,
    openCount,
    lengthMm,
    issues: unique.slice(0, 12),
  };
}
