import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { NextRequest } from "next/server";
import { WebSocket } from "ws";
import { migrateDatabase } from "../db/schema";
import { INITIAL_AUTO_SETTINGS } from "../app/(game)/(lac-duong)/auto-rong-viet";
import { createCityCombatSession } from "../app/(game)/(lac-duong)/combat-session";
import { POST as accountRoute } from "../app/(game)/(lac-duong)/session/[action]/route";
import { POST as connectRoute } from "../app/(game)/(lac-duong)/game/connect/route";
import { GET as stateRoute } from "../app/(game)/(lac-duong)/game/state/route";
import { GET as rankingRoute } from "../app/(game)/(lac-duong)/game/ranking/route";
import { applyEquipmentAction, EQUIPMENT_TEMPLATES, SHOP_OFFERS, getCharacterStats, restoreEquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { LONG_BA_THIEN, quoteTreatment } from "../app/(game)/(lac-duong)/long-ba-thien";
import { createMovementPlayback, MOVEMENT_PLAYBACK_DELAY_MS, repeatsGroundClick } from "../app/(game)/(lac-duong)/movement-playback";
import { advanceWalkPath, walkGoalsMatch } from "../app/(game)/(lac-duong)/navigation";
import { MOUNT_SLOT, OUTFIT_SLOT, SHOP_APPEARANCE, WEAPON_SKIN_SLOT, shopAppearance, shopOutfitAsset } from "../app/(game)/(lac-duong)/shop-appearance";
import { WEAPON_SHOWCASE_DURATION_MS, WEAPON_SHOWCASE_IDLE_MS, weaponShowcaseFrame } from "../app/(game)/(lac-duong)/weapon-showcase";
import { validateLuoyangCharacter } from "../lib/luoyang-validation";
import { loadLuoyangPlayer } from "../lib/luoyang-accounts";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { LUOYANG_COOKIE } from "../lib/luoyang-session";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import type { OnlinePlayer } from "../lib/luoyang-online/presence";
import { GAME_PAGE_REVISION, GAME_PAGE_REVISION_HEADER, GAME_PROTOCOL_VERSION, MAX_ROUTE_HINT_POINTS, SNAPSHOT_RESYNC_VERSION, needsReceipt, parseGameMessage,
  type ActionEnvelope, type ActionResult, type GameAction, type ServerGameMessage } from "../lib/luoyang-online/protocol";
import { createGameService } from "../lib/luoyang-online/service";
import { initialWorld } from "../lib/luoyang-online/state";
import { createGameHunts, GameWorld } from "../lib/luoyang-online/world";
import { THIEN_TU, THIEN_TU_GUARDS, THIEN_TU_ROSTER, createThienTuGuardBattle } from "../lib/lac-duong-combat/thien-tu";
import { MOUNT_SKILL } from "../lib/lac-duong-combat/basic-skills";
import { getCombatCatalog, getDefaultAttackSkill } from "../lib/lac-duong-combat/catalog";
import type { ArenaPoint, ShortcutSlots } from "../lib/lac-duong-combat/model";
import { BASIC_SHORTCUT_PROFILE, canBindShortcut, EMPTY_SHORTCUTS, fillShortcuts } from "../lib/lac-duong-combat/shortcuts";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { closeLuoyangDatabase, lockAccount, luoyangDatabase } from "../lib/luoyang-online/db";
import { issueGameTicket, redeemGameTicket, resolveGameSession } from "../lib/luoyang-online/auth";
import { claimWorld, runLiveActions, runWorldFrame } from "../lib/luoyang-online/store";

const origin = "http://127.0.0.1:3226";
const route = origin;
const geometry = loadWorldGeometry();
const avatar = defaultLuoyangAppearance("male");
const now = 1_800_000_000_000;

test("movement presentation uses server time to stay continuous when frames arrive unevenly", () => {
  const motion = createMovementPlayback();
  motion.push({ x: 0, z: 2 }, now, 1000);
  motion.push({ x: 0.64, z: 2 }, now + 160, 1175);
  const renderedAt = (elapsed: number) => motion.at(1000 + MOVEMENT_PLAYBACK_DELAY_MS + elapsed);
  assert.deepEqual(renderedAt(80), { x: 0.32, z: 2 });
  motion.push({ x: 1.28, z: 2 }, now + 320, 1340);
  motion.push({ x: 9, z: 9 }, now + 200, 1345);
  assert.deepEqual(renderedAt(240), { x: 0.96, z: 2 });
  assert.deepEqual(renderedAt(500), { x: 1.28, z: 2 });
  assert.equal(motion.push({ x: 2, z: 5 }, now + 680, 1685, true), true);
  assert.deepEqual(renderedAt(520), { x: 2, z: 5 });
  motion.clear();
  assert.equal(renderedAt(510), undefined);
});

test("a delayed movement update resumes from the last displayed position without jumping ahead", () => {
  const motion = createMovementPlayback();
  const position = (receivedAt: number) => motion.at(1000 + receivedAt)?.x ?? 0;
  motion.push({ x: 0, z: 2 }, now, 1000);
  motion.push({ x: 0.64, z: 2 }, now + 160, 1160);
  assert.equal(position(550), 0.64);
  motion.push({ x: 1.28, z: 2 }, now + 320, 1555);
  assert.ok(position(560) > 0.64 && position(560) < 0.7);
  assert.equal(position(800), 1.28);
});

test("ordinary idle snapshots do not delay the beginning of the next walk", () => {
  const motion = createMovementPlayback();
  motion.push({ x: 0, z: 0 }, now, 1000);
  assert.equal(motion.at(1800)?.x, 0);
  motion.push({ x: 0, z: 0 }, now + 900, 1900);
  assert.equal(motion.at(1900 + MOVEMENT_PLAYBACK_DELAY_MS)?.x, 0);
  motion.push({ x: 0.72, z: 0 }, now + 1080, 2115);
  assert.deepEqual(motion.at(1990 + MOVEMENT_PLAYBACK_DELAY_MS), { x: 0.36, z: 0 });
});

test("a double-click keeps the first ground destination while a different click retargets", () => {
  const click = { x: 400, y: 300, at: 100, pointerType: "mouse" };
  assert.equal(repeatsGroundClick(click, { ...click, x: 402, y: 302, at: 380 }, false), true);
  assert.equal(repeatsGroundClick(click, { ...click, x: 410, at: 140 }, true), false);
  assert.equal(repeatsGroundClick(click, { ...click, at: 650 }, true), true);
  assert.equal(repeatsGroundClick(click, { ...click, at: 650 }, false), false);
  assert.equal(repeatsGroundClick(click, { ...click, at: 120, pointerType: "touch" }, true), false);
});

test("a walker does not stop on a corner that its planned route grazes", async () => {
  const { maps } = await geometry;
  let seed = 77;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (const name of ["luoyang", "phuonghoang", "tonglieu"] as const) {
    const map = maps[name];
    const point = () => ({ x: random() * map.bounds.maxX, z: random() * map.bounds.maxZ });
    for (let walked = 0; walked < 40;) {
      const from = point(), to = point();
      if (!map.canStand(from) || !map.canStand(to)) continue;
      const path = map.route(from, to).map(step => ({ ...step }));
      if (!path.length) continue;
      walked++;
      const goal = path.at(-1), position = { ...from };
      while (path.length) {
        assert.ok(advanceWalkPath(position, path, 0.3 + random() * 0.3, (_, end) => map.canStand(end)),
          name + " stopped at " + JSON.stringify(position));
      }
      assert.ok(walkGoalsMatch(goal, position));
    }
  }

  const position = { x: 0, z: 0 };
  assert.equal(advanceWalkPath(position, [{ x: 3, z: 0 }], 3, (_, { x }) => x < 1 || x > 1.5), false, "a real wall still stops the walk");
  assert.ok(position.x < 1);
});

test("prediction at the edge of the confirmed position keeps the route and resumes forward", () => {
  const position = { x: 1.25, z: 0 };
  const path = [{ x: 3, z: 0 }];
  const radius = 1.2;
  const canStep = () => true;
  const prediction = { center: { x: 0, z: 0 }, radius };
  assert.ok(advanceWalkPath(position, path, 0.1, canStep, prediction));
  assert.deepEqual(position, { x: 1.25, z: 0 });
  assert.deepEqual(path, [{ x: 3, z: 0 }]);

  prediction.center.x = 0.1;
  assert.ok(advanceWalkPath(position, path, 0.1, canStep, prediction));
  assert.equal(position.x, 1.3);
  prediction.center.x = 0.4;
  assert.ok(advanceWalkPath(position, path, 0.1, canStep, prediction));
  assert.ok(Math.abs(position.x - 1.4) < 0.000001);
  assert.equal(advanceWalkPath(position, path, 0.1, () => false, prediction), false);
  assert.ok(Math.abs(position.x - 1.4) < 0.000001);
});

test("the realtime contract only accepts gameplay intents and exact field schemas", () => {
  assert.ok(parseGameMessage({ type: "action", seq: 1, action: { type: "move", direction: { x: 1, z: 0 } } }));
  assert.ok(parseGameMessage({ type: "action", seq: 1, action: { type: "move", direction: { x: 1, z: 0 }, renew: true } }));
  assert.equal(parseGameMessage({ type: "action", seq: 1, action: { type: "move", direction: { x: 1, z: 0 }, renew: "true" } }), null);
  assert.equal(parseGameMessage({ type: "action", seq: 1, action: { type: "move", direction: { x: 2, z: 0 } } }), null);
  assert.equal(parseGameMessage({ type: "action", seq: 2, action: { type: "cast", skillId: 1, extra: true } }), null);
  assert.equal(parseGameMessage({ type: "action", seq: 2, action: { type: "goTo", point: { x: 186, z: 326 },
    walkGoal: { x: 186, z: 326 } } }), null);
  const goal = { x: 186, z: 326 };
  assert.ok(parseGameMessage({ type: "action", seq: 2, action: { type: "goTo", point: goal, hint: [goal] } }));
  assert.equal(parseGameMessage({ type: "action", seq: 2,
    action: { type: "goTo", point: goal, hint: Array(MAX_ROUTE_HINT_POINTS + 1).fill(goal) } }), null);
  assert.equal(parseGameMessage({ type: "action", seq: 3, action: { type: "pickUp", lootId: "unit-0" } }), null);
  const collectAll = { type: "action", seq: 3, id: randomUUID(), action: { type: "pickUp", lootId: "unit-0", all: true } };
  assert.deepEqual(parseGameMessage(collectAll), collectAll);
  assert.equal(parseGameMessage({ ...collectAll, action: { ...collectAll.action, all: "true" } }), null);
});

test("Long Bá Thiên checks server distance before healing or charging gold", async () => {
  const map = await geometry;
  const healer = map.npcs.get(LONG_BA_THIEN.id);
  assert.ok(healer);

  for (const [distance, inRange] of [[3, true], [3.01, false]] as const) {
    const { state, equipment } = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
    state.combat.position = { x: healer.x, z: healer.z - distance };
    const player = state.combat.player;
    player.hp = Math.floor(player.maxHp / 2);
    const fee = quoteTreatment(equipment.character.level, state.combat);
    assert.ok(fee !== null && fee > 0);

    const world = new GameWorld(state, equipment, map);
    const result = world.perform({ type: "equipment", intent: { type: "treatAtHealer" } });
    const after = world.view(0, true);
    assert.equal(result.ok, inRange, `treatment at ${distance} units`);
    assert.equal(after.combat.player.hp, inRange ? player.maxHp : player.hp);
    assert.equal(after.equipment?.wallet.gold, equipment.wallet.gold - (inRange ? fee : 0));
  }
});

test("the server accepts a walk hint only when all its segments and the requested destination are valid", async () => {
  const map = await geometry;
  const { state, equipment } = initialWorld({ ...avatar, name: "Kiếm sĩ" }, now);
  const world = new GameWorld(state, equipment, map, undefined, {
    playerId: "traveller", songshan: createSongshanState(), songshanGeneration: "route-test",
  });
  const goal = { x: state.combat.position.x, z: state.combat.position.z + 2 };
  const hint = [{ x: goal.x, z: goal.z - 1 }, goal];
  const accepted = await world.prepareRoute({ type: "goTo", point: goal, hint });
  assert.equal(accepted?.hint, true);
  assert.deepEqual(accepted?.path, hint);
  const wrongDestination = await world.prepareRoute({ type: "goTo", point: goal, hint: [hint[0]] });
  assert.equal(wrongDestination?.hint, undefined);
  const blockedDetour = await world.prepareRoute({ type: "goTo", point: goal, hint: [{ x: 0, z: 0 }, goal] });
  assert.equal(blockedDetour?.hint, undefined);
  assert.deepEqual(blockedDetour?.path.at(-1), goal);
});

test("hotbar updates require a receipt and checkpoint the validated layout including empty slots", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.combat.schoolId = 4;
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  const slots = [...EMPTY_SHORTCUTS];
  slots[9] = 424;
  slots[19] = 31000000;
  const action = { type: "setShortcuts", schoolId: 4, slots } as const;
  const message: ActionEnvelope = { type: "action", seq: 1, id: randomUUID(), action };
  assert.deepEqual(parseGameMessage(message), message);
  assert.equal(parseGameMessage({ type: "action", seq: 1, action }), null);
  assert.equal(parseGameMessage({ ...message, action: { ...action, slots: slots.slice(1) } }), null);
  assert.equal(parseGameMessage({ ...message, action: { ...action, slots: ["424", ...slots.slice(1)] } }), null);
  assert.equal(world.perform({ ...action, schoolId: 5 }).ok, false);
  const foreignSkill = [...slots];
  foreignSkill[9] = 445;
  assert.equal(world.perform({ ...action, slots: foreignSkill }).ok, false);
  assert.equal(world.view(0, false).shortcuts?.[4], undefined);
  assert.ok(world.perform(action).ok);
  assert.ok(world.commitRequired());
  assert.deepEqual(world.view(1, false).shortcuts?.[4], slots);

  const saved = world.checkpoint();
  const reloaded = new GameWorld(JSON.parse(JSON.stringify(saved.state)), saved.equipment, map);
  assert.deepEqual(reloaded.view(2, false).shortcuts?.[4], slots);
  assert.ok(reloaded.perform({ ...action, slots: [...EMPTY_SHORTCUTS] }).ok);
  const cleared = reloaded.checkpoint();
  const reconnected = new GameWorld(JSON.parse(JSON.stringify(cleared.state)), cleared.equipment, map);
  assert.deepEqual(reconnected.view(3, false).shortcuts?.[4], EMPTY_SHORTCUTS);
});

