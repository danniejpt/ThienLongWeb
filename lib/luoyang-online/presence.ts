import type { EquippedAppearance } from "../../app/(game)/(lac-duong)/equipped-appearance";
import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import type { WeaponShowcase } from "../../app/(game)/(lac-duong)/weapon-showcase";
import type { HoaDangBreakView, HoaDangPlaceView } from "../hoa-dang";
import type { ActiveCast, ArenaPoint, CombatEvent, CombatState, CombatStatusDisplay, MobRecipient, PeerRecipient, PetRecipient, Recipient } from "../lac-duong-combat/model";
import type { LuoyangAppearance } from "../luoyang-character";
import type { SideId } from "../../app/(game)/(lac-duong)/tonglieu-map";
import type { GuildId } from "./guilds";

export const CHALLENGING_TITLE = "Đang khiêu chiến Thiên Tử";
export const PEER_EVENT_WINDOW_MS = 3_000;

export type PeerCombatEvent = Pick<CombatEvent, "id" | "at" | "castId" | "phase" | "hitAt" | "target" | "ground"> & {
  kind: "cast" | "impact" | "interrupt";
  skillId: number;
  origin?: ArenaPoint;
  targetPosition?: ArenaPoint;
};

export type PeerActiveCast = Pick<ActiveCast, "id" | "skillId" | "phase" | "startedAt" | "endsAt" | "target" | "ground">;
export type PeerFlight = NonNullable<CombatState["flight"]> & { skillId?: number };
export type PeerJump = { startedAt: number; moving: boolean };
export type PeerVisualStatus = {
  instanceId: number;
  presentationId: number;
  appliedAt: number;
  expiresAt: number | null;
  source?: MobRecipient | PeerRecipient;
};

export type WorldPet = {
  id: PetRecipient;
  speciesId: string;
  name: string;
  level: number;
  position: ArenaPoint;
  heading: number;
  moving?: true;
  hp: number;
  maxHp: number;
  attack?: { id: number; at: number; hitAt?: number; target?: Recipient; targets?: readonly Recipient[]; position: ArenaPoint;
    skillId?: number; effect?: "damage" | "heal" | "buff" };
  buffs?: readonly CombatStatusDisplay[];
};

export type WorldPetMotion = Pick<WorldPet, "id" | "position" | "heading" | "moving">;

export type OnlinePlayer = {
  id: string;
  name: string;
  guild?: GuildId;
  /** The side taken in a Tống Liêu match. */
  side?: SideId;
  appearance: LuoyangAppearance;
  position: ArenaPoint;
  heading: number;
  challenging: boolean;
  inCombat?: true;
  equipment?: EquippedAppearance;
  weaponShowcase?: WeaponShowcase;
  mounted?: true;
  flight?: PeerFlight;
  jump?: PeerJump;
  relocatedId?: number;
  moving?: true;
  defeatedAt?: number;
  actionBlocked?: true;
  stealthed?: true;
  recoveryUntil?: number;
  schoolId?: number | null;
  cast?: PeerActiveCast;
  hoaDangBreaking?: HoaDangBreakView;
  hoaDangPlacing?: HoaDangPlaceView;
  statuses?: PeerVisualStatus[];
  pet?: WorldPet;
  events?: PeerCombatEvent[];
};

export type WorldPresence = {
  type: "presence";
  map: GameMapId;
  serverTime: number;
  selfId?: string;
  players: OnlinePlayer[];
  events?: { id: string; events: PeerCombatEvent[] }[];
};

// Incremental changes to a roster whose IDs and order are unchanged.
export type WorldPresenceMotion = Pick<WorldPresence, "map" | "serverTime" | "events"> & {
  type: "presence-motion";
  // Negotiated realtime updates can address a peer by its index in the current roster.
  players: [id: string | number, x: number, z: number, heading: number, moving?: 0 | 1][];
  updates?: OnlinePlayer[];
  pets?: WorldPetMotion[];
  // Pet identities come from the owner's slot in the current presence roster.
  petMotion?: [ownerSlot: number, x: number, z: number, heading: number, moving: 0 | 1][];
};
