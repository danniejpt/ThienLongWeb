import { MeshBasicMaterial, type Object3D, type Skeleton, type SkinnedMesh, type Texture } from "three";
import { GLTFLoader, type GLTF, type GLTFLoaderPlugin, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "./client-assets";
import { createBatchedGltfLoader } from "./gltf-batches";

export const PET_TEXTURES_PER_FRAME = 4;

type ModelEntry = {
  users: number;
  request: AbortController;
  ready: Promise<GLTF>;
  model?: GLTF;
};

const models = new Map<string, ModelEntry>();
const textureOwners = new WeakMap<GLTF, { disposed: boolean; textures: Set<Texture> }>();
export type LoadPetTexture = (index: number) => Promise<Texture>;

function particleTemplates(parser: GLTFParser): GLTFLoaderPlugin {
  const { asset, nodes, meshes } = parser.json as {
    asset: { extras?: { mountParticles?: readonly { mesh?: string }[] } };
    nodes: readonly { name?: string; mesh?: number }[];
    meshes: readonly { primitives: readonly { material?: number }[] }[];
  };
  const templateNames = new Set<string>();
  for (const { mesh } of asset.extras?.mountParticles ?? []) if (mesh) templateNames.add(mesh);
  const name = "PetParticleTemplates";
  if (!templateNames.size) return { name };
  const templateMaterials = new Set<number>();
  const renderedMaterials = new Set<number>();
  for (const node of nodes) {
    if (node.mesh === undefined) continue;
    const materials = node.name && templateNames.has(node.name) ? templateMaterials : renderedMaterials;
    for (const primitive of meshes[node.mesh].primitives) {
      if (primitive.material !== undefined) materials.add(primitive.material);
    }
  }
  // Particle mesh templates contribute only geometry. Their real material is built for the active effect.
  let unused: MeshBasicMaterial | undefined;
  return {
    name,
    loadMaterial(index) {
      return templateMaterials.has(index) && !renderedMaterials.has(index)
        ? Promise.resolve(unused ??= new MeshBasicMaterial({ visible: false })) : null;
    },
    afterRoot({ scene }) {
      scene.traverse(object => { if (templateNames.has(object.name)) object.visible = false; });
      return null;
    },
  };
}

async function loadModel(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Pet model request failed (${response.status})`);
  const packed = url.endsWith(".glb.gz");
  const data = await (packed && response.body
    ? new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
    : response.arrayBuffer());
  signal.throwIfAborted();
  const loader = packed ? createBatchedGltfLoader(signal).register(particleTemplates) : new GLTFLoader();
  return loader.parseAsync(data, new URL(".", new URL(url, location.href)).href);
}

export function retainPetModel(url: string) {
  const entry = models.get(url) ?? createEntry(url);
  entry.users++;
  let released = false;
  return {
    ready: entry.ready,
    release() {
      if (released) return;
      released = true;
      if (--entry.users) return;
      if (models.get(url) === entry) models.delete(url);
      entry.request.abort();
      if (entry.model) {
        const owner = textureOwners.get(entry.model);
        if (owner) owner.disposed = true;
        disposeScene(entry.model.scene, owner ? [...owner.textures] : []);
      }
    },
  };
}

function createEntry(url: string) {
  const request = new AbortController();
  const entry: ModelEntry = { users: 0, request, ready: loadModel(url, request.signal) };
  models.set(url, entry);
  void entry.ready.then(model => {
    if (request.signal.aborted) disposeScene(model.scene);
    else {
      entry.model = model;
      textureOwners.set(model, { disposed: false, textures: new Set() });
    }
  }, () => {
    if (models.get(url) === entry) models.delete(url);
  });
  return entry;
}

export function loadPetEffectTexture(model: GLTF, index: number): Promise<Texture> {
  const owner = textureOwners.get(model);
  if (!owner || owner.disposed) return Promise.reject(new DOMException("Pet model released", "AbortError"));
  return (model.parser.getDependency("texture", index) as Promise<Texture>).then(texture => {
    if (owner.disposed) {
      if (!owner.textures.has(texture)) {
        owner.textures.add(texture);
        texture.dispose();
        if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
      }
      throw new DOMException("Pet model released", "AbortError");
    }
    owner.textures.add(texture);
    // The source owns the image. Each effect controls its own sampling and UV transform.
    return texture.clone();
  });
}

export function disposePetRig(model: Object3D) {
  // Each clone owns its skeletons. Its materials, geometry and textures belong to the model entry.
  const skeletons = new Set<Skeleton>();
  model.traverse(object => {
    const mesh = object as Partial<SkinnedMesh>;
    if (mesh.isSkinnedMesh && mesh.skeleton) skeletons.add(mesh.skeleton);
  });
  for (const skeleton of skeletons) skeleton.dispose();
}
