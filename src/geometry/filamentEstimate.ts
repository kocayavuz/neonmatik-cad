/** Standard 1.75 mm PETG filament spool diameter. */
export const PETG_FILAMENT_DIAMETER_MM = 1.75;
/** Typical solid PETG density (g/cm³). */
export const PETG_DENSITY_G_CM3 = 1.27;

/**
 * CAD solid volume → PETG filament usage (mass + length).
 * Length assumes Ø1.75 mm filament and 100% solid (not a slicer estimate).
 */
export function estimatePetgFilament(
  solidVolumeMm3: number,
  densityGPerCm3 = PETG_DENSITY_G_CM3,
  diameterMm = PETG_FILAMENT_DIAMETER_MM,
): {
  massG: number;
  lengthM: number;
  lengthMm: number;
  volumeMm3: number;
  densityGPerCm3: number;
  diameterMm: number;
} {
  const volumeMm3 = Math.max(0, solidVolumeMm3);
  const density = densityGPerCm3 > 0.1 ? densityGPerCm3 : PETG_DENSITY_G_CM3;
  const dia = diameterMm > 0.5 ? diameterMm : PETG_FILAMENT_DIAMETER_MM;
  const massG = (volumeMm3 / 1000) * density;
  const area = Math.PI * (dia / 2) ** 2;
  const lengthMm = area > 1e-6 ? volumeMm3 / area : 0;
  return {
    massG,
    lengthM: lengthMm / 1000,
    lengthMm,
    volumeMm3,
    densityGPerCm3: density,
    diameterMm: dia,
  };
}
