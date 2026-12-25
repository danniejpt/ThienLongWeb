import { useEffect, useRef, type CSSProperties } from "react";
import { CLIENT_ASSET_ROOT } from "./game-maps";
import { chatParts, FACE_PAGES } from "./chat-format";

export { chatParts, FACE_PAGES } from "./chat-format";

export const CHAT_ASSET_ROOT = CLIENT_ASSET_ROOT + "chat/";

const FACES = new Map(FACE_PAGES.flatMap((page, index) => page.faces.map(face =>
  [face.id, { face, atlas: page.atlas, url: `${CHAT_ASSET_ROOT}faces-${index + 1}.webp` }] as const)));

export function ChatFace({ id, picker = false }: { id: number; picker?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const asset = FACES.get(id);
  const first = asset?.face.frames[0];
  const scale = first && picker ? [asset.face.slot[2] / first[2], asset.face.slot[3] / first[3]] : [1, 1];
  const [sx, sy] = scale;

  useEffect(() => {
    const node = ref.current;
    if (!node || !asset || asset.face.frames.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frameIndex = 0;
    const frames: Keyframe[] = asset.face.frames.map(([x, y, , , count]) => {
      const offset = frameIndex / asset.face.frameCount;
      frameIndex += count;
      return { offset, backgroundPosition: `${-x * sx}px ${-y * sy}px`, easing: "steps(1, end)" };
    });
    frames.push({ offset: 1, backgroundPosition: frames.at(-1)?.backgroundPosition });
    const animation = node.animate(frames, { duration: asset.face.periodMs, iterations: Infinity });
    return () => animation.cancel();
  }, [asset, sx, sy]);

  if (!first || !asset) return null;
  const [x, y, width, height] = first;
  return <span ref={ref} className="ld-chat-face" role={picker ? undefined : "img"}
    aria-hidden={picker || undefined} aria-label={picker ? undefined : `#${id}`}
    style={{ width: width * sx, height: height * sy, backgroundImage: `url(${asset.url})`,
      backgroundSize: `${asset.atlas[0] * sx}px ${asset.atlas[1] * sy}px`, backgroundPosition: `${-x * sx}px ${-y * sy}px` }} />;
}

export function ChatText({ text, color, outline }: { text: string; color?: string; outline?: string }) {
  return <>{chatParts(text, { color, outline }).map((part, index) => {
    if ("face" in part) return <ChatFace key={index} id={part.face} />;
    if ("break" in part) return <br key={index} />;
    const { color, outline, underline } = part.style;
    const gradient = Array.isArray(color);
    const style = { color: gradient ? undefined : color, "--ld-chat-outline": outline,
      backgroundImage: gradient ? `linear-gradient(${color[0]}, ${color[1]})` : undefined,
      textDecorationLine: underline ? "underline" : undefined } as CSSProperties;
    const className = [outline && "ld-chat-outlined", gradient && "ld-chat-gradient"].filter(Boolean).join(" ");
    return <span key={index} className={className || undefined} style={style}>{part.text}</span>;
  })}</>;
}
