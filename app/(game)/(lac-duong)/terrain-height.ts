import { Vector3, type Mesh } from "three";
import type { Grid } from "./navigation";

export function terrainDiagonals(patches: Mesh[], grid: Grid<Float32Array>) {
  const columns = grid.columns - 1;
  const rows = grid.rows - 1;
  const diagonals = new Uint8Array(columns * rows);
  const first = new Vector3();
  const opposite = new Vector3();

  for (const patch of patches) {
    const position = patch.geometry.getAttribute("position");
    const index = patch.geometry.index;
    if (!position || !index) continue;
    const stride = Math.sqrt(position.count);
    const cells = stride - 1;
    if (!Number.isInteger(stride) || cells < 1 || index.count !== cells * cells * 6) continue;
    first.fromBufferAttribute(position, 0).applyMatrix4(patch.matrixWorld);
    opposite.fromBufferAttribute(position, position.count - 1).applyMatrix4(patch.matrixWorld);
    const x0 = Math.round((first.x - grid.minX) / grid.cellSize);
    const z0 = Math.round((first.z - grid.minZ) / grid.cellSize);
    if (x0 < 0 || z0 < 0 || x0 + cells > columns || z0 + cells > rows
      || Math.abs(first.x - (grid.minX + x0 * grid.cellSize)) > 1e-4
      || Math.abs(first.z - (grid.minZ + z0 * grid.cellSize)) > 1e-4
      || Math.abs(opposite.x - first.x - cells * grid.cellSize) > 1e-4
      || Math.abs(opposite.z - first.z - cells * grid.cellSize) > 1e-4) continue;

    for (let z = 0; z < cells; z++) {
      for (let x = 0; x < cells; x++) {
        const a = z * stride + x;
        const b = a + stride;
        const offset = (z * cells + x) * 6;
        if (index.getX(offset) !== a || index.getX(offset + 1) !== b) continue;
        const corner = index.getX(offset + 2);
        const output = (z0 + z) * columns + x0 + x;
        if (corner === b + 1) diagonals[output] = 1;
        if (corner === a + 1) diagonals[output] = 2;
      }
    }
  }
  return diagonals;
}
