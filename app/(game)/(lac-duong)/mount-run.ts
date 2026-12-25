import * as THREE from "three";
import type { EffectLightSample } from "./effect-lighting";

type Vec3 = [number, number, number];
type Billboard = { size: [number, number]; color: Vec3 };
type RunEffectData = { body: Billboard; shoulder: Billboard; footOffset: Vec3; sparkSpread: Vec3 };
type Particle = { position: THREE.Vector3; age: number; life: number; angle: number };

const TRAIL_CAPACITY = 8;
const INSTANCE_CAPACITY = 3 + TRAIL_CAPACITY * 2;

function makeTrail() {
  return {
    next: 0,
    untilEmit: 0,
    particles: Array.from({ length: TRAIL_CAPACITY }, (): Particle => ({
      position: new THREE.Vector3(), age: 1, life: 0, angle: 0,
    })),
  };
}

export function createMountRunEffect(root: THREE.Object3D) {
  const source = root.getObjectByName("MountRunEffect");
  if (!(source instanceof THREE.Mesh) || !(source.material instanceof THREE.MeshStandardMaterial)) return undefined;
  const atlas = source.material.map;
  const body = root.getObjectByName("MountRunBody");
  const right = root.getObjectByName("MountRunRight");
  const left = root.getObjectByName("MountRunLeft");
  const foot = root.getObjectByName("MountRunFoot");
  const data = source.userData as RunEffectData;
  if (!atlas || !body || !right || !left || !foot || !data.sparkSpread || !data.footOffset) return undefined;

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(source.geometry.index);
  geometry.setAttribute("position", source.geometry.getAttribute("position"));
  geometry.setAttribute("uv", source.geometry.getAttribute("uv"));
  const center = new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("particleCenter", center);
  geometry.setAttribute("particleShape", shape);
  geometry.setAttribute("particleTint", tint);
  geometry.instanceCount = 0;

  atlas.minFilter = THREE.LinearFilter;
  atlas.generateMipmaps = false;
  const material = new THREE.ShaderMaterial({
    uniforms: { atlas: { value: atlas } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `
      attribute vec3 particleCenter;
      attribute vec4 particleShape;
      attribute vec4 particleTint;
      varying vec2 atlasUv;
      varying vec4 fragmentTint;
      void main() {
        vec2 corner = position.xy * particleShape.xy;
        float c = cos(particleShape.z);
        float s = sin(particleShape.z);
        corner = mat2(c, s, -s, c) * corner;
        vec4 center = viewMatrix * vec4(particleCenter, 1.0);
        if (particleShape.w == 3.0) {
          // The original foot smoke is oriented along the ground.
          center += viewMatrix * vec4(corner.x, 0.0, -corner.y, 0.0);
        } else {
          center.xy += corner;
        }
        gl_Position = projectionMatrix * center;
        // The exporter places four images into a 2x2 atlas with 2px tile padding.
        vec2 tile = vec2(mod(particleShape.w, 2.0), floor(particleShape.w / 2.0));
        atlasUv = tile * 0.5 + (uv * 124.0 + 2.0) / 256.0;
        fragmentTint = particleTint;
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 atlasUv;
      varying vec4 fragmentTint;
      void main() {
        gl_FragColor = texture2D(atlas, atlasUv) * fragmentTint;
        #include <colorspace_fragment>
      }
    `,
  });
  const batch = new THREE.Mesh(geometry, material);
  batch.name = "MountRunParticles";
  batch.frustumCulled = false;
  batch.renderOrder = 6;
  batch.visible = false;
  root.add(batch);
  source.removeFromParent();
  source.geometry.dispose();
  source.material.dispose();

  const point = new THREE.Vector3();
  const direction = new THREE.Quaternion();
  const footOffset = new THREE.Vector3(...data.footOffset);
  const sparkle = makeTrail();
  const smoke = makeTrail();
  const trails = [
    { trail: sparkle, source: body, interval: 0.07, lifetime: 0.48, tile: 2, color: [0.28, 0.85, 1] as Vec3 },
    { trail: smoke, source: foot, interval: 0.095, lifetime: 0.66, tile: 3, color: [0.55, 0.64, 1] as Vec3 },
  ];
  let count = 0;
  let shoulderGlow = 0;

  function add(position: THREE.Vector3, width: number, height: number, angle: number, tile: number, color: Vec3, opacity: number) {
    center.setXYZ(count, position.x, position.y, position.z);
    shape.setXYZW(count, width, height, angle, tile);
    tint.setXYZW(count, ...color, opacity);
    count++;
  }

  return {
    hide() {
      batch.visible = false;
      shoulderGlow = 0;
      for (const { trail } of trails) {
        trail.untilEmit = 0;
        for (const particle of trail.particles) particle.life = 0;
      }
    },
    sampleLight(light: EffectLightSample) {
      if (!batch.visible || shoulderGlow < 0.01) return false;
      // The body and two shoulder billboards are the first three instances.
      light.position.set(
        (center.getX(1) + center.getX(2)) * 0.5,
        (center.getY(1) + center.getY(2)) * 0.5,
        (center.getZ(1) + center.getZ(2)) * 0.5,
      );
      light.color.setRGB(...data.shoulder.color);
      light.intensity = shoulderGlow;
      light.range = 4.2;
      return true;
    },
    update(delta: number, moving: boolean, amount: number) {
      count = 0;
      shoulderGlow = moving ? 0.42 * amount : 0;
      if (moving) {
        const { body: aura, shoulder } = data;
        add(body.getWorldPosition(point), aura.size[0], aura.size[1], 0, 0, aura.color, 0.22 * amount);
        add(right.getWorldPosition(point), shoulder.size[0], shoulder.size[1], -0.2, 1, shoulder.color, shoulderGlow);
        add(left.getWorldPosition(point), shoulder.size[0], shoulder.size[1], 0.2, 1, shoulder.color, shoulderGlow);
      }
      for (const { trail, source, interval, lifetime, tile, color } of trails) {
        trail.untilEmit = moving ? trail.untilEmit - delta : 0;
        if (moving && trail.untilEmit <= 0) {
          trail.untilEmit += interval;
          const particle = trail.particles[trail.next];
          trail.next = (trail.next + 1) % TRAIL_CAPACITY;
          source.getWorldPosition(particle.position);
          if (source === body) {
            const [x, y, z] = data.sparkSpread;
            particle.position.add(point.set(x * (Math.random() - 0.5), y * (Math.random() - 0.5), z * (Math.random() - 0.5)));
          } else {
            source.getWorldQuaternion(direction);
            particle.position.add(point.copy(footOffset).applyQuaternion(direction));
          }
          particle.age = 0;
          particle.life = lifetime * (0.8 + 0.2 * Math.random());
          particle.angle = Math.random() * Math.PI * 2;
        }
        for (const particle of trail.particles) {
          if (particle.age >= particle.life) continue;
          particle.age += delta;
          const progress = particle.age / particle.life;
          if (progress >= 1) continue;
          const opacity = Math.min(1, progress * 8) * (1 - progress);
          const size = source === body ? 0.16 + 0.16 * opacity : 0.55 + 0.66 * progress;
          add(particle.position, size, size, particle.angle, tile, color, opacity * (source === body ? 0.66 : 0.34));
        }
      }
      geometry.instanceCount = count;
      batch.visible = count > 0;
      if (batch.visible) {
        center.needsUpdate = true;
        shape.needsUpdate = true;
        tint.needsUpdate = true;
      }
    },
    dispose() {
      batch.visible = false;
      batch.removeFromParent();
      geometry.dispose();
      material.dispose();
      atlas.dispose();
      if (typeof ImageBitmap !== "undefined" && atlas.image instanceof ImageBitmap) atlas.image.close();
    },
  };
}
