import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { PET_SUMMON_SKILL } from "../lib/lac-duong-combat/basic-skills";
import { getCombatCatalog, getDefaultAttackSkill } from "../lib/lac-duong-combat/catalog";
import { combatStatsFor, createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import type { ArenaPoint, PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState, type SongshanSpawn } from "../lib/lac-duong-combat/songshan";
import { hatchPet, isMutatedPet, petAttackTraits, petDisplayName, petMaxLevel, petSkillCooldownKey, petSkillMagnitude, petStats, petSummonBlocker, petXpToNext, PET_ATTACK_TRAITS, PET_FOOD,
  PET_GROWTH_CHECK_FEE, PET_PASSIVE_INITIAL_DELAY_MS, PET_REBIRTH_SCROLL, PET_SKILLS, PET_SPECIES } from "../lib/lac-duong-pets";
import { PET_MUTATION_EGGS } from "../lib/lac-duong-pets/mutations";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { VAN_DIEU_DIEU_NPC_ID } from "../lib/luoyang-npc-services";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { GAME_PROTOCOL_VERSION, parseGameMessage, PET_MOTION_VERSION, SNAPSHOT_DELTA_VERSION, type PetIntent } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";
import { ActiveWorldPet, petFollowSpacing } from "../lib/luoyang-online/world-pet";

const geometry = loadWorldGeometry();
const now = 1_800_000_000_000;
const character = { ...defaultLuoyangAppearance("male"), name: "Kiếm Khách" };
const act = (world: GameWorld, intent: PetIntent) => world.perform({ type: "pet", intent });
const owned = (world: GameWorld) => world.view(0, true).pets?.pets[0];

function buy(world: GameWorld, templateId: number) {
  assert.equal(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${templateId}` } }).ok, true);
  const item = world.equipment.bag.items.find(item => item?.itemId === templateId);
  assert.ok(item);
  return item;
}

test("compact pet movement is negotiated independently of the legacy snapshot handshake", () => {
  const auth = { type: "authenticate", version: GAME_PROTOCOL_VERSION, mapVersion: "0".repeat(64),
    ticket: "a".repeat(43), snapshotDelta: SNAPSHOT_DELTA_VERSION };
  assert.deepEqual(parseGameMessage(auth), auth);
  const compact = { ...auth, petMotion: PET_MOTION_VERSION };
  assert.deepEqual(parseGameMessage(compact), compact);
  assert.equal(parseGameMessage({ ...compact, petMotion: 2 }), null);
});

test("pet combat caches retain scheduled buffs and refresh the derived stats after leveling", () => {
  const record = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  const id = `peer:pet:${randomUUID()}:${record.id}` as const;
  const active = new ActiveWorldPet(id, record, { x: 256, z: 250 }, 0, getCombatCatalog(), () => 0.5);
  const base = active.maxHp;
  active.receive({ target: id, skillId: 1, masteryLevel: 1, effects: [
    { kind: "status", recipient: "player", status: { id: 42_000, label: "Huyết", kind: "buff",
      durationMs: 200, resourceLimitChanges: { hp: 100 } } },
  ] }, now);
  assert.equal(active.maxHp, base + 100);
  assert.equal(active.deadline, now + 200);
  active.replace({ ...active.record, xp: 5, happiness: 90, name: "Tiểu Bạch" }, now + 30);
  assert.equal(active.maxHp, base + 100);
  assert.equal(active.view(active.record.name!, now + 30).buffs?.length, 1);
  active.advance(now + 200);
  assert.equal(active.maxHp, base);
  assert.equal(active.deadline, Infinity);
  assert.equal(active.buffs(), undefined);
  active.replace({ ...active.record, level: 2 }, now + 250);
  assert.equal(active.maxHp, petStats(active.record).maxHp);
  assert.ok(active.maxHp > base);
});

test("pet mutations require receipts, and pet targets are available only to selection and inspection", () => {
  const pet = randomUUID();
  const target = `peer:pet:${randomUUID()}:${pet}`;
  const envelope = { type: "action", seq: 1 };
  const summon = { ...envelope, action: { type: "pet", intent: { type: "summon", petId: pet } } };
  assert.equal(parseGameMessage(summon), null);
  assert.ok(parseGameMessage({ ...summon, id: randomUUID() }));
  assert.ok(parseGameMessage({ ...envelope, action: { type: "select", target } }));
  assert.ok(parseGameMessage({ ...envelope, action: { type: "pet", intent: { type: "inspect", target } } }));
  assert.equal(parseGameMessage({ ...envelope, action: { type: "attack", target } }), null);
  assert.equal(parseGameMessage({ ...envelope, action: { type: "select", target: `${target}:extra` } }), null);
  const reset = { ...envelope, id: randomUUID(), action: { type: "pet", intent: { type: "reset", petId: pet } } };
  assert.equal(parseGameMessage(reset), null);
  assert.ok(parseGameMessage({ ...reset, action: { type: "pet", intent: { type: "reset", petId: pet, itemId: "bag-reset" } } }));
  const ground = { ...envelope, action: { type: "pet", intent: { type: "cast", petId: pet, skillId: 742, ground: { x: 130, z: 150 } } } };
  assert.ok(parseGameMessage(ground));
  assert.equal(parseGameMessage({ ...ground, action: { ...ground.action, intent: { ...ground.action.intent, ground: { x: -1, z: 150 } } } }), null);
  const rename = { ...envelope, action: { type: "pet", intent: { type: "rename", petId: pet, name: "Tiểu Bạch" } } };
  assert.equal(parseGameMessage(rename), null);
  assert.ok(parseGameMessage({ ...rename, id: randomUUID() }));
  const release = { ...envelope, action: { type: "pet", intent: { type: "release", petId: pet } } };
  assert.equal(parseGameMessage(release), null);
  assert.ok(parseGameMessage({ ...release, id: randomUUID() }));
});

test("releasing a resting pet preserves the active pet and saves the new owner roster", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const active = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  const resting = hatchPet("hedgehog", randomUUID(), () => 0.5)!;
  const waiting = hatchPet("tortoise", randomUUID(), () => 0.5)!;
  state.pets = { pets: [active, resting, waiting], activePetId: active.id };
  const world = new GameWorld(state, equipment, map, () => 0.5);

  assert.equal(act(world, { type: "release", petId: randomUUID() }).code, "pet_missing");
  assert.equal(act(world, { type: "release", petId: active.id }).code, "pet_release_active");
  assert.equal(act(world, { type: "summon", petId: waiting.id }).ok, true);
  assert.equal(act(world, { type: "release", petId: waiting.id }).code, "pet_release_busy");
  assert.equal(act(world, { type: "release", petId: resting.id }).ok, true);
  assert.equal(act(world, { type: "release", petId: resting.id }).code, "pet_missing");

  const saved = world.checkpoint();
  const reloaded = new GameWorld(saved.state, saved.equipment, map, () => 0.5);
  const roster = reloaded.view(0, false).pets!;
  assert.equal(roster.activePetId, active.id);
  assert.deepEqual(roster.pets.map(pet => pet.id), [active.id, waiting.id]);
});

test("a purchased egg opens once and NPC training charges a book, gold and only the owning pet", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const npc = map.npcs.get(VAN_DIEU_DIEU_NPC_ID)!;
  state.combat.position = { x: npc.x, z: npc.z - 2 };
  equipment.wallet.knb = 10_000;
  equipment.wallet.gold = 100_000;
  equipment.wallet.jiaozi = 2_500;
  const world = new GameWorld(state, equipment, map, () => 0.5);

  const egg = buy(world, 30309004);
  const opened = act(world, { type: "hatch", itemId: egg.id });
  assert.ok(opened.ok && opened.pet);
  const petId = opened.pet.id;
  assert.equal(opened.pet.speciesId, "tortoise");
  assert.equal(act(world, { type: "hatch", itemId: egg.id }).ok, false);
  assert.equal(world.view(0, false).pets?.pets.length, 1);
  assert.equal(opened.pet.growth, null);
  const beforeCheck = { ...world.equipment.wallet };
  assert.equal(act(world, { type: "checkGrowth", petId }).pet?.growth, owned(world)?.growth);
  assert.deepEqual(world.equipment.wallet, { ...beforeCheck, jiaozi: 2_500 - PET_GROWTH_CHECK_FEE });
  const checkedRevision = world.equipment.revision;
  assert.equal(act(world, { type: "checkGrowth", petId }).pet?.growth, owned(world)?.growth);
  assert.equal(world.equipment.revision, checkedRevision);

  const book = buy(world, 30402092);
  assert.equal(act(world, { type: "learn", petId: randomUUID(), itemId: book.id }).ok, false);
  assert.ok(world.equipment.bag.items.some(item => item?.id === book.id));
  const gold = world.equipment.wallet.gold;
  const { jiaozi } = world.equipment.wallet;
  assert.deepEqual(act(world, { type: "learn", petId, itemId: book.id }), {
    ok: true, message: "Trân Thú Quy Bảo Bảo của các hạ đã học tập được kỹ năng Cao Liên Kích.",
  });
  assert.equal(world.equipment.wallet.gold, gold);
  assert.equal(world.equipment.wallet.jiaozi, jiaozi! - 1_000);
  assert.ok(owned(world)?.skillIds.includes(727));
  assert.ok(!world.equipment.bag.items.some(item => item?.id === book.id));

  const wrongReagent = buy(world, PET_FOOD.itemId);
  assert.equal(act(world, { type: "reset", petId, itemId: wrongReagent.id }).code, "pet_reset_scroll");
  assert.equal(world.equipment.bag.items.find(item => item?.id === wrongReagent.id), wrongReagent);
  const reagent = buy(world, PET_REBIRTH_SCROLL.itemId);
  const blockedBook = buy(world, 30402060);
  assert.equal(act(world, { type: "summon", petId }).ok, true);
  world.advance(now + PET_SUMMON_SKILL.chargeMs);
  const beforeBlockedServices = world.equipment;
  assert.equal(act(world, { type: "checkGrowth", petId }).code, "pet_growth_active");
  assert.equal(act(world, { type: "reset", petId, itemId: reagent.id }).code, "pet_reset_active");
  assert.equal(act(world, { type: "learn", petId, itemId: blockedBook.id }).code, "pet_learn_active");
  assert.equal(world.equipment, beforeBlockedServices);
  assert.ok(world.equipment.bag.items.some(item => item?.id === reagent.id));
  assert.ok(world.equipment.bag.items.some(item => item?.id === blockedBook.id));
  assert.equal(act(world, { type: "recall", petId }).ok, true);
  const reset = act(world, { type: "reset", petId, itemId: reagent.id });
  assert.ok(reset.ok && reset.pet);
  assert.equal(reset.pet.growth, null);
  assert.ok(reset.pet.skillIds.includes(727));
  assert.equal(world.equipment.wallet.gold, gold - 3_100);
  assert.equal(world.equipment.wallet.jiaozi, 0);
  assert.ok(!world.equipment.bag.items.some(item => item?.id === reagent.id));

  const saved = world.checkpoint();
  saved.state.combat.position = { x: 186, z: 322 };
  const reloaded = new GameWorld(saved.state, saved.equipment, map, () => 0.5);
  assert.equal(owned(reloaded)?.id, petId);
  assert.equal(act(reloaded, { type: "checkGrowth", petId }).code, "npc_out_of_range");
  assert.equal(act(reloaded, { type: "reset", petId, itemId: reagent.id }).code, "npc_out_of_range");
  assert.equal(reloaded.equipment.wallet.gold, gold - 3_100);
});

test("learning notices name the actual new skill when a book upgrades or replaces another skill", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const npc = map.npcs.get(VAN_DIEU_DIEU_NPC_ID)!;
  state.combat.position = { x: npc.x, z: npc.z - 2 };
  equipment.wallet.knb = 10_000;
  equipment.wallet.gold = 100_000;
  const pet = { ...hatchPet("tortoise", randomUUID(), () => 0.5)!, name: "Tiểu Quy", skillIds: [726, 658] };
  state.pets = { pets: [pet], activePetId: null };
  const world = new GameWorld(state, equipment, map, () => 0.99);

  const upgrade = buy(world, 30402092);
  assert.deepEqual(act(world, { type: "learn", petId: pet.id, itemId: upgrade.id }), {
    ok: true, message: "Trân Thú Tiểu Quy của các hạ đã học tập được kỹ năng Cao Liên Kích.",
  });
  assert.deepEqual(owned(world)?.skillIds, [727, 658]);

  const replacement = buy(world, 30402051);
  assert.deepEqual(act(world, { type: "learn", petId: pet.id, itemId: replacement.id }), {
    ok: true, message: "Trân Thú Tiểu Quy của các hạ đã học tập được kỹ năng Cực Băng Chú.",
  });
  assert.deepEqual(owned(world)?.skillIds, [727, 702]);

  const duplicate = buy(world, 30402051);
  const beforeFailure = world.equipment;
  assert.deepEqual(act(world, { type: "learn", petId: pet.id, itemId: duplicate.id }), {
    ok: false, code: "pet_skill_rejected", message: "Trân thú chưa thể học kỹ năng này.",
  });
  assert.equal(world.equipment, beforeFailure);
});

test("the four mutation eggs charge 100,000 KNB, roll rank and profile independently, and cannot be reset", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const npc = map.npcs.get(VAN_DIEU_DIEU_NPC_ID)!;
  state.combat.position = { x: npc.x, z: npc.z - 2 };
  equipment.wallet.knb = 500_000;
  let draws: number[] = [];
  const world = new GameWorld(state, equipment, map, () => draws.shift() ?? 0.25);
  const outcomes = [
    { rank: 7, draw: 0.1, type: "physical", primary: "strength", aptitude: 2090 },
    { rank: 8, draw: 0.8, type: "balanced", primary: "vitality", aptitude: 1999 },
    { rank: 7, draw: 0.5, type: "magic", primary: "spirit", aptitude: 2105 },
    { rank: 8, draw: 0.1, type: "physical", primary: "strength", aptitude: 2153 },
  ] as const;
  const originalEggs = PET_MUTATION_EGGS.filter(({ itemId }) => itemId !== 30310143);
  assert.equal(originalEggs.length, outcomes.length);
  for (const [index, { family, itemId }] of originalEggs.entries()) {
    const previousBalance = world.equipment.wallet.knb;
    const egg = buy(world, itemId);
    assert.equal(world.equipment.wallet.knb, previousBalance - 100_000);
    const outcome = outcomes[index];
    draws = [outcome.rank === 7 ? 0.49 : 0.5, outcome.draw];
    const opened = act(world, { type: "hatch", itemId: egg.id });
    assert.ok(opened.ok && opened.pet);
    assert.equal(opened.pet.speciesId, `${family}-${outcome.rank}`);
    assert.equal(opened.pet.type, outcome.type);
    assert.equal(PET_SPECIES.get(opened.pet.speciesId)?.carryLevel, 85);
    assert.equal(isMutatedPet(opened.pet), true);
    assert.equal(opened.pet.aptitudes[outcome.primary], Math.trunc(outcome.aptitude * 1.00875));
    assert.ok(Object.entries(opened.pet.aptitudes).every(([attribute, value]) =>
      attribute === outcome.primary || value < opened.pet!.aptitudes[outcome.primary]));
    assert.deepEqual(petAttackTraits(opened.pet), PET_ATTACK_TRAITS[outcome.type]);
    assert.equal(act(world, { type: "hatch", itemId: egg.id }).ok, false);
  }
  assert.equal(world.equipment.wallet.knb, 100_000);

  const scroll = buy(world, PET_REBIRTH_SCROLL.itemId);
  const saved = world.checkpoint();
  const reloaded = new GameWorld(saved.state, saved.equipment, map);
  const before = reloaded.view(0, true).pets;
  const wallet = { ...reloaded.equipment.wallet };
  for (const [index, pet] of before!.pets.entries()) {
    assert.equal(pet.type, outcomes[index].type);
    assert.equal(act(reloaded, { type: "reset", petId: pet.id, itemId: scroll.id }).code, "pet_reset_mutation");
  }
  assert.deepEqual(reloaded.view(0, true).pets, before);
  assert.deepEqual(reloaded.equipment.wallet, wallet);
  assert.equal(reloaded.equipment.bag.items.find(item => item?.id === scroll.id), scroll);
});

test("Lục Nhĩ Mỹ Hầu costs 500,000 KNB and rolls both vitality ranges and four independent reductions from level 85", async () => {
  const map = await geometry;
  const itemId = 30310143;
  const outcomes = [
    { rankDraw: 0, vitalityDraw: 0, rank: 7, vitality: 3_000 },
    { rankDraw: 0.49, vitalityDraw: 1 - Number.EPSILON, rank: 7, vitality: 4_000 },
    { rankDraw: 0.5, vitalityDraw: 0, rank: 8, vitality: 4_400 },
    { rankDraw: 0.99, vitalityDraw: 1 - Number.EPSILON, rank: 8, vitality: 5_500 },
  ];
  for (const { rankDraw, vitalityDraw, rank, vitality } of outcomes) {
    const { state, equipment } = initialWorld(character, now);
    equipment.wallet.knb = 1_000_000 - 1;
    const world = new GameWorld(state, equipment, map);
    world.equipment.character.level = 84;
    const egg = buy(world, itemId);
    assert.equal(world.equipment.wallet.knb, 499_999);
    assert.equal(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${itemId}` } }).ok, false);
    assert.equal(act(world, { type: "hatch", itemId: egg.id }).code, "pet_level");
    const beforeHatch = world.checkpoint();
    const eligible = { ...beforeHatch.equipment, character: { ...beforeHatch.equipment.character, level: 85 } };
    const rolls: number[] = [];
    const at85 = new GameWorld(beforeHatch.state, eligible, map, () => rolls.shift() ?? 0);
    rolls.push(rankDraw, 0, vitalityDraw, 0, 1 - Number.EPSILON, 0.5, 0.25);
    const opened = act(at85, { type: "hatch", itemId: egg.id });
    assert.ok(opened.ok && opened.pet);
    assert.equal(opened.pet.speciesId, `luc-nhi-my-hau-${rank}`);
    assert.equal(opened.pet.type, "balanced");
    assert.deepEqual(opened.pet.aptitudes, {
      strength: vitality, spirit: vitality - 500, vitality, willpower: vitality - 250, agility: vitality - 125,
    });
    const saved = at85.checkpoint();
    assert.match(petSummonBlocker(saved.state.pets!.pets[0], 84) ?? "", /Chưa đủ cấp/);
    const reloaded = new GameWorld(saved.state, saved.equipment, map);
    assert.deepEqual(owned(reloaded)?.aptitudes, opened.pet.aptitudes);
    assert.equal(act(reloaded, { type: "summon", petId: opened.pet.id }).ok, true);
    reloaded.advance(now + PET_SUMMON_SKILL.chargeMs);
    assert.equal(reloaded.view(0, false).activePet?.speciesId, opened.pet.speciesId);
  }
});