test("the online hotbar retains a quick follow-up move through an older server snapshot", async () => {
  const { state: { combat } } = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  combat.schoolId = 4;
  const saves: { schoolId: number | null; slots: ShortcutSlots; result: PromiseWithResolvers<ActionResult> }[] = [];
  const session = createCityCombatSession({ send() {}, saveShortcuts(schoolId, slots) {
    const result = Promise.withResolvers<ActionResult>();
    saves.push({ schoolId, slots, result });
    return result.promise;
  } });
  session.receive(combat, {});
  const school = getCombatCatalog().schools.find(school => school.id === 4);
  assert.equal(session.snapshot().bindings[4][0], getDefaultAttackSkill(school)?.id);

  const swapped = session.snapshot().bindings[4][9];
  session.changeSlot(0, 424);
  await nextTurn();
  const first = saves[0];
  assert.equal(first.schoolId, 4);
  assert.equal(first.slots[0], 424);
  session.moveShortcut(0, 9, 424);
  session.receive({ ...combat }, { 4: first.slots });
  assert.equal(session.snapshot().bindings[4][0], swapped);
  assert.equal(session.snapshot().bindings[4][9], 424);
  first.result.resolve({ ok: true });
  await nextTurn();
  const moved = saves[1];
  assert.equal(moved.slots[0], swapped);
  assert.equal(moved.slots[9], 424);
  session.receive({ ...combat }, { 4: moved.slots });
  moved.result.resolve({ ok: true });
  await nextTurn();

  const reconnected = createCityCombatSession({ send() {} });
  reconnected.receive(combat, { 4: moved.slots });
  assert.deepEqual(reconnected.snapshot().bindings[4], moved.slots);
  reconnected.receive({ ...combat }, { 4: [...EMPTY_SHORTCUTS] });
  assert.deepEqual(reconnected.snapshot().bindings[4], EMPTY_SHORTCUTS);
});

test("skills fill the empty hotbar slots without touching the ones already set", () => {
  const catalog = getCombatCatalog();
  for (const school of catalog.schools) {
    const filled = fillShortcuts(school);
    assert.equal(filled[0], getDefaultAttackSkill(school)?.id);
    assert.equal(new Set(filled).size, EMPTY_SHORTCUTS.length);
    assert.ok(filled.every(id => id !== null && canBindShortcut(catalog, school.id, id)));
  }
  const { state: { combat } } = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  combat.schoolId = 4;
  const saves: ShortcutSlots[] = [];
  const session = createCityCombatSession({ send() {}, async saveShortcuts(_, slots) { saves.push(slots); return { ok: true }; } });
  const mine = [...EMPTY_SHORTCUTS];
  mine[2] = 424;
  mine[19] = 31000000;
  session.receive(combat, { 4: mine });
  session.fillEmptySlots();
  const slots = session.snapshot().bindings[4];
  assert.equal(slots[2], 424);
  assert.equal(slots[19], 31000000);
  assert.equal(new Set(slots).size, EMPTY_SHORTCUTS.length);
  session.fillEmptySlots();
  assert.deepEqual(saves, [slots]);
});

test("fresh characters use server defaults and movement is paced by server elapsed time", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  assert.deepEqual(fresh.equipment.wallet, { gold: 20_000_000, knb: 1_000_000 });
  assert.equal(fresh.state.combat.schoolId, null);
  const start = fresh.state.combat.position;
  assert.ok(map.maps.luoyang.canStand(start));
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  const initial = world.view(0, false);
  for (let i = 0; i < 5; i++) assert.ok(world.perform({ type: "move", direction: { x: 0, z: 1 } }).ok);
  assert.deepEqual(world.view(0, false).position, start);
  world.advance(now + 450);
  const moved = world.view(0, false).position;
  assert.ok(moved.z > start.z && moved.z - start.z < 5);
  assert.equal(world.needsFullView(initial), false);
  assert.deepEqual(world.motion(400).position, moved);
  assert.equal(world.perform({ type: "portal", destination: "songshan" }).code, "portal_unavailable");
  assert.equal(world.perform({ type: "joinSchool", schoolId: 5 }).code, "npc_out_of_range");
  world.advance(now + 1000);
  assert.ok(world.view(0, false).position.z - moved.z < 1);
});

test("all level-80 shop gear rolls nine-star affixes and survives equipment restoration", () => {
  const offers = SHOP_OFFERS.filter(offer => offer.kind === "equipment" && !offer.category && offer.level >= 80 && offer.level <= 89);
  assert.ok(offers.length > 0);
  for (const random of [() => 0, () => 0.999]) {
    const account = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
    let equipment = account.equipment;
    for (const offer of offers) {
      const purchase = applyEquipmentAction(equipment, { type: "purchase", offerId: offer.id }, { random });
      assert.ok(purchase.ok, purchase.message);
      equipment = purchase.state;
      const item = equipment.bag.items.find(candidate => candidate?.itemId === offer.itemId);
      assert.ok(item?.kind === "equipment");
      assert.equal(item.stars, 9, offer.name);
      assert.equal(item.affixes.length, 7, offer.name);
      assert.deepEqual(item.sockets, [null, null, null, null]);
    }
    const artifact = equipment.bag.items.find(item => item?.itemId === 10300004);
    assert.ok(artifact?.kind === "equipment");
    assert.equal(artifact.affixes.find(affix => affix.stat === "accuracy")?.value, random() === 0 ? 911 : 948);
    assert.deepEqual(restoreEquipmentState(JSON.stringify(equipment)), equipment);
  }
});

const starterAppearanceAffixes = [
  { stat: "maxHp", value: 2_000 },
  { stat: "strength", value: 62 },
  { stat: "spirit", value: 62 },
  { stat: "vitality", value: 62 },
  { stat: "willpower", value: 62 },
  { stat: "agility", value: 45 },
  { stat: "allPrimaryAttributes", value: 17 },
];

test("both 5,000 KNB outfits can be purchased, equipped and restored", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...defaultLuoyangAppearance("female"), name: "Kiếm Khách" }, now);
  fresh.equipment.wallet.knb = 10_000;
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  for (const [itemId, visualId] of [[10227439, 2431], [10227440, 2432]]) {
    const offer = SHOP_OFFERS.find(item => item.itemId === itemId);
    assert.ok(offer);
    assert.equal(offer.price, 5_000);
    assert.equal(offer.category, "outfit");
    const definition = shopAppearance(itemId);
    assert.equal(shopOutfitAsset(definition, "male"), `shop-appearance/outfit-${visualId}`);
    assert.equal(shopOutfitAsset(definition, "female"), `shop-appearance/outfit-${visualId}-female`);

    assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: offer.id } }).ok);
    const equipment = world.view(0, true).equipment;
    const item = equipment?.bag.items.find(carry => carry?.itemId === itemId);
    assert.ok(item?.kind === "equipment");
    assert.deepEqual(item.affixes, starterAppearanceAffixes);
    assert.deepEqual(item.sockets, []);
    assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: item.id } }).ok);
    assert.equal(world.view(0, true).equipment?.equipped[OUTFIT_SLOT]?.itemId, itemId);
  }

  const saved = world.checkpoint();
  const restored = new GameWorld(JSON.parse(JSON.stringify(saved.state)), saved.equipment, map);
  assert.equal(restored.view(1, true).equipment?.wallet.knb, 0);
  assert.equal(restored.view(1, true).equipment?.equipped[OUTFIT_SLOT]?.itemId, 10227440);
  assert.ok(restored.view(1, true).equipment?.bag.items.some(item => item?.itemId === 10227439));
});

