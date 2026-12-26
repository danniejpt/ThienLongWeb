import type { Gender } from "@/lib/luoyang-character";
import { AUDIO_CHANNELS, audioLevel, defaultAudioSettings, type AudioChannel, type AudioSettings } from "./audio-settings";
import { CLIENT_ASSET_ROOT, type GameMapId } from "./game-maps";

const AUDIO_ROOT = CLIENT_ASSET_ROOT + "audio/";
const MAX_VOICES = 32;
const MAX_CACHED_CLIPS = 96;
const CLIP_PATH = /^files\/[\da-f]{24}\.(wav|mp3)$/;

type SoundMap = Exclude<GameMapId, "loidai" | "cochien">;
export type AudioTrack = SoundMap | "arena" | "bachLamHy";
export type AudioCue = readonly [clip: string, fraction: number];
export type ActionAudio = { cues?: AudioCue[]; ms?: number; hit?: number };
export type SkillAudio = { charge?: number[]; release?: number[]; travel?: string; impact?: string };
export type AmbientEmitter = { clip: string; x: number; z: number; range: number; repeatMs?: [number, number] };
export type ImpactFamily = "unarmed" | "long" | "blade" | "fan" | "staff";
export type AudioManifest = {
  version: number;
  music: Record<SoundMap | "arena", string> & { bachLamHy?: string };
  ambience: Record<SoundMap, AmbientEmitter[]>;
  skills: Partial<Record<number, SkillAudio>>;
  npcSkills?: Partial<Record<number, { charge: AudioCue[]; release: AudioCue[] }>>;
  actions: Record<Gender, Partial<Record<number, (ActionAudio | null)[]>>>;
  statuses: Partial<Record<number, string>>;
  mobs: Partial<Record<number, Partial<Record<"attack" | "hit" | "death", ActionAudio>>>>;
  ui: Partial<Record<number, string>>;
  hits: Record<ImpactFamily, [string | null, string | null]>;
  hurt: Record<Gender, string | null>;
  fall?: string;
  steps: Record<Gender, [string | null, string | null]>;
};

export type AudioVoice = { stop: () => void; setLevel: (level: number) => void };
type VoiceOptions = { delayMs?: number; level?: number; loop?: boolean; signal?: AbortSignal };

function createMixer(context: AudioContext, music: HTMLAudioElement, signal: AbortSignal) {
  const buses = {
    music: context.createGain(), ambience: context.createGain(), skills: context.createGain(), ui: context.createGain(),
  };
  for (const bus of Object.values(buses)) bus.connect(context.destination);
  context.createMediaElementSource(music).connect(buses.music);
  const cache = new Map<string, Promise<AudioBuffer>>();
  const voices = new Set<AudioVoice>();

  function load(clip: string) {
    const existing = cache.get(clip);
    if (existing) {
      cache.delete(clip);
      cache.set(clip, existing);
      return existing;
    }
    if (cache.size >= MAX_CACHED_CLIPS) cache.delete(cache.keys().next().value!);
    const request = fetch(AUDIO_ROOT + clip, { signal }).then(response => {
      if (!response.ok) throw new Error(`Audio request failed (${response.status})`);
      return response.arrayBuffer();
    }).then(bytes => context.decodeAudioData(bytes));
    cache.set(clip, request);
    return request;
  }

  function play(clip: string, channel: Exclude<AudioChannel, "music">,
    { delayMs = 0, level = 1, loop = false, signal: lifetime }: VoiceOptions = {}): AudioVoice | undefined {
    if (signal.aborted || lifetime?.aborted || voices.size >= MAX_VOICES) return;
    const start = context.currentTime + Math.max(0, delayMs) / 1000;
    const gain = context.createGain();
    gain.gain.value = level;
    let source: AudioBufferSourceNode | undefined;
    let stopped = false;

    function finish() {
      if (stopped) return;
      stopped = true;
      lifetime?.removeEventListener("abort", stop);
      gain.disconnect();
      source?.disconnect();
      voices.delete(voice);
    }

    function stop() {
      if (stopped) return;
      source?.stop();
      finish();
    }

    const voice = { stop, setLevel: (next: number) => gain.gain.setTargetAtTime(next, context.currentTime, 0.08) };
    voices.add(voice);
    lifetime?.addEventListener("abort", stop, { once: true });
    void load(clip).then(buffer => {
      if (stopped || signal.aborted || (!loop && context.currentTime - start > 0.75)) return finish();
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.onended = finish;
      source.connect(gain).connect(buses[channel]);
      source.start(Math.max(start, context.currentTime));
    }).catch(finish);
    return voice;
  }

  return {
    play,
    preload(clip: string) { return load(clip).then(buffer => buffer.duration * 1000); },
    resume() { if (context.state !== "running") void context.resume().catch(() => undefined); },
    level(channel: AudioChannel, level: number) { buses[channel].gain.setTargetAtTime(level, context.currentTime, 0.02); },
    dispose() {
      for (const voice of voices) voice.stop();
      cache.clear();
      void context.close().catch(() => undefined);
    },
  };
}