test("food charges are shared by feeding and play, and play restores the summon threshold", async () => {
  const { state, equipment } = initialWorld(character, now);
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [{ ...pet, happiness: 55, hp: 1 }], activePetId: null };
  equipment.wallet.knb = 1_000;
  const world = new GameWorld(state, equipment, await geometry);
  assert.equal(act(world, { type: "summon", petId: pet.id }).code, "pet_summon_blocked");
  const food = buy(world, PET_FOOD.itemId);
  assert.equal(act(world, { type: "play", petId: pet.id, itemId: food.id }).ok, true);
  assert.equal(owned(world)?.happiness, 60);
  assert.equal(act(world, { type: "feed", petId: pet.id }).ok, true);
  assert.equal(owned(world)?.happiness, 61);
  assert.equal(owned(world)?.hp, petStats(pet).maxHp);
  const savedFood = world.equipment.bag.items.find(item => item?.id === food.id);
  assert.equal(savedFood?.kind === "loot" && savedFood.remaining, PET_FOOD.charges - 2);
  assert.equal(act(world, { type: "summon", petId: pet.id }).ok, true);
  assert.equal(world.view(0, false).activePet, undefined);
  world.advance(now + PET_SUMMON_SKILL.chargeMs);
  assert.equal(world.view(0, false).activePet?.speciesId, "rabbit");
  assert.equal(act(world, { type: "recall", petId: pet.id }).ok, true);
  assert.equal(world.view(0, false).activePet, undefined);
});

