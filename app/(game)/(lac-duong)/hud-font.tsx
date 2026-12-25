import { createContext, memo, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";

type BitmapGlyph = { index: number; advance: number };
export type BitmapFont = { cellSize: number; columns: number; glyphs: Partial<Record<string, BitmapGlyph>> };

const HudFont = createContext<BitmapFont | undefined>(undefined);

export async function loadHudFont(signal: AbortSignal): Promise<BitmapFont | null> {
  const response = await fetch("/assets/lac-duong-local/hud-font-songti.json", { signal });
  return response.ok ? response.json() : null;
}

export function HudFontProvider({ children, font }: { children: ReactNode; font?: BitmapFont | null }) {
  const [lobbyFont, setLobbyFont] = useState<BitmapFont>();
  useEffect(() => {
    if (font !== undefined) return;
    const controller = new AbortController();
    void loadHudFont(controller.signal).then(bitmap => {
      if (bitmap && !controller.signal.aborted) setLobbyFont(bitmap);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [font]);

  return <HudFont.Provider value={font ?? lobbyFont}>{children}</HudFont.Provider>;
}

export const BitmapText = memo(function BitmapText({ value, className }: { value: string; className: string }) {
  const font = useContext(HudFont);
  const glyphs = font && Array.from(value.normalize("NFC"), character => font.glyphs[character]);
  if (!font || !glyphs || !glyphs.every(glyph => glyph !== undefined)) return <span className={className}>{value}</span>;

  return (
    <span className={`${className} ld-native-bitmap-text`}>
      <span className="ld-native-bitmap-accessible">{value}</span>
      <span className="ld-native-bitmap-run" aria-hidden="true">
        {glyphs.map(({ index, advance }, position) => {
          const x = -(index % font.columns) * font.cellSize;
          const y = -Math.floor(index / font.columns) * font.cellSize;
          return <span className="ld-native-bitmap-glyph" key={position}
            style={{ width: advance, "--ld-bitmap-position": `${x}px ${y}px` } as CSSProperties} />;
        })}
      </span>
    </span>
  );
});

export const BitmapWords = memo(function BitmapWords({ value, className }: { value: string; className: string }) {
  return <>
    <span className="ld-native-bitmap-accessible">{value}</span>
    <span aria-hidden="true">{value.match(/^\s+|\S+\s*/g)?.map((word, index) =>
      <BitmapText key={index} value={word} className={className} />)}</span>
  </>;
});
