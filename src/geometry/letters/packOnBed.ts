import { toOrigin } from '../export/files';
import { meshBounds, type MeshData } from '../math';

export type BedPackPart = {
  id: string;
  mesh: MeshData;
  color: string;
  visible?: boolean;
};

export type BedPackedPart = BedPackPart & {
  /** Translation on the print bed (mm). Mesh is already at local origin. */
  position: [number, number, number];
  size: { x: number; y: number; z: number };
};

export type BedPackResult = {
  parts: BedPackedPart[];
  used: { x: number; y: number; z: number };
  fits: boolean;
  overs: string[];
};

/**
 * Lay each part flat at Z=0 (print orientation) and pack left→right, wrap by rows.
 * Mimics a slicer plate: separate solids side by side, not the assembled sign.
 */
export function packPartsOnBed(
  parts: BedPackPart[],
  bed: { x: number; y: number; z: number },
  gapMm = 8,
  marginMm = 5,
): BedPackResult {
  const visible = parts.filter((p) => p.visible !== false);
  const packed: BedPackedPart[] = [];
  const overs: string[] = [];
  let cursorX = marginMm;
  let cursorY = marginMm;
  let rowH = 0;
  let usedX = 0;
  let usedY = 0;
  let usedZ = 0;

  for (const part of visible) {
    const mesh = toOrigin(part.mesh);
    const b = meshBounds(mesh);
    const sx = Math.max(0.1, b.max.x - b.min.x);
    const sy = Math.max(0.1, b.max.y - b.min.y);
    const sz = Math.max(0.1, b.max.z - Math.min(0, b.min.z));

    if (sx > bed.x - marginMm * 2 || sy > bed.y - marginMm * 2) {
      overs.push(`${part.id} footprint ${sx.toFixed(0)}×${sy.toFixed(0)} mm exceeds bed`);
    }
    if (sz > bed.z) {
      overs.push(`${part.id} height ${sz.toFixed(0)} mm exceeds bed Z ${bed.z.toFixed(0)}`);
    }

    if (cursorX + sx > bed.x - marginMm && cursorX > marginMm) {
      cursorX = marginMm;
      cursorY += rowH + gapMm;
      rowH = 0;
    }
    if (cursorY + sy > bed.y - marginMm) {
      overs.push(`${part.id} does not fit on the plate (wrap overflow)`);
    }

    packed.push({
      ...part,
      mesh,
      position: [cursorX, cursorY, 0],
      size: { x: sx, y: sy, z: sz },
    });

    cursorX += sx + gapMm;
    rowH = Math.max(rowH, sy);
    usedX = Math.max(usedX, cursorX - gapMm);
    usedY = Math.max(usedY, cursorY + sy);
    usedZ = Math.max(usedZ, sz);
  }

  return {
    parts: packed,
    used: { x: usedX, y: usedY, z: usedZ },
    fits: overs.length === 0 && usedX <= bed.x && usedY <= bed.y && usedZ <= bed.z,
    overs,
  };
}
