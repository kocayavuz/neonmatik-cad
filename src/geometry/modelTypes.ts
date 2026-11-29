import type {
  ArtBodyParams,
  BodyStyle,
  Gen1Params,
  Gen2Params,
  Gen3Params,
  GenerationId,
  Manufacturing,
  Mount,
} from '../types/project';
import type { NominalDims } from './profiles/section';
import type { MeshReport } from './validation/validate';
import type { Vec2 } from './math';

export interface BuildInput {
  generation: GenerationId;
  bodyStyle: BodyStyle;
  art: ArtBodyParams;
  paths: { id: string; points: Vec2[]; closed: boolean }[];
  gen1: Gen1Params;
  gen2: Gen2Params;
  gen3: Gen3Params;
  pathLength: number;
  warnings: string[];
  cover: Manufacturing['cover'];
  wiring: Manufacturing['wiring'];
  backWall?: Manufacturing['backWall'];
  bridgeSegments: { x1: number; y1: number; x2: number; y2: number }[];
  linkSegments: { x1: number; y1: number; x2: number; y2: number }[];
  bridgeWidth: number;
  bridgeThickness: number;
  bridgeElevation: number;
  mounts: Mount[];
  split: Manufacturing['split'];
  printer: { name: string; x: number; y: number; z: number };
  density: number;
  fdm: { nozzleDiameter: number; layerHeight: number; minWallThickness: number };
  separatorPins?: boolean;
  paintByPath?: boolean;
  pathColors?: Record<string, string>;
  partNamePrefix?: string;
  /** Whole-sign lift along Z (mm). */
  offsetZ?: number;
}

export interface ResultMesh {
  id: string;
  name: string;
  role: 'channel' | 'part' | 'cover' | 'tunnel' | 'led' | 'chip' | 'silicone' | 'bridge' | 'marker';
  positions: Float32Array;
  indices: Uint32Array;
  export: boolean;
  color?: string;
  /** Centerline path this preview mesh belongs to (NeonFlex / LED per letter). */
  pathId?: string;
}

export interface MaterialInfo {
  centerlineMm: number;
  neonMm: number;
  ledMm: number;
  siliconeMm: number;
  pathCount: number;
  componentCount: number;
  /** Axis-aligned extents of the channel solid. */
  size: { x: number; y: number; z: number };
  /** World-space minimum corner of the channel solid (center ≈ origin + size/2). */
  origin: { x: number; y: number; z: number };
  solidVolumeMm3: number;
  massG: number;
  density: number;
  sections: number;
  screws: number;
  fits: boolean;
}

export interface BuildResult {
  meshes: ResultMesh[];
  warnings: string[];
  validation: MeshReport[];
  nominal: NominalDims;
  material: MaterialInfo;
  coverOutline: Vec2[][];
  cutPlanes: { axis: 'x' | 'y'; offset: number }[];
  printability: {
    ready: boolean;
    issues: { level: 'info' | 'warn' | 'error'; message: string; suggestion: string }[];
  };
}
