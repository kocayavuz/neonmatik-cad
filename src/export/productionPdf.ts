import type { BuildResult } from '../geometry/modelTypes';
import type { GenerationId, Manufacturing, ProjectData } from '../types/project';

/** Minimal single-page PDF with production notes. Values are labeled as measured or estimated. */
export function buildProductionPdf(args: {
  project: ProjectData;
  result: BuildResult;
  printerName: string;
  costs: {
    neon: number;
    led: number;
    filament: number;
    screws: number;
    cover: number;
    labor: number;
    shipping: number;
    subtotal: number;
    margin: number;
    powerW: number;
    total: number;
  };
}): Uint8Array {
  const { project, result, printerName, costs } = args;
  const m = result.material;
  const n = result.nominal;
  const gen = generationLabel(project.generation);
  const lines = [
    'NEONMATIK CAD — Production sheet',
    `Project: ${project.name}`,
    `SVG: ${project.svgName}`,
    `Construction: ${gen}`,
    '',
    '— Measured from geometry —',
    `Overall size: ${m.size.x.toFixed(1)} × ${m.size.y.toFixed(1)} × ${m.size.z.toFixed(1)} mm`,
    `Centerline length: ${(m.centerlineMm / 1000).toFixed(3)} m`,
    `NeonFlex length: ${m.neonMm ? `${(m.neonMm / 1000).toFixed(3)} m` : 'n/a (Gen 2 strip system)'}`,
    `LED strip length: ${m.ledMm ? `${(m.ledMm / 1000).toFixed(3)} m` : 'inside tube / n/a'}`,
    `Silicone diffuser: ${m.siliconeMm ? `${(m.siliconeMm / 1000).toFixed(3)} m` : 'n/a'}`,
    `Channel inner / outer: ${n.innerWidth.toFixed(2)} / ${n.outerWidth.toFixed(2)} mm`,
    `Channel depth / height: ${n.channelDepth.toFixed(2)} / ${n.outerHeight.toFixed(2)} mm`,
    `Wall / floor: ${n.wallThickness.toFixed(2)} / ${n.bottomThickness.toFixed(2)} mm`,
    `Solid volume: ${m.solidVolumeMm3.toFixed(0)} mm3`,
    `Mass at ${m.density} g/cm3: ${m.massG.toFixed(1)} g (CAD volume × density, not a slicer estimate)`,
    (() => {
      const area = Math.PI * (1.75 / 2) ** 2;
      const lenM = area > 0 ? m.solidVolumeMm3 / area / 1000 : 0;
      return `PETG filament ≈ ${m.massG.toFixed(1)} g · ${lenM.toFixed(2)} m (Ø1.75 mm, 100% solid CAD)`;
    })(),
    `Printable components: ${m.componentCount}`,
    `Bed sections: ${m.sections}`,
    `Screw features: ${m.screws}`,
    `Printer profile: ${printerName}`,
    '',
    '— Costing (your unit prices) —',
    `NeonFlex material: ${fmt(costs.neon)}`,
    `LED strip material: ${fmt(costs.led)}`,
    `Filament (by CAD mass): ${fmt(costs.filament)}`,
    `Screws: ${fmt(costs.screws)}`,
    `Cover parts: ${fmt(costs.cover)}`,
    `Labor: ${fmt(costs.labor)}`,
    `Margin: ${fmt(costs.margin)}`,
    `Shipping: ${fmt(costs.shipping)}`,
    `Estimated LED load: ${costs.powerW.toFixed(1)} W (from your W/m setting)`,
    `Quote total: ${fmt(costs.total)}`,
    '',
    '— Assembly notes —',
    '1. Print channel parts flat on the bed (opening up).',
    '2. Join split parts with alignment keys before inserting NeonFlex.',
    '3. Confirm cable tunnels and mounts against the physical wall layout.',
    '4. Fit depends on filament, calibration, shrinkage, and measured product.',
    '',
    `Validation: ${result.validation.every((item) => item.watertight) ? 'closed solids' : 'CHECK OPEN OR NON-MANIFOLD MESHES'}`,
    ...result.warnings.slice(0, 8).map((warning) => `Warning: ${warning}`),
  ];
  return encodePdf(lines);
}

function generationLabel(id: GenerationId): string {
  if (id === 1) return 'Generation 1 — solid silicone NeonFlex';
  if (id === 2) return 'Generation 2 — LED strip + silicone diffuser';
  return 'Generation 3 — custom profile';
}

function fmt(value: number): string {
  return value.toFixed(2);
}

function encodePdf(lines: string[]): Uint8Array {
  const escaped = lines.map((line) => escapePdf(line));
  const content: string[] = ['BT', '/F1 10 Tf', '50 800 Td', '14 TL'];
  escaped.forEach((line, index) => {
    if (index === 0) content.push(`(${line}) Tj`);
    else content.push(`T* (${line}) Tj`);
  });
  content.push('ET');
  const stream = content.join('\n');
  const objects: string[] = [];
  objects.push('1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n');
  objects.push('2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n');
  objects.push(
    '3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n',
  );
  objects.push(`4 0 obj<< /Length ${stream.length} >>stream\n${stream}\nendstream\nendobj\n`);
  objects.push('5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n');
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(pdf.length);
    pdf += object;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

function escapePdf(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').slice(0, 110);
}

export function estimateCosts(
  material: BuildResult['material'],
  manufacturing: Manufacturing,
): {
  neon: number;
  led: number;
  filament: number;
  screws: number;
  cover: number;
  labor: number;
  shipping: number;
  subtotal: number;
  margin: number;
  powerW: number;
  total: number;
} {
  const c = manufacturing.costing;
  const neon = (material.neonMm / 1000) * c.neonPerMeter;
  const led = (material.ledMm / 1000) * c.ledPerMeter;
  const filament = material.massG * c.filamentPerGram;
  const screws = material.screws * c.screwUnit;
  const cover = material.sections * (c.coverPerPart ?? 0);
  const lengthM = Math.max(material.neonMm, material.ledMm, material.centerlineMm) / 1000;
  const powerW = lengthM * c.wattsPerMeter;
  const labor = c.laborHours * c.laborRate;
  const shipping = c.shipping ?? 0;
  const subtotal = neon + led + filament + screws + cover + labor;
  const margin = subtotal * Math.max(0, c.marginPercent ?? 0);
  return {
    neon,
    led,
    filament,
    screws,
    cover,
    labor,
    shipping,
    subtotal,
    margin,
    powerW,
    total: subtotal + margin + shipping,
  };
}
