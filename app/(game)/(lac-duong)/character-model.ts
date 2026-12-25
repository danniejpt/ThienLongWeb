import * as THREE from "three";
import appearanceClient from "@/lib/luoyang-appearance-services.generated.json";
import { HAIR_COLORS, type HairColor, type LuoyangAppearance } from "@/lib/luoyang-character";

type Pose = [number[], number[], number[]];
export type ActionSourcePose = Readonly<Record<string, Pose>>;

const additiveHairMaterials = new Set(appearanceClient.additiveHairMaterials);
const dyeUniforms = new WeakMap<THREE.MeshStandardMaterial, { value: THREE.Vector4 }>();

function setHairDye(material: THREE.MeshStandardMaterial, color: LuoyangAppearance["hairColor"]) {
  let dye = dyeUniforms.get(material);
  if (!dye) {
    if (color === "natural") return;
    dye = { value: new THREE.Vector4() };
    dyeUniforms.set(material, dye);
    const tint = dye;
    material.onBeforeCompile = shader => {
      shader.uniforms.hairDye = tint;
      shader.fragmentShader = "uniform vec4 hairDye;\n" + shader.fragmentShader
        .replace("#include <map_fragment>", `
          #include <map_fragment>
          if (hairDye.a == 1.0) {
            float shade = sqrt(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
            float range = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))
              - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float strength = 1.0 - smoothstep(0.04, 0.21, range);
            diffuseColor.rgb = mix(diffuseColor.rgb, hairDye.rgb * (0.28 + 0.72 * shade), strength);
          }
        `)
        .replace("#include <opaque_fragment>", `
          if (hairDye.a == 3.0) {
            outgoingLight += diffuseColor.rgb * sRGBTransferEOTF(vec4(hairDye.rgb, 1.0)).rgb;
          }
          #include <opaque_fragment>
        `)
        .replace("#include <tonemapping_fragment>", `
          #include <tonemapping_fragment>
          if (hairDye.a == 2.0) {
            vec3 textureColor = sRGBTransferOETF(diffuseColor).rgb;
            vec3 added = min(textureColor + hairDye.rgb, vec3(1.0));
            gl_FragColor.rgb = sRGBTransferEOTF(vec4(added, 1.0)).rgb;
          }
        `);
    };
    material.customProgramCacheKey = () => "luoyang-hair-dye";
    material.needsUpdate = true;
  }
  const custom = color.startsWith("#");
  const tint = new THREE.Color().setStyle(HAIR_COLORS[color as HairColor]?.hex ?? color,
    custom ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace);
  const mode = custom ? (additiveHairMaterials.has(material.name) ? 2 : 3) : Number(color !== "natural");
  dye.value.set(tint.r, tint.g, tint.b, mode);
}

export function applyHairColor(root: THREE.Object3D, color: LuoyangAppearance["hairColor"]) {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !object.userData.tintHair) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshStandardMaterial) setHairDye(material, color);
    }
  });
}

export function playerJoint(root: THREE.Object3D, name: string) {
  const femaleName = name === "Bone02_m" ? "Bone08_mirror01"
    : name === "Bone02_m_mirror01" ? "Bone08" : name.replace(/^m_/, "w_");
  return root.getObjectByName(name) ?? root.getObjectByName(femaleName);
}

export function fitPlayerActions(root: THREE.Object3D, clips: THREE.AnimationClip[], sourcePose?: ActionSourcePose) {
  if (!sourcePose) return clips;
  const value = new THREE.Quaternion();
  const alignment = new THREE.Quaternion();

  return clips.map(clip => {
    const tracks = clip.tracks.flatMap(track => {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
      const source = sourcePose[nodeName];
      const target = playerJoint(root, nodeName);
      if (!source || !target || !(target instanceof THREE.Bone)) return [];
      const bound = track.clone();
      bound.name = target.name + "." + propertyName;
      const keyframes = bound.values;
      const [position, rotation, scale] = source;

      if (propertyName === "quaternion") {
        alignment.fromArray(rotation).invert().premultiply(target.quaternion).normalize();
        for (let i = 0; i < keyframes.length; i += 4) {
          value.fromArray(keyframes, i).premultiply(alignment).normalize().toArray(keyframes, i);
        }
      } else if (propertyName === "position") {
        for (let i = 0; i < keyframes.length; i++) keyframes[i] += target.position.getComponent(i % 3) - position[i % 3];
      } else if (propertyName === "scale") {
        for (let i = 0; i < keyframes.length; i++) keyframes[i] *= target.scale.getComponent(i % 3) / scale[i % 3];
      }
      return [bound];
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
  });
}
