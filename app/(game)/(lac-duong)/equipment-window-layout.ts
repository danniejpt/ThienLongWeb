import gemComposeClient from "./gem-compose-client.json";
import pharmacyClient from "./npc-pharmacy-ui.generated.json";

export type EquipmentWindowKind = "bag" | "character" | "shop" | "pharmacy" | "gem" | "skills" | "loot";
export type DraggableWindowKind = EquipmentWindowKind | "pet" | "petInspect";
export type EquipmentWindowMode = "menu" | "compose" | "socket" | "remove";
export type WindowPoint = { x: number; y: number };
export type WindowViewport = { width: number; height: number };
export type EquipmentWindowPositions = Partial<Record<EquipmentWindowKind, WindowPoint>>;

export const EQUIPMENT_WINDOW_POSITION_KEY = "lac-duong-window-positions-v1";

const PANEL_SIZES = {
  bag: { width: 300, height: 377 },
  skills: { width: 325, height: 377 },
  character: { width: 600, height: 402 },
  shop: { width: 800, height: 460 },
  pharmacy: { width: pharmacyClient.frame.size[0], height: pharmacyClient.frame.size[1] },
  loot: { width: 225, height: 250 },
  pet: { width: 588, height: 430 },
  petInspect: { width: 655, height: 412 },
  menu: { width: 351, height: 379 },
  compose: { width: gemComposeClient.frame.width, height: gemComposeClient.frame.height },
  socket: { width: 256, height: 362 },
  remove: { width: 310, height: 256 },
} as const;
const WINDOW_KINDS = ["bag", "character", "shop", "pharmacy", "gem", "skills", "loot"] as const;
const SIDE_INSET = 8;
const TOP_INSET = 5;
const TOTAL_VERTICAL_INSET = 48;
const WINDOW_GAP = 6;

function usableSize(viewport: WindowViewport) {
  return {
    width: Math.max(1, viewport.width - SIDE_INSET * 2),
    height: Math.max(1, viewport.height - TOTAL_VERTICAL_INSET),
  };
}

export function getEquipmentWindowGeometry(
  kind: DraggableWindowKind,
  viewport: WindowViewport,
  mode: EquipmentWindowMode = "menu",
) {
  const size = PANEL_SIZES[kind === "gem" ? mode : kind];
  const available = usableSize(viewport);
  return { ...size, scale: Math.min(1, available.width / size.width, available.height / size.height) };
}

export function getDefaultEquipmentWindowPosition(
  kind: EquipmentWindowKind,
  viewport: WindowViewport,
  mode?: EquipmentWindowMode,
): WindowPoint {
  const available = usableSize(viewport);
  const panel = getEquipmentWindowGeometry(kind, viewport, mode);
  const width = panel.width * panel.scale;
  const height = panel.height * panel.scale;
  const centeredX = SIDE_INSET + (available.width - width) / 2;
  const centeredY = TOP_INSET + (available.height - height) / 2;

  if (kind === "loot") return clampEquipmentWindowPosition(kind, { x: viewport.width - 411, y: viewport.height - 360 }, viewport);
  if (kind === "pharmacy") {
    const [x, y] = pharmacyClient.frame.anchor;
    const [offsetX, offsetY] = pharmacyClient.frame.offset;
    return clampEquipmentWindowPosition(kind, { x: viewport.width * x + offsetX, y: viewport.height * y + offsetY }, viewport);
  }
  if (kind === "gem" && mode === "compose") {
    const [x, y] = gemComposeClient.frame.anchor;
    return clampEquipmentWindowPosition(kind, { x: viewport.width * x, y: viewport.height * y }, viewport, mode);
  }

  // A fixed pair of defaults preserves the initial Shop layout without making either
  // window's coordinates depend on whether its neighbor is currently open.
  if (kind === "shop" || kind === "bag") {
    const shop = getEquipmentWindowGeometry("shop", viewport);
    const bag = getEquipmentWindowGeometry("bag", viewport);
    const shopWidth = shop.width * shop.scale;
    const bagWidth = bag.width * bag.scale;
    const pairWidth = shopWidth + WINDOW_GAP + bagWidth;
    if (pairWidth <= available.width) {
      const shopX = SIDE_INSET + (available.width - pairWidth) / 2;
      return { x: kind === "shop" ? shopX : shopX + shopWidth + WINDOW_GAP, y: centeredY };
    }

    const shopHeight = shop.height * shop.scale;
    const bagHeight = bag.height * bag.scale;
    const pairHeight = shopHeight + WINDOW_GAP + bagHeight;
    if (pairHeight <= available.height) {
      const shopY = TOP_INSET + (available.height - pairHeight) / 2;
      return { x: centeredX, y: kind === "shop" ? shopY : shopY + shopHeight + WINDOW_GAP };
    }

    if (kind === "bag") {
      return { x: SIDE_INSET + available.width - bagWidth, y: TOP_INSET + available.height - bagHeight };
    }
    return { x: centeredX, y: TOP_INSET };
  }

  return { x: kind === "gem" ? SIDE_INSET : centeredX, y: centeredY };
}

