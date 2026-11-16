/// <reference lib="webworker" />
import { buildModel } from '../geometry/buildModel';
import type { BuildInput } from '../geometry/modelTypes';

/** Newest accepted build id — older completions are dropped to soft-cancel superseded work. */
let latestId = 0;

self.onmessage = (event: MessageEvent<{ id: number; input: BuildInput }>) => {
  const { id, input } = event.data;
  latestId = id;
  buildModel(input)
    .then((result) => {
      if (id !== latestId) return;
      const transfer: Transferable[] = [];
      for (const mesh of result.meshes) transfer.push(mesh.positions.buffer, mesh.indices.buffer);
      self.postMessage({ id, result }, transfer);
    })
    .catch((error: unknown) => {
      if (id !== latestId) return;
      self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    });
};
