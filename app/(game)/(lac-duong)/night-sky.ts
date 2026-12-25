import * as THREE from "three";

const STAR_COUNT = 2000;
const TWINKLE_SPEED = 0.2;

export function createNightSky(scene: THREE.Scene) {
  const directions = new Float32Array(STAR_COUNT * 3);
  const styles = new Float32Array(STAR_COUNT * 4);
  let seed = 0x10cd1a9;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let index = 0; index < STAR_COUNT; index++) {
    const height = random();
    const azimuth = 2 * Math.PI * random();
    const radius = Math.sqrt(1 - height * height);
    directions.set([radius * Math.cos(azimuth), height, radius * Math.sin(azimuth)], index * 3);
    const scale = random();
    const light = random();
    // The follow camera usually reveals a narrow band of sky, so favor a few glints there.
    const nearHorizon = 1 - THREE.MathUtils.smoothstep(height, 0.06, 0.26);
    let size = 1.3 + 1.25 * scale;
    let brightness = 0.22 + 0.38 * light;
    let horizon = 0.085;
    if (scale > 0.972 - 0.045 * nearHorizon) {
      size = 9.2 + 3.6 * light;
      brightness = 0.9 + 0.1 * light;
      horizon = 0.024;
    } else if (scale > 0.85 - 0.085 * nearHorizon) {
      size = 5.2 + 2.65 * light;
      brightness = 0.68 + 0.25 * light;
      horizon = 0.038;
    }
    brightness *= THREE.MathUtils.smoothstep(height, 0, horizon);
    styles.set([size, brightness, 2 * Math.PI * random(), random()], index * 4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(directions, 3));
  geometry.setAttribute("style", new THREE.BufferAttribute(styles, 4));

  const night = { value: 0 };
  const pointScale = { value: 1 };
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    uniforms: { night, pointScale, time },
    depthTest: true,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 style;
      uniform float pointScale;
      uniform float time;
      varying float intensity;
      varying float warmth;
      varying float glint;

      void main() {
        // Keep the directions world-aligned on camera orbit and independent of camera translation.
        vec3 direction = mat3(viewMatrix) * position;
        vec4 clip = projectionMatrix * vec4(direction, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          clip.z = clip.w * 0.000001;
        #else
          clip.z = clip.w * 0.999998;
        #endif
        gl_Position = clip;
        gl_PointSize = max(1.0, style.x * pointScale);
        intensity = style.y * (0.9 + 0.1 * sin(time * ${TWINKLE_SPEED} + style.z));
        warmth = style.w;
        glint = step(4.0, style.x) + step(8.0, style.x);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float night;
      varying float intensity;
      varying float warmth;
      varying float glint;

      void main() {
        vec2 direction = abs(gl_PointCoord * 2.0 - 1.0);
        float radius = length(direction);
        float halo = 1.0 - smoothstep(0.04, 0.96, radius);
        float core = 1.0 - smoothstep(0.03, 0.73, radius);
        float brightness = 0.83 * core + 0.17 * halo;
        if (glint > 0.0) {
          core = 1.0 - smoothstep(0.04, 0.37, radius);
          float arm = max(direction.x, direction.y);
          float width = min(direction.x, direction.y);
          float rays = (1.0 - smoothstep(0.05, mix(0.22, 0.11, arm), width))
            * (1.0 - smoothstep(0.12, 0.92, arm));
          brightness = max(core, rays * (0.32 + 0.17 * glint)) + 0.26 * halo;
        }
        vec3 tint = mix(vec3(0.58, 0.71, 1.0), vec3(1.0, 0.89, 0.71), warmth);
        vec3 color = mix(tint, vec3(1.0), core * step(1.0, glint) * 0.66);
        gl_FragColor = vec4(color, night * intensity * min(1.0, brightness));
        #include <colorspace_fragment>
      }
    `,
  });

  const stars = new THREE.Points(geometry, material);
  stars.name = "Luoyang night stars";
  stars.frustumCulled = false;
  stars.renderOrder = -1;
  stars.visible = false;
  stars.onBeforeRender = renderer => {
    pointScale.value = renderer.getPixelRatio();
    time.value = performance.now() / 1000;
  };
  scene.add(stars);

  return {
    update(nightAmount: number) {
      night.value = THREE.MathUtils.smoothstep(nightAmount, 0.16, 0.9);
      stars.visible = night.value > 0;
    },
    dispose() {
      stars.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
