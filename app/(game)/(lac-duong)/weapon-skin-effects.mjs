// Playback for the native particle layers in the verified Cấp 5 weapon export.
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

const TAU = 2 * Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const RAD = Math.PI / 180;
const CENTERS = {
  top_left: [0, 1], top_center: [0.5, 1], top_right: [1, 1],
  center_left: [0, 0.5], center: [0.5, 0.5], center_right: [1, 0.5],
  bottom_left: [0, 0], bottom_center: [0.5, 0], bottom_right: [1, 0],
};

function seeded(text) {
  let state = 2166136261;
  for (const ch of text) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
}

function value(frames, phase, channel, fallback) {
  if (!frames.length) return fallback;
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1];
    const b = frames[i];
    if (phase <= b[0]) {
      return THREE.MathUtils.lerp(a[channel], b[channel], THREE.MathUtils.clamp((phase - a[0]) / (b[0] - a[0]), 0, 1));
    }
  }
  return frames.at(-1)[channel];
}

function cycle(phase, repeat) {
  return repeat === 1 ? phase : (phase * repeat) % 1;
}

function between(random, [a, b]) {
  return a + (b - a) * random();
}

function vectors(random, a, b) {
  return new THREE.Vector3(...a.map((v, i) => between(random, [v, b[i]])));
}

function emissionOrigin(layer, random, index) {
  const [width, height, depth] = layer.shape;
  if (layer.emitter === "Box") {
    return new THREE.Vector3(width * (random() - 0.5), height * (random() - 0.5), depth * (random() - 0.5));
  }
  if (layer.emitter === "Ring") {
    const phi = random() * TAU;
    const [innerX, innerY] = layer.ringInner;
    return new THREE.Vector3(width * 0.5 * between(random, [innerX, 1]) * Math.cos(phi),
      height * 0.5 * between(random, [innerY, 1]) * Math.sin(phi), depth * (random() - 0.5));
  }
  if (layer.emitter === "PolarEmitter") {
    const [radius, theta, phi] = layer.polar.map((span, i) =>
      layer.polarStep ? span[0] + index * layer.polarStep[i] : between(random, span));
    const planar = radius * Math.sin(theta * RAD);
    const x = planar * Math.cos(phi * RAD);
    const y = planar * Math.sin(phi * RAD);
    const z = radius * Math.cos(theta * RAD);
    return new THREE.Vector3(x, layer.flipPolar ? z : y, layer.flipPolar ? y : z);
  }
  return new THREE.Vector3();
}

function emissionVelocity(layer, random) {
  if (layer.overrideVelocity) return vectors(random, ...layer.overrideVelocity);
  const axis = new THREE.Vector3(...layer.direction).normalize();
  const speed = between(random, layer.velocity);
  if (!layer.spread || axis.lengthSq() === 0) return axis.multiplyScalar(speed);
  const elevation = between(random, [Math.cos(layer.spread * RAD), 1]);
  const angle = random() * TAU;
  const extent = Math.sqrt(Math.max(0, 1 - elevation * elevation));
  return new THREE.Vector3(Math.cos(angle) * extent, elevation, Math.sin(angle) * extent)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, axis)).multiplyScalar(speed);
}

function blending(material, blend) {
  if (blend === "replace") material.blending = THREE.NoBlending;
  else if (blend === "src_alpha one") material.blending = THREE.AdditiveBlending;
  else if (blend === "add" || blend === "colour_blend" || blend.endsWith("one_minus_src_colour")) {
    material.blending = THREE.CustomBlending;
    material.blendSrc = blend === "colour_blend" ? THREE.SrcColorFactor
      : blend.startsWith("zero ") ? THREE.ZeroFactor : THREE.OneFactor;
    material.blendDst = blend === "add" ? THREE.OneFactor : THREE.OneMinusSrcColorFactor;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
  }
}

