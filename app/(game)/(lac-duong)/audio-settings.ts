export const AUDIO_CHANNELS = ["music", "ambience", "skills", "ui"] as const;
export type AudioChannel = (typeof AUDIO_CHANNELS)[number];
export type AudioSettings = { muted: boolean } & Record<AudioChannel, { enabled: boolean; volume: number }>;

export const AUDIO_STORAGE_KEY = "ld.lac-duong.audio.v1";

export function defaultAudioSettings(volume = 100): AudioSettings {
  return {
    muted: false,
    music: { enabled: true, volume },
    ambience: { enabled: true, volume },
    skills: { enabled: true, volume },
    ui: { enabled: true, volume },
  };
}

export function restoreAudioSettings(raw: string | null): AudioSettings {
  const settings = defaultAudioSettings(50);
  try {
    const saved = raw ? JSON.parse(raw) as Partial<AudioSettings> | null : null;
    settings.muted = saved?.muted === true;
    for (const channel of AUDIO_CHANNELS) {
      const value = saved?.[channel];
      if (typeof value?.enabled === "boolean") settings[channel].enabled = value.enabled;
      if (typeof value?.volume === "number" && Number.isFinite(value.volume)) {
        settings[channel].volume = Math.min(100, Math.max(0, Math.round(value.volume)));
      }
    }
  } catch {
    // The default volume is also used when browser settings cannot be read.
  }
  return settings;
}

export function audioLevel(settings: AudioSettings, channel: AudioChannel) {
  return settings.muted || !settings[channel].enabled ? 0 : settings[channel].volume / 100;
}
