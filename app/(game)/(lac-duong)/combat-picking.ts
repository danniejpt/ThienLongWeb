import { Ray, Sphere, Vector3, type Intersection, type Mesh, type Object3D, type Raycaster } from "three";

export function createCombatBodyPicker() {
  const center = new Vector3();
  const radii = new Vector3();
  const ray = new Ray();
  const unitSphere = new Sphere(new Vector3(), 1);
  const contact = new Vector3();

  return function pickBody(raycaster: Raycaster, model: Object3D, height: number) {
    if (height <= 0 || raycaster.far <= raycaster.near) return;
    // The body follows the displayed model and does not depend on its current skin pose.
    model.getWorldPosition(center);
    center.y += height * 0.51;
    radii.set(height * 0.33, height * 0.51, height * 0.33);
    ray.origin.copy(raycaster.ray.origin).sub(center).divide(radii);
    ray.direction.copy(raycaster.ray.direction).divide(radii).normalize();
    if (!ray.intersectSphere(unitSphere, contact)) return;
    const distance = contact.multiply(radii).add(center).distanceTo(raycaster.ray.origin);
    if (distance >= raycaster.near && distance < raycaster.far) return distance;
  };
}

export function createSelfPicker() {
  const intersections: Intersection[] = [];

  return function pickSelf(raycaster: Raycaster, avatar: Object3D, maxDistance = raycaster.far): number | undefined {
    if (!avatar.visible || maxDistance <= raycaster.near) return;
    avatar.updateWorldMatrix(true, true);

    let nearest: number | undefined;
    function visit(object: Object3D) {
      if (!object.visible || object.userData.ignoreWorldPicking) return;
      const mesh = object as Mesh;
      if (mesh.isMesh) {
        intersections.length = 0;
        for (const hit of raycaster.intersectObject(mesh, false, intersections)) {
          if (hit.distance >= (nearest ?? maxDistance)) break;
          const material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
          if (!material?.visible) continue;
          nearest = hit.distance;
          break;
        }
      }
      for (const child of object.children) visit(child);
    }
    visit(avatar);
    return nearest;
  };
}