function makeMaterial(entry) {
  const { map, second, layer } = entry;
  const m = new THREE.MeshBasicMaterial({
    map, side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false,
    toneMapped: false, forceSinglePass: true,
  });
  blending(m, layer.blend);
  const flags = [second ? 1 : 0, layer.trail ? 1 : 0, layer.blend === "add" ? 1 : 0].join("");
  if (flags !== "000") {
    m.onBeforeCompile = (shader) => {
      let code = ["#include <map_fragment>"];
      if (second) {
        shader.uniforms.ldSecond = { value: second };
        shader.uniforms.ldScroll = entry.scroll;
        shader.fragmentShader = "uniform sampler2D ldSecond;\nuniform vec2 ldScroll;\n" + shader.fragmentShader;
        code.push("diffuseColor.rgb *= texture2D(ldSecond, vMapUv + ldScroll).rgb;");
      }
      if (layer.trail) {
        shader.uniforms.ldEnds = { value: new THREE.Vector2(layer.trail.tail_alpha, layer.trail.head_alpha) };
        shader.fragmentShader = "uniform vec2 ldEnds;\n" + shader.fragmentShader;
        code.push("diffuseColor.a *= mix(ldEnds.x, ldEnds.y, vMapUv.y);");
      }
      if (layer.blend === "add") code.push("diffuseColor.rgb *= sampledDiffuseColor.a;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", code.join("\n"));
      if (layer.trail && layer.blend === "add") {
        shader.fragmentShader = shader.fragmentShader.replace(
          "diffuseColor.rgb *= sampledDiffuseColor.a;",
          "diffuseColor.rgb *= sampledDiffuseColor.a * mix(ldEnds.x, ldEnds.y, vMapUv.y);",
        );
      }
    };
    m.customProgramCacheKey = () => "ld-weapon-fx-" + flags;
  }
  return m;
}

function atlas(entry, roll, phase) {
  const { layer, map } = entry;
  let rows = 1, columns = 1, tile = 0;
  if (layer.atlas) {
    ({ rows, columns } = layer.atlas);
    tile = Math.min(rows * columns - 1, Math.floor(cycle(phase, layer.atlas.repeat) * rows * columns));
  }
  map.repeat.set(1 / (columns * layer.uvScale[0]), 1 / (rows * layer.uvScale[1]));
  map.offset.set((tile % columns + 0.5) / columns - 0.5, 0.5 - (Math.floor(tile / columns) + 0.5) / rows);
  map.rotation = layer.uvRotation ? roll : 0;
  map.updateMatrix();
}

export async function loadFxBank(definitions, names, loadModel, basePath) {
  const images = new Map();
  const geometry = new Map();
  const templates = new Map();
  const loader = new THREE.TextureLoader();

  const loadImage = (file) => {
    if (!images.has(file)) images.set(file, loader.loadAsync(basePath + file).then((image) => {
      image.colorSpace = THREE.SRGBColorSpace;
      return image;
    }));
    return images.get(file);
  };
  const loadMesh = (file) => {
    if (!geometry.has(file)) geometry.set(file, loadModel(file));
    return geometry.get(file);
  };
  for (const name of new Set(names)) {
    const definition = definitions[name];
    if (!definition) throw new Error("Missing native effect " + name);
    const layers = await Promise.all(definition.layers.map(async (layer) => {
      const map = (await loadImage(layer.texture)).clone();
      map.center.set(0.5, 0.5);
      map.flipY = !layer.geometry;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.needsUpdate = true;
      const second = layer.secondTexture ? (await loadImage(layer.secondTexture.file)).clone() : null;
      if (second) {
        second.wrapS = second.wrapT = THREE.RepeatWrapping;
        second.flipY = map.flipY;
        second.needsUpdate = true;
      }
      const model = layer.geometry ? await loadMesh(layer.geometry.file) : null;
      const mover = layer.revoluMove;
      const motion = mover ? {
        radiusStart: Number(mover.radius_increment_scale0),
        radiusEnd: Number(mover.radius_increment_scale1),
        velocities: [0, 1, 2].map(index => mover["move_velocity_point" + index].trim().split(/\s+/).map(Number)),
      } : undefined;
      const revolutionAxis = layer.revolution ? new THREE.Vector3(...layer.revolution.axis).normalize() : undefined;
      return { layer, map, second, model, motion, revolutionAxis };
    }));
    templates.set(name, { duration: definition.duration, layers });
  }
  return {
    templates,
    dispose() {
      for (const entry of templates.values()) for (const layer of entry.layers) {
        layer.map.dispose();
        layer.second?.dispose();
      }
      for (const image of images.values()) void image.then((t) => t.dispose());
    },
  };
}


