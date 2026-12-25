import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export function createBatchedGltfLoader(signal: AbortSignal) {
  const pending: (() => void)[] = [];
  let scheduled = false;

  function runBatch() {
    const deadline = performance.now() + 4;
    let remaining = 8;
    while (pending.length && remaining-- > 0 && performance.now() < deadline) pending.shift()!();
    if (pending.length) setTimeout(runBatch, 0);
    else scheduled = false;
  }

  function schedule<T>(decode: () => Promise<T>) {
    return new Promise<T>((resolve, reject) => {
      pending.push(() => {
        try {
          signal.throwIfAborted();
          resolve(decode());
        } catch (error) {
          reject(error);
        }
      });
      if (scheduled) return;
      scheduled = true;
      setTimeout(runBatch, 0);
    });
  }

  // Split dependency loads across browser tasks so input, socket messages and
  // rendering can run while optional scene assets are being decoded.
  return new GLTFLoader().register(parser => {
    // Three's WebP extension loads the image directly, through the same path as PNG and JPEG.
    const loadTextureImage = parser.loadTextureImage.bind(parser);
    parser.loadTextureImage = (index, source, loader) => schedule(() => loadTextureImage(index, source, loader));
    return {
      name: "LacDuongBatchedAssets",
      loadMesh: index => schedule(() => parser.loadMesh(index)),
      loadAnimation: (index: number) => schedule(() => parser.loadAnimation(index)),
    };
  });
}
