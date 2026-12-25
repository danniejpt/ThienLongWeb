import type { GameMapId } from "../../app/(game)/(lac-duong)/game-maps";
import source from "./chat-settings.generated.json";

export const CHAT_CHANNELS = source.channels;
export const CHAT_MAX_LENGTH = source.maxTextLength;
export const CHAT_HISTORY_SIZE = source.historySize;
export const CHAT_WARNINGS = source.warnings;

export type ChatChannel = keyof typeof CHAT_CHANNELS;
export type ChatRequest = { channel: ChatChannel; text: string };

export type WorldChat = {
  type: "chat";
  id: number;
  channel: ChatChannel;
  senderId: string;
  sender: string;
  target?: string;
  text: string;
  map: GameMapId;
  mine: boolean;
};

export function isChatChannel(value: unknown): value is ChatChannel {
  return typeof value === "string" && Object.hasOwn(CHAT_CHANNELS, value);
}

export function isChatText(value: unknown): value is string {
  return typeof value === "string" && value.length <= CHAT_MAX_LENGTH &&
    !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value);
}
