import * as THREE from "three";
import { CLIENT_ASSET_ROOT } from "./game-maps";

const NEAR_CLIP = 1;
const FAR_CLIP = 10;
const HEIGHT_ABOVE_GROUND = 2;
const ROTATIONS_PER_SECOND = 0.3;
const ASSETS = CLIENT_ASSET_ROOT + "combat/ground-target/";

export function createGroundSkillProjector(scene: THREE.Scene, surfaces: THREE.Mesh[]) {
  const camera = new THREE.PerspectiveCamera(1, 1, NEAR_CLIP, FAR_CLIP);
  camera.rotation.x = -Math.PI / 2;
  const frustum = new THREE.Frustum();
  const textures = new Map<number, THREE.Texture>();
  const loader = new THREE.TextureLoader();
  const uniforms = {
    projectorMatrix: { value: new THREE.Matrix4() },
    textureRotation: { value: new THREE.Vector2() },
    runeMap: { value: null as THREE.Texture | null },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetUnits: -7,
    vertexShader: `
      uniform mat4 projectorMatrix;
      varying vec4 projected;

      void main() {
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        vec4 world = modelMatrix * local;
        projected = projectorMatrix * world;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform sampler2D runeMap;
      uniform vec2 textureRotation;
      varying vec4 projected;

      void main() {
        if (any(greaterThan(abs(projected.xyz), vec3(projected.w)))) discard;
        float c = textureRotation.x;
        float s = textureRotation.y;
        vec2 ground = projected.xy / projected.w;
        vec2 uv = vec2(0.5) + mat2(c, s, -s, c) * ground * 0.5;
        gl_FragColor = texture2D(runeMap, uv);
        if (gl_FragColor.a == 0.0) discard;
        #include <colorspace_fragment>
      }
    `,
  });

  const group = new THREE.Group();
  group.name = "Ground skill projector";
  const receivers = surfaces.flatMap(surface => {
    const shape = surface instanceof THREE.InstancedMesh ? surface : surface.geometry;
    if (!shape.boundingBox) shape.computeBoundingBox();
    if (!shape.boundingBox || shape.boundingBox.isEmpty()) return [];
    const bounds = shape.boundingBox.clone().applyMatrix4(surface.matrixWorld);
    const mesh = surface instanceof THREE.InstancedMesh
      ? new THREE.InstancedMesh(surface.geometry, material, surface.count)
      : new THREE.Mesh(surface.geometry, material);
    if (mesh instanceof THREE.InstancedMesh && surface instanceof THREE.InstancedMesh) {
      mesh.instanceMatrix = surface.instanceMatrix;
    }
    mesh.matrixWorld.copy(surface.matrixWorld);
    mesh.matrixWorldAutoUpdate = false;
    mesh.intersectsFrustum = view => view.intersectsBox(bounds);
    group.add(mesh);
    return [{ mesh, bounds }];
  });

  let lastSize = 0;

  return {
    show(point: THREE.Vector3, school: number, radius: number, now: number) {
      let texture = textures.get(school);
      if (!texture) {
        texture = loader.load(ASSETS + `aura-rune-${school}.png`);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        textures.set(school, texture);
      }
      if (!texture.image) {
        group.removeFromParent();
        return;
      }
      if (!group.parent) scene.add(group);

      const size = radius || 1;
      const resized = size !== lastSize;
      const y = point.y + HEIGHT_ABOVE_GROUND;
      if (resized || camera.position.x !== point.x || camera.position.y !== y || camera.position.z !== point.z) {
        if (resized) {
          // The native aim marker uses its radius as the width at the near clip plane.
          camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(size / (2 * NEAR_CLIP)));
          camera.updateProjectionMatrix();
          lastSize = size;
        }
        camera.position.set(point.x, y, point.z);
        camera.updateMatrixWorld();
        const matrix = uniforms.projectorMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(matrix);
        for (const { mesh, bounds } of receivers) mesh.visible = frustum.intersectsBox(bounds);
      }

      uniforms.runeMap.value = texture;
      const angle = now * (ROTATIONS_PER_SECOND * Math.PI * 2 / 1_000);
      uniforms.textureRotation.value.set(Math.cos(angle), Math.sin(angle));
    },
    hide() { group.removeFromParent(); },
    dispose() {
      group.removeFromParent();
      for (const { mesh } of receivers) {
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      }
      material.dispose();
      textures.forEach(texture => texture.dispose());
    },
  };
}
