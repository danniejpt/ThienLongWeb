import * as THREE from "three";

type Range = [number, number];
type Vector = [number, number, number];
type Color = [number, number, number, number];

export type CombatBeamSource = {
  texture: number;
  at: number;
  limit: number;
  offset: Vector;
  width: number;
  count: number;
  frequency: number;
  noise: [Range, Range, Range];
  colors: [Color, Color];
};

const SOURCE_UNIT = 0.01;

export function createCombatBeam(group: THREE.Group, source: CombatBeamSource, texture: THREE.Texture) {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(source.count * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const tangents = new THREE.BufferAttribute(new Float32Array(source.count * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(source.count * 4), 2);
  const sides = new THREE.BufferAttribute(new Float32Array(source.count * 2), 1);
  const indices = [];
  for (let index = 0; index < source.count; index++) {
    const u = index === source.count - 1 ? 1 : index / source.count;
    const vertex = 2 * index;
    uv.setXY(vertex, u, 0);
    uv.setXY(vertex + 1, u, 1);
    sides.setX(vertex, -1);
    sides.setX(vertex + 1, 1);
    if (index < source.count - 1) indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2);
  }
  geometry.setAttribute("position", positions);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("beamTangent", tangents);
  geometry.setAttribute("beamSide", sides);
  geometry.setIndex(indices);

  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.beamWidth = { value: source.width * SOURCE_UNIT };
    shader.vertexShader = `attribute vec3 beamTangent;
attribute float beamSide;
uniform float beamWidth;
${shader.vertexShader}`.replace("#include <begin_vertex>", `
    vec3 normalToBeam = cross(beamTangent, cameraPosition - position);
    float normalLength = length(normalToBeam);
    vec3 transformed = position;
    if (normalLength > 0.0) transformed += normalToBeam * (beamSide * beamWidth / normalLength);
`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Hiệu ứng liên kết";
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);

  const points = Array.from({ length: source.count }, () => new THREE.Vector3());
  const tangent = new THREE.Vector3();
  let lastUpdate = 0;
  const interval = source.frequency > 0 ? 1 / source.frequency : 0;
  const sample = ([min, max]: Range) => THREE.MathUtils.lerp(min, max, Math.random());

  return {
    update(elapsed: number, start: THREE.Vector3, end: THREE.Vector3) {
      if (elapsed < 0) return;
      if (source.limit > 0 && elapsed >= source.limit) {
        mesh.visible = false;
        return;
      }
      if (elapsed - lastUpdate <= interval && interval > 0) return;
      lastUpdate = elapsed;
      points[0].copy(start);
      points[source.count - 1].copy(end);
      for (let index = 1; index < source.count - 1; index++) {
        const point = points[index].lerpVectors(start, end, index / source.count);
        point.x += sample(source.noise[0]) * SOURCE_UNIT;
        point.y += sample(source.noise[1]) * SOURCE_UNIT;
        point.z += sample(source.noise[2]) * SOURCE_UNIT;
      }
      for (let index = 0; index < source.count; index++) {
        const point = points[index];
        tangent.subVectors(points[Math.min(index + 1, source.count - 1)], points[Math.max(index - 1, 0)]);
        for (let side = 0; side < 2; side++) {
          const vertex = 2 * index + side;
          positions.setXYZ(vertex, point.x, point.y, point.z);
          tangents.setXYZ(vertex, tangent.x, tangent.y, tangent.z);
        }
      }
      positions.needsUpdate = tangents.needsUpdate = true;
      const [first, last] = source.colors;
      material.color.setRGB(sample([first[0], last[0]]), sample([first[1], last[1]]), sample([first[2], last[2]]), THREE.SRGBColorSpace);
      material.opacity = sample([first[3], last[3]]);
      mesh.visible = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
