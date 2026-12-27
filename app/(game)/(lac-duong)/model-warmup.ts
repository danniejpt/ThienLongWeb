import type { Object3D, Texture } from "three";
import { materialTextures } from "./shared-models";

const BUDGET_MS = 3;
const UPLOADS_PER_FRAME = 2;

type Job = { root: Object3D; textures: Texture[]; signal: AbortSignal; done: () => void };

/**
 * Gets models ready before they are shown. Images go to the graphics card a few per frame, and shaders compile
 * in the background, so a crowd that arrives at once does not freeze the picture.
 */
export function createModelWarmup(upload?: (texture: Texture) => void, compile?: (root: Object3D) => Promise<unknown>) {
  const jobs: Job[] = [];
  const uploaded = new WeakSet<Texture>();

  return {
    /** Resolves when the model can be drawn without a pause, or when it is no longer wanted. */
    prepare(root: Object3D, signal: AbortSignal, extra?: Iterable<Texture>) {
      if (!upload && !compile) return Promise.resolve();
      const textures = upload ? [...materialTextures(root, new Set(extra))].filter(texture => !uploaded.has(texture)) : [];
      return new Promise<void>(done => { jobs.push({ root, textures, signal, done }); });
    },
    /** Call this once per frame. */
    update() {
      const end = performance.now() + BUDGET_MS;
      let uploads = 0;
      while (jobs.length) {
        const job = jobs[0];
        const texture = job.signal.aborted ? undefined : job.textures.pop();
        if (texture) {
          if (uploaded.has(texture)) continue;
          uploaded.add(texture);
          upload?.(texture);
          uploads++;
        } else {
          jobs.shift();
          if (job.signal.aborted || !compile) job.done();
          else void compile(job.root).then(job.done, job.done);
        }
        if (uploads >= UPLOADS_PER_FRAME || performance.now() >= end) return;
      }
    },
    dispose() {
      for (const job of jobs.splice(0)) job.done();
    },
  };
}
