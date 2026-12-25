import { useEffect, useState } from "react";
import { AUDIO_STORAGE_KEY, defaultAudioSettings, restoreAudioSettings, type AudioSettings } from "./audio-settings";
import { createGameAudio } from "./game-audio";

export function useGameAudio() {
  const [audio] = useState(createGameAudio);
  const [soundSettings, setSoundSettings] = useState(() => defaultAudioSettings(50));

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(AUDIO_STORAGE_KEY); } catch { /* Use the local defaults. */ }
    const value = restoreAudioSettings(saved);
    audio.setSettings(value);
    setSoundSettings(value);
    return audio.mount();
  }, [audio]);

  function applySoundSettings(next: AudioSettings) {
    audio.setSettings(next);
    setSoundSettings(next);
    try { localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next)); } catch { /* Apply for this visit. */ }
  }

  return { audio, soundSettings, applySoundSettings };
}
