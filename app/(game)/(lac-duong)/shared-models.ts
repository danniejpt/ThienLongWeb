import { Mesh, SkinnedMesh, Sprite, Texture, type Group, type Material, type Object3D, type Skeleton } from "three";
import { GLTFLoader, type GLTF, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

/** Models that nobody wears any more, kept for the next player who does. */
const MAX_IDLE_MODELS = 16;

/** Geometry, textures and images that belong to a shared model. Whoever borrows them must not free them. */
const borrowed = new WeakSet<object>();
const leases = new WeakMap<Object3D, () => void>();

export const isBorrowed = (item: object) => borrowed.has(item);

/** Takes the lease that ends with this object, so that it can be ended once everything else is freed. */
export function takeLease(root: Object3D) {
  const release = leases.get(root);
  leases.delete(root);
  return release;
}

/** Makes the lease of a borrowed model end with another object, which took over its meshes. */
export function moveLease(from: Object3D, to: Object3D) {
  const release = takeLease(from);
  if (release) leases.set(to, release);
}

export function closeImage(texture: Texture) {
  const image: unknown = texture.image;
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap && !borrowed.has(image)) image.close();
}

export function materialTextures(root: Object3D, textures = new Set<Texture>()) {
  root.traverse(object => {
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  return textures;
}

type Entry = { users: number; ready: Promise<GLTF>; model?: GLTF; textures: Set<Texture> };

/** Another view of the same image. It uploads only when its settings differ from the ones already on the graphics card. */
function shareTexture(texture: Texture) {
  const { source } = texture;
  const { version } = source;
  const copy = texture.clone();
  // Cloning marks the image itself as changed, which would upload it again for every player.
  source.version = version;
  return Object.defineProperty(copy, "needsUpdate", { set(this: Texture, value: boolean) { if (value) this.version++; } });
}

async function fetchModel(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Thiếu tài nguyên local " + url);
  return new GLTFLoader().parseAsync(await response.arrayBuffer(), url.slice(0, url.lastIndexOf("/") + 1));
}

export type ModelStore = ReturnType<typeof createModelStore>;

/**
 * Loads each model file once, however many players wear it. Every borrower gets its own bones and materials,
 * over the same geometry and textures. `disposeScene` on the borrowed scene hands it back.
 */
export function createModelStore(read: (url: string, signal: AbortSignal) => Promise<GLTF> = fetchModel, maxIdle = MAX_IDLE_MODELS) {
  const controller = new AbortController();
  const entries = new Map<string, Entry>();
  const details = new Map<string, Promise<unknown>>();

  function keep(entry: Entry, texture: Texture) {
    entry.textures.add(texture);
    borrowed.add(texture);
    if (texture.image) borrowed.add(texture.image as object);
  }

  function free({ model, textures }: Entry) {
    if (!model) return;
    const skeletons = new Set<Skeleton>();
    model.scene.traverse(object => {
      if (object instanceof SkinnedMesh) skeletons.add(object.skeleton);
      if (!(object instanceof Mesh)) return;
      borrowed.delete(object.geometry);
      object.geometry.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
    });
    for (const skeleton of skeletons) skeleton.dispose();
    for (const texture of textures) {
      borrowed.delete(texture);
      if (texture.image) borrowed.delete(texture.image as object);
      texture.dispose();
      closeImage(texture);
    }
  }

  function trim() {
    const idle = [...entries].filter(([, entry]) => !entry.users && entry.model);
    for (const [url, entry] of idle.slice(0, Math.max(0, idle.length - maxIdle))) {
      entries.delete(url);
      free(entry);
    }
  }

  function release(url: string, entry: Entry) {
    entry.users--;
    if (controller.signal.aborted) {
      if (!entry.users) free(entry);
    } else if (!entry.users && entries.get(url) === entry) {
      // The most recently used models stay the longest.
      entries.delete(url);
      entries.set(url, entry);
      trim();
    }
  }

  function open(url: string) {
    const entry: Entry = { users: 0, ready: read(url, controller.signal), textures: new Set() };
    entries.set(url, entry);
    entry.ready = entry.ready.then(model => {
      entry.model = model;
      model.scene.traverse(object => { if (object instanceof Mesh) borrowed.add(object.geometry); });
      for (const texture of materialTextures(model.scene)) keep(entry, texture);
      return model;
    }, error => {
      if (entries.get(url) === entry) entries.delete(url);
      throw error;
    });
    return entry;
  }

  function borrow(url: string, entry: Entry, model: GLTF): GLTF {
    const scene = clone(model.scene) as Group;
    const materials = new Map<Material, Material>();
    const own = (material: Material) => {
      let copy = materials.get(material);
      if (!copy) materials.set(material, copy = material.clone());
      return copy;
    };
    scene.traverse(object => {
      if (object instanceof Mesh) object.material = Array.isArray(object.material) ? object.material.map(own) : own(object.material);
    });
    leases.set(scene, () => release(url, entry));
    const parser = Object.create(model.parser ?? null, {
      getDependency: {
        async value(type: string, index: number) {
          const result: unknown = await model.parser.getDependency(type, index);
          if (!(result instanceof Texture)) return result;
          keep(entry, result);
          return shareTexture(result);
        },
      },
    }) as GLTFParser;
    return { ...model, scene, scenes: [scene], parser };
  }

  return {
    async load(url: string, signal: AbortSignal): Promise<GLTF> {
      signal.throwIfAborted();
      controller.signal.throwIfAborted();
      const entry = entries.get(url) ?? open(url);
      entry.users++;
      try {
        const model = await entry.ready;
        signal.throwIfAborted();
        controller.signal.throwIfAborted();
        return borrow(url, entry, model);
      } catch (error) {
        release(url, entry);
        throw error;
      }
    },
    async json<T extends object>(url: string): Promise<T> {
      let request = details.get(url);
      if (!request) {
        request = fetch(url, { signal: controller.signal }).then(response => {
          if (!response.ok) throw new Error("Thiếu tài nguyên local " + url);
          return response.json() as Promise<unknown>;
        });
        details.set(url, request);
        request.catch(() => details.delete(url));
      }
      return { ...await request as T };
    },
    dispose() {
      controller.abort();
      for (const entry of entries.values()) if (!entry.users) free(entry);
      entries.clear();
      details.clear();
    },
  };
}
