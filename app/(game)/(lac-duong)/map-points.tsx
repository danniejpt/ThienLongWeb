import { BitmapText } from "./hud-font";
import type { MapMarker } from "./phoenix-panel";

/** Places of an event, drawn over a map picture. */
export function MapPoints({ markers, size, labelled }: { markers?: readonly MapMarker[]; size: number; labelled?: boolean }) {
  return markers?.map(({ id, kind, x, z, color, label }) => <span key={id} style={{ position: "absolute", left: x / size * 100 + "%", top: z / size * 100 + "%", pointerEvents: "none" }}>
    <span className="ld-map-point" data-kind={kind} style={{ background: color }} />
    {labelled && <BitmapText className="ld-scene-map-gate-name" value={label} />}
  </span>);
}