const approvedShopOutfits = [
  [10227339, 2527], [10227340, 2528], [10227336, 2524], [10227350, 2538], [10227331, 2519],
] as const;

test("Cấp 5 weapon skins purchase, wear, checkpoint and publish independently of the weapon", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...defaultLuoyangAppearance("female"), name: "Kiếm Khách" }, now);
  const weaponId = 10302004;
  const ids = [10102105, 10102140, 10102145, 10102170, 10102185, 10102190, 10102205, 10102225];
  fresh.equipment.wallet.knb = 200_000 * ids.length + 350;
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  const act = (intent: Extract<GameAction, { type: "equipment" }>["intent"]) => world.perform({ type: "equipment", intent });
  function buy(id: number) {
    assert.ok(act({ type: "purchase", offerId: `knb-${id}` }).ok);
    const item = world.equipment.bag.items.find(entry => entry?.itemId === id);
    assert.ok(item?.kind === "equipment");
    return item;
  }
  const weapon = buy(weaponId);
  assert.ok(act({ type: "equip", itemId: weapon.id }).ok);
  const baseline = getCharacterStats(world.equipment);
  for (const id of ids) {
    const offer = SHOP_OFFERS.find(item => item.itemId === id);
    assert.equal(offer?.price, 200_000);
    assert.equal(offer?.category, "weaponSkin");
    const item = buy(id);
    assert.deepEqual(item.sockets, []);
    assert.equal(act({ type: "equip", itemId: item.id, slot: 0 }).ok, false);
    assert.ok(act({ type: "equip", itemId: item.id }).ok);
    const equipment = world.equipment;
    assert.equal(equipment.equipped[WEAPON_SKIN_SLOT]?.itemId, id);
    assert.equal(world.peerPresentation().equipment?.weaponSkinId, id);
    assert.equal(world.peerPresentation().equipment?.weaponId, weaponId);
    const stats = getCharacterStats(equipment);
    for (const key of ["iceAttack", "fireAttack", "mysticAttack", "poisonAttack"]) {
      assert.equal(stats[key], baseline[key] + 300);
    }
    assert.equal(stats.vitality, baseline.vitality + 200);
    assert.equal(stats.maxHp, baseline.maxHp + 18_000 + 200 * 55);
    assert.equal(restoreEquipmentState(JSON.stringify(equipment)).equipped[WEAPON_SKIN_SLOT]?.itemId, id);
  }
  assert.equal(world.equipment.wallet.knb, 0);
  const legacy = structuredClone(world.equipment);
  const worn = legacy.equipped[WEAPON_SKIN_SLOT];
  assert.ok(worn);
  for (const item of [worn, legacy.bag.items.find(item => item?.itemId === ids[0])]) {
    assert.ok(item?.kind === "equipment");
    for (const affix of item.affixes) {
      if (affix.stat === "vitality" || affix.stat === "maxHp") affix.value *= -1;
    }
  }
  const restored = restoreEquipmentState(JSON.stringify(legacy));
  assert.deepEqual(restored.equipped, world.equipment.equipped);
  assert.deepEqual(restored.bag, world.equipment.bag);
  assert.equal(restored.wallet.knb, 0);
  const resumed = new GameWorld(world.checkpoint().state, legacy, map);
  assert.deepEqual(resumed.equipment.equipped, restored.equipped);
  assert.deepEqual(resumed.equipment.bag, restored.bag);
  assert.equal(resumed.view(0, false).combat.player.maxHp, getCharacterStats(restored).maxHp);
  assert.equal(act({ type: "purchase", offerId: `knb-${ids[0]}` }).ok, false);
  assert.equal(world.view(0, true).combat.player.armed, true);
  assert.ok(act({ type: "unequip", slot: 0 }).ok);
  assert.equal(world.peerPresentation().equipment?.weaponSkinId, ids.at(-1));
  assert.equal(world.view(0, true).combat.player.armed, false);
  assert.ok(act({ type: "equip", itemId: weapon.id }).ok);
  assert.ok(act({ type: "unequip", slot: WEAPON_SKIN_SLOT }).ok);
  assert.equal(world.peerPresentation().equipment?.weaponSkinId, undefined);
  assert.equal(world.peerPresentation().equipment?.weaponId, weaponId);
  assert.deepEqual(getCharacterStats(world.equipment), baseline);
});

test("an umbrella starts a shared idle timeline only outside movement and combat", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...defaultLuoyangAppearance("male"), name: "Kiếm Khách" }, now);
  fresh.state.combat.position = { x: 185.75, z: 322.8 };
  fresh.state.combat.combatUntil = now + 1000;
  fresh.equipment.wallet.knb = 200_000;
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  const itemId = 10102205;
  assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${itemId}` } }).ok);
  const umbrella = world.equipment.bag.items.find(item => item?.itemId === itemId);
  assert.ok(umbrella);
  assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: umbrella.id } }).ok);
  assert.equal(world.view(0, true).weaponShowcase, undefined);
  assert.equal(world.peerPresentation().weaponShowcase, undefined);

  const idleAt = now + 1000;
  world.advance(idleAt);
  const idle = world.view(0, true).weaponShowcase;
  const startsAt = idleAt + WEAPON_SHOWCASE_IDLE_MS;
  assert.deepEqual(idle, { itemId, startsAt });
  assert.equal(world.peerPresentation().weaponShowcase, idle);
  assert.equal(weaponShowcaseFrame(idle, startsAt - 1), undefined);
  assert.deepEqual(weaponShowcaseFrame(idle, startsAt + 250), { startsAt, elapsedMs: 250 });
  assert.equal(weaponShowcaseFrame(idle, startsAt + WEAPON_SHOWCASE_DURATION_MS), undefined);
  const repeatsAt = startsAt + WEAPON_SHOWCASE_DURATION_MS + WEAPON_SHOWCASE_IDLE_MS;
  assert.deepEqual(weaponShowcaseFrame(idle, repeatsAt), { startsAt: repeatsAt, elapsedMs: 0 });
  world.advance(startsAt + 500);
  assert.equal(world.peerPresentation().weaponShowcase, idle);

  assert.ok(world.perform({ type: "move", direction: { x: 1, z: 0 } }).ok);
  assert.equal(world.peerPresentation().weaponShowcase, undefined);
  assert.equal(world.view(0, false).weaponShowcase, undefined);
  assert.ok(world.perform({ type: "move", direction: { x: 0, z: 0 } }).ok);
  assert.equal(world.view(0, false).weaponShowcase?.startsAt, startsAt + 500 + WEAPON_SHOWCASE_IDLE_MS);
  assert.ok(world.perform({ type: "equipment", intent: { type: "unequip", slot: WEAPON_SKIN_SLOT } }).ok);
  assert.equal(world.peerPresentation().weaponShowcase, undefined);
});

test("the five new outfits use the existing 20,000 KNB tier for either gender", async () => {
  const map = await geometry;
  for (const gender of ["male", "female"] as const) {
    const fresh = initialWorld({ ...defaultLuoyangAppearance(gender), name: "Kiếm Khách" }, now);
    fresh.equipment.wallet.knb = 20_000 * (approvedShopOutfits.length + 1);
    const world = new GameWorld(fresh.state, fresh.equipment, map);

    function buy(itemId: number) {
      const offer = SHOP_OFFERS.find(item => item.itemId === itemId);
      assert.ok(offer);
      assert.equal(offer.price, 20_000);
      assert.equal(offer.category, "outfit");
      assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: offer.id } }).ok);
      const item = world.equipment.bag.items.find(entry => entry?.itemId === itemId);
      assert.ok(item?.kind === "equipment");
      return item;
    }

    const tier = buy(10227458);
    for (const [itemId, visualId] of approvedShopOutfits) {
      const item = buy(itemId);
      assert.deepEqual(item.affixes, tier.affixes);
      assert.deepEqual(item.sockets, tier.sockets);
      const asset = shopOutfitAsset(shopAppearance(itemId), gender);
      assert.equal(asset, "shop-appearance/outfit-" + visualId + (gender === "female" ? "-female" : ""));
      assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: item.id } }).ok);
      assert.equal(world.peerPresentation().equipment?.outfitId, itemId);
    }
    const saved = world.checkpoint();
    const restored = new GameWorld(JSON.parse(JSON.stringify(saved.state)), saved.equipment, map);
    assert.equal(restored.view(0, true).equipment?.wallet.knb, 0);
    assert.equal(restored.view(0, true).equipment?.equipped[OUTFIT_SLOT]?.itemId, 10227331);
  }
});

test("the five new outfits keep their native lighting and scrolling materials on both player rigs", () => {
  const assets = new URL("../public/assets/lac-duong-local/", import.meta.url);
  for (const [itemId, visualId] of approvedShopOutfits) {
    const definition = shopAppearance(itemId);
    assert.ok(definition);
    assert.equal(readFileSync(new URL("equipment-icons/" + definition.icon + ".png", assets)).toString("ascii", 1, 4), "PNG");
    for (const gender of ["male", "female"] as const) {
      const asset = shopOutfitAsset(definition, gender);
      assert.ok(asset, definition.name);
      const metadata = JSON.parse(readFileSync(new URL(asset + ".json", assets), "utf8"));
      assert.deepEqual(metadata.clientMaterials.faceEmission.rgb, [0.5, 0.5, 0.5], asset);
      assert.equal("source" in metadata.clientMaterials.faceEmission, false);
      const file = readFileSync(new URL(asset + ".glb", assets));
      const { materials, textures } = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
      assert.ok(materials.some((m: { emissiveTexture?: unknown }) => m.emissiveTexture), asset);
      const scroll = materials.find((m: { extras?: { outfitScroll?: unknown } }) => m.extras?.outfitScroll)?.extras.outfitScroll;
      if (visualId !== 2519 && visualId !== 2538) {
        assert.equal(scroll, undefined);
        continue;
      }
      assert.ok(scroll);
      assert.equal(scroll.blend, visualId === 2519 ? "zero one_minus_src_colour" : "add");
      assert.deepEqual(scroll.speed, visualId === 2519 ? [0.4, 0.02] : [0.35, 0]);
      assert.equal(scroll.colorScale, 4);
      assert.ok(textures[scroll.mask] && textures[scroll.color]);
    }
  }
});

test("every shop outfit supplies wearable body meshes and leaves the avatar head to its own assets", () => {
  const assets = new URL("../public/assets/lac-duong-local/", import.meta.url);
  for (const outfit of SHOP_APPEARANCE.filter(item => item.category === "outfit")) {
    for (const gender of ["male", "female"] as const) {
      const asset = shopOutfitAsset(outfit, gender);
      assert.ok(asset, outfit.name);
      const metadata = JSON.parse(readFileSync(new URL(asset + ".json", assets), "utf8"));
      assert.equal(metadata.gender, gender, outfit.name);
      assert.equal(metadata.outfitHead, undefined, outfit.name);
      const glb = readFileSync(new URL(asset + ".glb", assets));
      const { skins, animations, meshes, materials } = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
      assert.equal(skins?.length ?? 0, 0, outfit.name);
      assert.equal(animations?.length ?? 0, 0, outfit.name);
      assert.equal(meshes.length, 1, outfit.name);
      assert.ok(materials.every((material: { name: string }) => !/^[MW]_(?:face|hair\d*)_/i.test(material.name)), outfit.name);
      assert.equal("source" in metadata, false);
      if (outfit.alternateModel) {
        assert.equal(meshes[0].primitives.length, 2, outfit.name);
        assert.ok(materials.every((material: { name: string; extras?: { outfitFlowLight?: unknown } }) =>
          /^[MW]_cloth_/.test(material.name) && material.extras?.outfitFlowLight), outfit.name);
      } else {
        assert.equal(metadata.partCount, 1, outfit.name);
        const playerRig = JSON.parse(readFileSync(new URL(`onboarding/body-${gender}.json`, assets), "utf8"));
        assert.equal(metadata.rig, playerRig.rig, outfit.name);
        assert.equal(metadata.detailRig, playerRig.detailRig, outfit.name);
        assert.equal(meshes[0].primitives.length, [2463, 2519, 2524, 2538].includes(outfit.visualId) ? 3 : 2, outfit.name);
      }
      for (const { attributes } of meshes[0].primitives) {
        assert.equal(typeof attributes.JOINTS_0, "number", outfit.name);
        assert.equal(typeof attributes.WEIGHTS_0, "number", outfit.name);
      }
    }
  }
});

test("Alternate outfits and mounts use the existing shop tiers and survive a saved purchase", async () => {
  const map = await geometry;
  const items = [[10227801, 10227458, 20_000], [10227802, 10227458, 20_000],
    [10225801, 10225112, 50_000], [10225802, 10225112, 50_000]] as const;
  for (const gender of ["male", "female"] as const) {
    const fresh = initialWorld({ ...defaultLuoyangAppearance(gender), name: "Kiếm Khách" }, now);
    fresh.equipment.wallet.knb = 140_000;
    const world = new GameWorld(fresh.state, fresh.equipment, map);
    for (const [itemId, referenceId, price] of items) {
      const item = shopAppearance(itemId);
      const reference = shopAppearance(referenceId);
      assert.ok(item && reference);
      assert.equal(item.price, price);
      assert.deepEqual(item.stats, reference.stats);
      assert.equal(item.requiredLevel, reference.requiredLevel);
      assert.equal(item.durability, reference.durability);
      assert.equal(item.speedBonus, reference.speedBonus);
      assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${itemId}` } }).ok);
      const bought = world.equipment.bag.items.find(entry => entry?.itemId === itemId);
      assert.ok(bought?.kind === "equipment");
      assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: bought.id } }).ok);
      assert.equal(world.equipment.equipped[item.equipPoint]?.itemId, itemId);
    }
    const saved = world.checkpoint();
    const restored = new GameWorld(saved.state, saved.equipment, map);
    assert.equal(restored.equipment.wallet.knb, 0);
    assert.equal(restored.equipment.equipped[OUTFIT_SLOT]?.itemId, 10227802);
    assert.equal(restored.equipment.equipped[MOUNT_SLOT]?.itemId, 10225802);
  }
});

