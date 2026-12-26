import type { PeerRecipient } from "../lac-duong-combat/model";

export const DUEL_INVITE_MS = 30_000;
export const DUEL_COUNTDOWN_MS = 5_000;
export const DUEL_LIMIT_MS = 5 * 60_000;
export const DUEL_RESULT_MS = 6_000;
/** A dropped connection has this long to come back before the match is lost. */
export const DUEL_ABSENCE_MS = 10_000;

export type DuelInvite = { peer: PeerRecipient; name: string; level: number; schoolId: number | null; expiresAt: number };
export type DuelEnding = "knockout" | "timeout" | "forfeit";
export type DuelOutcome = { winner?: PeerRecipient; ending: DuelEnding; leaveAt: number };
export type DuelView = {
  /** Someone is asking this player to fight. */
  invite?: DuelInvite;
  /** This player is waiting for an answer. */
  sent?: DuelInvite;
  match?: {
    id: string; opponent: PeerRecipient; name: string; startsAt: number; endsAt: number;
    outcome?: { result: "won" | "lost" | "draw"; ending: DuelEnding; leaveAt: number };
  };
  notice?: { id: number; text: string };
};

/** The higher share of health wins on time. Equal shares are a draw. */
export function duelLeader(first: { hp: number; maxHp: number }, second: { hp: number; maxHp: number }) {
  return Math.sign(first.hp * second.maxHp - second.hp * first.maxHp);
}
