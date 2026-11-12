import { useEffect } from 'react';
import { buildModel } from '../geometry/buildModel';
import type { BuildInput } from '../geometry/modelTypes';
import { activePrinter, refreshDrawing, useProject } from '../state/store';

let worker: Worker | null = null;
let seq = 0;

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('../workers/geometry.worker.ts', import.meta.url), { type: 'module' });
  }
  return worker;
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

  // Path/SVG changes only — do not re-parse SVG on every manufacturing revision (bridges, mounts…).
  useEffect(() => {
    const state = useProject.getState();
    state.setDrawing(refreshDrawing(state));
  }, [svgText, pathPrepKey, maxGap]);

  useEffect(() => {
    const state = useProject.getState();
    const drawing = state.drawing ?? refreshDrawing(state);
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
    if (linked.size && !linkSegments.length) {
      /* Links without a confirmed bridge are ignored inside the builder. */
    }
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
      const current = getWorker();
      if (!current) {
        buildModel(input)
          .then((result) => {
            if (id === seq) {
              useProject.getState().setResult(result);
              useProject.getState().setPosePreview(null);
            }
          })
          .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
        return;
      }
      const onMessage = (event: MessageEvent<{ id: number; result?: BuildInput extends never ? never : Awaited<ReturnType<typeof buildModel>>; error?: string }>) => {
        if (event.data.id !== id) return;
        current.removeEventListener('message', onMessage);
        if (event.data.error) {
            buildModel(input)
              .then((result) => {
                if (id === seq) {
                  useProject.getState().setResult(result);
                  useProject.getState().setPosePreview(null);
                }
              })
              .catch((error: unknown) => finish(false, error instanceof Error ? error.message : String(error)));
          } else if (event.data.result && id === seq) {
            useProject.getState().setResult(event.data.result);
            useProject.getState().setPosePreview(null);
          }
      };
      current.addEventListener('message', onMessage);
      current.postMessage({ id, input });
    }, 180);
    return () => window.clearTimeout(handle);
  }, [revision]);
}
