import type { PreparedDrawing } from './paths/process';
import type { BuildInput } from './modelTypes';
import type {
  Appearance,
  ArtBodyParams,
  BodyStyle,
  Gen1Params,
  Gen2Params,
  Gen3Params,
  GenerationId,
  Manufacturing,
  PathOptions,
  PrinterPreset,
} from '../types/project';

/** Serializable project slice for worker-side BuildInput assembly (no Zustand). */
export type WorkerProjectSlice = {
  generation: GenerationId;
  bodyStyle: BodyStyle;
  art: ArtBodyParams;
  gen1: Gen1Params;
  gen2: Gen2Params;
  gen3: Gen3Params;
  manufacturing: Manufacturing;
  appearance: Pick<Appearance, 'pathColors'>;
  pathOptions: Pick<PathOptions, 'offsetZ'>;
  name: string;
  printers: PrinterPreset[];
  activePrinterId: string;
};

type BridgeSeg = { x1: number; y1: number; x2: number; y2: number };

function printerOf(live: WorkerProjectSlice): PrinterPreset {
  return live.printers.find((p) => p.id === live.activePrinterId) ?? live.printers[0];
}

/**
 * Assemble worker BuildInput from a prepared drawing + live project slice.
 * Safe for main thread and geometry worker (no DOM / Zustand).
 */
export function assembleBuildInput(drawing: PreparedDrawing, live: WorkerProjectSlice): BuildInput {
  const enabled = new Set(live.manufacturing.bridges.enabledIds);
  const placements = live.manufacturing.bridges.placements ?? {};
  const placed = (bridgeId: string, x1: number, y1: number, x2: number, y2: number): BridgeSeg =>
    placements[bridgeId] ?? { x1, y1, x2, y2 };
  const bridgeSegments = [
    ...drawing.bridges
      .filter((bridge) => enabled.has(bridge.id))
      .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
    ...live.manufacturing.bridges.manual.map((bridge) =>
      placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2),
    ),
  ];
  const wiringMode = live.manufacturing.wiring.mode ?? 'auto';
  const linked = new Set(live.manufacturing.wiring.linkIds);
  const linkSegments =
    wiringMode === 'manual'
      ? (live.manufacturing.wiring.manual ?? []).map((seg) => ({
          x1: seg.x1,
          y1: seg.y1,
          x2: seg.x2,
          y2: seg.y2,
        }))
      : [
          ...drawing.bridges
            .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
            .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
          ...live.manufacturing.bridges.manual
            .filter((bridge) => linked.has(bridge.id) && enabled.has(bridge.id))
            .map((bridge) => placed(bridge.id, bridge.x1, bridge.y1, bridge.x2, bridge.y2)),
        ];
  const printer = printerOf(live);
  return {
    generation: live.generation,
    bodyStyle: live.bodyStyle ?? 'channel',
    art: live.art,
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
    backWall: live.manufacturing.backWall,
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
}

export function projectSliceFromState(state: {
  generation: GenerationId;
  bodyStyle: BodyStyle;
  art: ArtBodyParams;
  gen1: Gen1Params;
  gen2: Gen2Params;
  gen3: Gen3Params;
  manufacturing: Manufacturing;
  appearance: Appearance;
  pathOptions: PathOptions;
  name: string;
  printers: PrinterPreset[];
  activePrinterId: string;
}): WorkerProjectSlice {
  return {
    generation: state.generation,
    bodyStyle: state.bodyStyle ?? 'channel',
    art: state.art,
    gen1: state.gen1,
    gen2: state.gen2,
    gen3: state.gen3,
    manufacturing: state.manufacturing,
    appearance: { pathColors: state.appearance.pathColors },
    pathOptions: { offsetZ: state.pathOptions.offsetZ },
    name: state.name,
    printers: state.printers,
    activePrinterId: state.activePrinterId,
  };
}
