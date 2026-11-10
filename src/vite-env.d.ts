/// <reference types="vite/client" />

declare module 'clipper-lib' {
  export interface IntPoint {
    X: number;
    Y: number;
  }
  export class ClipperOffset {
    constructor(miterLimit?: number, arcTolerance?: number);
    AddPath(path: IntPoint[], joinType: number, endType: number): void;
    AddPaths(paths: IntPoint[][], joinType: number, endType: number): void;
    Execute(solution: IntPoint[][], delta: number): void;
    MiterLimit: number;
    ArcTolerance: number;
  }
  export class Clipper {
    constructor(initOptions?: number);
    AddPaths(paths: IntPoint[][], polyType: number, closed: boolean): boolean;
    Execute(clipType: number, solution: IntPoint[][], subjFill: number, clipFill: number): boolean;
    static Orientation(path: IntPoint[]): boolean;
    static Area(path: IntPoint[]): number;
    static PointInPolygon(pt: IntPoint, path: IntPoint[]): number;
    static CleanPolygons(polys: IntPoint[][], distance: number): IntPoint[][];
    static SimplifyPolygons(polys: IntPoint[][], fillType: number): IntPoint[][];
  }
  export const JoinType: { jtSquare: number; jtRound: number; jtMiter: number };
  export const EndType: {
    etClosedPolygon: number;
    etClosedLine: number;
    etOpenButt: number;
    etOpenSquare: number;
    etOpenRound: number;
  };
  export const PolyType: { ptSubject: number; ptClip: number };
  export const ClipType: { ctIntersection: number; ctUnion: number; ctDifference: number; ctXor: number };
  export const PolyFillType: { pftEvenOdd: number; pftNonZero: number; pftPositive: number; pftNegative: number };
  const ClipperLib: {
    ClipperOffset: typeof ClipperOffset;
    Clipper: typeof Clipper;
    JoinType: typeof JoinType;
    EndType: typeof EndType;
    PolyType: typeof PolyType;
    ClipType: typeof ClipType;
    PolyFillType: typeof PolyFillType;
  };
  export default ClipperLib;
}
