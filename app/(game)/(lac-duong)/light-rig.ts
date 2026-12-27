import * as THREE from "three";

/** Lets the parts of a cloned figure that hang on the same bones share one skeleton, so its bones are worked out once per frame. */
export function shareSkeletons(root: THREE.Object3D) {
  const kept: THREE.Skeleton[] = [];
  root.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    const { bones, boneInverses } = object.skeleton;
    const same = kept.find(skeleton => skeleton.bones.length === bones.length &&
      bones.every((bone, index) => skeleton.bones[index] === bone && skeleton.boneInverses[index].equals(boneInverses[index])));
    if (!same) kept.push(object.skeleton);
    else if (same !== object.skeleton) {
      object.skeleton.dispose();
      object.skeleton = same;
    }
  });
}

const PART_BOUNDS = new THREE.Box3();

/**
 * Gives the skinned parts of a figure one generous outline to test against the view. Without it, the renderer
 * poses every vertex of every part the first time it meets them, which holds up the frame in which a crowd appears.
 */
export function outlineSkin(root: THREE.Object3D) {
  const parts: THREE.SkinnedMesh[] = [];
  const bounds = new THREE.Box3();
  root.traverse(object => {
    if (!(object instanceof THREE.SkinnedMesh)) return;
    parts.push(object);
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    bounds.union(PART_BOUNDS.copy(object.geometry.boundingBox!).applyMatrix4(object.bindMatrix));
  });
  if (bounds.isEmpty()) return;
  const outline = bounds.getBoundingSphere(new THREE.Sphere());
  // Room for raised arms, leaps and falls.
  outline.radius *= 2;
  for (const part of parts) part.boundingSphere = outline.clone().applyMatrix4(part.bindMatrixInverse);
}

/**
 * Hides the bones that carry nothing to draw. They still move the skin, but the renderer no longer walks through them.
 * A bone shows again as soon as something is attached to it or below it.
 */
export function hideBareBones(root: THREE.Object3D) {
  function onChild({ target }: { target: THREE.Object3D }) {
    for (let object: THREE.Object3D | null = target; object && object !== root; object = object.parent) {
      if (object instanceof THREE.Bone) object.visible = true;
    }
  }

  function bare(object: THREE.Object3D): boolean {
    let empty = object instanceof THREE.Bone;
    for (const child of object.children) if (!bare(child)) empty = false;
    if (empty) {
      object.visible = false;
      object.addEventListener("childadded", onChild);
    }
    return empty;
  }
  bare(root);
}
