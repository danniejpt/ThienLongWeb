export const GAME_CLOCK_STORAGE_KEY = "luoyang-clock-start-v1";
export const GAME_START_HOUR = 8;
export const GAME_DAY_MS = 30 * 60_000;

export function gameHourAt(startedAt: number, now: number) {
  const elapsed = Math.max(0, now - startedAt);
  return (GAME_START_HOUR + elapsed % GAME_DAY_MS * 24 / GAME_DAY_MS) % 24;
}

export function gameClockStartAt(hour: number, now: number) {
  const elapsedHours = ((hour - GAME_START_HOUR) % 24 + 24) % 24;
  return now - Math.round(elapsedHours * GAME_DAY_MS / 24);
}

export function gameMinute(hour: number) {
  if (!Number.isFinite(hour)) return 0;
  const minutes = Math.floor(hour * 60 + 1e-8);
  return ((minutes % 1440) + 1440) % 1440;
}
