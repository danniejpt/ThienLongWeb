import type { ArenaPoint } from "../lac-duong-combat/model";
import { CHAT_CHANNELS, type ChatChannel, type ChatRequest, type WorldChat } from "./chat";
import { containsChatProfanity } from "./chat-profanity";

export type ChatPlayer = {
  accountId: string;
  id: string;
  name: string;
  map: WorldChat["map"];
  /** Separate arena matches share one map. */
  instance?: string;
  position: ArenaPoint;
  challenging: boolean;
  level: number;
  schoolId: number | null;
};

// The client send path overrides the near delay and input length at levels 1–10.
const STARTER_LEVEL = 10;
const STARTER_NEAR_DELAY_MS = 60_000;
const STARTER_MAX_TEXT = 40;

function delayMs(channel: ChatChannel, level: number) {
  return channel === "near" && level <= STARTER_LEVEL ? STARTER_NEAR_DELAY_MS : CHAT_CHANNELS[channel].delayMs;
}

function nameKey(value: string) {
  return value.normalize("NFC").toLowerCase();
}

export function createChatRoom(nearRange: number) {
  let nextId = 0;
  const lastSent = new Map<string, Partial<Record<ChatChannel, number>>>();

  function route<Player extends ChatPlayer>(sender: Player, players: readonly Player[], request: ChatRequest, now: number) {
    let text = request.text.normalize("NFC");
    const channel = text.startsWith("/") ? "private" : request.channel;
    const config = CHAT_CHANNELS[channel];
    if (!text.trim()) return { ok: false, code: "chat_empty" } as const;
    if (channel === "menpai" && sender.schoolId === null) return { ok: false, code: "chat_channel" } as const;
    if (sender.level < config.minLevel) {
      return { ok: false, code: channel === "scene" ? "chat_world_level" : "chat_private_level" } as const;
    }
    if (sender.level <= STARTER_LEVEL && text.length > STARTER_MAX_TEXT) return { ok: false, code: "chat_length" } as const;

    let target: Player | undefined;
    if (channel === "private") {
      const address = nameKey(text);
      // Character names on the web may contain spaces. Prefer the longest matching name.
      for (const player of players) {
        if (address.startsWith(`/${nameKey(player.name)} `) && (!target || player.name.length > target.name.length)) target = player;
      }
      if (!target) return { ok: false, code: "chat_target" } as const;
      if (target.accountId === sender.accountId) return { ok: false, code: "chat_self" } as const;
      text = text.slice(target.name.length + 2).trimStart();
      if (!text.trim()) return { ok: false, code: "chat_empty" } as const;
    }

    if (containsChatProfanity(text)) {
      return { ok: false, code: "chat_profanity", message: "Tin nhắn chứa từ ngữ dung tục. Vui lòng sửa nội dung." } as const;
    }

    const sent = lastSent.get(sender.accountId) ?? {};
    const previous = sent[channel];
    if (previous !== undefined && now - previous < delayMs(channel, sender.level)) return { ok: false, code: "chat_too_fast" } as const;
    lastSent.set(sender.accountId, { ...sent, [channel]: now });

    const recipients = players.filter(player => {
      if (player === sender || channel === "scene") return true;
      if (channel === "private") return player === target;
      if (channel === "menpai") return sender.schoolId === player.schoolId;
      // The challenge entrance stand-in never speaks for another player's instance.
      return sender.map === player.map && sender.instance === player.instance && !sender.challenging && !player.challenging &&
        Math.hypot(sender.position.x - player.position.x, sender.position.z - player.position.z) <= nearRange;
    });
    const message = {
      type: "chat", id: ++nextId, channel, senderId: sender.id, sender: sender.name,
      target: target?.name, text, map: sender.map,
    } satisfies Omit<WorldChat, "mine">;
    return { ok: true, message, recipients } as const;
  }

  function prune(now: number) {
    for (const [accountId, sent] of lastSent) {
      if (Object.values(sent).every(at => now - at >= STARTER_NEAR_DELAY_MS)) lastSent.delete(accountId);
    }
  }

  return { route, prune };
}
