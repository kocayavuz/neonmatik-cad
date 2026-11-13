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
      worker.addEventListener('error', () => {
        resetWorker();
      });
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
  const current = getWorker();
  if (!current) {
    buildOnMain(input)
      .then((result) => {
        if (id === seq) {
          useProject.getState().setResult(result);
          useProject.getState().setPosePreview(null);
        }
      })
      .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
    return;
  }

  const onMessage = (event: MessageEvent<{ id: number; result?: BuildResult; error?: string }>) => {
    if (event.data.id !== id) return;
    current.removeEventListener('message', onMessage);
    if (event.data.error) {
      resetWorker();
      if (attempt < 1) {
        runBuild(input, id, attempt + 1, finish);
        return;
      }
      finish(false, event.data.error);
      return;
    }
    if (event.data.result && id === seq) {
      useProject.getState().setResult(event.data.result);
      useProject.getState().setPosePreview(null);
    }
  };
  current.addEventListener('message', onMessage);
  try {
    current.postMessage({ id, input });
  } catch (error) {
    current.removeEventListener('message', onMessage);
    resetWorker();
    if (attempt < 1) {
      runBuild(input, id, attempt + 1, finish);
      return;
    }
    finish(false, error instanceof Error ? error.message : String(error));
  }
}

export function useModel() {
  const revision = useProject((state) => state.revision);
  const svgText = useProject((state) => state.svgText);
  const maxGap = useProject((state) => state.manufacturing.bridges.maxGap);
  // offsetZ is applied in the builder, not during SVG prep — omit it so Z nudges stay light.
  const pathPrepKey = useProject((state) => {
    const p = state.pathOptions;
    return [
      p.scale,
      p.rotationDeg,
      p.resolution,
      p.cornerRadius,
      p.cleanup,
      p.minSegment,
      p.minBendRadius,
      p.includeFilled,
      p.splitClosed,
      p.parallelInner,
      p.parallelOuter,
      p.offsetX,
      p.offsetY,
    ].join('|');
  });
  // Wall/neon width changes parallelSpacing / clearance used in refreshDrawing.
  const genPrepKey = useProject((state) => {
    const g = state.generation === 2 ? state.gen2 : state.gen1;
    const tube =
      state.generation === 2
        ? `${(g as typeof state.gen2).diffuserWidth}|${(g as typeof state.gen2).channelWidth}`
        : `${(g as typeof state.gen1).neonWidth}|${(g as typeof state.gen1).internalChannelWidth}`;
    return `${state.generation}|${g.wallThickness}|${tube}|${g.insertionClearance}|${g.printingTolerance}|${g.internalMode}`;
  });

  // Path/SVG/gen cavity changes — do not re-parse SVG on every manufacturing revision (bridges, mounts…).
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
  }, [svgText, pathPrepKey, maxGap, genPrepKey]);

  useEffect(() => {
    const state = useProject.getState();
    if (!state.svgText?.trim()) {
      useProject.getState().setResult(null);
      return;
    }

    let drawing = state.drawing;
    try {
      // Prefer freshly parsed paths when drawing is empty/stale after setSvg.
      if (!drawing?.paths?.length) drawing = refreshDrawing(state);
    } catch (err) {
      useProject.getState().setResult(null, err instanceof Error ? err.message : String(err));
      return;
    }
    if (!drawing?.paths?.length) {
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
          ? ['A cable link was ignored because its bridge is not confirmed. Enable that bridge to bore a tunnel between the letters.']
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
    state.setStatus('building');
    let settled = false;
    const finish = (ok: boolean, error?: string) => {
      if (settled || id !== seq) return;
      settled = true;
      if (!ok && error) useProject.getState().setResult(null, error);
    };

    const handle = window.setTimeout(() => {
      runBuild(input, id, 0, finish);
    }, 180);
    return () => window.clearTimeout(handle);
  }, [revision]);
}
