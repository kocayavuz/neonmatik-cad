import { zipSync } from 'fflate';
import { useProject } from '../../state/store';

export function safe(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'neonmatik';
}

export function zip(files: Record<string, Uint8Array>): Uint8Array {
  return zipSync(files);
}

export function projectJson() {
  const { name, svgText, svgName, generation, gen1, gen2, gen3, profiles, presets, manufacturing, appearance, printers, activePrinterId, pathOptions } = useProject.getState();
  return { version: 1, name, svgText, svgName, generation, gen1, gen2, gen3, profiles, presets, manufacturing, appearance, printers, activePrinterId, pathOptions };
}
