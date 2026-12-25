import * as THREE from "three";
import type { EnvironmentLighting, EnvironmentLightKey } from "./environment-effects";
import { GAME_START_HOUR } from "./game-time";

const SHADOW_LAYER = 2;
const SHADOW_RADIUS = 7.5;
const LIGHT_DISTANCE = 24;
const CONTACT_OFFSET = 0.035;
const UP = new THREE.Vector3(0, 1, 0);
const BRIGHTNESS = { low: 0.85, medium: 1, high: 1.16 } as const;

function sourceColor(rgb: [number, number, number]) {
  return new THREE.Color().setRGB(...rgb, THREE.SRGBColorSpace);
}

function skyKey(key: EnvironmentLightKey) {
  return {
    hour: key.hour,
    ambient: sourceColor(key.ambient),
    sun: sourceColor(key.main),
    fill: sourceColor(key.fill),
    fog: sourceColor(key.fog),
    sky: sourceColor(key.sky),
    near: key.near,
    far: key.far,
  };
}

function fallbackContactTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
      data[(y * size + x) * 4 + 3] = Math.round(170 * Math.max(0, 1 - distance) ** 2);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createWorldLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  playerRig: THREE.Object3D,
  receivers: readonly THREE.Mesh[],
  heightAt: (x: number, z: number) => number,
) {
  const hemisphere = new THREE.HemisphereLight(0xfff9ee, 0xd0d3c8, 1.6);
  const sun = new THREE.DirectionalLight(0xfff0d7, 1.8);
  const fill = new THREE.DirectionalLight(0xa5bee7, 0.2);
  const lantern = new THREE.PointLight(0xffffff, 0, 0, 2);
  const nativeToSun = new THREE.Vector3(-30, 45, 28).normalize();
  const toSun = nativeToSun.clone();
  sun.position.copy(toSun).multiplyScalar(LIGHT_DISTANCE);
  fill.position.set(1, 0.4, -0.6);
  scene.add(hemisphere, sun, sun.target, fill);

  const shadowCamera = sun.shadow.camera;
  shadowCamera.left = shadowCamera.bottom = -SHADOW_RADIUS;
  shadowCamera.right = shadowCamera.top = SHADOW_RADIUS;
  shadowCamera.near = 0.5;
  shadowCamera.far = 52;
  shadowCamera.layers.set(SHADOW_LAYER);
  shadowCamera.updateProjectionMatrix();
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.018;
  sun.shadow.intensity = 0.9;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const selfShadowReceivers = new Set<THREE.SkinnedMesh>();
  function addActor(rig: THREE.Object3D) {
    rig.traverse(object => {
      if (!(object instanceof THREE.SkinnedMesh)) return;
      object.layers.enable(SHADOW_LAYER);
      object.castShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.every(material => !material.transparent)) {
        selfShadowReceivers.add(object);
        object.receiveShadow = renderer.shadowMap.enabled && sun.shadow.mapSize.x > 512;
      }
    });
  }
  addActor(playerRig);

  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    map: fallbackContactTexture(), transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1,
  }));
  scene.add(contact);
  let disposed = false;
  void new THREE.TextureLoader().loadAsync("/assets/lac-duong-local/environment/shadow-contact.png").then(texture => {
    if (disposed) {
      texture.dispose();
      return;
    }
    contact.material.map?.dispose();
    contact.material.map = texture;
  }, () => {});

  const surfaceNormal = new THREE.Vector3();
  const slope = new THREE.Quaternion();
  const facing = new THREE.Quaternion();
  const lastContact = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lightRight = new THREE.Vector3().crossVectors(UP, toSun).normalize();
  const lightUp = new THREE.Vector3().crossVectors(toSun, lightRight).normalize();
  let lastHeading = Infinity;
  let lastMounted = false;
  let shadowElapsed = Infinity;
  let nativeSunShadows = true;
  let selectedShadowSize = 0;
  let activeShadowSize = 0;
  let lastHour = GAME_START_HOUR;
  let brightness: number = BRIGHTNESS.medium;
  let lanternLevel = 0;
  let lanternCheck = 0;
  let lights: EnvironmentLighting["local"] = [];
  let skyKeys: ReturnType<typeof skyKey>[] = [];
  const nativeAmbient = hemisphere.color.clone();
  const nativeSun = sun.color.clone();
  const nativeFill = fill.color.clone();
  const sky = scene.background instanceof THREE.Color ? scene.background : null;
  const fog = scene.fog instanceof THREE.Fog ? scene.fog : null;
  const daytimeSky = sky?.clone() ?? new THREE.Color(0xc9d6e1);
  const daytimeFog = fog?.color.clone() ?? daytimeSky;
  const dayNear = fog?.near ?? 65;
  const dayFar = fog?.far ?? 150;
  const daylightTint = new THREE.Color(0xfff5e8);
  const nightAmbient = new THREE.Color(0xa2c0e8);
  const nightSun = new THREE.Color(0x8ca8e0);
  const nightSky = new THREE.Color(0x344d71);
  const deepNightSky = new THREE.Color(0x101e39);
  const nightFog = new THREE.Color(0x4a627e);
  const sunsetSky = new THREE.Color(0xef946e);
  const sunsetFog = new THREE.Color(0xe8a894);
  const sunsetSun = new THREE.Color(0xffb283);
  const sunsetAmbient = new THREE.Color(0xffd2bf);

  function setGameHour(hour: number) {
    lastHour = hour;
    const daylight = Math.min(THREE.MathUtils.smoothstep(hour, 3.7, 7.4),
      1 - THREE.MathUtils.smoothstep(hour, 18.25, 23.4));
    hemisphere.intensity = THREE.MathUtils.lerp(0.93, 2.22, daylight) * brightness;
    sun.intensity = THREE.MathUtils.lerp(0.28, 1.76, daylight) * brightness;
    fill.intensity = THREE.MathUtils.lerp(0.37, 0.22, daylight) * brightness;
    sun.shadow.intensity = THREE.MathUtils.lerp(0.65, 0.9, daylight);
    lanternLevel = 1 - daylight;

    if (skyKeys.length > 1) {
      const rightIndex = skyKeys.findIndex(key => key.hour > hour);
      const right = skyKeys[rightIndex === -1 ? 0 : rightIndex];
      const left = skyKeys[rightIndex < 1 ? skyKeys.length - 1 : rightIndex - 1];
      const rightHour = right.hour < left.hour ? right.hour + 24 : right.hour;
      const lightHour = hour < left.hour ? hour + 24 : hour;
      const mix = THREE.MathUtils.smoothstep(lightHour, left.hour, rightHour);
      hemisphere.color.copy(left.ambient).lerp(right.ambient, mix).lerp(daylightTint, 0.52 + 0.22 * daylight);
      sun.color.copy(left.sun).lerp(right.sun, mix).lerp(daylightTint, 0.32 * daylight);
      fill.color.copy(left.fill).lerp(right.fill, mix).lerp(nightAmbient, 0.42);
      sky?.copy(left.sky).lerp(right.sky, mix);
      if (fog) {
        fog.color.copy(left.fog).lerp(right.fog, mix);
        fog.near = THREE.MathUtils.lerp(left.near, right.near, mix);
        fog.far = Math.min(dayFar, THREE.MathUtils.lerp(left.far, right.far, mix));
      }
    } else {
      hemisphere.color.copy(nightAmbient).lerp(nativeAmbient, daylight).lerp(daylightTint, daylight * 0.45);
      sun.color.copy(nightSun).lerp(nativeSun, daylight).lerp(daylightTint, daylight * 0.52);
      fill.color.copy(nightAmbient).lerp(nativeFill, daylight * 0.6);
      sky?.copy(nightSky).lerp(daytimeSky, daylight);
      if (fog) {
        fog.color.copy(nightFog).lerp(daytimeFog, daylight);
        fog.near = dayNear * (0.48 + 0.52 * daylight);
        fog.far = dayFar * (0.78 + 0.22 * daylight);
      }
    }

    const sunset = THREE.MathUtils.smoothstep(hour, 18.2, 20.5)
      * (1 - THREE.MathUtils.smoothstep(hour, 21.4, 23.35));
    sky?.lerp(sunsetSky, sunset * 0.64);
    sky?.lerp(deepNightSky, THREE.MathUtils.smoothstep(lanternLevel, 0.76, 1) * 0.4);
    fog?.color.lerp(sunsetFog, sunset * 0.37);
    sun.color.lerp(sunsetSun, sunset * 0.76);
    hemisphere.color.lerp(sunsetAmbient, sunset * 0.26);

    const arc = Math.max(0, Math.sin((hour - 6) * Math.PI / 12));
    const elevation = THREE.MathUtils.lerp(0.59, Math.min(0.88, nativeToSun.y), arc);
    toSun.set(nativeToSun.x, 0, nativeToSun.z).normalize()
      .applyAxisAngle(UP, (hour - GAME_START_HOUR) * Math.PI / 12)
      .multiplyScalar(Math.sqrt(1 - elevation * elevation));
    toSun.y = elevation;
    lightRight.crossVectors(UP, toSun).normalize();
    lightUp.crossVectors(toSun, lightRight).normalize();
    if (!activeShadowSize) sun.position.copy(sun.target.position).addScaledVector(toSun, LIGHT_DISTANCE);
  }

  function updateLantern(delta: number, player: THREE.Vector3) {
    if (!lantern.parent) return;
    lanternCheck -= delta;
    if (lanternCheck > 0) return;
    lanternCheck = 0.18;
    let nearest: (typeof lights)[number] | undefined;
    let best = Infinity;
    for (const light of lights) {
      const [x, y, z] = light.position;
      const distance = (x - player.x) ** 2 + (y - player.y - 1.2) ** 2 + (z - player.z) ** 2;
      if (distance < best && distance < (light.range + 1.5) ** 2) {
        best = distance;
        nearest = light;
      }
    }
    if (nearest) {
      lantern.position.set(...nearest.position);
      lantern.color.setRGB(...nearest.color, THREE.SRGBColorSpace);
      lantern.distance = nearest.range;
    }
    lantern.intensity = nearest ? lanternLevel * 7 : 0;
  }

  function applyShadowMode() {
    const size = nativeSunShadows ? selectedShadowSize : 0;
    if (size === activeShadowSize) return;
    activeShadowSize = size;
    const enabled = size > 0;
    if (sun.shadow.map && sun.shadow.map.width !== size) {
      sun.shadow.dispose();
      sun.shadow.map = null;
    }
    if (enabled) {
      sun.shadow.mapSize.setScalar(size);
      sun.shadow.radius = size > 512 ? 3.25 : 2.1;
    }
    sun.castShadow = enabled;
    renderer.shadowMap.enabled = enabled;
    if (enabled) scene.add(lantern);
    else lantern.removeFromParent();
    lanternCheck = 0;
    for (const receiver of receivers) receiver.receiveShadow = enabled;
    for (const receiver of selfShadowReceivers) receiver.receiveShadow = size > 512;
    contact.material.opacity = enabled ? 0.62 : 0.85;
    lastContact.x = Infinity;
    shadowElapsed = Infinity;
  }

  return {
    addActor,
    removeActor(rig: THREE.Object3D) {
      rig.traverse(object => {
        if (object instanceof THREE.SkinnedMesh) selfShadowReceivers.delete(object);
      });
    },
    get nightAmount() { return lanternLevel; },
    setGameHour,
    setBrightness(level: keyof typeof BRIGHTNESS) {
      const next = BRIGHTNESS[level];
      if (brightness === next) return;
      brightness = next;
      setGameHour(lastHour);
    },
    setShadowQuality(size: number) {
      selectedShadowSize = size;
      applyShadowMode();
    },
    applyNativeLighting({ ambient, main, fill: back, local, cycle }: EnvironmentLighting) {
      nativeAmbient.setRGB(...ambient, THREE.SRGBColorSpace);
      nativeSun.setRGB(...main.color, THREE.SRGBColorSpace);
      nativeFill.setRGB(...back.color, THREE.SRGBColorSpace);
      nativeToSun.set(...main.direction).normalize().negate();
      fill.position.set(...back.direction).normalize().negate();
      lights = local;
      skyKeys = (cycle ?? []).map(skyKey);
      nativeSunShadows = main.castShadow;
      shadowElapsed = Infinity;
      lastContact.x = Infinity;
      applyShadowMode();
      setGameHour(lastHour);
    },
    update(delta: number, player: THREE.Vector3, heading: number, mounted: boolean, moving = false) {
      updateLantern(delta, player);
      if (!lastContact.equals(player) || lastMounted !== mounted || (mounted && lastHeading !== heading)) {
        const sample = 0.42;
        const east = THREE.MathUtils.clamp((heightAt(player.x + sample, player.z) - player.y) / sample, -0.7, 0.7);
        const south = THREE.MathUtils.clamp((heightAt(player.x, player.z + sample) - player.y) / sample, -0.7, 0.7);
        surfaceNormal.set(-east, 1, -south).normalize();
        slope.setFromUnitVectors(UP, surfaceNormal);
        facing.setFromAxisAngle(UP, mounted ? heading + Math.PI / 2 : Math.atan2(-toSun.x, -toSun.z) + Math.PI / 2);
        contact.quaternion.copy(slope).multiply(facing);
        const width = mounted ? 3.15 : 1.8;
        const depth = mounted ? 1.7 : 1.3;
        const contactScale = activeShadowSize ? 0.68 : 1;
        contact.scale.set(width * contactScale, 1, depth * contactScale);
        contact.position.set(player.x, player.y + CONTACT_OFFSET, player.z);
        lastContact.copy(player);
        lastHeading = heading;
        lastMounted = mounted;
      }
      if (!activeShadowSize) return;
      shadowElapsed += delta;
      if (shadowElapsed < (moving || activeShadowSize > 512 ? 1 / 30 : 1 / 18)) return;
      shadowElapsed = 0;
      // Move in whole shadow texels so panning across the ground does not make the edge shimmer.
      const texel = SHADOW_RADIUS * 2 / activeShadowSize;
      const x = player.dot(lightRight);
      const y = player.dot(lightUp);
      sun.target.position.copy(player)
        .addScaledVector(lightRight, Math.round(x / texel) * texel - x)
        .addScaledVector(lightUp, Math.round(y / texel) * texel - y);
      sun.position.copy(sun.target.position).addScaledVector(toSun, LIGHT_DISTANCE);
      renderer.shadowMap.needsUpdate = true;
    },
    dispose() {
      disposed = true;
      sun.shadow.dispose();
    },
  };
}
