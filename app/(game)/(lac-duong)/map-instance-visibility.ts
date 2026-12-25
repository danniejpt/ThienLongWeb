import * as THREE from "three";

const MIN_INSTANCES = 8;
const MIN_SPAN = 12;
const MIN_BATCH_TRIANGLES = 4_000;
const MAX_CLUSTER_DEPTH = 4;

type Placement = { index: number; bounds: THREE.Box3; x: number; z: number };
type Cluster = { bounds: THREE.Box3; indices: number[]; visible: boolean };

function partition(placements: Placement[], clusters: Cluster[], depth = 0) {
  const bounds = new THREE.Box3();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const placement of placements) {
    bounds.union(placement.bounds);
    minX = Math.min(minX, placement.x);
    maxX = Math.max(maxX, placement.x);
    minZ = Math.min(minZ, placement.z);
    maxZ = Math.max(maxZ, placement.z);
  }
  const spanX = maxX - minX, spanZ = maxZ - minZ;
  if (depth >= MAX_CLUSTER_DEPTH || placements.length < MIN_INSTANCES || Math.max(spanX, spanZ) < MIN_SPAN) {
    clusters.push({ bounds, indices: placements.map(placement => placement.index), visible: true });
    return;
  }
  const axis = spanX >= spanZ ? "x" : "z";
  placements.sort((a, b) => a[axis] - b[axis]);
  const middle = Math.floor(placements.length / 2);
  partition(placements.slice(0, middle), clusters, depth + 1);
  partition(placements.slice(middle), clusters, depth + 1);
}

function prepareBatch(source: THREE.InstancedMesh) {
  const geometry = source.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const localBounds = geometry.boundingBox;
  if (!localBounds || localBounds.isEmpty()) return;

  const transform = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const placements = Array.from({ length: source.count }, (_, index) => {
    source.getMatrixAt(index, transform);
    const bounds = localBounds.clone().applyMatrix4(transform.premultiply(source.matrixWorld));
    bounds.getCenter(center);
    return { index, bounds, x: center.x, z: center.z };
  });
  const clusters: Cluster[] = [];
  partition(placements, clusters);
  if (clusters.length < 2) return;

  if (!source.boundingSphere) source.computeBoundingSphere();
  const view = new THREE.InstancedMesh(source.geometry, source.material, source.count);
  view.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  view.visible = false;
  view.frustumCulled = false;
  view.layers.mask = source.layers.mask;
  view.renderOrder = source.renderOrder;
  view.boundingSphere = source.boundingSphere;
  view.matrixAutoUpdate = false;
  source.add(view);
  view.updateMatrixWorld(true);
  view.matrixWorldAutoUpdate = false;

  let drawOriginal = true;
  let previousVersion = -1;
  const intersectsFrustum = source.intersectsFrustum.bind(source);
  // Keep the authored mesh and instance IDs for raycasts and camera fades.
  source.intersectsFrustum = frustum => drawOriginal && intersectsFrustum(frustum);

  return (frustum: THREE.Frustum, cameraChanged: boolean) => {
    let selectionChanged = false;
    if (cameraChanged) {
      let count = 0;
      for (const cluster of clusters) {
        const visible = frustum.intersectsBox(cluster.bounds);
        selectionChanged ||= visible !== cluster.visible;
        cluster.visible = visible;
        if (visible) count += cluster.indices.length;
      }
      drawOriginal = count === source.count;
      view.count = count;
      view.visible = count > 0 && !drawOriginal;
    }
    if (view.visible) {
      view.material = source.material;
      view.receiveShadow = source.receiveShadow;
      const version = source.instanceMatrix.version;
      if (selectionChanged || previousVersion !== version) {
        // Submit all visible clusters in one draw.
        let slot = 0;
        for (const cluster of clusters) {
          if (!cluster.visible) continue;
          for (const index of cluster.indices) {
            source.getMatrixAt(index, transform);
            view.setMatrixAt(slot++, transform);
          }
        }
        view.instanceMatrix.clearUpdateRanges();
        view.instanceMatrix.addUpdateRange(0, view.count * 16);
        view.instanceMatrix.needsUpdate = true;
        previousVersion = version;
      }
    }

    // Coalesce pending fade writes when the original buffer is offscreen for a long time.
    if (!drawOriginal && source.instanceMatrix.updateRanges.length > 1) {
      source.instanceMatrix.clearUpdateRanges();
      source.instanceMatrix.addUpdateRange(0, source.count * 16);
    }
  };
}

export function prepareMapInstanceVisibility(city: THREE.Object3D) {
  // Build the rendering children after the map's transforms and interaction indexes are ready.
  const sources: THREE.InstancedMesh[] = [];
  city.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || object.count < MIN_INSTANCES || !object.frustumCulled) return;
    const { geometry } = object;
    const elements = geometry.index?.count ?? geometry.getAttribute("position")?.count ?? 0;
    if (elements * object.count < MIN_BATCH_TRIANGLES * 3) return;
    if (object.castShadow || object.instanceColor || object.morphTexture || geometry instanceof THREE.InstancedBufferGeometry) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (materials.some(material => material.transparent) || Object.values(geometry.attributes).some(attribute =>
      attribute instanceof THREE.InstancedBufferAttribute
      || (attribute instanceof THREE.InterleavedBufferAttribute && attribute.data instanceof THREE.InstancedInterleavedBuffer))) return;
    sources.push(object);
  });

  const updates = sources.map(prepareBatch).filter(update => !!update);
  return (frustum: THREE.Frustum, cameraChanged: boolean) => {
    for (const update of updates) update(frustum, cameraChanged);
  };
}