test("Băng Di Hoa Thường stays visible when loading a save with outfit visibility disabled", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...defaultLuoyangAppearance("female"), name: "Kiếm Khách" }, now);
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  const offer = SHOP_OFFERS.find(item => item.itemId === 10227458);
  assert.ok(offer);
  assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: offer.id } }).ok);
  const item = world.equipment.bag.items.find(entry => entry?.itemId === offer.itemId);
  assert.ok(item);
  assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: item.id } }).ok);

  const saved = world.checkpoint();
  const restored = new GameWorld({ ...saved.state, outfitVisible: false }, saved.equipment, map);
  assert.equal(restored.peerPresentation().equipment?.outfitId, offer.itemId);
  assert.ok(restored.perform({ type: "outfitVisibility", visible: false }).ok);
  assert.equal(restored.peerPresentation().equipment?.outfitId, offer.itemId);
  const current = restored.checkpoint();
  assert.equal(current.equipment.equipped[OUTFIT_SLOT]?.itemId, offer.itemId);
  assert.equal(Object.hasOwn(current.state, "outfitVisible"), false);
});

test("Bac Minh Loc costs 5,000 KNB and increases mounted movement by 40 percent", async () => {
  const map = await geometry;
  const character = { ...avatar, name: "Kiếm Khách" };
  const fresh = initialWorld(character, now);
  fresh.equipment.wallet.knb = 5_000;
  const rider = new GameWorld(fresh.state, fresh.equipment, map);
  const onFoot = initialWorld(character, now);
  const walker = new GameWorld(onFoot.state, onFoot.equipment, map);
  const mountId = 10225171;
  const offer = SHOP_OFFERS.find(item => item.itemId === mountId);
  assert.ok(offer);
  assert.equal(offer.price, 5_000);
  assert.equal(offer.category, "mount");

  assert.ok(rider.perform({ type: "equipment", intent: { type: "purchase", offerId: offer.id } }).ok);
  const equipment = rider.view(0, true).equipment;
  assert.equal(equipment?.wallet.knb, 0);
  const item = equipment?.bag.items.find(carry => carry?.itemId === mountId);
  assert.ok(item?.kind === "equipment");
  assert.deepEqual(item.affixes, starterAppearanceAffixes);
  assert.deepEqual(item.sockets, []);
  assert.ok(rider.perform({ type: "equipment", intent: { type: "equip", itemId: item.id } }).ok);
  assert.equal(rider.view(0, true).equipment?.equipped[MOUNT_SLOT]?.itemId, mountId);
  assert.equal(rider.peerPresentation().equipment?.mountId, mountId);

  assert.ok(rider.perform({ type: "mount" }).ok);
  const moveAt = now + MOUNT_SKILL.chargeMs + 1;
  rider.advance(moveAt);
  walker.advance(moveAt);
  assert.equal(rider.peerPresentation().mounted, true);
  const [riddenDistance, walkingDistance] = [rider, walker].map(world => {
    const start = world.view(0, false).position;
    assert.ok(world.perform({ type: "move", direction: { x: 0, z: 1 } }).ok);
    world.advance(moveAt + 250);
    return world.view(0, false).position.z - start.z;
  });
  assert.ok(walkingDistance > 0);
  assert.ok(Math.abs(riddenDistance / walkingDistance - 1.4) < 0.001);
  assert.ok(rider.perform({ type: "mount" }).ok);
  assert.ok(!rider.peerPresentation().mounted);
});

test("the server reports its active walking destination and clears it on arrival or cancel", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  const start = fresh.state.combat.position;
  const goal = { x: start.x, z: start.z + 3 };
  assert.ok(map.maps.luoyang.direct(start, goal));
  const world = new GameWorld(fresh.state, fresh.equipment, map);
  assert.equal(world.view(0, false).walkGoal, null);
  assert.ok(world.perform({ type: "goTo", point: goal }).ok);
  assert.deepEqual(world.motion(400).walkGoal, goal);
  assert.deepEqual(world.view(0, false).position, start);
  world.advance(now + 1000);
  assert.ok(Math.hypot(world.view(0, false).position.x - goal.x, world.view(0, false).position.z - goal.z) < 0.15);
  assert.equal(world.motion(400).walkGoal, null);
  assert.ok(world.perform({ type: "goTo", point: start }).ok);
  world.perform({ type: "cancel" });
  assert.equal(world.motion(400).walkGoal, null);
});

test("repeating an active destination preserves the server route and movement through a turn", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  const start = fresh.state.combat.position;
  const corner = { x: start.x, z: start.z + 0.27 };
  const goal = { x: start.x + 3, z: corner.z };
  const blockedTarget = { x: goal.x + 0.6, z: goal.z };
  const retarget = { x: start.x - 3, z: corner.z };
  let routeRequests = 0;
  const luoyang = { ...map.maps.luoyang, route(_from: ArenaPoint, to: ArenaPoint) {
    routeRequests++;
    return to === blockedTarget ? [corner, goal] : [to];
  } };
  const world = new GameWorld(fresh.state, fresh.equipment, { ...map, maps: { ...map.maps, luoyang } });
  assert.ok(world.perform({ type: "goTo", point: blockedTarget }).ok);
  world.advance(now + 50);
  assert.ok(world.perform({ type: "goTo", point: { ...blockedTarget } }).ok);
  assert.ok(world.perform({ type: "goTo", point: { ...goal } }).ok);
  assert.equal(routeRequests, 1);
  world.advance(now + 100);
  const turned = world.motion(400);
  assert.equal(turned.position.z, corner.z);
  assert.ok(Math.abs(turned.position.x - start.x - 0.13) < 0.000001);
  assert.deepEqual(turned.walkGoal, goal);
  assert.ok(world.perform({ type: "goTo", point: retarget }).ok);
  world.advance(now + 150);
  assert.equal(routeRequests, 2);
  assert.ok(world.motion(400).position.x < turned.position.x);
  assert.deepEqual(world.motion(400).walkGoal, retarget);
});

test("a walking intent sent after channeling survives the same server frame", async () => {
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.combat.schoolId = 4;
  fresh.state.combat.player.hp -= 1_000;
  const world = new GameWorld(fresh.state, fresh.equipment, await geometry);
  const { x, z } = world.motion(400).position;
  const point = { x: x + 5, z };
  assert.deepEqual(world.perform({ type: "cast", skillId: 424 }), { ok: true, walkStopped: true });
  assert.ok(world.perform({ type: "goTo", point }).ok);
  world.advance(now + 150);
  assert.ok(world.motion(400).position.x - x > 0.59);
  assert.deepEqual(world.motion(400).walkGoal, point);
  assert.equal(world.view(0, false).combat.cast, null);
  assert.ok(world.view(0, false).combat.events.some(event => event.kind === "interrupt" && event.skillId === 424));
});

test("a held direction can renew an expired lease but cannot restart movement stopped by a skill", async () => {
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.combat.schoolId = 4;
  fresh.state.combat.player.hp -= 1_000;
  const world = new GameWorld(fresh.state, fresh.equipment, await geometry);
  const direction = { x: 1, z: 0 };
  assert.ok(world.perform({ type: "move", direction }).ok);
  world.advance(now + 700);
  const expired = world.motion(400).position.x;
  assert.ok(world.perform({ type: "move", direction, renew: true }).ok);
  world.advance(now + 850);
  const resumed = world.motion(400).position;
  assert.ok(resumed.x - expired > 0.59);
  assert.equal(world.perform({ type: "cast", skillId: 424 }).walkStopped, true);
  assert.ok(world.perform({ type: "move", direction, renew: true }).ok);
  world.advance(now + 1_050);
  assert.deepEqual(world.motion(400).position, resumed);
  assert.equal(world.view(0, false).combat.cast?.skillId, 424);
  assert.ok(world.perform({ type: "move", direction }).ok);
  world.advance(now + 1_200);
  assert.ok(world.motion(400).position.x - resumed.x > 0.59);
});

