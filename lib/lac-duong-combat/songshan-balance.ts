import type { SongshanSpawn } from "./songshan";

// Tuned for the 8x gear every character can buy.
const SONGSHAN_BALANCE = {
  normal: { health: 5, attack: 3, defense: 3 },
  elite: { health: 7, attack: 3.25, defense: 4 },
} as const;

function scalePhysical(value: SongshanSpawn["attack"], factor: number): SongshanSpawn["attack"] {
  if (typeof value === "number") return Math.round(value * factor);
  return { external: Math.round(value.external * factor), internal: Math.round(value.internal * factor) };
}

export function balanceSongshanSpawn(spawn: SongshanSpawn): SongshanSpawn {
  const { health, attack, defense } = spawn.elite ? SONGSHAN_BALANCE.elite : SONGSHAN_BALANCE.normal;
  return {
    ...spawn,
    maxHp: Math.round(spawn.maxHp * health),
    attack: scalePhysical(spawn.attack, attack),
    defense: scalePhysical(spawn.defense, defense),
    ...(spawn.magicAttack !== undefined && { magicAttack: Math.round(spawn.magicAttack * attack) }),
    ...(spawn.magicDefense !== undefined && { magicDefense: Math.round(spawn.magicDefense * defense) }),
  };
}
