export function currentSeason() {
  const id = process.env.LUOYANG_SEASON_ID?.trim() || "thien-tu-1";
  const value = process.env.LUOYANG_SEASON_ENDS_AT?.trim();
  const cutoff = value ? Date.parse(value) : undefined;
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || (value && (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) || !Number.isFinite(cutoff)))) {
    throw new Error("Invalid Lạc Dương season configuration");
  }
  return { id, cutoff };
}
