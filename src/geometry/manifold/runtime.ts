export interface ManifoldMesh {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

export interface ManifoldSolid {
  volume(): number;
  isEmpty(): boolean;
  boundingBox(): { min: number[]; max: number[] };
  translate(v: [number, number, number]): ManifoldSolid;
  rotate(v: [number, number, number]): ManifoldSolid;
  add(other: ManifoldSolid): ManifoldSolid;
  subtract(other: ManifoldSolid): ManifoldSolid;
  splitByPlane(normal: [number, number, number], offset: number): [ManifoldSolid, ManifoldSolid];
  getMesh(): ManifoldMesh;
}

export interface ManifoldApi {
  Manifold: {
    extrude(polygons: [number, number][][] | unknown, height: number): ManifoldSolid;
    cube(size: [number, number, number], center?: boolean): ManifoldSolid;
    cylinder(height: number, radiusLow: number, radiusHigh?: number, circularSegments?: number, center?: boolean): ManifoldSolid;
  };
  CrossSection: new (contours: [number, number][][], fillRule?: string) => {
    extrude(height: number): ManifoldSolid;
    area(): number;
    isEmpty(): boolean;
  };
  Mesh: new (options: { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array }) => ManifoldMesh;
}

let pending: Promise<ManifoldApi> | null = null;

export function getManifold(): Promise<ManifoldApi> {
  if (!pending) {
    pending = import('manifold-3d')
      .then(async (mod) => {
        const wasm = (await mod.default()) as unknown as ManifoldApi & {
          setup: () => void;
          Manifold: ManifoldApi['Manifold'] & (new (mesh: ManifoldMesh) => ManifoldSolid);
        };
        wasm.setup();
        return wasm;
      })
      .catch((error) => {
        // Allow a later retry after a failed first load (common on cold Vercel tabs).
        pending = null;
        throw error;
      });
  }
  return pending;
}

export async function meshToSolid(mesh: { positions: Float32Array; indices: Uint32Array }): Promise<ManifoldSolid> {
  const api = await getManifold();
  const vertProperties = mesh.positions;
  const triVerts = mesh.indices;
  const wrapped = new api.Mesh({ numProp: 3, vertProperties, triVerts });
  return new (api.Manifold as unknown as new (mesh: ManifoldMesh) => ManifoldSolid)(wrapped);
}
