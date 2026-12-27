import * as THREE from "three";

export function createCombatBillboardMaterial(map: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({
    map, side: THREE.DoubleSide, transparent: true, forceSinglePass: true,
    depthWrite: false, toneMapped: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = `
      attribute vec4 particleTint;
      attribute vec4 particleUv;
      attribute float particleRoll;
      varying vec4 vParticleTint;
      ${shader.vertexShader}
    `.replace("#include <uv_vertex>", `
      #include <uv_vertex>
      vParticleTint = particleTint;
      float c = cos(particleRoll), s = sin(particleRoll);
      vec2 rotated = mat2(c, -s, s, c) * (MAP_UV - 0.5);
      vMapUv = rotated * particleUv.xy + 0.5 + particleUv.zw;
    `);
    shader.fragmentShader = `varying vec4 vParticleTint;\n${shader.fragmentShader}`.replace(
      "#include <color_fragment>", "#include <color_fragment>\ndiffuseColor *= vParticleTint;",
    );
  };
  return material;
}

/** Copies of one shape that are drawn in a single call. The batch grows when it runs out of room and owns its material. */
export function createCombatBillboards(shape: THREE.BufferGeometry, capacity: number, material: THREE.MeshBasicMaterial) {
  const geometry = shape.clone();
  const matrix = new THREE.Matrix4();
  const sum = new THREE.Vector3();
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  // The sphere only gives the depth for sorting. The particles can be anywhere on the map.
  const bounds = mesh.boundingSphere = new THREE.Sphere();
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  let count = 0;
  let attributes = allocate();

  function allocate() {
    const make = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    const next = { matrix: make(16), tint: make(4), uv: make(4), roll: make(1) };
    mesh.instanceMatrix = next.matrix;
    geometry.setAttribute("particleTint", next.tint);
    geometry.setAttribute("particleUv", next.uv);
    geometry.setAttribute("particleRoll", next.roll);
    return next;
  }

  function grow() {
    const { matrix, tint, uv, roll } = attributes;
    const full = [matrix.array, tint.array, uv.array, roll.array];
    // Free the graphics buffers of the old size. The renderer uploads the new ones on the next draw.
    mesh.dispose();
    geometry.dispose();
    capacity *= 2;
    attributes = allocate();
    [attributes.matrix, attributes.tint, attributes.uv, attributes.roll].forEach((attribute, index) => attribute.array.set(full[index]));
  }

  return {
    mesh, sum,
    count: () => count,
    add(point: THREE.Vector3, rotation: THREE.Quaternion, scale: THREE.Vector3,
      color: THREE.Color, opacity: number, tile: THREE.Vector4, uvRoll: number) {
      if (count === capacity) grow();
      matrix.compose(point, rotation, scale).toArray(attributes.matrix.array, count * 16);
      attributes.tint.setXYZW(count, color.r, color.g, color.b, opacity);
      attributes.uv.setXYZW(count, tile.x, tile.y, tile.z, tile.w);
      attributes.roll.setX(count, uvRoll);
      sum.add(point);
      count++;
    },
    /** Shows what was added since the last call and starts over. */
    finish(center: THREE.Vector3) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        bounds.center.copy(center);
        for (const attribute of Object.values(attributes)) {
          attribute.clearUpdateRanges();
          attribute.addUpdateRange(0, count * attribute.itemSize);
          attribute.needsUpdate = true;
        }
      }
      count = 0;
      sum.setScalar(0);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