test("held combat keys and repeated target clicks send one intent without losing a quick change of target", () => {
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.combat.schoolId = 4;
  fresh.state.combat.player.hp -= 1_000;
  let at = now;
  const sent: GameAction[] = [];
  const session = createCityCombatSession({ initialState: fresh.state.combat, now: () => at,
    send: action => { sent.push(action); } });
  session.changeSlot(0, 424);
  const press = (code: string, repeat: boolean) => session.key({ code, key: code, repeat, target: null } as KeyboardEvent);
  assert.ok(press("F1", false));
  for (const delay of [30, 65, 100, 145]) {
    at = now + delay;
    assert.ok(press("F1", true));
  }
  assert.deepEqual(sent, [{ type: "cast", skillId: 424 }]);
  const actionsBeforeTargets = sent.length;
  session.selectTarget("dummy", at);
  session.selectTarget("dummy", at + 1);
  session.selectTarget("player", at + 2);
  session.selectTarget("dummy", at + 3);
  session.attackDefault(at + 50, "dummy");
  session.attackDefault(at + 75, "dummy");
  assert.deepEqual(sent.slice(actionsBeforeTargets), [
    { type: "select", target: "dummy" }, { type: "select", target: "player" }, { type: "select", target: "dummy" },
    { type: "attack", target: "dummy" },
  ]);
});

test("Auto Rồng Việt uses the configured Tinh Túc skills in order and keeps attacking through cooldowns", async () => {
  const map = await geometry;
  const ape = map.songshan.placements.find(spawn => spawn.typeId === 928)!;
  const worldMap = { ...map, songshan: {
    placements: [{ ...ape, maxHp: 10_000_000, attack: 0, magicAttack: 0 }], eliteCandidates: {},
  } };
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.map = "songshan";
  fresh.state.combat.schoolId = 5;
  fresh.state.combat.position = { x: ape.x + 2, z: ape.z };
  fresh.state.combat.randomSeed = 1;
  fresh.state.combat.player.armed = true;
  const world = new GameWorld(fresh.state, fresh.equipment, worldMap, () => 0.2);
  const skills = [445, 441, 433]; // Băng Tằm, Thanh Xà, Huyền Minh.
  assert.ok(world.perform({ type: "autoSettings", settings: { ...INITIAL_AUTO_SETTINGS, enabled: true, skills } }).ok);

  const releases = () => world.view(0, false).combat.events.filter(event => !event.source && event.kind === "cast" && event.phase === "release");
  world.advance(now + 900);
  assert.deepEqual(releases().map(event => event.skillId), skills.slice(0, 2));
  world.advance(now + 4_900);
  const later = releases().filter(event => event.at > now + 900);
  assert.equal(later[0]?.skillId, skills[2]);
  assert.ok(later.some(event => event.skillId === 431 && event.at > later[0].at));
});

test("online Tung Sơn targets carry the source portrait for each monster type", async () => {
  const map = await geometry;
  const ape = map.songshan.placements.find(spawn => spawn.typeId === 928)!;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.map = "songshan";
  fresh.state.combat.position = { x: ape.x + 2, z: ape.z };
  const world = new GameWorld(fresh.state, fresh.equipment, map, () => 0.2);
  world.advance(now + 100);

  const view = world.view(0, false);
  const portraits = new Set<string>();
  for (const mob of view.mobs) {
    const target = view.combat.mobs?.[`mob:${mob.id}`];
    if (!target) continue;
    assert.ok(mob.spawn.portraitUrl);
    assert.equal(target.portraitUrl, mob.spawn.portraitUrl);
    portraits.add(target.portraitUrl!);
  }
  assert.ok(portraits.size > 1);
  assert.ok(portraits.has("/assets/lac-duong-local/songshan/portrait-FightNPCHeader5_1.png"));
});

test("only an accepted new Thiên Tử challenge refills resources and resets skill cooldowns", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  const random = () => 0.1;
  const multiplayer = { ...createGameHunts(map, random, "songshan"), playerId: "challenger", songshanGeneration: "test" };
  const { x, z } = THIEN_TU_ROSTER[0].home;
  const depleted = { hp: 1_000, mp: 200, rage: 25 };
  const itemCooldowns = { "item:84": now + 6_000 };
  const cooldowns = { "5/skill/452": now + 60_000, "5/group/52": now + 35_000, ...itemCooldowns };
  const resources = (world: GameWorld) => {
    const { hp, mp, rage } = world.view(0, false).combat.player;
    return { hp, mp, rage };
  };

  fresh.state.guards = { ...createThienTuGuardBattle(getCombatCatalog(), map.maps.luoyang).checkpoint(), phase: "cleared" };
  fresh.state.challengeEntry = { position: { x: 256, z: 269 }, heading: 0 };
  fresh.state.combat.position = { x: x - 2, z };
  Object.assign(fresh.state.combat.player, depleted);
  fresh.state.combat.cooldowns = { ...cooldowns };

  const outsideRange = structuredClone(fresh.state);
  outsideRange.combat.position = { x: x - 6, z };
  const outside = new GameWorld(outsideRange, fresh.equipment, map, random, multiplayer);
  assert.equal(outside.perform({ type: "challenge" }).ok, false);
  assert.deepEqual(resources(outside), depleted);
  assert.deepEqual(outside.view(0, false).combat.cooldowns, cooldowns);

  const world = new GameWorld(fresh.state, fresh.equipment, map, random, multiplayer);
  assert.equal(world.perform({ type: "challenge" }).ok, true);
  const { maxHp, maxMp, maxRage } = world.view(0, false).combat.player;
  assert.deepEqual(resources(world), { hp: maxHp, mp: maxMp, rage: maxRage });
  assert.deepEqual(world.view(0, false).combat.cooldowns, itemCooldowns);

  const saved = world.checkpoint();
  Object.assign(saved.state.combat.player, depleted);
  saved.state.combat.cooldowns = { ...cooldowns };
  const resumed = new GameWorld(saved.state, saved.equipment, map, random, multiplayer);
  assert.equal(resumed.view(0, false).boss.phase, "fighting");
  const rejected = resumed.perform({ type: "challenge" });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, "encounter_unavailable");
  assert.deepEqual(resources(resumed), depleted);
  assert.deepEqual(resumed.view(0, false).combat.cooldowns, cooldowns);
});

test("Thiên Tử resolves actions on the server during browser inactivity and retains its encounter across a checkpoint", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  const guards = createThienTuGuardBattle(getCombatCatalog(), map.maps.luoyang).checkpoint();
  fresh.state.guards = { ...guards, phase: "cleared" };
  fresh.state.combat.position = { x: THIEN_TU_ROSTER[0].home.x - 2, z: THIEN_TU_ROSTER[0].home.z };
  const world = new GameWorld(fresh.state, fresh.equipment, map, () => 0.1);
  assert.equal(world.perform({ type: "challenge" }).ok, true);
  const starting = world.view(0, true);
  assert.ok(starting.combat.mobs?.[THIEN_TU]?.hp);
  const lieutenantPenetration = { ice: 200, fire: 200, mystic: 200, poison: 200 };
  const expectedPenetration = [{ ice: 500, fire: 500, mystic: 500, poison: 500 }, lieutenantPenetration, lieutenantPenetration];
  const squadPenetration = (view: ReturnType<GameWorld["view"]>) =>
    THIEN_TU_ROSTER.map(({ id }) => view.combat.mobs?.[id]?.stats.penetration);
  assert.deepEqual(squadPenetration(starting), expectedPenetration);
  world.disconnect(now + 100);
  world.advance(now + 3500);
  const end = world.view(0, false);
  assert.ok(end.combat.events.some(event => event.source === THIEN_TU && (event.kind === "cast" || event.kind === "damage")));
  assert.equal(world.needsFullView(starting), true);
  assert.ok(end.boss.actions[THIEN_TU]);
  assert.ok(!("pendingHits" in end.boss.actions[THIEN_TU]));
  const checkpoint = world.checkpoint();
  const oldState = structuredClone(checkpoint.state);
  for (const { id } of THIEN_TU_ROSTER) {
    const mob = oldState.combat.mobs?.[id];
    assert.ok(mob);
    mob.stats.penetration = { ice: 22, fire: 35, mystic: 24, poison: 35 };
  }
  const restored = new GameWorld(oldState, checkpoint.equipment, map, () => 0.1);
  restored.reconnect(now + 3800);
  assert.equal(restored.checkpoint().state.encounter?.id, checkpoint.state.encounter?.id);
  const resumed = restored.view(0, false);
  assert.equal(resumed.combat.mobs?.[THIEN_TU]?.hp, end.combat.mobs?.[THIEN_TU]?.hp);
  assert.deepEqual(squadPenetration(resumed), expectedPenetration);
});

test("Thiên Nhật and Thiên Tâm start combat with 200 penetration in each element", async () => {
  const map = await geometry;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.combat.position = { ...THIEN_TU_GUARDS[0].home };
  const world = new GameWorld(fresh.state, fresh.equipment, map, () => 0.1);
  world.advance(now + 50);
  const view = world.view(0, false);
  assert.equal(view.boss.guards, "fighting");
  for (const { id } of THIEN_TU_GUARDS) {
    assert.deepEqual(view.combat.mobs?.[id]?.stats.penetration, { ice: 200, fire: 200, mystic: 200, poison: 200 });
  }
});

test("the server abandons an unreachable Thiên Tử encounter and allows a fresh challenge", async () => {
  const map = await geometry;
  const luoyang = map.maps.luoyang;
  const home = THIEN_TU_ROSTER[0].home;
  const separated = (from: ArenaPoint, to: ArenaPoint) => (from.z > home.z + 1) !== (to.z > home.z + 1);
  const divided = {
    ...map,
    maps: {
      ...map.maps,
      luoyang: {
        ...luoyang,
        route: (from, to) => separated(from, to) ? [] : luoyang.route(from, to),
        traceLanding: (from, to) => separated(from, to) ? undefined : luoyang.traceLanding(from, to),
      },
    },
  } satisfies typeof map;
  const fresh = initialWorld({ ...avatar, name: "Kiếm Khách" }, now);
  fresh.state.guards = { ...createThienTuGuardBattle(getCombatCatalog(), luoyang).checkpoint(), phase: "cleared" };
  fresh.state.combat.position = { x: home.x, z: home.z + 2 };
  const world = new GameWorld(fresh.state, fresh.equipment, divided, () => 0.1);
  assert.ok(world.perform({ type: "challenge" }).ok);
  world.advance(now + 5_000);

  const view = world.view(0, false);
  assert.equal(view.boss.phase, "waiting");
  assert.equal(view.combat.mobs, undefined);
  assert.equal(view.combat.player.hp, fresh.state.combat.player.hp);
  const ended = world.checkpoint();
  assert.equal(ended.state.encounter, undefined);
  assert.equal(ended.changes.find(change => change.type === "encounter_ended")?.result, "abandoned");
  assert.ok(world.perform({ type: "challenge" }).ok);
  assert.equal(world.view(0, false).combat.mobs?.[THIEN_TU]?.hp, THIEN_TU_ROSTER[0].hp);
});

