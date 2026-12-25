import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { CHAT_HISTORY_SIZE, type WorldChat } from "@/lib/luoyang-online/chat";
import { ChatText } from "./chat-text";
import type { GameMapId } from "./game-maps";

// CreatureBoard's __auto_paopao__ sets Life to 7 seconds for the source skin.
const BUBBLE_LIFE_MS = 7000;

export type ChatLine = { key: number; text: string; message?: WorldChat };
type Speech = { key: number; at: number; text: string; map: GameMapId; speakerId: string | null };
type BubbleNodes = RefObject<Map<string | null, HTMLDivElement>>;
type Anchor = { x: number; y: number };
export type ChatSpeechFrame = (self: Anchor | undefined, projectPeer: (id: string) => Anchor | undefined) => void;

export function useWorldChat() {
  const nextKey = useRef(0);
  const nodes = useRef(new Map<string | null, HTMLDivElement>());
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [speeches, setSpeeches] = useState<Speech[]>([]);
  const append = useCallback((text: string, message?: WorldChat) => {
    const line = { key: ++nextKey.current, text, message };
    setLines(current => [...current.slice(1 - CHAT_HISTORY_SIZE), line]);
    return line;
  }, []);
  const notify = useCallback((text: string | readonly string[]) => {
    if (typeof text === "string") {
      append(text);
    } else if (text.length) {
      const added = text.map(line => ({ key: ++nextKey.current, text: line }));
      setLines(current => [...current, ...added].slice(-CHAT_HISTORY_SIZE));
    }
  }, [append]);
  const receive = useCallback((message: WorldChat) => {
    const { key, text } = append(message.text, message);
    if (message.channel !== "near") return;
    const at = performance.now();
    const speakerId = message.mine ? null : message.senderId;
    setSpeeches(previous => [...previous.filter(speech => speech.speakerId !== speakerId && speech.at + BUBBLE_LIFE_MS > at),
      { key, at, text, map: message.map, speakerId }]);
  }, [append]);
  const clearSpeech = useCallback(() => setSpeeches([]), []);

  const first = speeches[0];
  useEffect(() => {
    if (!first) return;
    const expiry = first.at + BUBBLE_LIFE_MS;
    const timer = window.setTimeout(() => {
      const now = Math.max(performance.now(), expiry);
      setSpeeches(current => current.filter(speech => speech.at + BUBBLE_LIFE_MS > now));
    }, Math.max(0, Math.ceil(expiry - performance.now())));
    return () => window.clearTimeout(timer);
  }, [first]);

  const position: ChatSpeechFrame = useCallback((self, projectPeer) => {
    for (const [id, node] of nodes.current) {
      const point = id === null ? self : projectPeer(id);
      if (node.hidden === Boolean(point)) node.hidden = !point;
      if (!point) continue;
      const x = Math.round(point.x * window.innerWidth / 100);
      const y = Math.round(point.y * window.innerHeight / 100);
      const transform = `translate3d(${x}px, ${y}px, 0)`;
      if (node.style.transform !== transform) node.style.transform = transform;
    }
  }, []);

  return { lines, speeches, nodes, position, receive, notify, clearSpeech };
}

export const ChatSpeech = memo(function ChatSpeech({ active, map, speeches, nodes }: {
  active: boolean; map: GameMapId; speeches: readonly Speech[]; nodes: BubbleNodes;
}) {
  if (!active) return null;
  return speeches.filter(speech => speech.map === map).map(({ key, speakerId, text }) =>
    <div className="ld-world-npc-speech ld-world-player-speech" key={key} hidden aria-hidden="true"
      ref={node => {
        if (node) nodes.current.set(speakerId, node);
        else nodes.current.delete(speakerId);
      }}>
      <div className="ld-paopao ld-chat-bubble"><ChatText text={text} color="#ffffff" /></div>
    </div>);
});
