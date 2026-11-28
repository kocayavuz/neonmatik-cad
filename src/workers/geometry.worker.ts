/// <reference lib="webworker" />
import { assembleBuildInput } from '../geometry/assembleBuildInput';
import { buildModel } from '../geometry/buildModel';
import { prepareDrawing } from '../geometry/paths/process';
import type { GeometryWorkerRequest, GeometryWorkerResponse } from '../geometry/workerProtocol';

/** Newest accepted job id — older completions are dropped (soft-cancel). */
let latestId = 0;
/** Serialize builds so rapid commits don't run Manifold CSG in parallel. */
let chain: Promise<void> = Promise.resolve();

function post(response: GeometryWorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(response, transfer);
}

function transferMeshes(result: NonNullable<GeometryWorkerResponse['result']>): Transferable[] {
  const transfer: Transferable[] = [];
  for (const mesh of result.meshes) transfer.push(mesh.positions.buffer, mesh.indices.buffer);
  return transfer;
}

self.onmessage = (event: MessageEvent<GeometryWorkerRequest>) => {
  const msg = event.data;
  const { id } = msg;
  latestId = id;

  chain = chain
    .then(async () => {
      // Superseded while waiting for the previous job — skip without WASM work.
      if (id !== latestId) return;

      if (msg.kind === 'prepAndBuild') {
        const drawing = prepareDrawing(msg.prep.svgText, msg.prep);
        if (id !== latestId) return;
        if (!drawing.paths.length) {
          post({ id, drawing, error: 'No paths found in the SVG.' });
          return;
        }
        const input = assembleBuildInput(drawing, msg.project);
        if (id !== latestId) return;
        const result = await buildModel(input);
        if (id !== latestId) return;
        post({ id, drawing, result }, transferMeshes(result));
        return;
      }

      // kind === 'build'
      const result = await buildModel(msg.input);
      if (id !== latestId) return;
      post({ id, result }, transferMeshes(result));
    })
    .catch((error: unknown) => {
      if (id !== latestId) return;
      post({ id, error: error instanceof Error ? error.message : String(error) });
    });
};
