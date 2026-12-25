"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { TOUCH_PORTRAIT_MEDIA } from "./game-device";

function subscribe(callback: () => void) {
  const query = window.matchMedia(TOUCH_PORTRAIT_MEDIA);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function isPortrait() {
  return window.matchMedia(TOUCH_PORTRAIT_MEDIA).matches;
}

export function LandscapeGate({ children }: { children: ReactNode }) {
  const portrait = useSyncExternalStore(subscribe, isPortrait, () => true);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!portrait) setEntered(true);
  }, [portrait]);

  return <>
    <main className="ld-landscape-prompt">
      <div role="status">
        <h1>Xoay ngang điện thoại</h1>
        <p>Nếu màn hình chưa xoay, hãy tắt khóa xoay rồi thử lại.</p>
      </div>
    </main>
    {(!portrait || entered) && <div hidden={portrait} inert={portrait}>{children}</div>}
  </>;
}
