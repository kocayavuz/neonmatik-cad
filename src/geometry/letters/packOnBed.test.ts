import { describe, expect, it } from 'vitest';
import type { MeshData } from '../math';
import { packPartsOnBed } from './packOnBed';

function boxMesh(sx: number, sy: number, sz: number): MeshData {
  // Minimal axis-aligned box (two triangles on bottom + top ignored — only bounds matter).
  const positions = new Float32Array([
    0, 0, 0, sx, 0, 0, sx, sy, 0, 0, sy, 0, 0, 0, sz, sx, 0, sz, sx, sy, sz, 0, sy, sz,
  ]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return { positions, indices };
}

describe('packPartsOnBed', () => {
  it('packs parts flat on the plate without overlap', () => {
    const result = packPartsOnBed(
      [
        { id: 'a', mesh: boxMesh(40, 30, 10), color: '#111' },
        { id: 'b', mesh: boxMesh(40, 30, 8), color: '#222' },
      ],
      { x: 220, y: 220, z: 250 },
      8,
      5,
    );
    expect(result.parts).toHaveLength(2);
    expect(result.fits).toBe(true);
    expect(result.parts[0]!.position[0]).toBe(5);
    expect(result.parts[1]!.position[0]).toBeGreaterThan(result.parts[0]!.position[0]! + 30);
  });

  it('flags overflow when bed is too small', () => {
    const result = packPartsOnBed(
      [{ id: 'big', mesh: boxMesh(100, 100, 20), color: '#111' }],
      { x: 60, y: 60, z: 250 },
      8,
      5,
    );
    expect(result.fits).toBe(false);
    expect(result.overs.length).toBeGreaterThan(0);
  });
});
