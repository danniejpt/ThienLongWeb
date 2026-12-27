import assert from "node:assert/strict";
import test from "node:test";
import { Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh, Texture } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { disposeScene } from "../app/(game)/(lac-duong)/client-assets";
import { createModelWarmup } from "../app/(game)/(lac-duong)/model-warmup";
import { createModelStore, moveLease } from "../app/(game)/(lac-duong)/shared-models";

function model() {
  const map = new Texture({ width: 4, height: 4 } as unknown as HTMLImageElement);
  const flow = new Texture({ width: 4, height: 4 } as unknown as HTMLImageElement);
  const bone = new Bone();
  const body = new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial({ map }));
  const scene = new Group().add(bone, body);
  body.bind(new Skeleton([bone]));
  const freed: string[] = [];
  body.geometry.addEventListener("dispose", () => freed.push("geometry"));
  map.addEventListener("dispose", () => freed.push("map"));
  flow.addEventListener("dispose", () => freed.push("flow"));
  const gltf = { scene, scenes: [scene], animations: [], parser: { getDependency: async () => flow } } as unknown as GLTF;
  return { gltf, map, flow, body, freed };
}

const skinOf = (scene: Object3D) => scene.children.find(child => child instanceof SkinnedMesh) as SkinnedMesh<BoxGeometry, MeshStandardMaterial>;

test("players in the same clothes read the file once and keep their own bones and materials", async () => {
  const source = model();
  let reads = 0;
  const store = createModelStore(async () => { reads++; return source.gltf; }, 0);
  const { signal } = new AbortController();
  const [first, second] = await Promise.all([store.load("a.glb", signal), store.load("a.glb", signal)]);
  const one = skinOf(first.scene), two = skinOf(second.scene);
  assert.equal(reads, 1);
  assert.equal(one.geometry, two.geometry);
  assert.equal(one.material.map, two.material.map);
  assert.notEqual(one.material, two.material);
  assert.notEqual(one.skeleton.bones[0], two.skeleton.bones[0]);

  disposeScene(first.scene);
  disposeScene(first.scene);
  assert.deepEqual(source.freed, [], "the other player still wears it");
  disposeScene(new Group().add(second.scene));
  assert.deepEqual(source.freed.sort(), ["geometry", "map"], "the last one to leave frees the files");
});

test("a shared effect image is not marked as changed for every player", async () => {
  const source = model();
  const store = createModelStore(async () => source.gltf, 0);
  const { signal } = new AbortController();
  const { scene, parser } = await store.load("a.glb", signal);
  const before = source.flow.source.version;
  const texture = await parser.getDependency("texture", 0) as Texture;
  texture.needsUpdate = true;
  assert.notEqual(texture, source.flow);
  assert.equal(texture.source, source.flow.source);
  assert.ok(texture.version > 0);
  assert.equal(source.flow.source.version, before);
  texture.dispose();
  disposeScene(scene);
  assert.ok(source.freed.includes("flow"));
});

test("unused models stay for the next player, up to the limit, and failed files can be read again", async () => {
  const sources = new Map(["a", "b"].map(name => [name, model()]));
  const reads: string[] = [];
  const store = createModelStore(async url => {
    reads.push(url);
    if (url === "bad" && reads.filter(name => name === "bad").length === 1) throw new Error("offline");
    return (sources.get(url) ?? model()).gltf;
  }, 1);
  const { signal } = new AbortController();
  disposeScene((await store.load("a", signal)).scene);
  disposeScene((await store.load("a", signal)).scene);
  assert.deepEqual(reads, ["a"]);
  disposeScene((await store.load("b", signal)).scene);
  assert.equal(sources.get("a")!.freed.length, 2);
  assert.equal(sources.get("b")!.freed.length, 0);
  await assert.rejects(store.load("bad", signal));
  const bad = await store.load("bad", signal);
  store.dispose();
  assert.equal(sources.get("b")!.freed.length, 2);
  disposeScene(bad.scene);
  await assert.rejects(store.load("a", signal));
});

test("an aborted request gives its share back, and a lease can move to another object", async () => {
  const source = model();
  let finish = () => {};
  const store = createModelStore(() => new Promise(resolve => { finish = () => resolve(source.gltf); }), 0);
  const request = new AbortController();
  const pending = store.load("a", request.signal);
  const kept = store.load("a", new AbortController().signal);
  request.abort();
  finish();
  await assert.rejects(pending);
  const { scene } = await kept;
  const attachment = new Group().add(new Mesh());
  moveLease(scene, attachment);
  disposeScene(scene);
  assert.equal(source.freed.length, 0);
  disposeScene(attachment);
  assert.equal(source.freed.length, 2);
});

test("a figure is shown only after its images are up, a few per frame, and its shaders are compiled", async () => {
  const uploads: Texture[] = [];
  const compiled: Object3D[] = [];
  const warmup = createModelWarmup(texture => uploads.push(texture), async root => { compiled.push(root); });
  const { signal } = new AbortController();
  const parts = Array.from({ length: 5 }, () => new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: new Texture() })));
  const root = new Group().add(...parts);
  let ready = false;
  const task = warmup.prepare(root, signal).then(() => { ready = true; });
  warmup.update();
  assert.equal(uploads.length, 2);
  warmup.update();
  await Promise.resolve();
  assert.equal(ready, false);
  warmup.update();
  warmup.update();
  await task;
  assert.equal(uploads.length, 5);
  assert.deepEqual(compiled, [root]);

  const again = warmup.prepare(root, signal);
  warmup.update();
  await again;
  assert.equal(uploads.length, 5, "shared images go up once");

  const gone = new AbortController();
  const dropped = warmup.prepare(new Group(), gone.signal);
  gone.abort();
  warmup.update();
  await dropped;
  assert.equal(compiled.length, 2);
});
