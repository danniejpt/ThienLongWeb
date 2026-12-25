import type { Camera, Vector3 } from "three";

export function projectLabel(anchor: Vector3, camera: Camera, result: Vector3): boolean {
  result.copy(anchor).project(camera);
  const visible = result.z > -1 && result.z < 1 && Math.abs(result.x) <= 1 && Math.abs(result.y) <= 1;
  result.set((1 + result.x) * 50, (1 - result.y) * 50, result.z);
  return visible;
}
