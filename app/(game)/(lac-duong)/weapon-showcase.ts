export const WEAPON_SHOWCASE_IDLE_MS = 6_000;
export const WEAPON_SHOWCASE_DURATION_MS = 12_000;

export type WeaponShowcase = { itemId: number; startsAt: number };

export function hasWeaponShowcase(itemId: number | undefined): itemId is number {
  return itemId === 10102205 || itemId === 10102225;
}

export function weaponShowcaseFrame(showcase: WeaponShowcase | undefined, now: number,
  target?: { startsAt: number; elapsedMs: number }) {
  if (!showcase || now < showcase.startsAt) return;
  const period = WEAPON_SHOWCASE_IDLE_MS + WEAPON_SHOWCASE_DURATION_MS;
  const elapsedMs = (now - showcase.startsAt) % period;
  if (elapsedMs >= WEAPON_SHOWCASE_DURATION_MS) return;
  const frame = target ?? { startsAt: 0, elapsedMs: 0 };
  frame.startsAt = now - elapsedMs;
  frame.elapsedMs = elapsedMs;
  return frame;
}
