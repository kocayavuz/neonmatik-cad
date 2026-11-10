import type { PrinterPreset } from '../types/project';

/**
 * Published build volumes, in millimeters (X × Y × Z).
 * Bambu Lab A1: https://bambulab.com/en/a1/tech-specs — 256 × 256 × 256
 * Creality K1C: Creality K1C specifications — 220 × 220 × 250
 * Elegoo Neptune 4 Pro: https://www.elegoo.com/products/elegoo-neptune-4-pro-fdm-3d-printer — 225 × 225 × 265
 * Creality CR-10 SE: Creality store technical specifications table — 220 × 220 × 265
 */
export const FACTORY_PRINTERS: PrinterPreset[] = [
  {
    id: 'bambu-a1',
    name: 'Bambu Lab A1',
    x: 256,
    y: 256,
    z: 256,
    source: 'bambulab.com/en/a1/tech-specs',
  },
  {
    id: 'creality-k1c',
    name: 'Creality K1C',
    x: 220,
    y: 220,
    z: 250,
    source: 'Creality K1C published build volume',
  },
  {
    id: 'elegoo-neptune-4-pro',
    name: 'Elegoo Neptune 4 Pro',
    x: 225,
    y: 225,
    z: 265,
    source: 'elegoo.com Neptune 4 Pro specification',
  },
  {
    id: 'creality-cr10-se',
    name: 'Creality CR-10 SE',
    x: 220,
    y: 220,
    z: 265,
    source: 'Creality CR-10 SE technical specifications',
  },
];

export function defaultPrinters(): PrinterPreset[] {
  return FACTORY_PRINTERS.map((printer) => ({ ...printer }));
}
