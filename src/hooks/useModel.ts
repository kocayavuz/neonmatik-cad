import { useEffect, useRef } from 'react';
import { assembleBuildInput, projectSliceFromState } from '../geometry/assembleBuildInput';
import type { BuildInput, BuildResult } from '../geometry/modelTypes';
import type { PreparedDrawing } from '../geometry/paths/process';
import { prepInputFromProject } from '../geometry/prepInput';
import type { GeometryWorkerRequest, GeometryWorkerResponse } from '../geometry/workerProtocol';
import { refreshDrawing, useProject } from '../state/store';
import { drawingPrepKey } from './drawingCache';

function buildOnMain(input: BuildInput): Promise<BuildResult> {
  return import('../geometry/buildModel').then(({ buildModel }) => buildModel(input));
}

async function prepAndBuildOnMain(
  live: ReturnType<typeof useProject.getState>,
): Promise<{ drawing: PreparedDrawing; result: BuildResult }> {
  const drawing = refreshDrawing(live);
  if (!drawing.paths.length) {
    return Promise.reject(new Error('No paths found in the SVG.'));
  }
  const input = assembleBuildInput(drawing, projectSliceFromState(live));
  const result = await buildOnMain(input);
  return { drawing, result };
}

let worker: Worker | null = null;
let seq = 0;

const EMPTY_DRAWING: PreparedDrawing = {
  paths: [],
  bridges: [],
  warnings: [],
  width: 0,
  height: 0,
  length: 0,
  openCount: 0,
  closedCount: 0,
  selfIntersections: [],
  crossingPairs: [],
  tightBends: [],
  unitNote: '',
};

const BUILD_TIMEOUT_MS = 120_000;

function resetWorker() {
  if (!worker) return;
  try {
    worker.terminate();
  } catch {
    /* ignore */
  }
  worker = null;
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    try {
      worker = new Worker(new URL('../workers/geometry.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      return null;
    }
  }
  return worker;
}

function runWorkerJob(
  request: GeometryWorkerRequest,
  attempt: number,
  finish: (ok: boolean, error?: string) => void,
  onDrawing?: (drawing: PreparedDrawing) => void,
) {
  const id = request.id;

  const applyResult = (result: BuildResult, drawing?: PreparedDrawing) => {
    if (id !== seq) return;
    // Apply centerlines first, then meshes on the next frame so a long Solid upload
    // doesn't block the same turn as setDrawing (keeps orbit/sliders alive).
    if (drawing) onDrawing?.(drawing);
    const publish = () => {
      if (id !== seq) return;
      useProject.getState().setResult(result);
      useProject.getState().setPosePreview(null);
      const r3f = (globalThis as unknown as { __neonmatikR3F?: { invalidate: () => void } }).__neonmatikR3F;
      r3f?.invalidate();
      finish(true);
    };
    if (drawing) requestAnimationFrame(publish);
    else publish();
  };

  const failOrRetry = (_reason: string) => {
    resetWorker();
    if (attempt < 1) {
      runWorkerJob(request, attempt + 1, finish, onDrawing);
      return;
    }
    // Last resort: main-thread prep+build (keeps app usable if workers are blocked).
    const live = useProject.getState();
    if (request.kind === 'prepAndBuild') {
      prepAndBuildOnMain(live)
        .then(({ drawing, result }) => applyResult(result, drawing))
        .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
      return;
    }
    buildOnMain(request.input)
      .then((result) => applyResult(result))
      .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
  };

  const current = getWorker();
  if (!current) {
    failOrRetry('No worker');
    return;
  }

  const onMessage = (event: MessageEvent<GeometryWorkerResponse>) => {
    if (event.data.id !== id) return;
    cleanup();
    if (event.data.error && !event.data.result) {
      if (event.data.drawing) {
        onDrawing?.(event.data.drawing);
        if (!event.data.drawing.paths.length) {
          useProject.getState().setResult(null, event.data.error);
          finish(true);
          return;
        }
      }
      failOrRetry(event.data.error);
      return;
    }
    if (event.data.result) {
      applyResult(event.data.result, event.data.drawing);
      return;
    }
    finish(false, 'Worker returned no build result.');
  };

  const onFail = () => {
    cleanup();
    failOrRetry('Geometry worker failed.');
  };

  const cleanup = () => {
    current.removeEventListener('message', onMessage);
    current.removeEventListener('error', onFail);
    current.removeEventListener('messageerror', onFail);
  };

  current.addEventListener('message', onMessage);
  current.addEventListener('error', onFail);
  current.addEventListener('messageerror', onFail);
  try {
    current.postMessage(request);
  } catch (error) {
    cleanup();
    if (attempt < 1) {
      resetWorker();
      runWorkerJob(request, attempt + 1, finish, onDrawing);
      return;
    }
    finish(false, error instanceof Error ? error.message : String(error));
  }
}

export function useModel() {
  const revision = useProject((state) => state.revision);
  const prepKeyRef = useRef<string>('');

  useEffect(() => {
    const state = useProject.getState();
    if (!state.svgText?.trim()) {
      prepKeyRef.current = '';
      useProject.getState().setDrawing(EMPTY_DRAWING);
      useProject.getState().setResult(null);
      return;
    }

    const id = ++seq;
    // Paint "building" first — never run prepareDrawing on this frame.
    useProject.setState({ status: 'building', error: null });

    let settled = false;
    const finish = (ok: boolean, error?: string) => {
      if (settled || id !== seq) return;
      settled = true;
      if (!ok) {
        const prev = useProject.getState().result;
        if (prev) {
          useProject.setState({ status: 'ready', error: error ?? 'Build failed.' });
        } else {
          useProject.getState().setResult(null, error ?? 'Build failed.');
        }
      }
    };

    // Yield so React can commit status + keep orbit/slider responsive.
    const start = window.setTimeout(() => {
      if (id !== seq) return;
      const live = useProject.getState();
      const key = drawingPrepKey(live);
      const cacheHit = key === prepKeyRef.current && !!live.drawing?.paths.length;

      if (cacheHit) {
        const input = assembleBuildInput(live.drawing!, projectSliceFromState(live));
        runWorkerJob({ id, kind: 'build', input }, 0, finish);
        return;
      }

      // Prep + build entirely in the worker — this was the main-thread freeze.
      const prep = prepInputFromProject(live);
      const project = projectSliceFromState(live);
      runWorkerJob({ id, kind: 'prepAndBuild', prep, project }, 0, finish, (drawing) => {
        if (id !== seq) return;
        prepKeyRef.current = key;
        useProject.getState().setDrawing(drawing);
      });
    }, 0);

    const watchdog = window.setTimeout(() => {
      finish(false, 'Build timed out.');
    }, BUILD_TIMEOUT_MS);

    return () => {
      window.clearTimeout(start);
      window.clearTimeout(watchdog);
    };
  }, [revision]);
}