const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const batchRight = new THREE.Vector3();
const batchUp = new THREE.Vector3();
const batchUV = new THREE.Matrix3();
const cameraRotation = new THREE.Quaternion();
const spinAxis = new THREE.Quaternion();
const planeNormal = new THREE.Vector3(0, 0, 1);
const particleColor = new THREE.Color();

function makeBillboardBatch(entry, group) {
  const { layer } = entry;
  const capacity = Math.max(1, Math.min(layer.quota, Math.ceil(layer.rate * layer.lifetime[1]) + 2));
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new THREE.BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(THREE.DynamicDrawUsage);
  const indices = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++) {
    const vertex = i * 4;
    indices.set([vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("color", colors);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setDrawRange(0, 0);
  const material = makeMaterial(entry);
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "weapon-skin-billboards";
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);
  const [xAnchor, yAnchor] = CENTERS[layer.anchor] ?? CENTERS.center;
  let count = 0;

  function push(position, rotation, width, height, roll, phase, color, opacity) {
    if (count >= capacity || width <= 0 || height <= 0 || opacity <= 0) return;
    batchRight.set(width, 0, 0).applyQuaternion(rotation);
    batchUp.set(0, height, 0).applyQuaternion(rotation);
    const { rows = 1, columns = 1, repeat = 1 } = layer.atlas ?? {};
    const tile = Math.min(rows * columns - 1, Math.floor(cycle(phase, repeat) * rows * columns));
    batchUV.setUvTransform(
      (tile % columns + 0.5) / columns - 0.5,
      0.5 - (Math.floor(tile / columns) + 0.5) / rows,
      1 / (columns * layer.uvScale[0]), 1 / (rows * layer.uvScale[1]),
      layer.uvRotation ? roll : 0, 0.5, 0.5,
    );
    const t = batchUV.elements;
    for (let i = 0; i < 4; i++) {
      const [u, v] = CORNERS[i];
      const x = u - xAnchor, y = v - yAnchor;
      const vertex = count * 4 + i;
      positions.setXYZ(vertex, position.x + batchRight.x * x + batchUp.x * y,
        position.y + batchRight.y * x + batchUp.y * y, position.z + batchRight.z * x + batchUp.z * y);
      uv.setXY(vertex, t[0] * u + t[3] * v + t[6], t[1] * u + t[4] * v + t[7]);
      colors.setXYZW(vertex, color.r, color.g, color.b, opacity);
    }
    count++;
  }

  function flush() {
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count * 6);
    if (count) for (const attribute of [positions, uv, colors]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * 4 * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    count = 0;
  }

  return {
    push, flush,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

function planeRotation(layer, position, velocity, camera, roll, anchorRotation) {
  if (layer.mode === "point") orientation.copy(cameraRotation);
  else {
    y.set(...layer.normal);
    if (layer.mode === "oriented_self" && velocity.lengthSq() > 0.00001) y.copy(velocity);
    y.normalize().applyQuaternion(anchorRotation);
    if (layer.mode.startsWith("perpendicular")) {
      z.copy(y);
      y.set(...layer.up).normalize().applyQuaternion(anchorRotation);
    } else z.copy(camera.position).sub(position).normalize();
    side.crossVectors(y, z).normalize();
    if (side.lengthSq() < 0.00001) side.set(1, 0, 0);
    z.crossVectors(side, y).normalize();
    orientation.setFromRotationMatrix(basis.makeBasis(side, y, z));
  }
  if (!layer.uvRotation && roll) orientation.multiply(spinAxis.setFromAxisAngle(planeNormal, roll));
  return orientation;
}


function makeTrail(count) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 6);
  const uv = new Float32Array(count * 4);
  const indices = [];
  for (let i = 0; i < count; i++) {
    uv.set([0, i / (count - 1), 1, i / (count - 1)], i * 4);
    if (i) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  return { geometry, count, history: [], sampleAt: 0 };
}

function birth(state, at, group, index) {
  const { entry, random, matrix } = state;
  const { layer, model } = entry;
  const material = state.batch ? undefined : makeMaterial(entry);
  let root, mixer, trail;
  if (model) {
    root = cloneSkinned(model.scene);
    root.traverse((node) => {
      if (node.isMesh) node.material = material;
    });
    const config = layer.meshAnimation;
    const clip = THREE.AnimationClip.findByName(model.animations, layer.geometry.animation || "");
    if (config && clip) {
      mixer = new THREE.AnimationMixer(root);
      const action = mixer.clipAction(clip).play();
      action.timeScale = config.speed;
      if (!config.loop) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
    }
  } else if (layer.trail) {
    trail = makeTrail(Math.max(2, layer.trail.element_count));
    root = new THREE.Mesh(trail.geometry, material);
    root.frustumCulled = false;
  }
  if (root) group.add(root);
  const width = between(random, layer.size[0]);
  const height = layer.uniformSize ? width : between(random, layer.size[1]);
  const origin = emissionOrigin(layer, random, index).add(new THREE.Vector3(...layer.origin));
  const revolution = layer.revolution;
  const particle = {
    root, material, mixer, trail, origin, born: at, roll: 0, phase: 0,
    spawn: layer.local ? null : { matrix: matrix.clone(), rotation: state.rotation.clone(), scale: state.scale.clone() },
    life: Math.max(0.001, between(random, layer.lifetime)), velocity: emissionVelocity(layer, random),
    orientation: layer.rotation.map((span) => between(random, span) * RAD),
    spin: layer.spin.map((span) => between(random, span) * RAD),
    size: [width, height, width], age: 0, point: origin.clone(), world: new THREE.Vector3(),
    fixedCenter: revolution ? vectors(random, revolution.center, revolution.centerMax ?? revolution.center) : null,
    initialColor: layer.colorRange[0].map((a, i) => between(random, [a, layer.colorRange[1][i]])),
  };
  root?.traverse((node) => {
    if (node.isMesh) node.onBeforeRender = () => atlas(entry, particle.roll, particle.phase);
  });
  return particle;
}

function freeParticle(p) {
  p.mixer?.stopAllAction();
  p.mixer?.uncacheRoot(p.root);
  p.root?.traverse((obj) => {
    if (obj.isSkinnedMesh) obj.skeleton.dispose();
  });
  p.root?.removeFromParent();
  p.material?.dispose();
  p.trail?.geometry.dispose();
}

const anchorPos = new THREE.Vector3();
const orientation = new THREE.Quaternion();
const side = new THREE.Vector3();
const y = new THREE.Vector3();
const z = new THREE.Vector3();
const direction = new THREE.Vector3();
const basis = new THREE.Matrix4();
const euler = new THREE.Euler(0, 0, 0, "YXZ");

function advance(p, entry, age, random) {
  const { layer, motion, revolutionAxis } = entry;
  if (!layer.revolution && !motion && !layer.randomAcceleration) {
    p.point.copy(p.origin).addScaledVector(p.velocity, age).addScaledVector(direction.set(...layer.acceleration), age * age / 2);
    return;
  }
  // Keep native 60 Hz steps in normal playback and bound recovery after a late join or a suspended tab.
  const stepSize = Math.max(1 / 60, (age - p.age) / 60);
  while (p.age < age - 0.000001) {
    const step = Math.min(age - p.age, stepSize);
    p.age += step;
    const phase = p.age / p.life;
    if (layer.revolution) {
      const rev = layer.revolution;
      const rate = value(rev.curve, cycle(phase, rev.repeat), 1, rev.rate);
      const radial = p.point.sub(p.fixedCenter);
      direction.copy(radial).normalize();
      radial.applyAxisAngle(revolutionAxis, rev.speed * RAD * step).addScaledVector(direction, rate * step).add(p.fixedCenter);
      continue;
    }
    direction.set(...layer.acceleration);
    if (layer.randomAcceleration) {
      const [a, b] = layer.randomAcceleration;
      direction.x += between(random, [a[0], b[0]]);
      direction.y += between(random, [a[1], b[1]]);
      direction.z += between(random, [a[2], b[2]]);
    }
    p.velocity.addScaledVector(direction, step);
    p.point.addScaledVector(p.velocity, step);
    if (motion) {
      const rate = THREE.MathUtils.lerp(motion.radiusStart, motion.radiusEnd, phase);
      direction.set(p.point.x, 0, p.point.z).normalize();
      p.point.addScaledVector(direction, rate * step);
      const segment = Number(phase >= 0.5);
      const a = motion.velocities[segment];
      const b = motion.velocities[segment + 1];
      const progress = (phase * 2) % 1;
      direction.set(THREE.MathUtils.lerp(a[0], b[0], progress), THREE.MathUtils.lerp(a[1], b[1], progress),
        THREE.MathUtils.lerp(a[2], b[2], progress));
      p.point.addScaledVector(direction, step);
    }
  }
}

function paintTrail(p, camera, fx, age, width, localMatrix) {
  const { trail, world } = p;
  if (age - trail.sampleAt >= 0.025 || !trail.history.length) {
    trail.history.push((localMatrix ? p.point : world).clone());
    trail.sampleAt = age;
    if (trail.history.length > trail.count) trail.history.shift();
  }
  const positions = trail.geometry.attributes.position;
  const uv = trail.geometry.attributes.uv;
  const history = localMatrix ? trail.history.map((v) => v.clone().applyMatrix4(localMatrix)) : trail.history;
  for (let i = 0; i < history.length; i++) {
    const center = history[i];
    direction.copy(history[Math.min(history.length - 1, i + 1)]).sub(history[Math.max(0, i - 1)]);
    side.crossVectors(direction, z.copy(camera.position).sub(center)).normalize();
    const progress = i / Math.max(1, history.length - 1);
    const size = width * 0.5 * THREE.MathUtils.lerp(fx.tail_width_scale, fx.head_width_scale, progress);
    positions.setXYZ(i * 2, center.x + side.x * size, center.y + side.y * size, center.z + side.z * size);
    positions.setXYZ(i * 2 + 1, center.x - side.x * size, center.y - side.y * size, center.z - side.z * size);
    uv.setXY(i * 2, 0, progress);
    uv.setXY(i * 2 + 1, 1, progress);
  }
  positions.needsUpdate = uv.needsUpdate = true;
  trail.geometry.setDrawRange(0, Math.max(0, (history.length - 1) * 6));
}

function paint(p, state, now, camera) {
  const { entry, random, batch } = state;
  const { layer } = entry;
  const age = now - p.born;
  const phase = age / p.life;
  advance(p, entry, age, random);
  const { matrix, rotation, scale } = p.spawn ?? state;
  p.world.copy(p.point).applyMatrix4(matrix);
  const root = p.root;
  const roll = p.orientation[2] + p.spin[2] * age;
  const colorPhase = cycle(phase, layer.colorRepeat);
  const scalePhase = cycle(phase, layer.scaleRepeat);
  const base = layer.colors.length ? layer.color : p.initialColor;
  let opacity = layer.opacity * value(layer.colors, colorPhase, 4, base[3]);
  opacity *= layer.fadeIn ? Math.min(1, age / layer.fadeIn) : 1;
  const tint = particleColor.setRGB(value(layer.colors, colorPhase, 1, base[0]),
    value(layer.colors, colorPhase, 2, base[1]),
    value(layer.colors, colorPhase, 3, base[2]), THREE.SRGBColorSpace)
    .multiplyScalar(layer.gain * (layer.blend === "add" || layer.blend === "one one_minus_src_colour" ? opacity : 1));
  const width = Math.max(0, p.size[0] * value(layer.scale, scalePhase, 1, 1) + layer.scaleRate[0] * age) * scale.x;
  const height = Math.max(0, p.size[1] * value(layer.scale, scalePhase, 2, 1) + layer.scaleRate[1] * age) * scale.y;
  if (batch) {
    batch.push(p.world, planeRotation(layer, p.world, p.velocity, camera, roll, rotation),
      width, height, roll, phase, tint, Math.min(1, opacity));
    return;
  }
  p.material.color.copy(tint);
  p.material.opacity = Math.min(1, opacity);
  if (p.trail) paintTrail(p, camera, layer.trail, age, width, layer.local ? matrix : null);
  else {
    const depth = Math.max(0, p.size[2] * value(layer.scale, scalePhase, 3, 1) + layer.scaleRate[2] * age) * scale.z;
    root.position.copy(p.world);
    root.scale.set(width, height, depth);
    euler.set(p.orientation[0] + p.spin[0] * age, p.orientation[1] + p.spin[1] * age, roll);
    root.quaternion.copy(rotation).multiply(orientation.setFromEuler(euler));
  }
  p.roll = roll;
  p.phase = phase;
  p.mixer?.setTime(age);
}

function newState(template, anchor, group, duration, start, seed) {
  const entry = { ...template, scroll: { value: new THREE.Vector2() } };
  const { layer } = entry;
  const random = seeded(seed);
  const period = between(random, layer.emissionWindow);
  const delay = between(random, layer.repeatDelay);
  const stop = Math.min(duration > 0 ? start + duration : Infinity,
    layer.limit > 0 ? start + layer.at + layer.limit : Infinity);
  const firstBirth = start + layer.at;
  return {
    entry, anchor, random, period, delay, stop, next: firstBirth,
    batch: layer.trail || entry.model ? undefined : makeBillboardBatch(entry, group),
    windowEnd: period > 0 ? firstBirth + period : Infinity,
    matrix: new THREE.Matrix4(), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(), index: 0, particles: [],
    placement: new THREE.Matrix4().compose(new THREE.Vector3(...layer.offset),
      new THREE.Quaternion(...layer.placementRotation).normalize(), new THREE.Vector3(1, 1, 1)),
  };
}

export function createWeaponFx(bank, parent, bindings, name = "Native weapon effects") {
  const group = new THREE.Group();
  group.name = name;
  group.matrixAutoUpdate = false;
  parent.add(group);
  const states = [];
  const anchors = new Set();
  for (const { effect, anchor, tag, start = 0 } of bindings) {
    const template = bank.templates.get(effect);
    if (!anchor || !template) throw new Error("Invalid native effect attachment " + effect);
    anchors.add(anchor);
    for (const [i, entry] of template.layers.entries()) {
      states.push(newState(entry, anchor, group, template.duration, start, effect + "|" + tag + "|" + i));
    }
  }
  return {
    setVisible(visible) {
      group.visible = visible;
    },
    update(now, camera) {
      parent.updateWorldMatrix(true, false);
      camera.getWorldQuaternion(cameraRotation);
      // Keep particles in world space while inheriting the equipped model's visibility.
      group.matrix.copy(parent.matrixWorld).invert();
      group.matrixWorldNeedsUpdate = true;
      for (const anchor of anchors) anchor.updateWorldMatrix(true, false);
      for (const state of states) {
        const { layer } = state.entry;
        state.matrix.multiplyMatrices(state.anchor.matrixWorld, state.placement);
        state.matrix.decompose(anchorPos, state.rotation, state.scale);
        for (let i = state.particles.length - 1; i >= 0; i--) {
          const p = state.particles[i];
          if (now - p.born >= p.life || now >= state.stop) {
            freeParticle(p);
            state.particles[i] = state.particles.at(-1);
            state.particles.pop();
          }
        }
        const cadence = layer.rate > 0 ? 1 / layer.rate : Infinity;
        if (cadence !== Infinity) while (state.next <= now && state.next < state.stop) {
          if (state.next >= state.windowEnd) {
            state.next = state.delay > 0 ? state.windowEnd + state.delay : Infinity;
            state.windowEnd = state.next + state.period;
            continue;
          }
          const cutoff = state.particles.length >= layer.quota ? now : now - layer.lifetime[1];
          if (state.next <= cutoff) {
            // Skip emissions that would be discarded, including when a viewer joins mid-showcase.
            const until = Math.min(cutoff, state.windowEnd, state.stop);
            state.next += (Math.floor((until - state.next) / cadence) + 1) * cadence;
            continue;
          }
          state.particles.push(birth(state, state.next, group, state.index++));
          state.next += cadence;
        }
        if (layer.secondTexture) {
          const { scroll, speed } = layer.secondTexture;
          state.entry.scroll.value.set(scroll[0] + speed[0] * now, scroll[1] + speed[1] * now);
        }
        for (const particle of state.particles) paint(particle, state, now, camera);
        state.batch?.flush();
      }
    },
    count() { return states.reduce((number, state) => number + state.particles.length, 0); },
    dispose() {
      for (const state of states) {
        for (const particle of state.particles) freeParticle(particle);
        state.batch?.dispose();
      }
      group.removeFromParent();
    },
  };
}
