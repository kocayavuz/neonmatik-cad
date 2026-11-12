import type { PrinterPreset } from '../types/project';

/** Single editable bed volume — no brand printer presets. */
export const DEFAULT_BED: PrinterPreset = {
  id: 'bed',
  name: 'Bed',
  x: 220,
  y: 220,
  z: 250,
  source: 'User bed size',
};

export function defaultPrinters(): PrinterPreset[] {
  return [{ ...DEFAULT_BED }];
}
