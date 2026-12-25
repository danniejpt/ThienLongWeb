import * as THREE from "three";
import { CLIENT_ASSET_ROOT } from "./game-maps";

const ASSETS = CLIENT_ASSET_ROOT + "creature-board/";
const TITLE_SCALE = 0.68;
const TITLE_OFFSET = 19;

export type NativeTitleSource = {
  frameWidth: number;
  frameHeight: number;
  frames: number;
  periodMs: number;
};

export async function loadCreatureTitles(signal: AbortSignal) {
  const response = await fetch(ASSETS + "manifest.json", { signal });
  if (!response.ok) throw new Error("Thiếu danh hiệu CreatureBoard");
  const manifest = await response.json() as { titles: Partial<Record<number, NativeTitleSource>> };
  return manifest.titles;
}

export async function loadAnimatedTitle(id: number, source: NativeTitleSource, signal: AbortSignal) {
  signal.throwIfAborted();
  const texture = await new THREE.TextureLoader().loadAsync(ASSETS + `title-${id}.png`);
  if (signal.aborted) texture.dispose();
  signal.throwIfAborted();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.repeat.x = 1 / source.frames;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, fog: false, toneMapped: false, sizeAttenuation: false,
  }));
  const width = source.frameWidth * TITLE_SCALE;
  const height = source.frameHeight * TITLE_SCALE;
  sprite.center.set(0.5, -TITLE_OFFSET / height);
  sprite.visible = false;
  return {
    sprite, offset: height + TITLE_OFFSET,
    update(now: number, pixelsToSprite: number) {
      texture.offset.x = Math.floor(now % source.periodMs / source.periodMs * source.frames) / source.frames;
      if (sprite.scale.y !== height * pixelsToSprite) sprite.scale.set(width * pixelsToSprite, height * pixelsToSprite, 1);
    },
  };
}
