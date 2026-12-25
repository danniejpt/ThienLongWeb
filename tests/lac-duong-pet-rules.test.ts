import assert from "node:assert/strict";
import test from "node:test";
import { applyEquipmentAction, consumePetItem, initialEquipmentState, restoreEquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import {
  allocatePetPoints, awardPetExperience, feedPet, gainPetExperience, hatchPet, learnPetSkill, petDetails, petExperienceForKill, petFreePoints,
  petResetFee, petRosterLimit, petSkillMagnitude, petSkillProcChance, petStats, petSummonBlocker, petXpToNext, PET_REBIRTH_SCROLL, PET_SKILLS,
  playWithPet, resetPet, revealPetGrowth,
} from "../lib/lac-duong-pets";

test("Hoàn Đồng scrolls stack to the client limit and remain usable after loading or splitting", () => {
  let state = initialEquipmentState();
  state.wallet.knb = 100_000;
  const itemId = PET_REBIRTH_SCROLL.itemId;
  const scrolls = () => state.bag.items.flatMap(item => item?.kind === "loot" && item.itemId === itemId ? [item] : []);
  for (const quantity of [99, 99, 54]) {
    const action = applyEquipmentAction(state, { type: "purchase", offerId: `knb-${itemId}`, quantity });
    assert.equal(action.ok, true, action.message);
    state = action.state;
  }
  state = restoreEquipmentState(JSON.stringify(state));
  assert.deepEqual(scrolls().map(item => item.quantity), [250, 2]);
  const full = scrolls()[0];
  const slot = state.bag.items.indexOf(full);
  state = applyEquipmentAction(state, { type: "split", itemId: full.id, quantity: 4 }).state;
  const split = state.bag.items.findIndex(item => item?.kind === "loot" && item.itemId === itemId && item.quantity === 4);
  assert.ok(split >= 0);
  const merged = applyEquipmentAction(state, { type: "move", tab: "items", from: split, to: slot });
  assert.equal(merged.ok, true, merged.message);
  state = consumePetItem(merged.state, full.id)!.state;
  assert.deepEqual(scrolls().map(item => item.quantity), [249, 2]);
});

test("pet attributes reproduce the level 10 hedgehog reference", () => {
  const pet = {
    ...hatchPet("hedgehog", "pet", () => 0)!,
    level: 10, growth: 642, skillIds: [],
    baseAttributes: { strength: 23, spirit: 25, vitality: 22, willpower: 5, agility: 27 },
    aptitudes: { strength: 940, spirit: 920, vitality: 943, willpower: 947, agility: 947 },
  };
  const stats = petStats(pet);
  assert.equal(stats.maxHp, 955);
  assert.equal(stats.physicalAttack, 567);
  assert.equal(stats.magicAttack, 580);
  assert.equal(stats.physicalDefense, 512);
  assert.equal(stats.magicDefense, 340);
  assert.equal(stats.dodge, 51);
  assert.equal(stats.hit, 154);
  assert.equal(petXpToNext(10), 3_024);
  assert.equal(petFreePoints(pet), 45);
  assert.equal(allocatePetPoints(pet, { vitality: 46 }), null);
  const raised = allocatePetPoints(pet, { vitality: 1 })!;
  assert.equal(petFreePoints(raised), 44);
  assert.ok(petStats(raised).maxHp > stats.maxHp);
});

test("egg, growth inspection, feeding, play and XP use their own limits", () => {
  const pet = hatchPet("rabbit", "pet", () => 0)!;
  assert.equal(pet.level, 1);
  assert.equal(petDetails(pet).growth, null);
  const known = revealPetGrowth(pet);
  assert.equal(petDetails(known).growth, 540);
  const reset = resetPet(known, () => 0.999);
  assert.equal(petDetails(reset).growth, null);
  assert.ok(reset.aptitudes.spirit > known.aptitudes.spirit);
  assert.equal(reset.growth, 810);
  assert.equal(resetPet(known, () => 0).growth, 594);
  assert.equal(petResetFee(known), 4_500);
  const tired = { ...pet, hp: 10, happiness: 30 };
  const fed = feedPet(tired)!;
  assert.equal(fed.hp, petStats(tired).maxHp);
  assert.equal(fed.happiness, 31);
  const played = playWithPet(tired)!;
  assert.equal(played.happiness, 60);
  assert.equal(petSummonBlocker(played, 5), undefined);
  assert.equal(petRosterLimit(20), 2);
  assert.equal(petRosterLimit(21), 3);
  assert.equal(petRosterLimit(90), 6);
  assert.equal(petExperienceForKill(1_000, 5, 20), 30_000);
  assert.equal(petExperienceForKill(1_000, 5, 85), 12_000);
  const capped = gainPetExperience(tired, 50_000, 5);
  assert.equal(capped.level, 10);
  assert.equal(capped.xp, 0);
  assert.equal(gainPetExperience(capped, 20, 5), capped);
});

test("earned pet XP includes points spent leveling and excludes the overflow at the cap", () => {
  const pet = { ...hatchPet("rabbit", "pet", () => 0.5)!, xp: 40 };
  const reward = awardPetExperience(pet, 26, 2, () => 0.5);
  assert.equal(reward.record.level, 2);
  assert.equal(reward.record.xp, 21);
  assert.equal(reward.gained, 26);

  const nearCap = { ...reward.record, level: 6, xp: petXpToNext(6) - 3 };
  const capped = awardPetExperience(nearCap, 26, 2, () => 0.5);
  assert.equal(capped.record.level, 7);
  assert.equal(capped.record.xp, 0);
  assert.equal(capped.gained, 3);
  assert.deepEqual(awardPetExperience(capped.record, 26, 2), { record: capped.record, gained: 0 });
});

test("lesson selection preserves manual and passive slots and applies native skill scaling", () => {
  let pet = { ...hatchPet("rabbit", "pet", () => 0)!, skillIds: [688, 670] };
  pet = learnPetSkill(pet, 689)!;
  assert.deepEqual(pet.skillIds, [689, 670]);
  pet = learnPetSkill(pet, 742)!;
  assert.deepEqual(pet.skillIds, [689, 670, 742]);
  pet = learnPetSkill(pet, 668, () => 0.9)!;
  assert.deepEqual(pet.skillIds, [689, 668, 742]);
  assert.equal(learnPetSkill(pet, 668), null);
  const ice = PET_SKILLS.get(702)!;
  assert.equal(petSkillProcChance(ice, "timid"), 20);
  assert.equal(petSkillProcChance(ice, "brave"), 5);
  assert.equal(petSkillProcChance(PET_SKILLS.get(710)!, "clever"), 20);
  assert.equal(ice.effect.kind, "attack");
  assert.equal(petSkillMagnitude(ice.effect.channels.ice!, 9), 261);
  assert.equal(petSkillMagnitude(ice.effect.channels.ice!, 10), 297);
});

test("level-up realization uses innate slots and keeps higher-rank skills", () => {
  const empty = { ...hatchPet("rabbit", "pet", () => 0)!, skillIds: [] };
  const manual = gainPetExperience(empty, petXpToNext(empty.level), 10, () => 0);
  assert.deepEqual(manual.skillIds, [688]);
  const passive = gainPetExperience(manual, petXpToNext(manual.level), 10, () => 0.01);
  assert.deepEqual(passive.skillIds, [688, 670]);
  const trained = { ...manual, skillIds: [688, 671] };
  const advanced = gainPetExperience(trained, petXpToNext(trained.level), 10, () => 0);
  assert.deepEqual(advanced.skillIds, trained.skillIds);
});
