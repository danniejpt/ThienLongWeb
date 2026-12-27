import { DUMMY_POSITION, isMobRecipient, isPeerRecipient, type ArenaPoint, type CombatEvent, type CombatState,
  type MobRecipient, type Recipient } from "@/lib/lac-duong-combat/model";
import { BACH_LAM_HY_ICE } from "@/lib/lac-duong-combat/bach-lam-hy";
import type { SongshanMob } from "@/lib/lac-duong-combat/songshan";
import { THIEN_Y } from "@/lib/lac-duong-combat/thien-tu";
import type { Gender } from "@/lib/luoyang-character";
import type { ActorComboPhase } from "./actor";
import type { ActionAudio, AudioManifest, AudioVoice, GameAudio, ImpactFamily, SkillAudio } from "./game-audio";
import { isBattleMap, type GameMapId } from "./game-maps";

type SoundMap = "luoyang" | "songshan";
/** The arena and the battlefields share one track and have no ambience. */
const hasOwnSounds = (map: GameMapId): map is SoundMap => map !== "loidai" && !isBattleMap(map);

const IMPACT_FAMILY: readonly ImpactFamily[] = ["unarmed", "long", "blade", "blade", "blade", "staff", "unarmed", "fan"];
const EVENT_WINDOW_MS = 600;
// The imported character voices last up to 705 ms. Leave room between reactions.
const PLAYER_HURT_INTERVAL_MS = 900;
const COMBAT_SOUND_RANGE = 32;

type SkillPresentation = { actionMs?: number; actionType?: number; impactOnlyProjectile?: true };
type AudioFrame = {
  now: number;
  player: ArenaPoint;
  state?: CombatState;
  areaSkill?: SongshanMob["danger"];
  challengeArea: boolean;
  fightingBachLamHy: boolean;
  movingOnFoot: boolean;
  weaponVariant: number;
  defaultAttackId?: number;
  comboPhase?: ActorComboPhase;
};

export function planSkillSounds(data: AudioManifest, skill: SkillAudio, phase: CombatEvent["phase"],
  gender: Gender, variant: number, presentation: SkillPresentation | undefined, launchOnRelease = false, includeActionCues = true) {
  const groups = phase === "release" ? skill.release : skill.charge ?? (phase === "channel" ? skill.release : undefined);
  const result: { clip: string; offsetMs: number }[] = [];
  let elapsed = 0;
  if (phase === "release" && !groups?.length && skill.travel) result.push({ clip: skill.travel, offsetMs: 0 });
  groups?.forEach((group, index) => {
    const action = data.actions[gender][group]?.[variant];
    const limit = phase === "release" && groups.length === 1 && presentation?.actionType === 0 ? presentation.actionMs : undefined;
    const duration = action?.ms ? (limit ? Math.min(action.ms, limit) : action.ms) : presentation?.actionMs ?? 0;
    if (includeActionCues) {
      for (const [clip, fraction] of action?.cues ?? []) result.push({ clip, offsetMs: elapsed + fraction * duration });
    }
    if (phase === "release" && index === 0 && skill.travel) {
      result.push({ clip: skill.travel, offsetMs: launchOnRelease ? 0 : (action?.hit ?? 0) * duration });
    }
    elapsed += duration;
  });
  return result;
}

function distance(a: ArenaPoint, b: ArenaPoint) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function eventAge(frame: AudioFrame, at: number) {
  // Use the snapshot clock so a slow render frame does not make a newly received event stale.
  return Math.max(0, Math.min(frame.now, frame.state?.now ?? frame.now) - at);
}

