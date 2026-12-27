/** How far a crowded scene is cut back: 0 draws everything, 3 is the lightest. */
export type CrowdLevel = 0 | 1 | 2 | 3;

const CROWD_SIZE = 12;
const SLOW_FRAME = 1 / 29;
const FAST_FRAME = 1 / 42;
const LOWER_AFTER = 0.7;
const RAISE_AFTER = 3;
const SMOOTHING = 0.5;

/** Follows the frame time, and gives up detail only while many players are around and the computer cannot keep up. */
export function createCrowdLoad() {
  let level: CrowdLevel = 0;
  let average = 0;
  let heldFor = 0;

  return {
    level: () => level,
    update(delta: number, players: number, lowEffects = false): CrowdLevel {
      if (players <= CROWD_SIZE) {
        average = heldFor = level = 0;
        return level;
      }
      const floor = lowEffects ? 1 : 0;
      if (level < floor) level = floor;
      if (!(delta > 0)) return level;
      average = average ? average + (delta - average) * Math.min(1, delta / SMOOTHING) : delta;
      heldFor += delta;
      const step = average > SLOW_FRAME && heldFor >= LOWER_AFTER ? 1 : average < FAST_FRAME && heldFor >= RAISE_AFTER ? -1 : 0;
      const next = Math.min(3, Math.max(floor, level + step)) as CrowdLevel;
      if (next !== level) {
        level = next;
        heldFor = 0;
      }
      return level;
    },
  };
}
