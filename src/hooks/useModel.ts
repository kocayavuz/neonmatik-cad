import { useEffect, useRef } from 'react';
import type { BuildInput, BuildResult } from '../geometry/modelTypes';
import type { PreparedDrawing } from '../geometry/paths/process';
import { activePrinter, refreshDrawing, useProject } from '../state/store';
import { drawingPrepKey } from './drawingCache';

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
    // Paint "building" first — don't block the click/orbit frame with sync prepareDrawing.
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

    // Yield so React can commit status + keep orbit responsive, then prep + worker build.
    const start = window.setTimeout(() => {
      if (id !== seq) return;
      const live = useProject.getState();
      const key = drawingPrepKey(live);
      let drawing: PreparedDrawing;
      try {
        if (key === prepKeyRef.current && live.drawing?.paths.length) {
          drawing = live.drawing;
        } else {
          drawing = refreshDrawing(live);
          prepKeyRef.current = key;
          useProject.getState().setDrawing(drawing);
        }
      } catch (err) {
        useProject.getState().setResult(null, err instanceof Error ? err.message : String(err));
        return;
      }
      if (!drawing.paths.length) {
        useProject.getState().setResult(null);
        return;
      }

      const enabled = new Set(live.manufacturing.bridges.enabledIds);
      const placements = live.manufacturing.bridges.placements ?? {};
      const placed = (bridgeId: string, x1: number, y1: number, x2: number, y2: number) =>
        placements[bridgeId] ?? { x1, y1, x2, y2 };
      const bridgeSegments = [
        ...drawing.bridges
          .filter((bridge) => enabled.has(bridge.id))
          .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
        ...live.manufacturing.bridges.manual.map((bridge) =>
          placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2),
        ),
      ];
      const linked = new Set(live.manufacturing.wiring.linkIds);
      const linkSegments = [
        ...drawing.bridges
          .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
          .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
        ...live.manufacturing.bridges.manual
          .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
          .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
      ];
      const printer = activePrinter(live);
      const input: BuildInput = {
        generation: live.generation,
        paths: drawing.paths,
        gen1: live.gen1,
        gen2: live.gen2,
        gen3: live.gen3,
        pathLength: drawing.length,
        warnings: [
          ...drawing.warnings.map((warning) => warning.message),
          ...([...linked].some((linkId) => !enabled.has(linkId))
            ? ['A cable link was ignored because its bridge is not confirmed.']
            : []),
        ],
        cover: live.manufacturing.cover,
        wiring: live.manufacturing.wiring,
        bridgeSegments,
        linkSegments,
        bridgeWidth: live.manufacturing.bridges.width,
        bridgeThickness: live.manufacturing.bridges.thickness,
        bridgeElevation: live.manufacturing.bridges.elevation,
        mounts: live.manufacturing.mounts,
        split: live.manufacturing.split,
        printer: { name: printer.name, x: printer.x, y: printer.y, z: printer.z },
        density: live.manufacturing.filamentDensity,
        fdm: live.manufacturing.fdm ?? { nozzleDiameter: 0.4, layerHeight: 0.2, minWallThickness: 0.8 },
        separatorPins: live.manufacturing.separatorPins,
        paintByPath: live.manufacturing.paintByPath,
        pathColors: live.appearance.pathColors,
        partNamePrefix: live.name,
        offsetZ: live.pathOptions.offsetZ ?? 0,
      };
      runBuild(input, id, 0, finish);
    }, 0);

    const watchdog = window.setTimeout(() => {
      // Soft timeout: abandon this request but keep the warm WASM worker for the next rebuild.
      finish(false, 'Build timed out.');
    }, BUILD_TIMEOUT_MS);

    return () => {
      window.clearTimeout(start);
      window.clearTimeout(watchdog);
      // Soft-cancel in-flight work by bumping seq (next effect / discarded id checks).
      // Do NOT terminate here — reloading Manifold WASM on every slider rebuild is a major hitch.
    };
  }, [revision]);
}