test("summoning presents the native owner cast, can be interrupted by movement and materializes only on completion", async () => {
  const { state, equipment } = initialWorld(character, now);
  state.map = "songshan";
  state.combat.position = { x: 60, z: 92 };
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [pet], activePetId: null };
  const world = new GameWorld(state, equipment, await geometry, () => 0.5,
    { playerId: "pet-owner", songshan: createSongshanState(), songshanGeneration: "pets" });
  const summon = { type: "summon", petId: pet.id } as const;
  assert.deepEqual(world.perform({ type: "cast", skillId: PET_SUMMON_SKILL.id }), { ok: false, code: "invalid_skill", message: undefined });
  assert.deepEqual(act(world, summon), { ok: true, walkStopped: true });
  assert.equal(world.peerPresentation().cast?.skillId, PET_SUMMON_SKILL.id);
  assert.equal(world.peerPresentation().cast?.endsAt, now + PET_SUMMON_SKILL.chargeMs);
  assert.equal(world.view(0, false).pets?.activePetId, null);
  assert.equal(world.perform({ type: "move", direction: { x: 1, z: 0 } }).ok, true);
  world.advance(now + 50);
  assert.equal(world.view(0, false).combat.cast, null);
  assert.equal(world.view(0, false).activePet, undefined);
  assert.equal(world.perform({ type: "move", direction: { x: 0, z: 0 } }).ok, true);
  assert.equal(act(world, summon).ok, true);
  const releasesAt = now + 50 + PET_SUMMON_SKILL.chargeMs;
  world.advance(releasesAt - 1);
  assert.equal(world.view(0, false).activePet, undefined);
  world.advance(releasesAt);
  assert.equal(world.view(0, false).pets?.activePetId, pet.id);
  assert.equal(world.view(0, false).combat.recoveryUntil, releasesAt + PET_SUMMON_SKILL.actionMs);
  assert.ok(world.recentPeerEvents().some(event => event.skillId === PET_SUMMON_SKILL.id && event.phase === "release"));
});

