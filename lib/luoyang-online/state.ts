import { randomBytes } from "node:crypto";
import { initialEquipmentState, type EquipmentState } from "../../app/(game)/(lac-duong)/equipment-state";
import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import { getCombatCatalog } from "../lac-duong-combat/catalog";
import { createCombatState, updateCombat } from "../lac-duong-combat/engine";
import type { ArenaPoint, CombatState, ShortcutSlots } from "../lac-duong-combat/model";
import type { SongshanCheckpoint } from "../lac-duong-combat/songshan";
import type { ThienTuCheckpoint, ThienTuGuardCheckpoint, ThienTuVictory } from "../lac-duong-combat/thien-tu";
import type { LuoyangCharacter } from "../luoyang-character";
import type { HoaDangPlayerState } from "../hoa-dang";
import type { PetRoster } from "../lac-duong-pets";
import { equipmentCombatCommand } from "./equipment-combat";
import type { GuildId } from "./guilds";
import type { TongLieuReward } from "./tonglieu";

export const START_POSITION = { x: 186, z: 322 };
export const START_HEADING = Math.PI;

export type ActiveEncounter = { id: string; openingHp: number; startedAt: number; season: string; cutoff?: number };
export type DuelReturn = { map: GameMapId; position: ArenaPoint; heading: number; hp: number; mp: number; rage: number; petId?: string };
export type EncounterResult = "won" | "lost" | "abandoned" | "server_interrupted";

export type WorldState = {
  schema: 1;
  at: number;
  map: GameMapId;
  heading: number;
  combat: CombatState;
  shortcuts?: Record<number, ShortcutSlots>;
  songshan?: SongshanCheckpoint;
  arena?: SongshanCheckpoint;
  songshanGeneration?: string;
  collectedLoot?: Record<string, number>;
  /** Where and how a duelist returns when the arena match is over. */
  duelReturn?: DuelReturn;
  guild?: GuildId;
  /** Set once the character has taken the free set. */
  starterSet?: true;
  /** The companion waiting outside while its owner is on the battlefield. */
  warPetId?: string;
  /** Won in the last Tống Liêu match and waiting at the steward. */
  tongLieuReward?: TongLieuReward;
  /** End of the last match that paid this player, so that it never pays twice. */
  tongLieuPaidAt?: number;
  challengeEntry?: { position: ArenaPoint; heading: number };
  outfitVisible?: false; // Cleared when loading a checkpoint from before outfits became always visible.
  boss?: ThienTuCheckpoint;
  thienTuVictory?: ThienTuVictory;
  guards?: ThienTuGuardCheckpoint;
  encounter?: ActiveEncounter;
  absentAt?: number;
  nextRecoveryAt: number;
  experience: number;
  quests: Record<string, number>;
  achievements: string[];
  unlocked: string[];
  hoaDang?: HoaDangPlayerState;
  pets?: PetRoster;
};

export function initialWorld(character: LuoyangCharacter, now: number): { state: WorldState; equipment: EquipmentState } {
  const equipment = initialEquipmentState(character);
  const catalog = getCombatCatalog();
  const starter = { ...createCombatState(now), position: { ...START_POSITION }, randomSeed: randomBytes(4).readUInt32LE() || 1 };
  const combat = updateCombat(starter, equipmentCombatCommand(equipment, starter.schoolId, true), catalog, now);
  return {
    equipment,
    state: { schema: 1, at: now, map: "luoyang", heading: START_HEADING, combat, nextRecoveryAt: now + 3000,
      experience: 0, quests: {}, achievements: [], unlocked: [] },
  };
}
