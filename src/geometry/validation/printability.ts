import type { NominalDims } from '../profiles/section';
import type { MeshReport } from './validate';

export interface FdmParams {
  nozzleDiameter: number;
  layerHeight: number;
  minWallThickness: number;
}

export interface PrintabilityReport {
  ready: boolean;
  issues: { level: 'info' | 'warn' | 'error'; message: string; suggestion: string }[];
}

export function defaultFdm(): FdmParams {
  return {
    nozzleDiameter: 0.4,
    layerHeight: 0.2,
    minWallThickness: 0.8,
  };
}

export function assessPrintability(
  nominal: NominalDims,
  validation: MeshReport[],
  fdm: FdmParams,
  pathWarnings: string[],
): PrintabilityReport {
  const issues: PrintabilityReport['issues'] = [];
  const minPrintable = Math.max(fdm.minWallThickness, fdm.nozzleDiameter * 2);

  if (nominal.wallThickness + 1e-6 < minPrintable) {
    issues.push({
      level: 'error',
      message: `Wall thickness ${nominal.wallThickness.toFixed(2)} mm is below the printable minimum ${minPrintable.toFixed(2)} mm for a ${fdm.nozzleDiameter.toFixed(2)} mm nozzle.`,
      suggestion: 'Increase wall thickness to at least two nozzle widths, or change the nozzle setting.',
    });
  } else if (nominal.wallThickness < minPrintable + 0.2) {
    issues.push({
      level: 'warn',
      message: `Wall thickness ${nominal.wallThickness.toFixed(2)} mm is only marginally above the ${minPrintable.toFixed(2)} mm FDM minimum.`,
      suggestion: 'Prefer ≥1.2 mm walls for NeonFlex channels on 0.4 mm nozzles.',
    });
  }

  if (nominal.bottomThickness + 1e-6 < Math.max(fdm.layerHeight * 3, fdm.minWallThickness)) {
    issues.push({
      level: 'warn',
      message: `Floor thickness ${nominal.bottomThickness.toFixed(2)} mm is thin for a stable FDM base.`,
      suggestion: 'Use at least 3 layers of floor or match the minimum wall thickness.',
    });
  }

  if (nominal.innerWidth < 2.5) {
    issues.push({
      level: 'error',
      message: `Internal width ${nominal.innerWidth.toFixed(2)} mm is too narrow for typical NeonFlex insertion.`,
      suggestion: 'Measure your tube and widen the cavity / clearance.',
    });
  }

  if (nominal.openingWidth > 0 && nominal.openingWidth < nominal.innerWidth * 0.35) {
    issues.push({
      level: 'warn',
      message: 'Retention lips leave a very narrow opening relative to the cavity.',
      suggestion: 'Reduce lip width so the diffuser or tube can still seat without blocking the light face.',
    });
  }

  for (const report of validation) {
    if (!report.watertight) {
      issues.push({
        level: 'error',
        message: `${report.name} is not watertight (${report.boundaryEdges} open edges, ${report.nonManifoldEdges} non-manifold).`,
        suggestion: 'Do not export this part as manufacturing-ready until the mesh is closed.',
      });
    }
    if (report.inverted) {
      issues.push({
        level: 'warn',
        message: `${report.name} has inverted volume sign.`,
        suggestion: 'Inspect normals before slicing.',
      });
    }
  }

  for (const warning of pathWarnings) {
    if (/self|intersect|bend|tight|manifold|tunnel breaks|opens into/i.test(warning)) {
      issues.push({
        level: 'warn',
        message: warning,
        suggestion: 'Resolve path or feature warnings before production printing.',
      });
    }
  }

  const ready = !issues.some((issue) => issue.level === 'error') && validation.length > 0 && validation.every((item) => item.watertight);
  if (ready) {
    issues.unshift({
      level: 'info',
      message: 'Export meshes are closed and wall/floor checks pass the configured FDM minimums.',
      suggestion: 'Still dry-fit the first print; filament and calibration affect NeonFlex insertion.',
    });
  }

  return { ready, issues };
}