test("a mount blocks a new pet cast and interrupts a charged release when mounted before it finishes", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const pet = hatchPet("tortoise", randomUUID(), () => 0.5)!;
  state.pets = { pets: [pet], activePetId: null };
  state.combat.mounted = true;
  const world = new GameWorld(state, equipment, map);
  assert.equal(act(world, { type: "summon", petId: pet.id }).code, "pet_summon_mounted");
  assert.equal(world.view(0, false).combat.cast, null);
  const catalog = getCombatCatalog();
  const charge = updateCombat(createCombatState(now), { type: "summonPet" }, catalog, now);
  const mounted = updateCombat(charge, { type: "setMounted", mounted: true }, catalog, now + PET_SUMMON_SKILL.chargeMs);
  assert.equal(mounted.cast, null);
  assert.ok(!mounted.events.some(event => event.skillId === PET_SUMMON_SKILL.id && event.phase === "release"));
  assert.ok(mounted.events.some(event => event.skillId === PET_SUMMON_SKILL.id && event.kind === "interrupt"));
});

test("a pet follows straight mounted travel through native catch-up modes without teleporting", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  state.combat.position = { x: 256, z: 250 };
  equipment.wallet.knb = 10_000;
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [pet], activePetId: pet.id };
  const world = new GameWorld(state, equipment, map, () => 0.5,
    { playerId: "rider", songshan: createSongshanState(), songshanGeneration: "pets" });
  const mount = buy(world, 10225171);
  assert.equal(world.perform({ type: "equipment", intent: { type: "equip", itemId: mount.id } }).ok, true);
  assert.equal(world.perform({ type: "mount" }).ok, true);
  world.advance(now + 3_000);
  assert.equal(world.peerPresentation().mounted, true);

  const destination = { x: 256, z: 360 };
  assert.equal(world.perform({ type: "goTo", point: destination }).ok, true);
  let previous = world.view(0, false).activePet!;
  let previousGap = 2;
  let middleMode = false;
  let sprintBelowEight = false;
  for (let elapsed = 3_050; elapsed <= 24_000; elapsed += 50) {
    world.advance(now + elapsed);
    const view = world.view(0, false);
    const visible = view.activePet!;
    assert.equal(visible.id, previous.id);
    const move = Math.hypot(visible.position.x - previous.position.x, visible.position.z - previous.position.z);
    const gap = Math.hypot(view.position.x - visible.position.x, view.position.z - visible.position.z);
    assert.ok(move <= 17.5 * 0.05 + 0.001, `mounted pet moved ${move} units in one tick`);
    assert.ok(gap < 15, `mounted pet fell ${gap} units behind`);
    if (Math.abs(move - 5.25 * 0.05) < 0.001) middleMode = true;
    if (Math.abs(move - 17.5 * 0.05) < 0.001 && previousGap < 7.7) sprintBelowEight = true;
    previous = visible;
    previousGap = gap;
  }
  assert.ok(middleMode && sprintBelowEight);
  const { position } = world.view(0, false);
  assert.ok(Math.hypot(position.x - destination.x, position.z - destination.z) < 0.5);
});

