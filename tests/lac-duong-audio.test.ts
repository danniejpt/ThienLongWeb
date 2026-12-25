import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { createCombatState } from "../lib/lac-duong-combat/engine";
import type { CombatEvent } from "../lib/lac-duong-combat/model";
import { createGameAudio, type AudioManifest, type AudioTrack, type GameAudio } from "../app/(game)/(lac-duong)/game-audio";
import { createWorldAudio } from "../app/(game)/(lac-duong)/world-audio";

const manifest: AudioManifest = {
  version: 1,
  music: { luoyang: "city", songshan: "field", arena: "arena", bachLamHy: "jiang1" },
  ambience: { luoyang: [], songshan: [] },
  skills: { 401: { impact: "impact" } },
  actions: { male: {}, female: {} },
  statuses: {}, mobs: {}, ui: {},
  hits: { unarmed: [null, null], long: [null, null], blade: [null, null], fan: [null, null], staff: [null, null] },
  hurt: { male: "male-hurt", female: "female-hurt" },
  fall: "fall",
  steps: { male: [null, null], female: [null, null] },
};

function mockAudioBrowser(t: TestContext, failures = 0) {
  const events = new EventTarget();
  const timers = new Map<number, () => void>();
  const calls = { create: 0, resume: 0, music: 0, close: 0 };
  const downloads: string[] = [];
  let nextTimer = 0;
  const globals = {
    window: Object.assign(events, {
      setTimeout(task: () => void) { timers.set(++nextTimer, task); return nextTimer; },
      clearTimeout(timer: number) { timers.delete(timer); },
    }),
    Audio: class {
      paused = true;
      pause() { this.paused = true; }
      async play() { this.paused = false; calls.music++; }
      removeAttribute() {}
      load() {}
    },
    AudioContext: class {
      state = "suspended";
      constructor() {
        if (++calls.create <= failures) throw new Error("Audio context unavailable");
      }
      createGain() { return { connect() {}, gain: { setTargetAtTime() {} } }; }
      createMediaElementSource() { return { connect() {} }; }
      async decodeAudioData() { return { duration: 4.2 }; }
      async resume() { calls.resume++; this.state = "running"; }
      async close() { calls.close++; }
    },
    fetch: async (url: string) => {
      downloads.push(url);
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(1), json: async () => ({ ...manifest,
        music: { ...manifest.music, luoyang: "files/000000000000000000000000.mp3" },
      }) };
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  return {
    calls,
    downloads,
    runTimers() {
      for (const [id, task] of timers) {
        timers.delete(id);
        task();
      }
    },
    gesture(trusted = true) {
      const event = Object.defineProperty(new Event("keydown"), "isTrusted", { value: trusted });
      events.dispatchEvent(event);
    },
  };
}

test("audio prepares while loading and starts only after a trusted gesture", async t => {
  const browser = mockAudioBrowser(t);
  const audio = createGameAudio();
  const unmount = audio.mount();
  audio.setTrack("luoyang");
  assert.equal(browser.calls.create, 0);
  browser.runTimers();
  await setImmediate();
  browser.gesture(false);
  assert.deepEqual(browser.calls, { create: 1, resume: 0, music: 0, close: 0 });
  assert.equal(audio.active, false);
  assert.equal(audio.waitingForGesture, true);
  const clip = "files/03ddfe18d3c2e771eae710bf.mp3";
  assert.equal(audio.preload("/invalid.mp3"), undefined);
  assert.deepEqual(await Promise.all([audio.preload(clip), audio.preload(clip)]), [4200, 4200]);
  assert.equal(browser.downloads.filter(url => url.endsWith(".mp3")).length, 1);
  assert.equal(browser.calls.resume, 0);

  browser.gesture();
  assert.deepEqual(browser.calls, { create: 1, resume: 1, music: 1, close: 0 });
  assert.equal(audio.active, true);
  assert.equal(audio.waitingForGesture, false);

  unmount();
  audio.mount()();
  browser.runTimers();
  browser.gesture();
  assert.deepEqual(browser.calls, { create: 1, resume: 1, music: 1, close: 1 });
});

test("a failed audio preparation leaves music playable and retries outside the gesture", async t => {
  const browser = mockAudioBrowser(t, 1);
  const audio = createGameAudio();
  const unmount = audio.mount();
  audio.setTrack("luoyang");
  browser.runTimers();
  await setImmediate();

  browser.gesture();
  assert.deepEqual(browser.calls, { create: 1, resume: 0, music: 1, close: 0 });
  assert.equal(audio.active, false);

  browser.runTimers();
  assert.deepEqual(browser.calls, { create: 2, resume: 1, music: 1, close: 0 });
  assert.equal(audio.active, true);
  unmount();
  assert.equal(browser.calls.close, 1);
});

function worldAudio(data = manifest) {
  const played: string[] = [];
  const stopped: string[] = [];
  const scheduled: { clip: string; delay: number; signal?: AbortSignal }[] = [];
  const tracks: (AudioTrack | undefined)[] = [];
  const audio: GameAudio = {
    manifest: data, active: true, waitingForGesture: false, level: () => 1,
    preload: () => undefined,
    setSettings() {}, mount: () => () => {}, playUi() {},
    setTrack(track) { tracks.push(track); },
    play(clip, _channel, options) {
      if (!clip) return;
      played.push(clip);
      scheduled.push({ clip, delay: options?.delayMs ?? 0, signal: options?.signal });
      return { stop() { stopped.push(clip); }, setLevel() {} };
    },
  };
  const state = createCombatState(1_000);
  const world = createWorldAudio(audio, "songshan", {
    gender: "male", initialState: state, skillPresentation: () => undefined,
    mobs: () => undefined, mobVariant: () => 0,
  });
  const frame = { now: state.now, player: state.position, state, movingOnFoot: false, weaponVariant: 0,
    challengeArea: false, fightingBachLamHy: false };
  return { world, frame, played, stopped, scheduled, tracks };
}

test("the map music resumes when the Bạch Lâm Hy encounter ends", () => {
  const { world, frame, tracks } = worldAudio();
  world.update(frame);
  world.update({ ...frame, fightingBachLamHy: true });
  world.update(frame);
  assert.deepEqual(tracks, ["songshan", "bachLamHy", "songshan"]);
});

test("rapid hits share a player voice cooldown and keep impact and fall sounds", () => {
  const { world, frame, played } = worldAudio();
  const hit = (now: number, id: number, defeatedAt?: number) => {
    world.update({ ...frame, now, state: { ...frame.state, now, nextId: id + 1, defeatedAt,
      events: [{ id, at: now, kind: "damage", skillId: 401, target: "player", label: "Hit", amount: 10 }] } });
  };
  const first = frame.state.nextId;
  hit(1_000, first);
  hit(1_120, first + 1);
  hit(1_240, first + 2);
  hit(1_960, first + 3);
  hit(2_080, first + 4, 2_080);
  assert.deepEqual(played, ["impact", "male-hurt", "impact", "impact", "impact", "male-hurt", "impact", "fall"]);
});

test("the Thiên Long default attack follows the combo markers and replaces its previous impact tail", () => {
  const skillId = 461;
  const { world, frame, played, stopped, scheduled } = worldAudio({ ...manifest,
    skills: { [skillId]: { release: [631], impact: "impact" } },
    actions: { ...manifest.actions, male: { 631: [{ ms: 2400, hit: 0.35,
      cues: [["windup", 0], ["launch", 0.333333], ["launch", 0.533333], ["launch", 0.716667]],
    }] } },
  });
  let nextId = frame.state.nextId;
  function update(elapsedMs: number, cycle = 0, attack = false) {
    const now = 1_000 + cycle * 2400 + elapsedMs;
    const events: CombatEvent[] = attack ? [
      { id: nextId++, at: now, kind: "cast", phase: "release", skillId, target: "dummy", label: "Release" },
      { id: nextId++, at: now, kind: "damage", skillId, target: "dummy", label: "Hit", amount: 10 },
    ] : [];
    world.update({ ...frame, now, state: { ...frame.state, position: frame.player, now, events, nextId },
      defaultAttackId: skillId, comboPhase: { key: 1_000, elapsedMs, clipDurationMs: 2400 } });
  }
  update(0, 0, true);
  update(400);
  update(800, 0, true);
  update(1280);
  update(1600, 0, true);
  update(1721);
  update(2000);
  assert.deepEqual(played.filter(clip => clip !== "impact"), ["windup", "launch", "launch", "launch"]);
  const cues = scheduled.filter(cue => cue.clip !== "impact");
  assert.deepEqual(cues.map(cue => Math.round(cue.delay)), [0, 800, 1280, 1720]);
  assert.equal(played.filter(clip => clip === "impact").length, 3);
  assert.deepEqual(stopped, ["impact", "impact"]);
  update(0, 1, true);
  assert.deepEqual(played.slice(-4), ["windup", "launch", "launch", "launch"]);
  assert.ok(cues.every(cue => cue.signal?.aborted));
});
