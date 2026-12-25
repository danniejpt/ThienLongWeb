import { Mesh, MeshBasicMaterial, RingGeometry, type Scene } from "three";
import type { ActiveTrap } from "@/lib/lac-duong-combat/traps";
import type { MapPoint } from "./navigation";

const COLORS = [0xd9a26a, 0xe487a5, 0x76c7e1, 0xdb9975, 0x96bf9b];

export function createTrapMarkers(scene: Scene, toWorld: (point: MapPoint) => MapPoint,
  heightAt: (x: number, z: number) => number) {
  const geometry = new RingGeometry(0.41, 0.49, 12);
  geometry.rotateX(-Math.PI / 2);
  const materials = COLORS.map(color => new MeshBasicMaterial({ color, transparent: true, opacity: 0.84,
    depthWrite: false, toneMapped: false }));
  const markers = new Map<number, Mesh>();

  function remove(id: number) {
    markers.get(id)?.removeFromParent();
    markers.delete(id);
  }

  return {
    update(traps: ActiveTrap[]) {
      const active = new Set(traps.map(trap => trap.id));
      for (const id of markers.keys()) if (!active.has(id)) remove(id);
      for (const { id, position, placement } of traps) {
        if (markers.has(id)) continue;
        const point = toWorld(position);
        const marker = new Mesh(geometry, materials[placement.subtype] ?? materials[0]);
        marker.position.set(point.x, heightAt(point.x, point.z) + 0.08, point.z);
        markers.set(id, marker);
        scene.add(marker);
      }
    },
    dispose() {
      for (const id of markers.keys()) remove(id);
      geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