test("a large Long Quy summons at footprint clearance and follows a mounted reversal without crossing its owner", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  state.combat.position = { x: 256, z: 250 };
  state.heading = 0;
  equipment.wallet.knb = 10_000;
  const pet = { ...hatchPet("nam-minh-long-quy-8", randomUUID(), () => 0.5)!, skillIds: [] };
  state.pets = { pets: [pet], activePetId: null };
  const world = new GameWorld(state, equipment, map, () => 0.5,
    { playerId: "rider", songshan: createSongshanState(), songshanGeneration: "pets" });
  assert.equal(act(world, { type: "summon", petId: pet.id }).ok, true);
  const summonedAt = now + PET_SUMMON_SKILL.chargeMs;
  world.advance(summonedAt);
  const starting = world.view(0, false).activePet!;
  const { gap, clearance } = petFollowSpacing(pet.speciesId);
  assert.equal(gap, 3);
  assert.ok(Math.abs(starting.position.z - (250 - gap)) < 0.001);
  assert.equal(starting.position.x, 256);
  assert.equal(petFollowSpacing("tortoise").gap, 2);

  world.advance(summonedAt + PET_SUMMON_SKILL.actionMs);
  const mount = buy(world, 10225171);
  assert.equal(world.perform({ type: "equipment", intent: { type: "equip", itemId: mount.id } }).ok, true);
  assert.equal(world.perform({ type: "mount" }).ok, true);
  let at = summonedAt + PET_SUMMON_SKILL.actionMs + 3_000;
  world.advance(at);
  assert.equal(world.peerPresentation().mounted, true);
  let previous = world.peerPresentation().pet!;
  function followUntil(end: number) {
    for (; at < end; at += 50) {
      world.advance(at + 50);
      const owner = world.peerPosition().position;
      const active = world.peerPresentation().pet!;
      const move = Math.hypot(active.position.x - previous.position.x, active.position.z - previous.position.z);
      const spacing = Math.hypot(active.position.x - owner.x, active.position.z - owner.z);
      assert.ok(move <= 17.5 * 0.05 + 0.001, `large pet moved ${move}m in one tick`);
      assert.ok(spacing >= clearance - 0.001, `large pet overlapped at ${spacing}m separation`);
      previous = active;
    }
  }
  assert.equal(world.perform({ type: "goTo", point: { x: 256, z: 280 } }).ok, true);
  followUntil(at + 10_000);
  assert.equal(world.peerPosition().position.z, 280);
  assert.ok(previous.position.z < 280 - clearance);
  assert.equal(world.perform({ type: "goTo", point: { x: 256, z: 250 } }).ok, true);
  followUntil(at + 12_000);
  assert.equal(world.peerPosition().position.z, 250);
  assert.ok(previous.position.z > 250 + clearance);
});

test("ordinary and oversized pets follow the horizontal light step before the owner lands", async () => {
  const map = await geometry;
  const start = { x: 256, z: 250 };
  const destination = { x: 256, z: 260 };
  const school = getCombatCatalog().schools.find(school => school.skills.some(skill => skill.mobility === "lightStep"))!;
  for (const speciesId of ["rabbit", "nam-minh-long-quy-7"]) {
    const { state, equipment } = initialWorld(character, now);
    state.combat.position = start;
    state.combat.schoolId = school.id;
    state.combat.player.armed = true;
    state.heading = 0;
    const pet = { ...hatchPet(speciesId, randomUUID(), () => 0.5)!, skillIds: [] };
    state.pets = { pets: [pet], activePetId: pet.id };
    const world = new GameWorld(state, equipment, map, () => 0.5);
    const before = world.view(0, false).activePet!.position;
    assert.equal(world.perform({ type: "leap", point: destination }).ok, true, speciesId);
    const flight = world.view(0, false).combat.flight!;
    const during = Math.floor((flight.startedAt + flight.endsAt) / 2);
    world.advance(during);
    const view = world.view(0, false);
    assert.deepEqual(view.position, start);
    assert.ok(view.combat.flight, "owner is still airborne");
    assert.ok(view.activePet!.position.z > before.z + 1, `${speciesId} advances while owner is airborne`);
    assert.equal(view.activePet!.position.x, start.x);
    assert.equal(map.maps.luoyang.canStand(view.activePet!.position), true);
    world.advance(Math.ceil(flight.endsAt));
    assert.deepEqual(world.view(0, false).position, destination);
  }
});

test("a mounted pet uses a bounded route to follow its owner around a packed-map obstacle", async () => {
  const map = await geometry;
  const terrain = map.maps.luoyang;
  const start = { x: 163, z: 284 };
  const destination = { x: 169, z: 278 };
  assert.equal(terrain.canWalkDirect(start, destination), false);
  assert.ok(terrain.playerRoute(start, destination).length > 1);
  let searches = 0;
  const observed = { ...map, maps: { ...map.maps, luoyang: { ...terrain,
    schedulePlayerRoute(...args: Parameters<typeof terrain.schedulePlayerRoute>) {
      assert.equal(args[3], 15);
      searches++;
      return terrain.schedulePlayerRoute(...args);
    },
  } } };
  const { state, equipment } = initialWorld(character, now);
  state.combat.position = start;
  equipment.wallet.knb = 10_000;
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [pet], activePetId: pet.id };
  const world = new GameWorld(state, equipment, observed, () => 0.5,
    { playerId: "rider", songshan: createSongshanState(), songshanGeneration: "pets" });
  const mount = buy(world, 10225171);
  assert.equal(world.perform({ type: "equipment", intent: { type: "equip", itemId: mount.id } }).ok, true);
  assert.equal(world.perform({ type: "mount" }).ok, true);
  world.advance(now + 3_000);
  assert.equal(world.perform({ type: "goTo", point: destination }).ok, true);
  let previous = world.peerPresentation().pet!;
  for (let elapsed = 3_050; elapsed <= 9_000; elapsed += 50) {
    world.advance(now + elapsed);
    if (searches) await nextTurn();
    const visible = world.peerPresentation().pet!;
    assert.equal(visible.id, previous.id);
    assert.ok(Math.hypot(visible.position.x - previous.position.x, visible.position.z - previous.position.z) < 0.876);
    previous = visible;
  }
  assert.ok(searches > 0 && searches <= 2, `used ${searches} path searches`);
  const owner = world.peerPosition().position;
  assert.deepEqual(owner, destination);
  assert.ok(Math.hypot(previous.position.x - owner.x, previous.position.z - owner.z) <= Math.sqrt(4.1));
});

