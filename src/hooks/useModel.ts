import { useEffect } from 'react';
import type { BuildInput, BuildResult } from '../geometry/modelTypes';
import type { PreparedDrawing } from '../geometry/paths/process';
import { activePrinter, refreshDrawing, useProject } from '../state/store';

function buildOnMain(input: BuildInput): Promise<BuildResult> {
  return import('../geometry/buildModel').then(({ buildModel }) => buildModel(input));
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

function runBuild(
  input: BuildInput,
  id: number,
  attempt: number,
  finish: (ok: boolean, error?: string) => void,
) {
  const applyResult = (result: BuildResult) => {
    if (id !== seq) return;
    useProject.getState().setResult(result);
    useProject.getState().setPosePreview(null);
    // Demand frameloop — wake the canvas after async mesh swap.
    const r3f = (globalThis as unknown as { __neonmatikR3F?: { invalidate: () => void } }).__neonmatikR3F;
    r3f?.invalidate();
    finish(true);
  };

  const failOrRetry = (_reason: string) => {
    resetWorker();
    if (attempt < 1) {
      runBuild(input, id, attempt + 1, finish);
      return;
    }
    buildOnMain(input)
      .then(applyResult)
      .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
  };

  const current = getWorker();
  if (!current) {
    buildOnMain(input)
      .then(applyResult)
      .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
    return;
  }

  const onMessage = (event: MessageEvent<{ id: number; result?: BuildResult; error?: string }>) => {
    if (event.data.id !== id) return;
    cleanup();
    if (event.data.error) {
      failOrRetry(event.data.error);
      return;
    }
    if (event.data.result) {
      applyResult(event.data.result);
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
    current.postMessage({ id, input });
  } catch (error) {
    cleanup();
    if (attempt < 1) {
      resetWorker();
      runBuild(input, id, attempt + 1, finish);
      return;
    }
    finish(false, error instanceof Error ? error.message : String(error));
  }
}

export function useModel() {
  const revision = useProject((state) => state.revision);
  const svgText = useProject((state) => state.svgText);

  // Parse only when the SVG source changes. Path/scale tweaks refresh via revision rebuild.
  useEffect(() => {
    try {
      const state = useProject.getState();
      if (!state.svgText?.trim()) {
        state.setDrawing(EMPTY_DRAWING);
        return;
      }
      state.setDrawing(refreshDrawing(state));
    } catch (err) {
      useProject.getState().setResult(null, err instanceof Error ? err.message : String(err));
    }
  }, [svgText]);

  useEffect(() => {
    const state = useProject.getState();
    if (!state.svgText?.trim()) {
      useProject.getState().setResult(null);
      return;
    }

    let drawing: PreparedDrawing;
    try {
      drawing = refreshDrawing(state);
      useProject.getState().setDrawing(drawing);
    } catch (err) {
      useProject.getState().setResult(null, err instanceof Error ? err.message : String(err));
      return;
    }
    if (!drawing.paths.length) {
      useProject.getState().setResult(null);
      return;
    }

    const enabled = new Set(state.manufacturing.bridges.enabledIds);
    const placements = state.manufacturing.bridges.placements ?? {};
    const placed = (id: string, x1: number, y1: number, x2: number, y2: number) =>
      placements[id] ?? { x1, y1, x2, y2 };
    const bridgeSegments = [
      ...drawing.bridges
        .filter((bridge) => enabled.has(bridge.id))
        .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
      ...state.manufacturing.bridges.manual.map((bridge) =>
        placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2),
      ),
    ];
    const linked = new Set(state.manufacturing.wiring.linkIds);
    const linkSegments = [
      ...drawing.bridges
        .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
        .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
      ...state.manufacturing.bridges.manual
        .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
        .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
    ];
    const printer = activePrinter(state);
    const input: BuildInput = {
      generation: state.generation,
      paths: drawing.paths,
      gen1: state.gen1,
      gen2: state.gen2,
      gen3: state.gen3,
      pathLength: drawing.length,
      warnings: [
        ...drawing.warnings.map((warning) => warning.message),
        ...([...linked].some((id) => !enabled.has(id))
          ? ['A cable link was ignored because its bridge is not confirmed.']
          : []),
      ],
      cover: state.manufacturing.cover,
      wiring: state.manufacturing.wiring,
      bridgeSegments,
      linkSegments,
      bridgeWidth: state.manufacturing.bridges.width,
      bridgeThickness: state.manufacturing.bridges.thickness,
      bridgeElevation: state.manufacturing.bridges.elevation,
      mounts: state.manufacturing.mounts,
      split: state.manufacturing.split,
      printer: { name: printer.name, x: printer.x, y: printer.y, z: printer.z },
      density: state.manufacturing.filamentDensity,
      fdm: state.manufacturing.fdm ?? { nozzleDiameter: 0.4, layerHeight: 0.2, minWallThickness: 0.8 },
      separatorPins: state.manufacturing.separatorPins,
      paintByPath: state.manufacturing.paintByPath,
      pathColors: state.appearance.pathColors,
      partNamePrefix: state.name,
      offsetZ: state.pathOptions.offsetZ ?? 0,
    };
    const id = ++seq;
    // Keep the previous solid visible while rebuilding — clearing it froze orbit and felt laggy.
    useProject.setState({ status: 'building', error: null });

    let settled = false;
    const finish = (ok: boolean, error?: string) => {
      if (settled || id !== seq) return;
      settled = true;
      if (!ok) {
        const prev = useProject.getState().result;
        // Keep the last good solid if rebuild fails — clearing it made the UI look dead.
        if (prev) {
          useProject.setState({ status: 'ready', error: error ?? 'Build failed.' });
        } else {
          useProject.getState().setResult(null, error ?? 'Build failed.');
        }
      }
    };

    const start = window.setTimeout(() => {
      runBuild(input, id, 0, finish);
    }, 40);

    const watchdog = window.setTimeout(() => {
      resetWorker();
      finish(false, 'Build timed out.');
    }, BUILD_TIMEOUT_MS);

    return () => {
      window.clearTimeout(start);
      window.clearTimeout(watchdog);
    };
  }, [revision]);
}
