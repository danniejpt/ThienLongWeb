import { checkBotId } from "botid/server";
import { EventError } from "./event-types";

export type EventHumanChecker = (options: { advancedOptions: { checkLevel: "basic" } }) => Promise<unknown>;

/** BotID owns its local-development behavior; no application bypass is added. */
export async function verifyEventHuman(checker: EventHumanChecker = checkBotId): Promise<void> {
  let verdict: unknown;
  try { verdict = await checker({ advancedOptions: { checkLevel: "basic" } }); }
  catch { throw new EventError(503, "Chưa thể xác minh thao tác. Vui lòng thử lại.", "human_check_unavailable"); }
  if (!verdict || typeof verdict !== "object" ||
      typeof (verdict as Record<string, unknown>).isHuman !== "boolean" ||
      typeof (verdict as Record<string, unknown>).isBot !== "boolean" ||
      typeof (verdict as Record<string, unknown>).isVerifiedBot !== "boolean" ||
      typeof (verdict as Record<string, unknown>).bypassed !== "boolean") {
    throw new EventError(503, "Kết quả xác minh chưa hợp lệ. Vui lòng thử lại.", "human_check_unavailable");
  }
  const result = verdict as { isHuman: boolean; isBot: boolean; isVerifiedBot: boolean; bypassed: boolean };
  // A game entry must be human; verified search/automation bots get no exemption.
  if (!result.isHuman || result.isBot || result.isVerifiedBot || (process.env.NODE_ENV === "production" && result.bypassed)) {
    throw new EventError(403, "Không xác minh được thao tác của người chơi. Vui lòng thử lại bằng trình duyệt.", "human_check_failed");
  }
}