test("a large pet follows a mounted owner past a wall without repeatedly reversing", async () => {
  const map = await geometry;
  const terrain = map.maps.luoyang;
  const start = { x: 163, z: 284 };
  const destination = { x: 169, z: 278 };
  const pet = { ...hatchPet("nam-minh-long-quy-7", randomUUID(), () => 0.5)!, skillIds: [] };
  const { gap, clearance } = petFollowSpacing(pet.speciesId);
  assert.equal(terrain.canWalkDirect(start, { x: start.x + gap, z: start.z }), false);
  let searches = 0;
  const observed = { ...map, maps: { ...map.maps, luoyang: { ...terrain,
    schedulePlayerRoute(...args: Parameters<typeof terrain.schedulePlayerRoute>) {
      assert.equal(args[3], 15);
      searches++;
      return terrain.schedulePlayerRoute(...args);
    },
  } } };
  const { state, equipment } = initialWorld(character, now);
  state.combat.position = start;
  state.heading = 3 * Math.PI / 2;
  state.pets = { pets: [pet], activePetId: pet.id };
  equipment.wallet.knb = 10_000;
  const world = new GameWorld(state, equipment, observed, () => 0.5,
    { playerId: "rider", songshan: createSongshanState(), songshanGeneration: "pets" });
  let previous = world.peerPresentation().pet!;
  assert.equal(terrain.canWalkDirect(start, previous.position), true);
  assert.ok(Math.abs(Math.hypot(start.x - previous.position.x, start.z - previous.position.z) - gap) < 0.001);
  const mount = buy(world, 10225171);
  assert.equal(world.perform({ type: "equipment", intent: { type: "equip", itemId: mount.id } }).ok, true);
  assert.equal(world.perform({ type: "mount" }).ok, true);
  world.advance(now + 3_000);
  assert.equal(world.perform({ type: "goTo", point: destination }).ok, true);
  previous = world.peerPresentation().pet!;
  let sharpTurns = 0;
  for (let elapsed = 3_050; elapsed <= 12_000; elapsed += 50) {
    world.advance(now + elapsed);
    if (searches) await nextTurn();
    const current = world.peerPresentation().pet!;
    assert.ok(Math.hypot(current.position.x - previous.position.x, current.position.z - previous.position.z) <= 0.876);
    assert.equal(terrain.canWalkDirect(previous.position, current.position), true);
    if (current.moving && previous.moving && Math.cos(current.heading - previous.heading) < 0.1) sharpTurns++;
    previous = current;
  }
  assert.deepEqual(world.peerPosition().position, destination);
  assert.ok(searches <= 6, `used ${searches} bounded route requests`);
  assert.ok(sharpTurns <= 2, `pet made ${sharpTurns} sharp turns passing one corner`);
  assert.equal(previous.moving, undefined);
  const dx = destination.x - previous.position.x, dz = destination.z - previous.position.z;
  const spacing = Math.hypot(dx, dz);
  assert.ok(spacing >= clearance, `large pet failed to restore ${clearance}m clearance, ended at ${spacing}m`);
  assert.ok(Math.abs(spacing - gap) <= 0.026, `large pet settled at ${spacing}m instead of ${gap}m`);
  const heading = world.peerPosition().heading;
  assert.ok(dx * Math.sin(heading) + dz * Math.cos(heading) >= clearance, "pet returns to the rear after the wall");
});

test("ordinary and Lục Nhĩ Mỹ Hầu trân thú strike only after approaching their native 2 m range", async () => {
  const map = await geometry;
  const school = getCombatCatalog().schools.find(school => (getDefaultAttackSkill(school)?.range.max ?? 0) >= 10)!;
  const spawn: SongshanSpawn = { ...map.songshan.placements[0], x: 66, z: 92,
    id: "melee-range", level: 1, defense: 0, maxHp: 500_000, baseAi: 1 };
  const target = "mob:melee-range:0" as const;
  for (const speciesId of ["rabbit", "luc-nhi-my-hau-7", "luc-nhi-my-hau-8"]) {
    const { state, equipment } = initialWorld(character, now);
    equipment.character.level = 85;
    state.map = "songshan";
    state.combat.position = { x: 60, z: 92 };
    state.combat.schoolId = school.id;
    state.combat.player.armed = true;
    const pet = hatchPet(speciesId, randomUUID(), () => 0.5)!;
    state.pets = { pets: [{ ...pet, skillIds: [] }], activePetId: pet.id };
    const hunt = createSongshanState(undefined, () => 0);
    hunt.initialize([spawn], {});
    const world = new GameWorld(state, equipment, map, () => 0,
      { playerId: "pet-owner", songshan: hunt, songshanGeneration: "pets" });
    assert.equal(world.perform({ type: "attack", target }).ok, true);

    const strikes = new Set<number>();
    for (let elapsed = 50; elapsed <= 6_000 && strikes.size < 2; elapsed += 50) {
      world.advance(now + elapsed);
      const active = world.view(0, false).activePet!;
      const strike = active.attack;
      if (!strike || strikes.has(strike.id)) continue;
      const gap = Math.hypot(active.position.x - spawn.x, active.position.z - spawn.z);
      assert.equal(strike.target, target);
      assert.equal(strike.skillId, undefined);
      assert.ok(gap <= 2, `${speciesId} attacked from ${gap}m`);
      assert.equal(active.moving, undefined);
      strikes.add(strike.id);
    }
    assert.deepEqual([...strikes], [1, 2], `${speciesId} attacks alternate between two consecutive strike IDs`);
  }
});

test("the roster, active public view and reloaded checkpoint keep a custom native-valid pet name", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [pet], activePetId: pet.id };
  const world = new GameWorld(state, equipment, map);
  assert.equal(world.peerPresentation().pet?.name, petDisplayName(pet));
  for (const name of ["A", "1234567890123", "Tên 'Cấm'", "Tên\nCấm"]) {
    assert.equal(act(world, { type: "rename", petId: pet.id, name }).code, "pet_name");
  }
  const name = "Tiểu Bạch";
  assert.equal(act(world, { type: "rename", petId: randomUUID(), name }).code, "pet_missing");
  assert.equal(act(world, { type: "rename", petId: pet.id, name: name.normalize("NFD") }).pet?.name, name);
  assert.equal(owned(world)?.name, name);
  const active = world.peerPresentation().pet!;
  assert.equal(active.name, name);
  const saved = world.checkpoint();
  const reloaded = new GameWorld(saved.state, saved.equipment, map);
  const restored = reloaded.peerPresentation().pet!;
  assert.equal(restored.name, name);
  assert.equal(act(reloaded, { type: "inspect", target: restored.id }).pet?.name, name);
});

