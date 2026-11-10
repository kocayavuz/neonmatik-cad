/// <reference lib="webworker" />
import { buildModel } from '../geometry/buildModel';
import type { BuildInput } from '../geometry/modelTypes';

self.onmessage = (event: MessageEvent<{ id: number; input: BuildInput }>) => {
  const { id, input } = event.data;
  buildModel(input)
    .then((result) => {
      const transfer: Transferable[] = [];
      for (const mesh of result.meshes) transfer.push(mesh.positions.buffer, mesh.indices.buffer);
      self.postMessage({ id, result }, transfer);
    })
    .catch((error: unknown) => {
      self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    });
};