test("Tung Sơn only presents nearby mobs and retains them across the view boundary", async () => {
  const map = await geometry;
  const spawn = { ...map.songshan.placements[0], x: 64, z: 100, id: "interest" };
  const songshan = createSongshanState(undefined, () => 0);
  songshan.initialize([spawn, { ...spawn, x: 260, id: "far" }], { [spawn.typeId]: [{ x: 192, z: 100, heading: 0 }] });
  const id = "interest:0";
  const previous = new Set([id]);
  function player(x: number) {
    const { state, equipment } = initialWorld({ ...avatar, name: "Viewer" }, now);
    return new GameWorld({ ...state, map: "songshan", combat: { ...state.combat, position: { x, z: 100 } } }, equipment, map, undefined,
      { playerId: "viewer", songshan, songshanGeneration: "test" });
  }
  const near = player(126);
  const snapshot = near.view(1, false);
  assert.deepEqual(snapshot.mobs.map(mob => mob.id), [id]);
  assert.equal(snapshot.combat.mobs?.["mob:far:0"], undefined);

  const edge = player(132);
  assert.deepEqual(edge.visibleHuntMobs(), []);
  const retained = edge.visibleHuntMobs(previous);
  assert.deepEqual(retained.map(mob => mob.id), [id]);
  assert.equal(edge.needsMobView(snapshot, retained), false);

  const outside = player(137);
  assert.deepEqual(outside.visibleHuntMobs(previous), []);
  assert.equal(outside.needsMobView(snapshot, outside.visibleHuntMobs(previous)), true);

  // A dead mob still completes its respawn without players nearby, including a change of cells.
  songshan.hit(id, spawn.maxHp, now, { x: 64, z: 100 }, "viewer");
  songshan.updateShared(now + 181_000, 0, [], map.maps.songshan, 72);
  assert.deepEqual(songshan.mobsNear({ x: 64, z: 100 }, 2), []);
  assert.deepEqual(songshan.mobsNear({ x: 192, z: 100 }, 2).map(mob => mob.id), ["interest:1"]);
});

test("Tung Sơn world views share mob health and distinguish all three ownership states", async () => {
  const map = await geometry;
  const spawn = map.songshan.placements[0];
  const position = { x: spawn.x, z: spawn.z };
  const id = spawn.id + ":0";
  const target = `mob:${id}` as const;
  const songshan = createSongshanState(undefined, () => 0);
  songshan.initialize([spawn], {});
  function player(playerId: string) {
    const { state, equipment } = initialWorld({ ...avatar, name: playerId }, now);
    return new GameWorld({ ...state, map: "songshan", combat: { ...state.combat, position } }, equipment, map, undefined,
      { playerId, songshan, songshanGeneration: "original" });
  }
  const first = player("first");
  const second = player("second");
  for (const world of [first, second]) assert.equal(world.perform({ type: "select", target }).ok, true);
  const unclaimed = second.view(0, false);
  assert.deepEqual(unclaimed.mobs.find(mob => mob.id === id)?.home, { x: spawn.x, z: spawn.z, heading: spawn.heading });
  assert.equal(unclaimed.combat.mobs?.[target]?.claimed, false);
  assert.equal(unclaimed.combat.mobs?.[target]?.claimedByOther, undefined);
  const damage = Math.ceil(spawn.maxHp * 0.1);
  songshan.hit(id, damage, now, position, "first");
  for (const world of [first, second]) assert.equal(world.perform({ type: "select", target }).ok, true);
  const a = first.view(0, false).combat.mobs?.[target];
  const otherView = second.view(0, false);
  const b = otherView.combat.mobs?.[target];
  assert.equal(a?.hp, spawn.maxHp - damage);
  assert.equal(b?.hp, a?.hp);
  assert.equal(a?.claimed, true);
  assert.equal(a?.claimedByOther, undefined);
  assert.equal(b?.claimed, false);
  assert.equal(b?.claimedByOther, true);
  assert.equal(second.needsFullView(otherView), false);
  const beforeClaim = structuredClone(otherView);
  delete beforeClaim.combat.mobs?.[target]?.claimedByOther;
  assert.equal(second.needsFullView(beforeClaim), true);

  const saved = first.checkpoint();
  const resetScene = createSongshanState();
  resetScene.initialize([spawn], {});
  const restarted = new GameWorld(structuredClone(saved.state), saved.equipment, map, undefined,
    { playerId: "first", songshan: resetScene, songshanGeneration: "next" });
  assert.equal(restarted.view(0, false).combat.mobs?.[target]?.hp, spawn.maxHp);
  assert.equal(restarted.view(0, false).combat.mobs?.[target]?.claimed, false);
  assert.equal(restarted.view(0, false).combat.mobs?.[target]?.claimedByOther, undefined);

  assert.equal(songshan.hit(id, spawn.maxHp, now + 50, position, "second"), true);
  assert.equal(second.view(0, false).bags.length, 0);
  assert.equal(second.perform({ type: "pickUp", lootId: id }).ok, false);
  assert.equal(first.view(0, false).bags[0]?.id, id);
  assert.equal(first.perform({ type: "pickUp", lootId: id }).ok, true);
  const { pickups } = first.checkpoint();
  assert.deepEqual(pickups, [id]);
  first.finishPickups(pickups, true);
  assert.equal(first.perform({ type: "pickUp", lootId: id }).ok, false);
});

function request(path: string, body?: object, token?: string) {
  return new NextRequest(route + path, {
    method: body ? "POST" : "GET",
    headers: { Origin: origin, Host: new URL(origin).host, "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json", ...(token && { Cookie: LUOYANG_COOKIE + "=" + token }) },
    body: body && JSON.stringify(body),
  });
}

test("an outdated game page must load the current page before reconnecting", async () => {
  const connect = request("/game/connect", { tabId: randomUUID() });
  const stale = await connectRoute(connect);
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { code: "asset_version_mismatch" });
  assert.equal(stale.headers.get("cache-control"), "no-store");

  connect.headers.set(GAME_PAGE_REVISION_HEADER, "1");
  const previous = await connectRoute(connect);
  assert.equal(previous.status, 409);
  assert.deepEqual(await previous.json(), { code: "asset_version_mismatch" });

  connect.headers.set(GAME_PAGE_REVISION_HEADER, GAME_PAGE_REVISION);
  const current = await connectRoute(connect);
  assert.equal(current.status, 401);
  assert.deepEqual(await current.json(), { code: "login_required" });
});

test("Vercel login and registration require BotID before accessing accounts", async t => {
  const settings = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", VERCEL_OIDC_TOKEN: "",
    LUOYANG_DATABASE_PATH: "unused.invalid", SESSION_SECRET: randomBytes(32).toString("base64url") };
  const previous = Object.keys(settings).map(key => [key, process.env[key]] as const);
  Object.assign(process.env, settings);
  const runtime = globalThis as typeof globalThis & { luoyangGameDatabase?: unknown };
  const previousDatabase = runtime.luoyangGameDatabase;
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else Reflect.set(process.env, key, value);
    }
    if (previousDatabase === undefined) delete runtime.luoyangGameDatabase;
    else runtime.luoyangGameDatabase = previousDatabase;
  });
  const bucketKeys: unknown[] = [];
  runtime.luoyangGameDatabase = {
    async query(sql: string, values: unknown[]) {
      if (sql.includes("DELETE FROM auto_rate_limits")) return { rows: [] };
      assert.match(sql, /INSERT INTO auto_rate_limits/);
      bucketKeys.push(values[0]);
      return { rows: [{ remaining_seconds: 300 }] };
    },
  };
  // The SDK has no Vercel request context in this test. Never contact the provider.
  t.mock.method(console, "warn", () => {});
  const provider = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected provider call"); });

  for (const action of ["login", "register"]) {
    const incoming = request(`/session/${action}`, { username: "online_test", password: "local-game-test" });
    incoming.headers.set("x-vercel-forwarded-for", "192.0.2.1");
    const response = await accountRoute(incoming, { params: Promise.resolve({ action }) });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "human_check_unavailable");
    assert.equal(response.cookies.has(LUOYANG_COOKIE), false);
  }
  assert.equal(provider.mock.callCount(), 0);
  assert.deepEqual(bucketKeys.map(key => String(key).split(":").at(-2)), ["luoyangLoginIp", "luoyangRegisterIp"]);
});

