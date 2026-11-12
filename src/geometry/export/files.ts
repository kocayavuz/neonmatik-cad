import { zipSync } from 'fflate';
import type { MeshData, Vec2 } from '../math';
import { meshBounds } from '../math';

export function toOrigin(mesh: MeshData): MeshData {
  const bounds = meshBounds(mesh);
  const positions = new Float32Array(mesh.positions);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= bounds.min.x;
    positions[i + 1] -= bounds.min.y;
    if (bounds.min.z < 0) positions[i + 2] -= bounds.min.z;
  }
  return { positions, indices: mesh.indices };
}

export function meshToStl(mesh: MeshData): ArrayBuffer {
  const count = mesh.indices.length / 3;
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('NEONMATIK CAD millimeters');
  new Uint8Array(buffer, 0, 80).set(header.subarray(0, Math.min(80, header.length)));
  view.setUint32(80, count, true);
  let offset = 84;
  const p = mesh.positions;
  for (let i = 0; i < count; i++) {
    const ia = mesh.indices[i * 3] * 3;
    const ib = mesh.indices[i * 3 + 1] * 3;
    const ic = mesh.indices[i * 3 + 2] * 3;
    const ax = p[ia];
    const ay = p[ia + 1];
    const az = p[ia + 2];
    const bx = p[ib];
    const by = p[ib + 1];
    const bz = p[ib + 2];
    const cx = p[ic];
    const cy = p[ic + 1];
    const cz = p[ic + 2];
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);
    const verts = [ax, ay, az, bx, by, bz, cx, cy, cz];
    for (let v = 0; v < 9; v++) view.setFloat32(offset + 12 + v * 4, verts[v], true);
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }
  return buffer;
}

export function combineStl(meshes: MeshData[]): ArrayBuffer {
  let triangles = 0;
  for (const mesh of meshes) triangles += mesh.indices.length / 3;
  const buffer = new ArrayBuffer(84 + triangles * 50);
  const out = new Uint8Array(buffer);
  let cursor = 84;
  const view = new DataView(buffer);
  new Uint8Array(buffer, 0, 80).set(new TextEncoder().encode('NEONMATIK CAD assembly millimeters').subarray(0, 80));
  view.setUint32(80, triangles, true);
  for (const mesh of meshes) {
    const part = new Uint8Array(meshToStl(mesh));
    out.set(part.subarray(84), cursor);
    cursor += part.length - 84;
  }
  return buffer;
}

export function meshTo3mf(meshes: { name: string; mesh: MeshData }[]): Uint8Array {
  const objects = meshes.map((item, index) => {
    const verts: string[] = [];
    const tris: string[] = [];
    const p = item.mesh.positions;
    for (let i = 0; i < p.length; i += 3) verts.push(`<vertex x="${p[i]}" y="${p[i + 1]}" z="${p[i + 2]}"/>`);
    for (let i = 0; i < item.mesh.indices.length; i += 3) {
      tris.push(`<triangle v1="${item.mesh.indices[i]}" v2="${item.mesh.indices[i + 1]}" v3="${item.mesh.indices[i + 2]}"/>`);
    }
    return `<object id="${index + 1}" type="model" name="${escapeXml(item.name)}"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>`;
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Application">NEONMATIK CAD</metadata>
  <resources>${objects.join('')}</resources>
  <build>${meshes.map((_, index) => `<item objectid="${index + 1}"/>`).join('')}</build>
</model>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;
  return zipSync({
    '[Content_Types].xml': new TextEncoder().encode(contentTypes),
    '_rels/.rels': new TextEncoder().encode(rels),
    '3D/3dmodel.model': new TextEncoder().encode(model),
  });
}

export function outlineToSvg(loops: Vec2[][], width: number, height: number): string {
  const paths = loops
    .filter((loop) => loop.length > 2)
    .map((loop) => {
      const d = loop.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(3)} ${(-point.y).toFixed(3)}`).join(' ') + ' Z';
      return `<path d="${d}" fill="none" stroke="#111" stroke-width="0.2"/>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm" viewBox="0 ${(-height).toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}">${paths}</svg>`;
}

/** 2D drill / mount template for print-bed layout (no CNC DXF). */
export function mountsToSvg(
  mounts: { x: number; y: number; diameter: number; kind: string }[],
  width: number,
  height: number,
  outline?: Vec2[][],
): string {
  const outlinePaths = (outline ?? [])
    .filter((loop) => loop.length > 2)
    .map((loop) => {
      const d = loop.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(3)} ${(-point.y).toFixed(3)}`).join(' ') + ' Z';
      return `<path d="${d}" fill="none" stroke="#888" stroke-width="0.15"/>`;
    })
    .join('');
  const holes = mounts
    .map((mount) => {
      const r = Math.max(0.4, mount.diameter / 2);
      return `<circle cx="${mount.x.toFixed(3)}" cy="${(-mount.y).toFixed(3)}" r="${r.toFixed(3)}" fill="none" stroke="#111" stroke-width="0.25"/><text x="${mount.x.toFixed(3)}" y="${(-mount.y - r - 1.2).toFixed(3)}" font-size="2.2" text-anchor="middle" fill="#333">${escapeXml(mount.kind)} Ø${mount.diameter.toFixed(1)}</text>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm" viewBox="0 ${(-height).toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}">${outlinePaths}${holes}</svg>`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function download(name: string, data: BlobPart | Uint8Array, type: string) {
  const blob = data instanceof Uint8Array ? new Blob([data.slice().buffer], { type }) : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
