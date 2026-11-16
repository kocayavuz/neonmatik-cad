import {
  defaultGen1,
  defaultGen2,
  defaultGen3,
  defaultManufacturing,
  defaultPathOptions,
  type GenerationId,
  type Gen1Params,
  type Gen2Params,
  type Gen3Params,
  type Manufacturing,
  type PathOptions,
} from '../types/project';
import { useProject } from './store';

export const GLOBAL_PRESETS_KEY = 'neonmatik-generator-presets';

/** Browser-wide channel/path/mfg snapshot — survives clear design and new projects. */
export type GlobalPreset = {
  name: string;
  generation: GenerationId;
  gen1: Gen1Params;
  gen2: Gen2Params;
  gen3?: Gen3Params;
  pathOptions: PathOptions;
  manufacturing: Manufacturing;
};

function asGeneration(value: unknown): GenerationId {
  return value === 2 || value === 3 ? value : 1;
}

export function readGlobalPresets(): GlobalPreset[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(GLOBAL_PRESETS_KEY) || '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        name: String(item.name || 'Preset'),
        generation: asGeneration(item.generation),
        gen1: { ...defaultGen1(), ...(item.gen1 as Partial<Gen1Params> | undefined) },
        gen2: { ...defaultGen2(), ...(item.gen2 as Partial<Gen2Params> | undefined) },
        gen3: item.gen3
          ? { ...defaultGen3(), ...(item.gen3 as Partial<Gen3Params>) }
          : undefined,
        pathOptions: { ...defaultPathOptions(), ...(item.pathOptions as Partial<PathOptions> | undefined) },
        manufacturing: {
          ...defaultManufacturing(),
          ...(item.manufacturing as Partial<Manufacturing> | undefined),
          // Never restore live placement / selection noise into a fresh design.
          mounts: [],
          bridges: {
            ...defaultManufacturing().bridges,
            ...(item.manufacturing as Manufacturing | undefined)?.bridges,
            enabledIds: [],
            manual: [],
            placements: {},
            dismissedIds: [],
            placing: false,
          },
          wiring: {
            ...defaultManufacturing().wiring,
            ...(item.manufacturing as Manufacturing | undefined)?.wiring,
            linkIds: [],
          },
          split: {
            ...defaultManufacturing().split,
            ...(item.manufacturing as Manufacturing | undefined)?.split,
            cutsX: [],
            cutsY: [],
            pins: [],
          },
        },
      }))
      .filter((item) => item.name.trim().length > 0);
  } catch {
    return [];
  }
}

export function writeGlobalPresets(list: GlobalPreset[]) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GLOBAL_PRESETS_KEY, JSON.stringify(list));
  } catch {
    /* ignore quota */
  }
}

export function snapshotGlobalPreset(name: string): GlobalPreset {
  const state = useProject.getState();
  return {
    name: name.trim(),
    generation: state.generation,
    gen1: state.gen1,
    gen2: state.gen2,
    gen3: state.gen3,
    pathOptions: state.pathOptions,
    manufacturing: state.manufacturing,
  };
}

export function saveGlobalPreset(name: string): GlobalPreset | null {
  const label = name.trim();
  if (!label) return null;
  const snap = snapshotGlobalPreset(label);
  const next = [...readGlobalPresets().filter((p) => p.name !== label), snap];
  writeGlobalPresets(next);
  return snap;
}

export function deleteGlobalPreset(name: string) {
  writeGlobalPresets(readGlobalPresets().filter((p) => p.name !== name));
}

/** Apply a global preset into the open project and rebuild CAD. */
export function applyGlobalPreset(preset: GlobalPreset) {
  useProject.getState().patch({
    generation: preset.generation,
    gen1: preset.gen1,
    gen2: preset.gen2,
    ...(preset.gen3 ? { gen3: preset.gen3 } : {}),
    pathOptions: preset.pathOptions,
    manufacturing: {
      ...preset.manufacturing,
      mounts: useProject.getState().manufacturing.mounts,
      bridges: {
        ...preset.manufacturing.bridges,
        // Keep current bridges/holes on the design; only bring size defaults / cover / wiring prefs.
        enabledIds: useProject.getState().manufacturing.bridges.enabledIds,
        manual: useProject.getState().manufacturing.bridges.manual,
        placements: useProject.getState().manufacturing.bridges.placements,
        dismissedIds: useProject.getState().manufacturing.bridges.dismissedIds,
        placing: false,
      },
      split: {
        ...preset.manufacturing.split,
        cutsX: useProject.getState().manufacturing.split.cutsX,
        cutsY: useProject.getState().manufacturing.split.cutsY,
        pins: useProject.getState().manufacturing.split.pins,
      },
    },
  });
}