export function createGameAudio() {
  let settings = defaultAudioSettings(50);
  let controller: AbortController | undefined;
  let mixer: ReturnType<typeof createMixer> | undefined;
  let media: HTMLAudioElement | undefined;
  let manifest: AudioManifest | undefined;
  let track: AudioTrack | undefined;
  let loadedTrack: string | undefined;
  let interacted = false;

  function updateMusic() {
    if (!media) return;
    const clip = track && manifest?.music[track];
    if (clip !== loadedTrack) {
      media.pause();
      loadedTrack = clip;
      if (clip && CLIP_PATH.test(clip)) media.src = AUDIO_ROOT + clip;
      else media.removeAttribute("src");
    }
    const level = audioLevel(settings, "music");
    media.volume = mixer ? 1 : level;
    if (!level || !clip) media.pause();
    else if (interacted && media.paused) void media.play().catch(() => undefined);
  }

  function setSettings(next: AudioSettings) {
    settings = next;
    if (mixer) for (const channel of AUDIO_CHANNELS) mixer.level(channel, audioLevel(settings, channel));
    updateMusic();
  }

  function play(clip: string | null | undefined, channel: Exclude<AudioChannel, "music">, options?: VoiceOptions) {
    if (interacted && clip && CLIP_PATH.test(clip) && audioLevel(settings, channel) > 0) return mixer?.play(clip, channel, options);
  }

  return {
    get manifest() { return manifest; },
    get active() { return interacted && !!mixer && !!manifest; },
    get waitingForGesture() { return !!mixer && !interacted; },
    level: (channel: AudioChannel) => audioLevel(settings, channel),
    setSettings,
    play,
    preload(clip: string) { return CLIP_PATH.test(clip) ? mixer?.preload(clip) : undefined; },
    playUi(event: number) { play(manifest?.ui[event], "ui"); },
    setTrack(next?: AudioTrack) {
      if (track === next) return;
      track = next;
      updateMusic();
    },
    mount() {
      const request = new AbortController();
      controller = request;
      media = new Audio();
      media.loop = true;
      media.preload = "none";
      let preparation: number | undefined;
      let retried = false;

      function prepareMixer() {
        preparation = undefined;
        if (request.signal.aborted || !media) return;
        let context: AudioContext | undefined;
        try {
          context = new AudioContext();
          mixer = createMixer(context, media, request.signal);
        } catch {
          void context?.close().catch(() => undefined);
          return;
        }
        if (interacted) mixer.resume();
        setSettings(settings);
      }

      function scheduleMixerPreparation() {
        if (typeof AudioContext !== "undefined") preparation = window.setTimeout(prepareMixer, 0);
      }

      // Prepare during boot so a gameplay gesture only has to resume the existing context.
      scheduleMixerPreparation();

      function unlock(event: Event) {
        if (!event.isTrusted || !media) return;
        interacted = true;
        if (mixer) mixer.resume();
        else if (preparation === undefined && !retried) {
          retried = true;
          scheduleMixerPreparation();
        }
        updateMusic();
      }

      for (const name of ["pointerdown", "pointerup", "keydown"]) {
        window.addEventListener(name, unlock, { capture: true, signal: request.signal });
      }
      void fetch(AUDIO_ROOT + "manifest.json", { signal: request.signal }).then(response => {
        if (!response.ok) return;
        return response.json() as Promise<AudioManifest>;
      }).then(data => {
        if (request.signal.aborted || data?.version !== 1) return;
        manifest = data;
        updateMusic();
      }).catch(() => undefined);

      return () => {
        request.abort();
        if (preparation !== undefined) window.clearTimeout(preparation);
        if (controller !== request) return;
        media?.pause();
        media?.removeAttribute("src");
        media?.load();
        mixer?.dispose();
        mixer = undefined;
        media = undefined;
        loadedTrack = undefined;
        track = undefined;
        manifest = undefined;
        interacted = false;
        controller = undefined;
      };
    },
  };
}

export type GameAudio = ReturnType<typeof createGameAudio>;