export function createWorldAudio(audio: GameAudio, map: GameMapId, {
  gender, initialState, mobVariant, mobs, skillPresentation,
}: {
  gender: Gender;
  initialState?: CombatState;
  mobVariant: (id: MobRecipient) => number;
  mobs: () => Iterable<SongshanMob> | undefined;
  skillPresentation: (id: number) => SkillPresentation | undefined;
}) {
  let lifetime = new AbortController();
  const casts = new Map<Recipient, AbortController>();
  const ambient = new Map<number, AudioVoice>();
  const repeats = new Map<number, number>();
  let mobActions = new Map<string, number>();
  const recentHits = new Map<Recipient, number>();
  let nextAmbient = 0;
  let nextMobs = 0;
  let lastEvent = (initialState?.nextId ?? 1) - 1;
  let lastDefeat = initialState?.defeatedAt;
  let nextPlayerHurtAt = 0;
  let previousStatuses: CombatState["statuses"] | undefined;
  let activeStatuses = new Set<number>();
  let footsteps: AudioVoice | undefined;
  let areaCue: { id: number; phase: "charge" | "release"; impacted: boolean; scope: AbortController } | undefined;
  let comboCue: { key: number; startedAt: number; skillId: number; weaponVariant: number; scope: AbortController } | undefined;
  let defaultImpact: { target: Recipient | undefined; clip: string; voice: AudioVoice } | undefined;

  function play(clip: string | null | undefined, level: number, delayMs = 0, signal = lifetime.signal) {
    if (level > 0 && delayMs >= -EVENT_WINDOW_MS) return audio.play(clip, "skills", { level, delayMs, signal });
  }

  function playerHurt(data: AudioManifest, now: number, level: number) {
    if (now >= nextPlayerHurtAt && play(data.hurt[gender], level)) nextPlayerHurtAt = now + PLAYER_HURT_INTERVAL_MS;
  }

  function position(state: CombatState, target: Recipient | undefined) {
    if (target === "player") return state.position;
    if (target === "dummy") return state.practice?.position ?? DUMMY_POSITION;
    if (isPeerRecipient(target)) return state.peers?.[target]?.position;
    return isMobRecipient(target) ? state.mobs?.[target]?.position : undefined;
  }

  function spatial(player: ArenaPoint, source: ArenaPoint | undefined) {
    return source ? Math.max(0, 1 - distance(player, source) / COMBAT_SOUND_RANGE) : 0.65;
  }

  function cancelCast(actor: Recipient) {
    casts.get(actor)?.abort();
    casts.delete(actor);
  }

  function cancelComboSounds() {
    comboCue?.scope.abort();
    comboCue = undefined;
  }

  function comboSounds(data: AudioManifest, { now, comboPhase, defaultAttackId, weaponVariant }: AudioFrame) {
    if (!comboPhase || defaultAttackId === undefined) {
      cancelComboSounds();
      return;
    }
    const { key, elapsedMs, clipDurationMs } = comboPhase;
    const startedAt = now - elapsedMs;
    if (comboCue?.key === key && comboCue.skillId === defaultAttackId && comboCue.weaponVariant === weaponVariant &&
        Math.abs(comboCue.startedAt - startedAt) < clipDurationMs / 2) return;
    cancelComboSounds();
    const group = data.skills[defaultAttackId]?.release?.[0];
    const actions = group === undefined ? undefined : data.actions[gender][group];
    const variant = actions?.[weaponVariant];
    const action = variant?.ms ? variant : actions?.[0];
    if (!action?.cues?.length) return;
    const scope = new AbortController();
    comboCue = { key, startedAt, skillId: defaultAttackId, weaponVariant, scope };
    const cues = action.cues.map(([clip, fraction]) => ({ clip, delay: fraction * clipDurationMs - elapsedMs }));
    // Schedule against the ActionSet clock. After a late frame, catch up at most one missed cue.
    const latest = cues.reduce((nearest, cue) => cue.delay <= 0 ? Math.max(nearest, cue.delay) : nearest, -Infinity);
    for (const cue of cues) {
      if (cue.delay >= 0 || cue.delay === latest) play(cue.clip, 1, cue.delay, scope.signal);
    }
  }

  function impactSound(clip: string, level: number, event: CombatEvent, defaultAttack: boolean) {
    if (!defaultAttack) {
      play(clip, level);
      return;
    }
    const voice = play(clip, level);
    if (!voice) return;
    // A short default-attack interval can otherwise layer the same long projectile tail on one target.
    if (defaultImpact?.target === event.target && defaultImpact?.clip === clip) defaultImpact.voice.stop();
    defaultImpact = { target: event.target, clip, voice };
  }

  function areaSkillSounds(data: AudioManifest, frame: AudioFrame) {
    const area = frame.areaSkill;
    const phase = area?.released ? "release" : "charge";
    if (areaCue && (areaCue.id !== area?.id || areaCue.phase !== phase)) {
      if (!areaCue.impacted) areaCue.scope.abort();
      areaCue = undefined;
    }
    if (area?.skillId !== BACH_LAM_HY_ICE.skillId) return;
    if (areaCue) {
      areaCue.impacted ||= !!area.impacted;
      return;
    }
    const scope = new AbortController();
    areaCue = { id: area.id, phase, scope, impacted: !!area.impacted };
    const ice = BACH_LAM_HY_ICE;
    const at = area.released ? area.endsAt - ice.impactDelayMs : area.startedAt;
    const duration = area.released ? ice.impactDelayMs + ice.recoveryMs : ice.chargeMs;
    const age = eventAge(frame, at);
    const level = spatial(frame.player, area.ground);
    const signal = AbortSignal.any([lifetime.signal, scope.signal]);
    for (const [clip, fraction] of data.npcSkills?.[area.skillId]?.[phase] ?? []) {
      play(clip, level, duration * fraction - age, signal);
    }
  }

  function combatSounds(data: AudioManifest, frame: AudioFrame, state: CombatState) {
    if (state.nextId - 1 < lastEvent) lastEvent = state.nextId - 1;
    if (state.nextId - 1 > lastEvent) {
      for (const event of state.events) {
        const age = eventAge(frame, event.at);
        if (event.id <= lastEvent || age > EVENT_WINDOW_MS) continue;
        const actor = event.source ?? "player";
        const variant = event.source ? mobVariant(event.source) : frame.weaponVariant;
        const actorGender = event.source ? (event.source === THIEN_Y ? "female" : "male") : gender;
        const skill = event.skillId === undefined ? undefined : data.skills[event.skillId];
        const presentation = event.skillId === undefined ? undefined : skillPresentation(event.skillId);
        const defaultAttack = !event.source && event.skillId !== undefined && event.skillId === frame.defaultAttackId;
        if (event.kind === "interrupt") cancelCast(actor);
        if (event.kind === "cast" && event.phase) {
          cancelCast(actor);
          if (!skill) continue;
          const planned = planSkillSounds(data, skill, event.phase, actorGender, variant, presentation,
            event.hitAt !== undefined, !defaultAttack || event.phase !== "release");
          if (!planned.length) continue;
          const scope = new AbortController();
          casts.set(actor, scope);
          const level = spatial(frame.player, position(state, actor));
          for (const cue of planned) play(cue.clip, level, cue.offsetMs - age, scope.signal);
        }
        if (event.kind === "impact" && skill?.impact) {
          impactSound(skill.impact, spatial(frame.player, position(state, event.target)), event, defaultAttack);
        }
        if (event.kind === "damage" && event.target && event.amount) {
          const target = event.target;
          const level = spatial(frame.player, position(state, target));
          if (event.at - (recentHits.get(target) ?? -Infinity) >= 85) {
            recentHits.set(target, event.at);
            if (skill?.impact) {
              if (!presentation?.impactOnlyProjectile) impactSound(skill.impact, level, event, defaultAttack);
            } else if (event.skillId !== undefined || event.source) {
              const family = IMPACT_FAMILY[variant] ?? "unarmed";
              play(data.hits[family][event.critical ? 1 : 0], level * 0.82);
            }
            if (target === "player" && state.defeatedAt === undefined) playerHurt(data, frame.now, level * 0.56);
            if (isMobRecipient(target) && state.mobs?.[target]?.fighter && state.mobs[target].hp > 0) {
              play(data.hurt[target === THIEN_Y ? "female" : "male"], level * 0.55);
            }
          }
          if (map === "luoyang" && isMobRecipient(target) && event.hpBefore !== undefined && event.amount >= event.hpBefore
              && !state.mobs?.[target]?.hp) {
            cancelCast(target);
            play(data.hurt[target === THIEN_Y ? "female" : "male"], level * 0.68);
            play(data.fall, level, 420 - age);
          }
        }
        if (event.kind === "school") audio.playUi(4);
      }
      lastEvent = state.nextId - 1;
      for (const [target, at] of recentHits) if (eventAge(frame, at) > EVENT_WINDOW_MS) recentHits.delete(target);
    }
    if (state.defeatedAt !== lastDefeat) {
      lastDefeat = state.defeatedAt;
      if (lastDefeat !== undefined && eventAge(frame, lastDefeat) <= EVENT_WINDOW_MS) {
        cancelCast("player");
        playerHurt(data, frame.now, 0.8);
        play(data.fall, 1, 420 - eventAge(frame, lastDefeat));
      }
    }
    if (state.statuses !== previousStatuses) {
      previousStatuses = state.statuses;
      const current = new Set<number>();
      for (const [target, statuses] of Object.entries(state.statuses)) {
        for (const { instanceId, appliedAt, status } of statuses) {
          if (status.presentationId === undefined) continue;
          current.add(instanceId);
          if (!activeStatuses.has(instanceId) && eventAge(frame, appliedAt) <= EVENT_WINDOW_MS) {
            play(data.statuses[status.presentationId], spatial(frame.player, position(state, target as Recipient)));
          }
        }
      }
      activeStatuses = current;
    }
  }

  function monsterSounds(data: AudioManifest, frame: AudioFrame) {
    if (map !== "songshan" || frame.now < nextMobs) return;
    nextMobs = frame.now + 85;
    const seen = new Map<string, number>();
    for (const mob of mobs() ?? []) {
      const actions = data.mobs[mob.spawn.modelId];
      if (!actions) continue;
      const pose = mob.phase === "dead" ? "death" : mob.phase === "attack" ? "attack" : "hit";
      const at = pose === "hit" ? mob.hitAt : mob.phaseAt;
      const action: ActionAudio | undefined = actions[pose];
      if (at === undefined || !action?.cues) continue;
      seen.set(mob.id, at);
      const age = eventAge(frame, at);
      if (age > EVENT_WINDOW_MS || mobActions.get(mob.id) === at) continue;
      const level = spatial(frame.player, mob.position);
      const length = pose === "attack" ? mob.spawn.attackMs : action.ms ?? 0;
      for (const [clip, fraction] of action.cues) play(clip, level, length * fraction - age);
    }
    mobActions = seen;
  }

  function environmentSounds(data: AudioManifest, { now, player, movingOnFoot }: AudioFrame) {
    const enabled = audio.level("ambience") > 0;
    if (enabled && movingOnFoot) {
      footsteps ??= audio.play(data.steps[gender][map === "luoyang" ? 0 : 1], "ambience", {
        level: 0.46, loop: true, signal: lifetime.signal,
      });
    } else if (footsteps) {
      footsteps.stop();
      footsteps = undefined;
    }
    if (now < nextAmbient) return;
    nextAmbient = now + 140;
    const audible = new Set<number>();
    if (enabled) {
      const emitters = (hasOwnSounds(map) ? data.ambience[map] : []).map((emitter, index) => ({ emitter, index,
        level: Math.max(0, 1 - distance(player, emitter) / emitter.range) ** 1.5 * 0.42,
      })).filter(entry => entry.level > 0.015).sort((a, b) => b.level - a.level);
      const clips = new Set<string>();
      for (const { emitter, index, level } of emitters) {
        if (clips.has(emitter.clip) || clips.size >= 6) continue;
        clips.add(emitter.clip);
        audible.add(index);
        if (emitter.repeatMs) {
          if (now < (repeats.get(index) ?? 0)) continue;
          const [min, max] = emitter.repeatMs;
          repeats.set(index, now + min + (max - min) * Math.random());
          audio.play(emitter.clip, "ambience", { level, signal: lifetime.signal });
        } else {
          const voice = ambient.get(index);
          if (voice) voice.setLevel(level);
          else {
            const started = audio.play(emitter.clip, "ambience", { level, loop: true, signal: lifetime.signal });
            if (started) ambient.set(index, started);
          }
        }
      }
    }
    for (const [index, voice] of ambient) if (!audible.has(index)) {
      voice.stop();
      ambient.delete(index);
    }
  }

  return {
    update(frame: AudioFrame) {
      const data = audio.manifest;
      const background = frame.challengeArea || !hasOwnSounds(map) ? "arena" : map;
      audio.setTrack(frame.fightingBachLamHy && data?.music.bachLamHy ? "bachLamHy" : background);
      if (!data || !audio.active) {
        cancelComboSounds();
        if (frame.state) {
          lastEvent = frame.state.nextId - 1;
          lastDefeat = frame.state.defeatedAt;
        }
        return;
      }
      if (frame.state) combatSounds(data, frame, frame.state);
      comboSounds(data, frame);
      areaSkillSounds(data, frame);
      monsterSounds(data, frame);
      environmentSounds(data, frame);
    },
    pause(state?: CombatState) {
      audio.setTrack();
      lifetime.abort();
      lifetime = new AbortController();
      for (const scope of casts.values()) scope.abort();
      casts.clear();
      areaCue = undefined;
      ambient.clear();
      repeats.clear();
      footsteps = undefined;
      cancelComboSounds();
      defaultImpact = undefined;
      nextPlayerHurtAt = 0;
      if (state) {
        lastEvent = state.nextId - 1;
        lastDefeat = state.defeatedAt;
      }
    },
  };
}
