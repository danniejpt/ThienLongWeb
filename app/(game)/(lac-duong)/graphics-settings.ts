export const GRAPHICS_STORAGE_KEY = "luoyang-graphics-quality";
const DISPLAY_SETTINGS_VERSION = 2;

export const GRAPHICS_PROFILES = {
  low: { label: "Thấp", pixelRatio: 1, pixels: 1_280_000, actorEffects: false, shadowSize: 0 },
  medium: { label: "Cân bằng", pixelRatio: 1.4, pixels: 1_980_000, actorEffects: true, shadowSize: 512 },
  high: { label: "Cao", pixelRatio: 1.6, pixels: 2_600_000, actorEffects: true, shadowSize: 1024 },
} as const;

export type GraphicsQuality = keyof typeof GRAPHICS_PROFILES;

export function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === "low" || value === "medium" || value === "high";
}

export type DisplaySettings = {
  quality: GraphicsQuality;
  shadows: GraphicsQuality;
  effects: GraphicsQuality;
  brightness: GraphicsQuality;
  textureFiltering: GraphicsQuality;
  fog: boolean;
  adaptiveResolution: boolean;
};

export function defaultDisplaySettings(quality: GraphicsQuality = "medium"): DisplaySettings {
  return { quality, shadows: quality, effects: quality, brightness: "medium",
    textureFiltering: "medium", fog: true, adaptiveResolution: quality !== "high" };
}

export function serializeDisplaySettings(settings: DisplaySettings): string {
  return JSON.stringify({ version: DISPLAY_SETTINGS_VERSION, ...settings });
}

export function restoreDisplaySettings(raw: string | null, deviceQuality: GraphicsQuality): DisplaySettings {
  const defaults = defaultDisplaySettings(deviceQuality);
  if (!raw) return defaults;
  if (isGraphicsQuality(raw)) return defaultDisplaySettings(raw);
  try {
    const saved: (Partial<DisplaySettings> & { version?: number }) | null = JSON.parse(raw);
    if (!saved || !isGraphicsQuality(saved.quality)) return defaults;
    return {
      quality: saved.quality,
      shadows: isGraphicsQuality(saved.shadows) ? saved.shadows : saved.quality,
      effects: isGraphicsQuality(saved.effects) ? saved.effects : saved.quality,
      brightness: isGraphicsQuality(saved.brightness) ? saved.brightness : defaults.brightness,
      textureFiltering: isGraphicsQuality(saved.textureFiltering) ? saved.textureFiltering : defaults.textureFiltering,
      fog: typeof saved.fog === "boolean" ? saved.fog : defaults.fog,
      // Earlier saves included the old automatic default even when the player never changed it.
      adaptiveResolution: saved.version === DISPLAY_SETTINGS_VERSION && typeof saved.adaptiveResolution === "boolean"
        ? saved.adaptiveResolution : defaultDisplaySettings(saved.quality).adaptiveResolution,
    };
  } catch {
    return defaults;
  }
}

export function createAdaptiveResolution() {
  const fullScale = 1;
  const reducedScale = 0.875;
  const normalFrameMs = 1000 / 60;
  let scale = fullScale;
  let averageMs = normalFrameMs;
  let warmupUntil = 0;
  let sustainedMs = 0;

  function resetMeasurements(now: number) {
    averageMs = normalFrameMs;
    warmupUntil = now + 4_000;
    sustainedMs = 0;
  }

  return {
    get scale() { return scale; },
    reset(now: number, restoreFullScale = false) {
      if (restoreFullScale) scale = fullScale;
      resetMeasurements(now);
    },
    update(now: number, frameMs: number) {
      if (frameMs <= 0 || now < warmupUntil) return false;

      // Cap each sample so a single stalled frame cannot count as sustained load.
      const sampleMs = Math.min(frameMs, 50);
      averageMs += (sampleMs - averageMs) * (sampleMs / 500);
      const reducing = scale === fullScale;
      const thresholdMet = reducing ? averageMs > 25 : averageMs < 17.5;
      sustainedMs = thresholdMet ? sustainedMs + sampleMs : 0;
      if (sustainedMs < (reducing ? 3_000 : 10_000)) return false;

      scale = reducing ? reducedScale : fullScale;
      resetMeasurements(now);
      return true;
    },
  };
}
