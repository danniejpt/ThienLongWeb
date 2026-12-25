import ui from "./chat-ui.generated.json";

export const FACE_PAGES = ui.facePages;
const FACE_IDS = new Set(FACE_PAGES.flatMap(page => page.faces.map(face => face.id)));

const COLORS: Readonly<Record<string, string>> = {
  R: "#ffc0cb", G: "#00ff00", B: "#00b4ff", K: "#000000", P: "#ff99cc",
  H: "#00ffff", I: "#ffffcc", Y: "#ffff00", W: "#ffffff",
};
const MARKUP = /#(#|[cge][0-9a-fA-F]{6}|[RGBKPHIYWlrun]|[1-9]\d* ?)/g;

type TextStyle = { color?: string | [top: string, bottom: string]; outline?: string; underline?: boolean };
type ChatPart = { text: string; style: TextStyle } | { face: number } | { break: true };

// The client's UIString parser reserves the short codes, and its palette inserts #cRRGGBB.
export function chatParts(text: string, initial: TextStyle = {}): ChatPart[] {
  const parts: ChatPart[] = [];
  let style = initial;
  let beforeGradient = initial.color;
  let cursor = 0;
  let pending = "";
  function flush() {
    if (pending) parts.push({ text: pending, style });
    pending = "";
  }

  for (const { 0: whole, 1: tag, index } of text.matchAll(MARKUP)) {
    pending += text.slice(cursor, index);
    cursor = index + whole.length;
    if (tag === "#") { pending += tag; continue; }
    if (/^\d/.test(tag)) {
      const id = Number(tag);
      if (FACE_IDS.has(id)) { flush(); parts.push({ face: id }); }
      else pending += whole;
      continue;
    }
    flush();
    if (tag === "r") parts.push({ break: true });
    else if (tag === "n") style = initial;
    else if (tag === "l") style = { ...style, color: beforeGradient };
    else if (tag === "u") style = { ...style, underline: true };
    else if (tag.startsWith("e")) style = { ...style, outline: `#${tag.slice(1)}` };
    else if (tag.startsWith("g")) {
      // The native gradient stores two RGB444 stops in the six digits.
      beforeGradient = style.color;
      style = { ...style, color: [`#${tag.slice(1, 4)}`, `#${tag.slice(4)}`] };
    } else style = { ...style, color: COLORS[tag] ?? `#${tag.slice(1)}` };
  }
  pending += text.slice(cursor);
  flush();
  return parts;
}