function openChannel(port: number) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/play`, { origin });
  const messages: ServerGameMessage[] = [];
  let lostResult: number | undefined;
  socket.on("message", raw => {
    const message: ServerGameMessage = JSON.parse(raw.toString());
    if (message.type === "result" && message.seq === lostResult) socket.terminate();
    else messages.push(message);
  });
  async function wait(predicate: (message: ServerGameMessage) => boolean, timeoutMs = 5000) {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const found = messages.find(predicate);
      if (found) return found;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error("Expected a game frame. Received " + messages.map(message => message.type).join(","));
  }
  return {
    socket, wait, messages,
    dropWhenResultArrives(seq: number) { lostResult = seq; },
    send(message: object) { socket.send(JSON.stringify(message)); },
  };
}

test("fresh signup, character creation, saved purchases, reconnect and session replacement use the same database",
  { timeout: 50_000 }, async () => {
    const directory = mkdtempSync(join(tmpdir(), "luoyang-online-"));
    process.env.LUOYANG_DATABASE_PATH = join(directory, "game.sqlite");
    migrateDatabase(process.env.LUOYANG_DATABASE_PATH);
    process.env.SESSION_SECRET = randomBytes(32).toString("base64url");
    const account = { username: "online_" + randomBytes(6).toString("hex"), password: "local-game-test" };
    const character = { ...avatar, name: "Kiếm " + randomBytes(2).toString("hex") };
    const peerAccount = { ...account, username: account.username + "b" };
    const peerCharacter = { ...defaultLuoyangAppearance("female"), name: "Vân " + randomBytes(2).toString("hex") };
    assert.equal(typeof validateLuoyangCharacter(character), "object");
    const map = await geometry;
    const routeGoal = { x: 186, z: 328 };
    let releaseRoute!: () => void;
    let routeRequested!: () => void;
    const routeBarrier = new Promise<void>(resolve => { releaseRoute = resolve; });
    const routeStarted = new Promise<void>(resolve => { routeRequested = resolve; });
    const hunts = createGameHunts(map, () => 0);
    const service = createGameService({ ...map, maps: { ...map.maps, luoyang: { ...map.maps.luoyang,
      schedulePlayerRoute(from, to, signal) {
        const path = map.maps.luoyang.schedulePlayerRoute(from, to, signal);
        if (to.x !== routeGoal.x || to.z !== routeGoal.z) return path;
        routeRequested();
        return routeBarrier.then(() => path);
      },
    } } }, new Set([origin]), hunts);
    service.server.listen(0, "127.0.0.1");
    await once(service.server, "listening");
    const address = service.server.address();
    assert.ok(address && typeof address === "object");
    const { port } = address;
    const sockets: WebSocket[] = [];
    const tabId = randomUUID();
    async function play(token: string, tab: string = tabId) {
      const connect = request("/game/connect", { tabId: tab }, token);
      connect.headers.set(GAME_PAGE_REVISION_HEADER, GAME_PAGE_REVISION);
      const ticket = await connectRoute(connect);
      assert.equal(ticket.status, 200);
      const { ticket: secret } = await ticket.json();
      const channel = openChannel(port);
      sockets.push(channel.socket);
      await once(channel.socket, "open");
      channel.send({ type: "authenticate", version: GAME_PROTOCOL_VERSION, mapVersion: map.version, ticket: secret,
        snapshotResync: SNAPSHOT_RESYNC_VERSION });
      return channel;
    }
    try {
      const registered = await accountRoute(request("/session/register", account), { params: Promise.resolve({ action: "register" }) });
      assert.equal(registered.status, 201);
      const token = registered.cookies.get(LUOYANG_COOKIE)?.value;
      assert.ok(token);
      const created = await accountRoute(request("/session/character", character, token), { params: Promise.resolve({ action: "character" }) });
      assert.equal(created.status, 201);
      const first = await play(token);
      const initial = await first.wait(message => message.type === "snapshot");
      assert.equal(initial.type, "snapshot");
      assert.deepEqual(initial.equipment?.wallet, { gold: 20_000_000, knb: 1_000_000 });
      first.send({ type: "resync" });
      const recoveredSnapshot = await first.wait(message => message.type === "snapshot" && message.serverTime > initial.serverTime);
      assert.equal(recoveredSnapshot.type, "snapshot");
      assert.deepEqual(recoveredSnapshot.equipment, initial.equipment);

      const peerRegistered = await accountRoute(request("/session/register", peerAccount), { params: Promise.resolve({ action: "register" }) });
      assert.equal(peerRegistered.status, 201);
      const peerToken = peerRegistered.cookies.get(LUOYANG_COOKIE)?.value;
      assert.ok(peerToken);
      const peerSession = await resolveGameSession(peerToken);
      assert.ok(peerSession);
      const selection = () => loadLuoyangPlayer(peerSession.accountId, luoyangDatabase());
      assert.equal((await selection())?.character, null);
      const peerCreated = await accountRoute(request("/session/character", peerCharacter, peerToken), { params: Promise.resolve({ action: "character" }) });
      assert.equal(peerCreated.status, 201);
      const fixture = initialWorld(peerCharacter, Date.now());
      fixture.equipment.wallet.knb = 100_000;
      fixture.state.combat.schoolId = 4;
      fixture.state.combat.player.hp -= 10_000;
      fixture.state.combat.position.x += 1;
      await luoyangDatabase().query(`UPDATE luoyang_world_state SET state = $1, equipment = $2
        WHERE account_id = (SELECT id FROM luoyang_accounts WHERE username = $3)`,
      [fixture.state, fixture.equipment, peerAccount.username]);
      const peerChannel = await play(peerToken, randomUUID());
      let peerSeq = 0;
      async function actAsPeer(action: GameAction) {
        const seq = ++peerSeq;
        peerChannel.send({ type: "action", seq, action, ...(needsReceipt(action) && { id: randomUUID() }) });
        const reply = await peerChannel.wait(message => message.type === "result" && message.seq === seq);
        assert.equal(reply.type, "result");
        assert.ok(reply.result.ok, reply.result.message ?? reply.result.code ?? `Rejected action: ${action.type}`);
      }
      async function seePeer(check: (player: OnlinePlayer) => boolean, after = 0) {
        const frame = await first.wait(message => message.type === "presence" && message.serverTime > after &&
          message.players.some(player => player.name === peerCharacter.name && check(player)));
        assert.equal(frame.type, "presence");
        return { frame, player: frame.players.find(player => player.name === peerCharacter.name)! };
      }
      const seen = await seePeer(() => true);
      assert.ok(seen.frame.selfId);
      assert.notEqual(seen.player.id, seen.frame.selfId);
      assert.deepEqual(seen.player.position, fixture.state.combat.position);
      async function wear(offer: typeof SHOP_OFFERS[number]) {
        await actAsPeer({ type: "equipment", intent: { type: "purchase", offerId: offer.id } });
        const frame = await peerChannel.wait(message => message.type === "snapshot" &&
          !!message.equipment?.bag.items.some(item => item?.itemId === offer.itemId));
        assert.equal(frame.type, "snapshot");
        const item = frame.equipment?.bag.items.find(item => item?.itemId === offer.itemId);
        assert.ok(item);
        await actAsPeer({ type: "equipment", intent: { type: "equip", itemId: item.id } });
      }
      const outfit = SHOP_OFFERS.find(offer => offer.category === "outfit" && offer.price === 20_000);
      const mount = SHOP_OFFERS.find(offer => offer.category === "mount" && offer.price === 20_000);
      const weapon = SHOP_OFFERS.find(offer => EQUIPMENT_TEMPLATES.get(offer.itemId)?.equipPoint === 0);
      assert.ok(outfit && mount && weapon);
      await wear(outfit);
      await seePeer(player => player.equipment?.outfitId === outfit.itemId);
      assert.equal((await selection())?.equipment?.outfitId, outfit.itemId);
      await actAsPeer({ type: "outfitVisibility", visible: false });
      assert.equal((await selection())?.equipment?.outfitId, outfit.itemId);
      await wear(weapon);
      await seePeer(player => player.equipment?.weaponId === weapon.itemId && player.equipment.outfitId === outfit.itemId);
      const selected = await selection();
      assert.equal(selected?.equipment?.weaponId, weapon.itemId);
      assert.equal(selected?.equipment?.outfitId, outfit.itemId);
      await wear(mount);
      await seePeer(player => player.equipment?.mountId === mount.itemId);
      await actAsPeer({ type: "mount" });
      const ridden = await seePeer(player => player.mounted === true);
      await actAsPeer({ type: "move", direction: { x: 0, z: 1 } });
      const riding = await seePeer(player => player.mounted === true && player.position.z > ridden.player.position.z, ridden.frame.serverTime);
      await actAsPeer({ type: "jump" });
      await seePeer(player => player.mounted === true && !!player.jump, riding.frame.serverTime);
      await actAsPeer({ type: "move", direction: { x: 0, z: 0 } });
      await actAsPeer({ type: "mount" });
      await seePeer(player => !player.mounted, riding.frame.serverTime);
      await actAsPeer({ type: "cast", skillId: 424 });
      await seePeer(player => player.cast?.skillId === 424);
      const hasCharge = (message: ServerGameMessage) => message.type === "presence" && message.events?.some(batch =>
        batch.id === seen.player.id && batch.events.some(event => event.kind === "cast" && event.phase === "charge" && event.skillId === 424));
      await first.wait(message => !!hasCharge(message));
      await actAsPeer({ type: "move", direction: { x: 0, z: 1 } });
      await first.wait(message => message.type === "presence" && !!message.events?.some(batch =>
        batch.id === seen.player.id && batch.events.some(event => event.kind === "interrupt" && event.skillId === 424)));
      assert.equal(first.messages.filter(hasCharge).length, 1);
      const otherTab = await play(token, randomUUID());
      const refused = await otherTab.wait(message => message.type === "closed");
      assert.deepEqual(refused, { type: "closed", code: "tab_active" });
      // The client answers WebSocket pings without running the page's heartbeat timer.
      await first.wait(message => message.type === "snapshot" && message.serverTime >= initial.serverTime + 13_000, 17_000);
      const shop = SHOP_OFFERS.find(offer => offer.kind === "equipment" && offer.price === 350);
      assert.ok(shop);
      const purchase: ActionEnvelope = { type: "action", seq: 2, id: randomUUID(),
        action: { type: "equipment", intent: { type: "purchase", offerId: shop.id } } };
      const firstSession = await resolveGameSession(token);
      assert.ok(firstSession);
      const blocking = await luoyangDatabase().begin();
      try {
        await lockAccount(blocking, firstSession.accountId);
        first.send({ type: "action", seq: 1, action: { type: "move", direction: { x: 0, z: 1 } } });
        first.send(purchase);
        first.send({ type: "action", seq: 3, action: { type: "move", direction: { x: 0, z: 1 } } });
        const firstMove = await first.wait(message => message.type === "result" && message.seq === 1);
        assert.equal(firstMove.type, "result");
        assert.ok(firstMove.result.ok);
        assert.ok(!first.messages.some(message => message.type === "result" && message.seq >= 2));
      } finally {
        blocking.rollback();
      }
      const accepted = await first.wait(message => message.type === "result" && message.seq === purchase.seq);
      assert.equal(accepted.type, "result");
      assert.ok(accepted.result.ok, accepted.result.message ?? accepted.result.code ?? "Purchase was not accepted");
      await first.wait(message => message.type === "result" && message.seq === 3);
      const moved = await first.wait(message => message.type === "motion" && message.position.z > initial.position.z);
      assert.equal(moved.type, "motion");
      first.send({ type: "action", seq: 4, action: { type: "goTo", point: routeGoal } });
      await routeStarted;
      try {
        await first.wait(message => message.type === "motion" && message.serverTime >= moved.serverTime + 100 &&
          message.position.z > moved.position.z);
        assert.ok(!first.messages.some(message => message.type === "result" && message.seq === 4));
      } finally {
        releaseRoute();
      }
      const routeReply = await first.wait(message => message.type === "result" && message.seq === 4);
      assert.equal(routeReply.type, "result");
      assert.ok(routeReply.result.ok);
      first.socket.terminate();
      await once(first.socket, "close");
      await new Promise(resolve => setTimeout(resolve, 1_050));
      const resumed = await play(token);
      const saved = await resumed.wait(message => message.type === "snapshot");
      assert.equal(saved.type, "snapshot");
      assert.equal(saved.equipment?.wallet.knb, 1_000_000 - shop.price);
      const purchasedGear = saved.equipment?.bag.items.find(item => item?.itemId === shop.itemId);
      assert.ok(purchasedGear?.kind === "equipment");
      assert.equal(purchasedGear.stars, 9);
      assert.ok(saved.position.z >= moved.position.z - 0.02);
      const resumedPresence = await resumed.wait(message => message.type === "presence");
      assert.equal(resumedPresence.type, "presence");
      assert.equal(resumedPresence.selfId, seen.frame.selfId);
      peerChannel.socket.close();
      resumed.send(purchase);
      const replayed = await resumed.wait(message => message.type === "result" && message.seq === purchase.seq);
      assert.deepEqual(replayed, accepted);
      const durable = await stateRoute(request("/game/state", undefined, token));
      assert.equal((await durable.json()).equipment.wallet.knb, 1_000_000 - shop.price);

      const hotbar = [...EMPTY_SHORTCUTS];
      hotbar[12] = 31000000;
      const saveHotbar: ActionEnvelope = { type: "action", seq: 3, id: randomUUID(),
        action: { type: "setShortcuts", schoolId: null, slots: hotbar } };
      resumed.send(saveHotbar);
      const savedHotbar = await resumed.wait(message => message.type === "result" && message.seq === saveHotbar.seq);
      assert.equal(savedHotbar.type, "result");
      assert.ok(savedHotbar.result.ok, savedHotbar.result.code ?? "Hotbar save was rejected");
      const { rows: hotbars } = await luoyangDatabase().query<{ username: string; slots: string | null }>(
        `SELECT accounts.username, worlds.state->'shortcuts'->$3 AS slots
         FROM luoyang_world_state worlds JOIN luoyang_accounts accounts ON accounts.id = worlds.account_id
         WHERE accounts.username IN ($1, $2)`,
        [account.username, peerAccount.username, String(BASIC_SHORTCUT_PROFILE)],
      );
      assert.deepEqual(JSON.parse(hotbars.find(row => row.username === account.username)?.slots ?? "null"), hotbar);
      assert.equal(hotbars.find(row => row.username === peerAccount.username)?.slots, null);

      const login = await accountRoute(request("/session/login", account), { params: Promise.resolve({ action: "login" }) });
      assert.equal(login.status, 200);
      assert.equal((await stateRoute(request("/game/state", undefined, token))).status, 401);
      const invalidated = await resumed.wait(message => message.type === "closed");
      assert.deepEqual(invalidated, { type: "closed", code: "session_replaced" });
      const nextToken = login.cookies.get(LUOYANG_COOKIE)?.value;
      assert.ok(nextToken);
      const replacement = await play(nextToken, randomUUID());
      const restored = await replacement.wait(message => message.type === "snapshot");
      assert.equal(restored.type, "snapshot");
      assert.deepEqual(restored.shortcuts?.[BASIC_SHORTCUT_PROFILE], hotbar);

      const logins = await Promise.all([1, 2].map(() =>
        accountRoute(request("/session/login", account), { params: Promise.resolve({ action: "login" }) })));
      assert.deepEqual(logins.map(response => response.status), [200, 200]);
      const tokens = logins.map(response => response.cookies.get(LUOYANG_COOKIE)!.value);
      const sessions = await Promise.all(tokens.map(resolveGameSession));
      const active = sessions.filter(session => session !== null);
      assert.equal(active.length, 1);
      const gameTicket = await issueGameTicket(active[0], randomUUID());
      assert.ok(gameTicket.ticket);
      const verified = await redeemGameTicket(gameTicket.ticket);
      assert.ok(verified);
      assert.equal(await redeemGameTicket(gameTicket.ticket), null);
      const { lease, saved: savedWorld } = await claimWorld(verified);
      assert.ok(lease && savedWorld);
      const activeToken = tokens[sessions.findIndex(session => session !== null)];

      // A failed checkpoint must roll back the purchase, audit and receipt together.
      class InterruptedWorld extends GameWorld {
        override checkpoint(): ReturnType<GameWorld["checkpoint"]> { throw new Error("Checkpoint interrupted"); }
      }
      const secondPurchase = { ...purchase, seq: 2, id: randomUUID() };
      const checkpointAt = savedWorld.state.at;
      const beforeFailure = Number(savedWorld.revision);
      const interrupted = new InterruptedWorld(structuredClone(savedWorld.state), savedWorld.equipment, map);
      await assert.rejects(runWorldFrame(lease, interrupted, [secondPurchase], checkpointAt, beforeFailure, { connected: true, wake: true }),
        { message: "Checkpoint interrupted" });
      const unchanged = await stateRoute(request("/game/state", undefined, activeToken));
      const unchangedState = await unchanged.json();
      assert.equal(unchangedState.revision, beforeFailure);
      assert.equal(unchangedState.equipment.wallet.knb, 1_000_000 - shop.price);
      const rolledBack = await luoyangDatabase().query(
        "SELECT 1 FROM luoyang_audit_events WHERE command_id = $1 UNION ALL SELECT 1 FROM luoyang_action_receipts WHERE command_id = $1",
        [secondPurchase.id],
      );
      assert.equal(rolledBack.rowCount, 0);
      const restarted = new GameWorld(savedWorld.state, savedWorld.equipment, map);
      const recovered = await runWorldFrame(lease, restarted, [secondPurchase], checkpointAt, beforeFailure, { connected: true, wake: true });
      assert.ok(recovered.results[0]?.ok);
      assert.equal(restarted.equipment.wallet.knb, 1_000_000 - shop.price * 2);

      // Bring a fixture world to the start of the encounter so its settlement uses the normal game store.
      const start = Date.now();
      const fresh = initialWorld(character, start);
      const guards = createThienTuGuardBattle(getCombatCatalog(), map.maps.luoyang).checkpoint();
      fresh.state.guards = { ...guards, phase: "cleared" };
      fresh.state.combat.position = { x: THIEN_TU_ROSTER[0].home.x - 2, z: THIEN_TU_ROSTER[0].home.z };
      fresh.state.combat.schoolId = 5;
      fresh.state.combat.player.armed = true;
      fresh.state.combat.randomSeed = 11123111;
      const skill = getDefaultAttackSkill(getCombatCatalog().schools.find(school => school.id === 5));
      assert.ok(skill);
      const openingWorld = new GameWorld(fresh.state, restarted.equipment, map, () => 0.01);
      const opened = await runWorldFrame(lease, openingWorld, [
        { type: "action", seq: 1, id: randomUUID(), action: { type: "challenge" } },
      ], start, recovered.revision, { connected: true });
      assert.ok(opened.results[0]?.ok);

      // Resume with low Huyết after the opening refill to exercise loss settlement.
      const inProgress = openingWorld.checkpoint();
      inProgress.state.combat.player.hp = 750;
      const simulation = new GameWorld(inProgress.state, inProgress.equipment, map, () => 0.01);
      const live = await runLiveActions(lease, simulation, [
        { type: "action", seq: 2, action: { type: "cast", skillId: skill.id } },
      ], start, opened.revision);
      assert.ok("results" in live);
      assert.ok(live.results[0]?.ok);
      assert.equal((await (await stateRoute(request("/game/state", undefined, activeToken))).json()).revision, opened.revision);
      await runWorldFrame(lease, simulation, [], start + 8000, opened.revision, { connected: true, liveAudit: live.events });
      const { rows: [castAudit] } = await luoyangDatabase().query<{ occurred_at: number }>(
        "SELECT occurred_at FROM luoyang_audit_events WHERE account_id = $1 AND event_type = 'cast' ORDER BY id DESC LIMIT 1",
        [lease.accountId],
      );
      assert.equal(castAudit.occurred_at, start);
      const ranked = await rankingRoute(request("/game/ranking", undefined, activeToken));
      assert.equal(ranked.status, 200);
      const { entries } = await ranked.json();
      const entry = entries.find((value: { name: string }) => value.name === character.name);
      assert.ok(entry?.score > 0);
      assert.equal(entry.result, "lost");
      const { rows: [damage] } = await luoyangDatabase().query<{ total: number }>(
        `SELECT sum(hit.damage) AS total FROM luoyang_boss_damage AS hit
         JOIN luoyang_encounters AS battle ON battle.id = hit.encounter_id WHERE battle.account_id = $1`,
        [lease.accountId],
      );
      assert.equal(entry.seasonDamage, damage.total);

      await luoyangDatabase().query(
        `INSERT INTO luoyang_encounters
          (id, account_id, character_name, season, started_at, opening_hp, ended_at, result, total_damage, score, score_at, ranked)
         SELECT $2, account_id, character_name, season, started_at, opening_hp, ended_at + 10000,
           'won', total_damage, score, score_at + 10000, true
         FROM luoyang_encounters WHERE account_id = $1 AND result = 'lost'`,
        [lease.accountId, randomUUID()],
      );
      const latestRank = await rankingRoute(request("/game/ranking", undefined, activeToken));
      const winningEntry = (await latestRank.json()).entries.find((value: { name: string }) => value.name === character.name);
      assert.equal(winningEntry?.score, entry.score);
      assert.equal(winningEntry?.result, "won");
      const personalRank = await rankingRoute(request("/game/ranking?scope=self", undefined, activeToken));
      assert.equal(personalRank.status, 200);
      assert.deepEqual((await personalRank.json()).entries, [winningEntry]);
      const historicalWin = await claimWorld(verified);
      assert.equal(historicalWin.saved?.state.thienTuVictory, "pending");

      const spawn = map.songshan.placements[0];
      hunts.songshan.initialize([spawn], {});
      const position = { x: spawn.x, z: spawn.z };
      const lootId = spawn.id + ":0";
      const lootState = initialWorld(character, Date.now()).state;
      lootState.map = "songshan";
      lootState.combat.position = position;
      await luoyangDatabase().query("UPDATE luoyang_world_state SET state = $2 WHERE account_id = $1", [lease.accountId, lootState]);
      const looter = await play(activeToken, lease.tabId);
      const beforeLoot = await looter.wait(message => message.type === "snapshot" && message.map === "songshan");
      assert.equal(beforeLoot.type, "snapshot");
      assert.ok(beforeLoot.equipment);
      const looterId = await looter.wait(message => message.type === "presence" && message.map === "songshan");
      assert.equal(looterId.type, "presence");
      assert.ok(hunts.songshan.hit(lootId, spawn.maxHp, Date.now(), position, lease.accountId));
      await looter.wait(message => message.type === "snapshot" && message.bags.some(bag => bag.id === lootId));
      const pickup: ActionEnvelope = { type: "action", seq: 1, id: randomUUID(), action: { type: "pickUp", lootId } };
      const lost = once(looter.socket, "close");
      looter.dropWhenResultArrives(pickup.seq);
      looter.send(pickup);
      await lost;
      assert.ok(!looter.messages.some(message => message.type === "result" && message.id === pickup.id));
      const resumedLoot = await play(activeToken, lease.tabId);
      const afterLoot = await resumedLoot.wait(message => message.type === "snapshot");
      assert.equal(afterLoot.type, "snapshot");
      assert.equal(afterLoot.map, "songshan");
      assert.equal(afterLoot.bags.length, 0);
      assert.ok(afterLoot.equipment && afterLoot.equipment.revision > beforeLoot.equipment.revision);
      const sameLooter = await resumedLoot.wait(message => message.type === "presence");
      assert.equal(sameLooter.type, "presence");
      assert.equal(sameLooter.selfId, looterId.selfId);
      resumedLoot.send(pickup);
      const repeated = await resumedLoot.wait(message => message.type === "result" && message.id === pickup.id);
      assert.equal(repeated.type, "result");
      assert.ok(repeated.result.ok);
      assert.deepEqual((await (await stateRoute(request("/game/state", undefined, activeToken))).json()).equipment, afterLoot.equipment);
      const receipts = await luoyangDatabase().query("SELECT 1 FROM luoyang_action_receipts WHERE account_id = $1 AND command_id = $2",
        [lease.accountId, pickup.id]);
      assert.equal(receipts.rowCount, 1);
    } finally {
      for (const socket of sockets) socket.terminate();
      await service.shutdown();
      closeLuoyangDatabase();
      rmSync(directory, { recursive: true });
    }
  });
