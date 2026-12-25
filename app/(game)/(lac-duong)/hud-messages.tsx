import { useCallback, useEffect, useRef, useState } from "react";
import type { CombatEvent } from "@/lib/lac-duong-combat/model";
import type { CityCombatSession } from "./combat-session";
import { BitmapText } from "./hud-font";
import "./hud-messages.css";

const MAX_MESSAGES = 8;
const MESSAGE_HOLD_MS = 5_000;
const MESSAGE_FADE_MS = 2_000;
const MESSAGE_ANIMATION = { animationDelay: MESSAGE_HOLD_MS + "ms", animationDuration: MESSAGE_FADE_MS + "ms" };

type HudMessage = { id: number; text: string; expiresAt: number };

function combatMessage(event: CombatEvent) {
  if (event.kind === "blocked" || event.kind === "interrupt") return event.label;
  if (event.kind === "heal" && event.target === "player" && event.resource === "hp" && event.amount === 0) {
    return "Máu đầy";
  }
}

export function useHudMessages(combat: CityCombatSession) {
  const [messages, setMessages] = useState<HudMessage[]>([]);
  const nextId = useRef(0);

  const showMessage = useCallback((text: string | readonly string[]) => {
    const incoming = typeof text === "string" ? [text] : text.slice(-MAX_MESSAGES);
    if (!incoming.length) return;
    const expiresAt = performance.now() + MESSAGE_HOLD_MS + MESSAGE_FADE_MS;
    const added = incoming.map(line => ({ id: nextId.current++, text: line, expiresAt }));
    const keep = MAX_MESSAGES - added.length;
    setMessages(current => [...current.slice(Math.max(0, current.length - keep)), ...added]);
  }, []);

  const nextExpiry = messages[0]?.expiresAt;
  useEffect(() => {
    if (nextExpiry === undefined) return;
    const timeout = window.setTimeout(() => {
      const now = Math.max(nextExpiry, performance.now());
      setMessages(current => current.filter(message => message.expiresAt > now));
    }, Math.ceil(nextExpiry - performance.now()));
    return () => window.clearTimeout(timeout);
  }, [nextExpiry]);

  useEffect(() => {
    // Server snapshots can contain copies of events already shown.
    let nextEventId = combat.snapshot().state.nextId;
    return combat.subscribe(() => {
      const { state } = combat.snapshot();
      const firstNewEventId = nextEventId;
      nextEventId = state.nextId;
      if (nextEventId <= firstNewEventId) return;

      for (const event of state.events) {
        if (event.id < firstNewEventId) continue;
        const message = combatMessage(event);
        if (message) showMessage(message);
      }
    });
  }, [combat, showMessage]);

  return { messages, showMessage };
}

function MessageText({ text }: { text: string }) {
  return <span className="ld-hud-message-text">
    <span className="ld-native-bitmap-accessible">{text}</span>
    <span className="ld-hud-message-words" aria-hidden="true">
      {text.split(/\s+/).map((word, index) =>
        <BitmapText key={index} value={word} className="ld-hud-message-word ld-native-bitmap-outline" />)}
    </span>
  </span>;
}

export function HudMessages({ messages, hint }: {
  messages: readonly HudMessage[];
  hint?: string;
}) {
  return <div className="ld-hud-messages" role="log" aria-label="Thông báo trong game">
    {messages.map(({ id, text }) => (
      <div key={id} className="ld-hud-message" style={MESSAGE_ANIMATION}>
        <MessageText text={text} />
      </div>
    ))}
    {hint && <MessageText text={hint} />}
  </div>;
}
