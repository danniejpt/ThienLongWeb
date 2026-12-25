import { useCallback, useEffect, useRef, useState } from "react";
import type { BossKillAnnouncement } from "@/lib/luoyang-online/protocol";
import "./boss-kill-announcement.css";

// ScrollInfo_Frame uses one pass at MoveSpeed=32, followed by CoolDown=2.
const SCROLL_SPEED = 32;
const SCROLL_END_PADDING = 20;
const COOLDOWN_MS = 2_000;
const REDUCED_MOTION_HOLD_MS = 7_000;

type Announcement = { id: number; text: string };

export function useBossKillAnnouncements(active: boolean) {
  const [queue, setQueue] = useState<Announcement[]>([]);
  const [coolingDown, setCoolingDown] = useState(false);
  const nextId = useRef(0);
  const announcement = active && !coolingDown ? queue[0] : undefined;

  const receiveAnnouncement = useCallback(({ text }: BossKillAnnouncement) => {
    const entry = { id: nextId.current++, text };
    setQueue(current => [...current, entry]);
  }, []);

  const finishAnnouncement = useCallback((id: number) => {
    setQueue(current => current[0]?.id === id ? current.slice(1) : current);
    setCoolingDown(true);
  }, []);

  useEffect(() => {
    if (!coolingDown) return;
    const timeout = window.setTimeout(() => setCoolingDown(false), COOLDOWN_MS);
    return () => window.clearTimeout(timeout);
  }, [coolingDown]);

  return { announcement, receiveAnnouncement, finishAnnouncement };
}

function ScrollInfo({ announcement, onFinished }: { announcement: Announcement; onFinished: (id: number) => void }) {
  const clip = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = clip.current;
    const text = content.current;
    if (!viewport || !text) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pass: Animation | undefined;
    let hold: number | undefined;
    let startX: number;

    const play = () => {
      const elapsed = pass?.currentTime;
      const x = typeof elapsed === "number" ? startX - elapsed * SCROLL_SPEED / 1000 : viewport.clientWidth;
      pass?.cancel();
      pass = undefined;

      if (motion.matches) {
        hold ??= window.setTimeout(() => onFinished(announcement.id), REDUCED_MOTION_HOLD_MS);
        return;
      }
      window.clearTimeout(hold);
      hold = undefined;

      startX = x;
      const endX = -text.offsetWidth - SCROLL_END_PADDING;
      const duration = Math.max(0, (startX - endX) * 1000 / SCROLL_SPEED);
      const animation = text.animate([
        { transform: `translateX(${startX}px)` },
        { transform: `translateX(${endX}px)` },
      ], { duration, fill: "both" });
      pass = animation;
      void animation.finished.then(() => {
        if (pass === animation) onFinished(announcement.id);
      }, () => undefined);
    };

    const resize = new ResizeObserver(play);
    resize.observe(viewport);
    resize.observe(text);
    motion.addEventListener("change", play);
    return () => {
      resize.disconnect();
      motion.removeEventListener("change", play);
      pass?.cancel();
      window.clearTimeout(hold);
    };
  }, [announcement.id, onFinished]);

  return <div className="ld-boss-kill-announcement-frame">
    <div aria-hidden="true" className="ld-boss-kill-announcement-art" />
    <div ref={clip} className="ld-boss-kill-announcement-clip">
      <div ref={content} className="ld-boss-kill-announcement-text">{announcement.text}</div>
    </div>
  </div>;
}

export function BossKillBanner({ announcement, onFinished }: { announcement?: Announcement; onFinished: (id: number) => void }) {
  return <div className="ld-boss-kill-announcement" role="status">
    {announcement && <ScrollInfo key={announcement.id} announcement={announcement} onFinished={onFinished} />}
  </div>;
}
