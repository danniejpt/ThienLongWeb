import type { ArenaPoint, CombatEffect, CombatStats, DamageChannel, DamageChannels, Elements } from "./model";

const PHYSICAL_CHANNELS = ["external", "internal"] as const;
const ELEMENTAL_CHANNELS = ["ice", "fire", "mystic", "poison"] as const;
export const DAMAGE_CHANNELS: readonly DamageChannel[] = [...PHYSICAL_CHANNELS, ...ELEMENTAL_CHANNELS];
export const BLIND_TURN_MS = 1_000;

export function blindWalkDestination(origin: ArenaPoint, draw: () => number): ArenaPoint {
  const angle = 2 * Math.PI * draw();
  const distance = 2 + 2 * draw();
  return { x: origin.x + Math.cos(angle) * distance, z: origin.z + Math.sin(angle) * distance };
}

type DamageEffect = Extract<CombatEffect, { kind: "damage" }>;

export function snapshotRound(value: number) {
  return value < 0 ? Math.trunc(value) : Math.round(value);
}

export function snapshotHitChance(accuracy: number, evasion: number) {
  const hit = Math.max(1, Math.min(100_000_000, Math.trunc(accuracy)));
  const dodge = Math.max(1, Math.min(100_000_000, Math.trunc(evasion)));
  return Math.max(10, Math.floor((100 * hit) / (hit + dodge)));
}

export function snapshotCriticalChance(critical: number, criticalDefense: number) {
  // C0 / C1 / C2 from the historical server configuration.
  const numerator = Math.max(0, critical) + 0.1;
  const denominator = Math.max(0, criticalDefense) + 0.1;
  return Math.min(100, Math.round(numerator / denominator / 0.25));
}

/** What piercing adds to a skill that lands: five times as much on anything that is not a player.
 * Nội suy: the five comes from a rebuilt server and a player's test, not from an official table. */
export function pierceDamage(attacker: CombatStats, defender: CombatStats, player: boolean, critical: boolean) {
  return Math.max(0, (attacker.pierce?.damage ?? 0) - (defender.pierce?.defense ?? 0)) * (player ? 1 : 5) * (critical ? 2 : 1);
}

export function calculateCombatDamage(
  attacker: CombatStats, defender: CombatStats, traits: DamageChannels,
  effect: DamageEffect, critical: boolean, variationPercent = 0, impactPowerPercents: number[] = [],
) {
  const channels: DamageChannels = { external: 0, internal: 0, ice: 0, fire: 0, mystic: 0, poison: 0 };
  const multiplier = critical ? 2 : 1;
  const variation = 1 + variationPercent / 100;

  function adjustedImpactValue(value: number) {
    return impactPowerPercents.reduce((amount, percent) => snapshotRound(amount * (100 + percent) / 100), value);
  }

  function attackAdd(channel: DamageChannel) {
    return adjustedImpactValue(effect.attackAdd?.[channel] ?? 0);
  }

  function elementalDamage(channel: Elements) {
    const attack = Math.max(0, attacker.attack[channel] + attackAdd(channel));
    const resistance = defender.defense[channel];
    const residual = resistance < 0 ? resistance : Math.max(-(attacker.resistanceFloor?.[channel] ?? 0), Math.min(100, resistance - attacker.penetration[channel]));
    return attack * (100 - residual) / 100;
  }

  if (!effect.flatOnly) {
    for (const channel of PHYSICAL_CHANNELS) {
      const attack = Math.max(1, attacker.attack[channel] + attackAdd(channel));
      const defense = Math.max(1, defender.defense[channel]);
      const base = attack * attack / (attack + defense);
      channels[channel] = multiplier * Math.round(base * variation * traits[channel]);
    }
    for (const channel of ELEMENTAL_CHANNELS) {
      channels[channel] = multiplier * Math.round(elementalDamage(channel) * variation * traits[channel]);
    }
  }

  const flat = multiplier * Math.max(0, snapshotRound(adjustedImpactValue(effect.flat ?? 0)));
  for (const channel of DAMAGE_CHANNELS) {
    const rate = (attacker.channelRates?.dealt?.[channel] ?? 0) - (defender.channelRates?.taken?.[channel] ?? 0);
    if (rate) channels[channel] = Math.round(channels[channel] * (10_000 + Math.max(-10_000, rate)) / 10_000);
  }
  for (const channel of defender.immune ?? []) channels[channel] = 0;
  const total = DAMAGE_CHANNELS.reduce((sum, channel) => sum + channels[channel], flat);
  return { channels, flat, total };
}