export function clampEquipmentWindowPosition(
  kind: DraggableWindowKind,
  position: WindowPoint,
  viewport: WindowViewport,
  mode?: EquipmentWindowMode,
): WindowPoint {
  const panel = getEquipmentWindowGeometry(kind, viewport, mode);
  const width = panel.width * panel.scale;
  const height = panel.height * panel.scale;
  return {
    x: Math.max(0, Math.min(position.x, viewport.width - width)),
    y: Math.max(0, Math.min(position.y, viewport.height - height)),
  };
}

type PanelBounds = WindowPoint & WindowViewport;

function findFreeWindowPosition(panel: PanelBounds, occupied: readonly PanelBounds[], viewport: WindowViewport): WindowPoint {
  const columns = [panel.x];
  const rows = [panel.y];
  for (const other of occupied) {
    columns.push(other.x - panel.width - WINDOW_GAP, other.x + other.width + WINDOW_GAP);
    rows.push(other.y - panel.height - WINDOW_GAP, other.y + other.height + WINDOW_GAP);
  }
  let closest: WindowPoint = { x: panel.x, y: panel.y };
  let distance = Infinity;
  for (const x of columns) {
    if (x < 0 || x + panel.width > viewport.width) continue;
    for (const y of rows) {
      if (y < 0 || y + panel.height > viewport.height) continue;
      const fromDefault = Math.hypot(x - panel.x, y - panel.y);
      if (fromDefault >= distance) continue;
      const fits = occupied.every(other =>
        x + panel.width + WINDOW_GAP <= other.x || other.x + other.width + WINDOW_GAP <= x
        || y + panel.height + WINDOW_GAP <= other.y || other.y + other.height + WINDOW_GAP <= y);
      if (!fits) continue;
      closest = { x, y };
      distance = fromDefault;
    }
  }
  return closest;
}

export function layoutEquipmentWindows(
  openingOrder: readonly EquipmentWindowKind[],
  viewport: WindowViewport,
  saved: EquipmentWindowPositions,
  gemMode?: EquipmentWindowMode,
): EquipmentWindowPositions {
  const positions: EquipmentWindowPositions = {};
  const occupied: PanelBounds[] = [];
  for (const kind of openingOrder) {
    const mode = kind === "gem" ? gemMode : undefined;
    const preferred = saved[kind] ?? getDefaultEquipmentWindowPosition(kind, viewport, mode === "compose" ? mode : undefined);
    const point = clampEquipmentWindowPosition(kind, preferred, viewport, mode);
    const { width, height, scale } = getEquipmentWindowGeometry(kind, viewport, mode);
    const footprint = { width: width * scale, height: height * scale };
    // Older windows and user-dragged positions get first use of their space.
    const placed = !saved[kind] && (
      kind === "skills" || mode === "compose" || positions.skills ||
      kind === "pharmacy" || (kind === "bag" && positions.pharmacy)
    )
      ? findFreeWindowPosition({ ...point, ...footprint }, occupied, viewport)
      : point;
    positions[kind] = placed;
    occupied.push({ ...placed, ...footprint });
  }
  return positions;
}

export function parseEquipmentWindowPositions(raw: string | null): EquipmentWindowPositions {
  if (!raw) return {};
  try {
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    const positions: EquipmentWindowPositions = {};
    for (const kind of WINDOW_KINDS) {
      const point = (saved as Record<string, unknown>)[kind];
      if (!point || typeof point !== "object") continue;
      const { x, y } = point as Partial<WindowPoint>;
      if (typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y)) {
        positions[kind] = { x, y };
      }
    }
    return positions;
  } catch {
    return {};
  }
}
