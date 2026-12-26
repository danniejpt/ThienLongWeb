import { duelArenaMinimap } from "./duel-arena-scene";
import { THIEN_TU_ROSTER } from "@/lib/lac-duong-combat/thien-tu";
import { shopAndLootIconUrls, type EquipmentTooltipText } from "./equipment-tooltip";
import { CLIENT_ASSET_ROOT, GAME_MAPS, type GameMapId } from "./game-maps";
import { loadHudFont } from "./hud-font";

const HUD_IMAGE = /url\(\s*["']?(\/assets\/(?:lac-duong-local|auto-rong-viet|game-cursors)\/[^"'()\s]+\.(?:png|webp))["']?\s*\)/gi;
const IMAGE_ROOTS = [CLIENT_ASSET_ROOT, "/assets/auto-rong-viet/", "/assets/game-cursors/"];
const ARTWORK_BATCH_SIZE = 12;
const COINS = ["gold", "silver", "copper"];
const INLINE_ART = [
  ...COINS.map(coin => `equipment-ui/${coin}.png`),
  ...["gold", "jiaozi"].flatMap(set => COINS.map(coin => `gem-compose/${set}-${coin}.png`)),
  ...["ice", "fire", "mystic", "poison"].map(element => `equipment-ui/element-${element}.png`),
  ...THIEN_TU_ROSTER.map(fighter => fighter.portrait),
  "ground-reach-able.png", "ground-unreach-able.png",
].map(path => CLIENT_ASSET_ROOT + path);

function hudStyleImages() {
  const urls = new Set<string>();
  function collect(rules: CSSRuleList) {
    for (const rule of rules) {
      const declarations = (rule as CSSStyleRule).style?.cssText;
      for (const [, url] of declarations?.matchAll(HUD_IMAGE) ?? []) {
        if (!url.startsWith(CLIENT_ASSET_ROOT + "onboarding/")) urls.add(url);
      }
      if ("cssRules" in rule) collect((rule as CSSGroupingRule).cssRules);
    }
  }
  // Reading the loaded styles also finds art used only by closed panels and hover states.
  for (const sheet of document.styleSheets) {
    try {
      collect(sheet.cssRules);
    } catch {
      // Rules from cross-origin stylesheets are not readable.
    }
  }
  return urls;
}

export function createHudImages() {
  const images = new Map<string, Promise<HTMLImageElement | undefined>>();

  function loadImage(url: string) {
    if (typeof url !== "string" || !url.startsWith("/assets/")) return Promise.resolve(undefined);
    const { pathname } = new URL(url, location.origin);
    if (!IMAGE_ROOTS.some(root => pathname.startsWith(root)) || !/\.(?:png|webp)$/i.test(pathname)) return Promise.resolve(undefined);
    let pending = images.get(pathname);
    if (!pending) {
      const image = new Image();
      image.fetchPriority = "low";
      image.src = pathname;
      pending = image.decode().then(() => image).catch(() => {
        images.delete(pathname);
        return undefined;
      });
      images.set(pathname, pending);
    }
    return pending;
  }

  return {
    load: (urls: Iterable<string>) => Promise.all(Array.from(new Set(urls), loadImage)),
    async mapImage(map: GameMapId, mobile: boolean) {
      if (map === "loidai") return duelArenaMinimap();
      const base = CLIENT_ASSET_ROOT + GAME_MAPS[map].minimap;
      const mobileWebp = base + ".mobile.webp";
      if (mobile && await loadImage(mobileWebp)) return mobileWebp;
      const webp = base + ".webp";
      return await loadImage(webp) ? webp : await loadImage(base + ".png") ? base + ".png" : undefined;
    },
  };
}

async function loadTooltipText(signal: AbortSignal): Promise<EquipmentTooltipText | undefined> {
  const response = await fetch(CLIENT_ASSET_ROOT + "equipment-ui/tooltip-text.json", { signal });
  if (response.ok) return response.json();
}

export function preloadHudArtwork(images: ReturnType<typeof createHudImages>, skillIcons: readonly string[], signal: AbortSignal) {
  let urls: string[] | undefined;
  let offset = 0;
  const schedule = (callback: () => void) => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(callback);
    else window.setTimeout(callback, 100);
  };
  function loadBatch() {
    if (signal.aborted) return;
    const artwork = urls ??= [...new Set([...hudStyleImages(), ...INLINE_ART, ...shopAndLootIconUrls(), ...skillIcons])];
    const batch = artwork.slice(offset, offset + ARTWORK_BATCH_SIZE);
    offset += batch.length;
    void images.load(batch).then(() => {
      if (!signal.aborted && offset < artwork.length) schedule(loadBatch);
    });
  }
  schedule(loadBatch);
}

export async function loadHudInterface(signal: AbortSignal) {
  const [font, labels] = await Promise.all([
    loadHudFont(signal).catch(() => null),
    loadTooltipText(signal).catch(() => undefined),
    document.fonts.load('12px "LD Tahoma"').catch(() => undefined),
    document.fonts.load('14px "LD SongTi"').catch(() => undefined),
  ]);
  return { font, labels };
}
