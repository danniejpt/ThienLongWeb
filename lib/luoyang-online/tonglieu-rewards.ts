import {
  HIGH_ARTIFACTS, LEVEL_11X_EQUIPMENT, rollHighLevelGemLoot, rollKimSiLoot, rollTenStarLoot, rollUpgradeLoot, TRUE_TRUNG_LAU, TRUNG_LAU_EQUIPMENT,
} from "../../app/(game)/(lac-duong)/equipment-state";
import { SONGSHAN_CHARM, SONGSHAN_KNB, type SongshanLootItem } from "../lac-duong-combat/songshan";

type Tier = { upTo: number; knb: { won: number; lost: number }; charms: { won: number; lost: number }; gem?: { level: 8 | 9; percent: number };
  set8x: number; rare?: { level11x: number; artifact: number; trungLau: number; kimSi: number };
  /** Bundles of upgrade materials the shop does not sell. */
  bundles: number };
/** Ranks are counted within a side, bots included. Chances are in percent. */
export const TONGLIEU_REWARDS: readonly Tier[] = [
  { upTo: 1, knb: { won: 50_000, lost: 30_000 }, charms: { won: 3, lost: 3 }, gem: { level: 9, percent: 100 }, set8x: 100, rare: { level11x: 10, artifact: 3, trungLau: 1, kimSi: 3 }, bundles: 3 },
  { upTo: 3, knb: { won: 35_000, lost: 20_000 }, charms: { won: 2, lost: 2 }, gem: { level: 8, percent: 100 }, set8x: 100, rare: { level11x: 5, artifact: 1.5, trungLau: 0.5, kimSi: 1.5 }, bundles: 2 },
  { upTo: 10, knb: { won: 25_000, lost: 15_000 }, charms: { won: 1, lost: 1 }, gem: { level: 8, percent: 20 }, set8x: 50, rare: { level11x: 2, artifact: 0.6, trungLau: 0.2, kimSi: 0.6 }, bundles: 1 },
  { upTo: Infinity, knb: { won: 15_000, lost: 10_000 }, charms: { won: 1, lost: 0 }, set8x: 20, bundles: 0 },
];

export function rollTongLieuReward(rank: number, won: boolean, random: () => number): SongshanLootItem[] {
  const tier = TONGLIEU_REWARDS.find(({ upTo }) => rank <= upTo)!;
  const outcome = won ? "won" : "lost";
  const hits = (percent: number) => random() * 100 < percent;
  const items: SongshanLootItem[] = [];
  let knb = tier.knb[outcome];
  for (; knb >= 10_000; knb -= 10_000) items.push({ itemId: SONGSHAN_KNB, quantity: 1, knbValue: 10_000 });
  for (; knb >= 5_000; knb -= 5_000) items.push({ itemId: SONGSHAN_KNB, quantity: 1, knbValue: 5_000 });
  for (let count = 0; count < tier.charms[outcome]; count++) items.push({ itemId: SONGSHAN_CHARM, quantity: 1 });
  if (tier.gem && hits(tier.gem.percent)) items.push(rollHighLevelGemLoot(tier.gem.level, random));
  if (hits(tier.set8x)) items.push(rollTenStarLoot(random));
  if (tier.rare) {
    if (hits(tier.rare.level11x)) items.push(rollTenStarLoot(random, LEVEL_11X_EQUIPMENT));
    if (hits(tier.rare.artifact)) items.push(rollTenStarLoot(random, HIGH_ARTIFACTS));
    if (hits(tier.rare.trungLau)) {
      const best = random() < 0.2;
      items.push(rollTenStarLoot(random, TRUNG_LAU_EQUIPMENT.filter(({ itemId }) => TRUE_TRUNG_LAU.has(itemId) === best)));
    }
  }
  if (tier.rare && hits(tier.rare.kimSi)) items.push(rollKimSiLoot(random));
  for (let count = 0; count < tier.bundles; count++) items.push(rollUpgradeLoot(random));
  return items;
}