test("a nearby player can inspect and heal the summoned pet without healing its owner", async () => {
  const map = await geometry;
  const songshan = createSongshanState();
  const ownerId: PeerRecipient = `peer:${randomUUID()}`;
  const ownerData = initialWorld(character, now);
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  ownerData.state.combat.position = { x: 256, z: 227 };
  ownerData.state.combat.player.hp = 100;
  ownerData.state.pets = { pets: [{ ...pet, hp: 1, xp: 12, happiness: 78 }], activePetId: pet.id };
  const owner = new GameWorld(ownerData.state, ownerData.equipment, map, undefined,
    { playerId: "pet-owner", peerId: ownerId, songshan, songshanGeneration: "pets" });
  const target = owner.peerPresentation().pet!.id;
  const healerSchool = getCombatCatalog().schools.find(school => school.skills.some(skill => skill.id === 426))!;
  const healer = (position: ArenaPoint) => {
    const { state, equipment } = initialWorld({ ...character, name: "Y Sư" }, now);
    state.combat.position = position;
    state.combat.schoolId = healerSchool.id;
    state.combat.player.armed = true;
    return new GameWorld(state, equipment, map, undefined, { playerId: "healer", songshan, songshanGeneration: "pets",
      lookupPeer: id => id === ownerId ? { world: owner, character, wake() {} } : undefined });
  };
  const near = healer({ x: 256, z: 230 });
  const inspected = act(near, { type: "inspect", target }).pet;
  assert.ok(inspected);
  assert.equal(inspected.hp, 1);
  for (const details of [inspected, owner.peerPresentation().pet!]) {
    assert.equal(Object.hasOwn(details, "xp"), false);
    assert.equal(Object.hasOwn(details, "happiness"), false);
  }
  const ownInspection = act(owner, { type: "inspect", target }).pet;
  assert.equal(ownInspection?.xp, 12);
  assert.equal(ownInspection?.happiness, 78);
  assert.equal(near.perform({ type: "select", target }).ok, true);
  assert.equal(near.perform({ type: "cast", skillId: 426 }).ok, true);
  owner.advance(now + 50);
  near.advance(now + 50);
  assert.equal(owned(owner)?.hp, petStats(pet).maxHp);
  assert.equal(owner.view(0, false).combat.player.hp, 100);
  assert.equal(near.view(0, false).combat.peers?.[target]?.hp, petStats(pet).maxHp);

  const far = healer({ x: 100, z: 227 });
  assert.equal(act(far, { type: "inspect", target }).code, "pet_out_of_range");
  assert.equal(far.perform({ type: "select", target }).ok, false);
  assert.equal(act(owner, { type: "recall", petId: pet.id }).ok, true);
  near.advance(now + 100);
  assert.equal(near.view(0, false).combat.selectedTarget, null);
  assert.equal(act(near, { type: "inspect", target }).code, "pet_out_of_range");
});

test("a ground skill hits at most six targets around the selected point and awards pet XP", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const point = map.songshan.placements[0];
  state.map = "songshan";
  state.combat.position = { x: point.x, z: point.z };
  const pet = hatchPet("rabbit", randomUUID(), () => 0.5)!;
  state.pets = { pets: [{ ...pet, skillIds: [742] }], activePetId: pet.id };
  const terrain = map.maps.songshan;
  const projectedPet = { x: point.x, z: point.z + 2 };
  const ground = Array.from({ length: 16 }, (_, index) => {
    const angle = index * Math.PI / 8;
    return { x: point.x + 8 * Math.cos(angle), z: point.z + 8 * Math.sin(angle) };
  }).find(candidate => terrain.canStand(candidate) && terrain.direct(point, candidate) && terrain.direct(projectedPet, candidate));
  assert.ok(ground);
  const spawn: SongshanSpawn = { ...point, id: "pet-test", level: 1, experience: 50, maxHp: 10 };
  const pack = Array.from({ length: 7 }, (_, index) => ({ ...spawn, x: ground.x + index / 10, z: ground.z, id: `pet-test-${index}` }));
  const hunt = createSongshanState(undefined, () => 0);
  hunt.initialize([spawn, ...pack], {});
  const world = new GameWorld(state, equipment, map, () => 0,
    { playerId: "pet-owner", peerId: `peer:${randomUUID()}`, songshan: hunt, songshanGeneration: "pets" });
  const skill = { type: "cast", petId: pet.id, skillId: 742 } as const;
  assert.equal(act(world, skill).code, "pet_skill_target");
  assert.equal(act(world, { ...skill, ground: { x: point.x + 20, z: point.z } }).code, "pet_ground_out_of_range");
  assert.equal(act(world, { ...skill, ground }).ok, true);
  const attack = world.peerPresentation().pet?.attack;
  assert.equal(attack?.skillId, 742);
  assert.equal(attack.hitAt, now + 600);
  assert.deepEqual(attack.position, ground);
  assert.equal(attack.targets, undefined);
  world.advance(now + 599);
  assert.equal(hunt.target("pet-test-0:0")?.hp, 10);
  world.advance(now + 601);
  assert.equal(hunt.target("pet-test:0")?.hp, 10);
  assert.equal(hunt.target("pet-test-0:0")?.hp, 0);
  assert.equal(hunt.target("pet-test-6:0")?.hp, 10);
  assert.equal(world.peerPresentation().pet?.attack?.targets?.length, 6);
  assert.equal(hunt.claimOwner("pet-test-0:0"), "pet-owner");
  assert.equal(owned(world)?.level, 9);
  assert.equal(owned(world)?.xp, 1_390);
  assert.deepEqual(world.drainPetExperience(), [1_500, 1_500, 1_500, 1_500, 1_500, 1_500]);
  assert.equal(world.drainPetExperience(), undefined);
  assert.equal(act(world, { ...skill, ground }).code, "pet_skill_cooldown");
});

test("the owner's kills report the actual pet XP once, including a kill that reaches the level cap", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const school = getCombatCatalog().schools.find(school => (getDefaultAttackSkill(school)?.range.max ?? 0) >= 10)!;
  state.map = "songshan";
  state.combat.position = { x: 60, z: 92 };
  state.combat.schoolId = school.id;
  state.combat.player.armed = true;
  state.combat.randomSeed = 1;
  const cap = petMaxLevel(equipment.character.level);
  const pet = { ...hatchPet("rabbit", randomUUID(), () => 0.5)!, level: cap - 1, xp: petXpToNext(cap - 1) - 7, skillIds: [] };
  state.pets = { pets: [pet], activePetId: pet.id };
  const spawn: SongshanSpawn = { ...map.songshan.placements[0], x: 66, z: 92,
    id: "owner-exp", level: pet.level, experience: 50, defense: 0, maxHp: 1, baseAi: 1 };
  const hunt = createSongshanState(undefined, () => 0);
  const kills = [spawn, { ...spawn, id: "owner-exp-followup", z: 93 }];
  hunt.initialize(kills, {});
  const world = new GameWorld(state, equipment, map, () => 0, { playerId: "pet-owner", songshan: hunt, songshanGeneration: "pets" });

  let at = now;
  for (const { id } of kills) {
    const mobId = id + ":0";
    const target = `mob:${mobId}` as const;
    const result = world.perform({ type: "attack", target });
    assert.equal(result.ok, true, `${id} ${result.message ?? result.code ?? ""}`);
    const deadline = at + 4_000;
    while (hunt.target(mobId)?.hp && at < deadline) world.advance(at += 50);
    assert.equal(hunt.target(mobId)?.hp, 0);
    assert.ok(world.view(0, false).combat.events.some(event => event.kind === "damage" && event.target === target && !event.pet));
    assert.equal(owned(world)?.level, cap);
    assert.equal(owned(world)?.xp, 0);
    assert.deepEqual(world.drainPetExperience(), id === spawn.id ? [7] : undefined);
    world.advance(at += 1_500);
  }
  assert.equal(world.drainPetExperience(), undefined);
  assert.equal(Object.hasOwn(world.peerPresentation(), "petExperience"), false);
});

