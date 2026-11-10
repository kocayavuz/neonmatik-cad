import { countEdgeUses, meshBounds, meshVolume, type MeshData } from '../math';

export interface MeshReport {
  name: string;
  triangles: number;
  volume: number;
  bounds: ReturnType<typeof meshBounds>;
  boundaryEdges: number;
  nonManifoldEdges: number;
  watertight: boolean;
  inverted: boolean;
}

export function validateMesh(name: string, mesh: MeshData): MeshReport {
  const edges = countEdgeUses(mesh);
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edges.values()) {
    if (count === 1) boundaryEdges += 1;
    else if (count !== 2) nonManifoldEdges += 1;
  }
  const volume = meshVolume(mesh);
  return {
    name,
    triangles: mesh.indices.length / 3,
    volume,
    bounds: meshBounds(mesh),
    boundaryEdges,
    nonManifoldEdges,
    inverted: volume < 0,
    watertight: boundaryEdges === 0 && nonManifoldEdges === 0 && volume > 0.01,
  };
}
