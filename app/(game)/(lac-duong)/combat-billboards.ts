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

export function createCombatBillboards(plane: THREE.PlaneGeometry, capacity: number, material: THREE.MeshBasicMaterial) {
  const geometry = plane.clone();
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const roll = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("particleTint", tint);
  geometry.setAttribute("particleUv", uv);
  geometry.setAttribute("particleRoll", roll);
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  const bounds = mesh.boundingSphere = new THREE.Sphere();
  const matrix = new THREE.Matrix4();
  const attributes = [mesh.instanceMatrix, tint, uv, roll];

  return {
    mesh, bounds, capacity,
    write(index: number, point: THREE.Vector3, rotation: THREE.Quaternion, scale: THREE.Vector3,
      color: THREE.Color, opacity: number, tile: THREE.Vector4, uvRoll: number) {
      mesh.setMatrixAt(index, matrix.compose(point, rotation, scale));
      tint.setXYZW(index, color.r, color.g, color.b, opacity);
      uv.setXYZW(index, tile.x, tile.y, tile.z, tile.w);
      roll.setX(index, uvRoll);
    },
    flush(count: number) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) return;
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}