test("an ordinary monster retaliates against its attacker pet and Phản Chấn returns part of the damage", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const point = map.songshan.placements[0];
  state.map = "songshan";
  state.combat.position = { x: point.x, z: point.z };
  const pet = hatchPet("hedgehog", randomUUID(), () => 0.5)!;
  state.pets = { pets: [{ ...pet, skillIds: [742, 710] }], activePetId: pet.id };
  const spawn: SongshanSpawn = { ...point, id: "pet-retaliation", level: 1, maxHp: 50_000, baseAi: 1,
    attack: 100, attackMs: 400, attackCooldownMs: 400 };
  const hunt = createSongshanState(undefined, () => 0);
  hunt.initialize([spawn], {});
  const world = new GameWorld(state, equipment, map, () => 0,
    { playerId: "pet-owner", peerId: `peer:${randomUUID()}`, songshan: hunt, songshanGeneration: "pets" });
  const ownerHp = world.view(0, false).combat.player.hp;
  assert.equal(act(world, { type: "cast", petId: pet.id, skillId: 742, ground: point }).ok, true);
  world.advance(now + 601);
  const first = hunt.target("pet-retaliation:0")!;
  const beforeReflect = first.hp;
  assert.ok(beforeReflect < spawn.maxHp && beforeReflect > 0);
  for (let at = now + 650; at <= now + 950; at += 50) {
    hunt.updateShared(at, 0.05, [world.huntPlayer()!], map.maps.songshan, 80);
    world.advance(at);
  }
  assert.ok(owned(world)!.hp < pet.hp);
  assert.equal(world.view(0, false).combat.player.hp, ownerHp);
  assert.ok(hunt.target(first.id)!.hp < beforeReflect);
  assert.equal(world.peerPresentation().pet?.attack?.skillId, 710);
});

test("a summoned pet casts its passive skills once at idle and sends the native buff icons", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld(character, now);
  const roll = hatchPet("tortoise", randomUUID(), () => 0.5)!;
  const pet = { ...roll, skillIds: [658, 662] };
  state.pets = { pets: [pet], activePetId: null };
  const world = new GameWorld(state, equipment, map, () => 0.5);
  const baseAttack = combatStatsFor(world.view(0, false).combat, "player").attack.external;
  assert.equal(act(world, { type: "summon", petId: pet.id }).ok, true);
  const summoned = now + PET_SUMMON_SKILL.chargeMs;
  world.advance(summoned + PET_PASSIVE_INITIAL_DELAY_MS - 100);
  assert.equal(world.peerPresentation().pet?.buffs, undefined);
  assert.equal(world.view(0, false).combat.statuses.player.some(({ status }) => status.petAura), false);

  world.advance(summoned + PET_PASSIVE_INITIAL_DELAY_MS + 100);
  const active = world.peerPresentation().pet!;
  assert.equal(active.attack?.skillId, 658);
  assert.equal(active.attack?.effect, "buff");
  assert.equal(active.attack?.target, active.id);
  assert.equal(active.buffs?.[0]?.status.presentationId, 366);
  assert.equal(active.buffs?.[0]?.status.iconUrl, "/assets/lac-duong-local/pets/ui/skill-658.png");
  assert.equal(active.buffs?.[0]?.expiresAt, null);
  assert.equal(act(world, { type: "cast", petId: pet.id, skillId: 658 }).code, "pet_skill_missing");

  world.advance(summoned + PET_PASSIVE_INITIAL_DELAY_MS + 1_400);
  const aura = world.view(0, false).combat.statuses.player.find(({ status }) => status.petAura);
  assert.ok(aura);
  assert.equal(aura.status.presentationId, 402);
  assert.equal(aura.expiresAt, null);
  assert.equal(world.peerPresentation().pet?.attack?.skillId, 662);
  assert.ok(combatStatsFor(world.view(0, false).combat, "player").attack.external > baseAttack);

  world.advance(summoned + PET_PASSIVE_INITIAL_DELAY_MS + 5_000);
  assert.equal(world.peerPresentation().pet?.attack, undefined);
  assert.equal(world.view(0, false).combat.statuses.player.find(({ status }) => status.petAura)?.instanceId, aura.instanceId);
  assert.equal(act(world, { type: "recall", petId: pet.id }).ok, true);
  assert.equal(world.peerPresentation().pet, undefined);
  assert.equal(combatStatsFor(world.view(0, false).combat, "player").attack.external, baseAttack);

  const actor = new ActiveWorldPet(active.id, pet, active.position, 0, getCombatCatalog(), () => 0.5);
  assert.equal(actor.attackStats().defense.external, petStats(pet, []).physicalDefense);
  assert.equal(actor.activateIdlePassive(PET_PASSIVE_INITIAL_DELAY_MS, now)?.id, 658);
  assert.equal(actor.attackStats().defense.external, petStats(pet).physicalDefense);
  assert.equal(actor.attackStats().defense.internal, petStats(pet).magicDefense);
});

test("Trị Liệu heals the active pet and publishes its shared manual cooldown", async () => {
  const { state, equipment } = initialWorld(character, now);
  const pet = { ...hatchPet("rabbit", randomUUID(), () => 0.5)!, hp: 1, skillIds: [688] };
  state.pets = { pets: [pet], activePetId: pet.id };
  const world = new GameWorld(state, equipment, await geometry, () => 0.5);
  const ownerHp = world.view(0, false).combat.player.hp;
  const skill = PET_SKILLS.get(688)!;
  assert.equal(skill.effect.kind, "heal-self");
  const intent = { type: "cast", petId: pet.id, skillId: skill.id } as const;
  assert.equal(act(world, intent).ok, true);
  const snapshot = world.view(0, false);
  assert.equal(snapshot.activePet?.hp, pet.hp + petSkillMagnitude(skill.effect.amount, pet.level));
  assert.equal(snapshot.activePet?.attack?.target, snapshot.activePet?.id);
  assert.equal(snapshot.activePet?.attack?.effect, "heal");
  assert.equal(snapshot.combat.player.hp, ownerHp);
  assert.equal(snapshot.combat.cooldowns[petSkillCooldownKey(pet.id, skill)], now + skill.cooldownMs);
  assert.equal(act(world, intent).code, "pet_skill_cooldown");

  const full = initialWorld(character, now);
  const maxHp = petStats(pet).maxHp;
  full.state.pets = { pets: [{ ...pet, hp: maxHp }], activePetId: pet.id };
  const fullWorld = new GameWorld(full.state, full.equipment, await geometry, () => 0.5);
  assert.equal(act(fullWorld, intent).ok, true);
  assert.equal(fullWorld.view(0, false).activePet?.hp, maxHp);
});
