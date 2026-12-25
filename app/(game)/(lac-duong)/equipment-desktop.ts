import type { EquipmentWindow, EquipmentWindows, GemWindow } from "./equipment-panels";

export type EquipmentDesktop = {
  windows: EquipmentWindows;
  openingOrder: EquipmentWindow[];
};

export function initialEquipmentDesktop(): EquipmentDesktop {
  return { windows: {}, openingOrder: [] };
}

export function closeEquipmentWindow(desktop: EquipmentDesktop, kind: EquipmentWindow): EquipmentDesktop {
  if (!desktop.windows[kind]) return desktop;
  return {
    windows: { ...desktop.windows, [kind]: false },
    openingOrder: desktop.openingOrder.filter(window => window !== kind),
  };
}

function openBagIfMissing(desktop: EquipmentDesktop): EquipmentDesktop {
  if (desktop.windows.bag) return desktop;
  return addWindow(desktop, "bag", { ...desktop.windows, bag: true });
}

function addWindow(desktop: EquipmentDesktop, kind: EquipmentWindow, windows: EquipmentWindows): EquipmentDesktop {
  return {
    windows,
    openingOrder: [...desktop.openingOrder, kind],
  };
}

export function openEquipmentWindow(
  desktop: EquipmentDesktop,
  kind: Exclude<EquipmentWindow, "gem">,
): EquipmentDesktop {
  if (desktop.windows[kind]) return desktop;
  const next = kind === "shop" || kind === "pharmacy" ? openBagIfMissing(desktop) : desktop;
  return addWindow(next, kind, { ...next.windows, [kind]: true });
}

export function toggleEquipmentWindow(
  desktop: EquipmentDesktop,
  kind: Exclude<EquipmentWindow, "gem">,
): EquipmentDesktop {
  return desktop.windows[kind] ? closeEquipmentWindow(desktop, kind) : openEquipmentWindow(desktop, kind);
}

export function openEquipmentGemWindow(desktop: EquipmentDesktop): EquipmentDesktop {
  const next = openBagIfMissing(desktop);
  if (next.windows.gem) return next;
  return addWindow(next, "gem", { ...next.windows, gem: { mode: "menu" } });
}

export function changeEquipmentGemWindow(
  desktop: EquipmentDesktop,
  previous: GemWindow,
  changes: Partial<GemWindow>,
): EquipmentDesktop {
  if (desktop.windows.gem !== previous) return desktop;
  return { ...desktop, windows: { ...desktop.windows, gem: { ...previous, ...changes } } };
}
