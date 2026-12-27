import { rollHighLevelGemLoot, rollTenStarLoot, rollUpgradeLoot } from "../../app/(game)/(lac-duong)/equipment-state";
import { HOA_DANG_HAMMER, type HoaDangDrop } from "../hoa-dang";
import { SONGSHAN_CHARM, SONGSHAN_GOLD, SONGSHAN_KNB } from "../lac-duong-combat/songshan";

type Random = () => number;
type Reward = HoaDangDrop | ((random: Random) => HoaDangDrop);
type RewardEntry = readonly [percent: number, reward: Reward];

const charm = { itemId: SONGSHAN_CHARM, quantity: 1 } as const;
const tenGold = { itemId: SONGSHAN_GOLD, quantity: 1, goldValue: 10 } as const;
const gem8 = (random: Random) => rollHighLevelGemLoot(8, random);

const FLIGHT_REWARDS: readonly RewardEntry[] = [
  [20, rollTenStarLoot],
  [30, charm],
  [20, gem8],
  [10, random => rollHighLevelGemLoot(9, random)],
  [50, { itemId: SONGSHAN_KNB, quantity: 1, knbValue: 10_000 }],
  [50, tenGold],
  [70, { itemId: HOA_DANG_HAMMER, quantity: 1 }],
  [20, rollUpgradeLoot],
];

const BREAK_REWARDS: readonly RewardEntry[] = [
  [15, rollTenStarLoot],
  [15, charm],
  [10, gem8],
  [30, { itemId: SONGSHAN_KNB, quantity: 1, knbValue: 5_000 }],
  [30, tenGold],
];

const makeReward = (reward: Reward, random: Random) => typeof reward === "function" ? reward(random) : reward;

export function rollFlightRewards(random: Random): HoaDangDrop[] {
  return FLIGHT_REWARDS.filter(([percent]) => random() < percent / 100)
    .map(([, reward]) => makeReward(reward, random));
}

export function rollBreakReward(random: Random): HoaDangDrop {
  let roll = random() * 100;
  for (const [percent, reward] of BREAK_REWARDS) {
    roll -= percent;
    if (roll < 0) return makeReward(reward, random);
  }
  throw new Error("Invalid Hoa Dang break reward roll");
}
