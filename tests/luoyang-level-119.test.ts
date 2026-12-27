import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { applyEquipmentAction, bossEquipmentItem, BOSS_11X_DROP_PERCENT, BOSS_ARTIFACT_DROP_PERCENT, BOSS_TRUNG_LAU_DROP_PERCENT, CHARACTER_LEVEL, EQUIPMENT_TEMPLATES, getCharacterStats,
  initialEquipmentState, raiseCharacterLevel, restoreEquipmentState, rollBachLamHyLoot, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import weaponGlow from "../app/(game)/(lac-duong)/weapon-gem-client.json";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { thinkInDuel, type BotBody } from "../lib/luoyang-online/bots/brain";
import { BOT_TIERS, outfitBot } from "../lib/luoyang-online/bots/gear";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld, type Multiplayer } from "../lib/luoyang-online/world";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { updateCombat } from "../lib/lac-duong-combat/engine";
import type { PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";

const start = 1_800_000_000_000;
const avatar = { ...defaultLuoyangAppearance("male"), name: "Kiếm Khách" };

test("a level 89 character rises to 119 and keeps points, gear and money", async () => {
  let old = initialEquipmentState({ name: "Cũ" });
  assert.equal(old.character.level, 119);
  old.character = { ...old.character, level: 89, unspentPoints: old.character.unspentPoints - 90 };
  const spent = applyEquipmentAction(old, { type: "allocatePoints", points: { strength: 50, vitality: 30 } });
  assert.ok(spent.ok);
  old = spent.state;
  const { state } = initialWorld(avatar, start);
  const world = new GameWorld(state, structuredClone(old), await loadWorldGeometry());
  const { character } = world.equipment;
  assert.equal(character.level, CHARACTER_LEVEL);
  assert.deepEqual(character.allocatedPoints, old.character.allocatedPoints);
  assert.equal(character.unspentPoints, old.character.unspentPoints + 90);
  assert.deepEqual(world.equipment.wallet, old.wallet);
  assert.deepEqual(world.equipment.bag, old.bag);
  assert.equal(raiseCharacterLevel(world.equipment), false);
  assert.deepEqual(restoreEquipmentState(JSON.stringify(world.equipment)), world.equipment);
});

const asset = (path: string) => existsSync(new URL("../public/assets/lac-duong-local/" + path, import.meta.url));
const highGear = [...EQUIPMENT_TEMPLATES.values()].filter(item => !item.fixedStats && (item.requiredLevel >= 100 || item.trungLau));
const drops11x = highGear.filter(item => !item.artifact && !item.trungLau);

test("high level gear has its icon and model, and the shop sells none of it", () => {
  assert.equal(drops11x.length, 24);
  assert.equal(highGear.length, 42);
  for (const item of highGear) {
    assert.ok(asset(`equipment-icons/${item.icon}.png`), item.name);
    if (item.equipPoint !== 0) continue;
    assert.ok(asset(`equipment-weapons/${item.itemId}.glb`), item.name);
    assert.ok(String(item.itemId) in weaponGlow.weaponPoints, item.name);
  }
  for (const item of highGear) {
    assert.ok(!SHOP_OFFERS.some(offer => offer.itemId === item.itemId), item.name);
    assert.equal(applyEquipmentAction(initialEquipmentState(avatar), { type: "purchase", offerId: "knb-" + item.itemId }).ok, false);
  }
});

test("neither bots nor the free starter set hand out boss gear", () => {
  const ids = new Set(highGear.map(item => item.itemId));
  for (const { id } of getCombatCatalog().schools) for (const tier of BOT_TIERS.keys()) {
    assert.ok(Object.values(outfitBot(avatar, id, tier, () => 0.4).equipped).every(item => !item || !ids.has(item.itemId)));
  }
});

test("bosses drop 11x gear more rarely than 8x then artifacts, then Trùng Lâu, and all can be worn and saved", () => {
  let seed = 11;
  const random = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
  const found = new Set<number>();
  for (const tier of [{ owner: true, damageShare: 0.6 }, { owner: false, damageShare: 0 }, { owner: false, damageShare: 0.5 }]) {
    let treasures = 0, artifacts = 0, high = 0, low = 0;
    for (let kill = 0; kill < 20_000; kill++) for (const drop of rollBachLamHyLoot(random, tier)) {
      if (!("affixes" in drop)) continue;
      const template = EQUIPMENT_TEMPLATES.get(drop.itemId)!;
      if (template.trungLau) treasures++;
      else if (template.requiredLevel < 100) { low++; continue; }
      else if (template.artifact) artifacts++; else high++;
      if (found.has(drop.itemId)) continue;
      found.add(drop.itemId);
      const state = initialEquipmentState(avatar);
      const item = bossEquipmentItem(drop, "item-" + state.nextId++);
      assert.equal(item.stars, 10);
      assert.ok(item.unidentified);
      delete item.unidentified;
      state.bag.items[state.bag.items.indexOf(null)] = item;
      const worn = applyEquipmentAction(state, { type: "equip", itemId: item.id });
      assert.ok(worn.ok, template.name);
      assert.deepEqual(restoreEquipmentState(JSON.stringify(worn.state)), worn.state, template.name);
    }
    assert.ok(treasures > 0 && treasures < artifacts && artifacts < high && high < low / 3, `${treasures} treasures, ${artifacts} artifacts, ${high} 11x, ${low} 8x`);
    if (!tier.owner) continue;
    assert.ok(Math.abs(high / 20_000 - BOSS_11X_DROP_PERCENT / 100) < 0.015, String(high));
    assert.ok(Math.abs(artifacts / 20_000 - BOSS_ARTIFACT_DROP_PERCENT / 100) < 0.01, String(artifacts));
    assert.ok(Math.abs(treasures / 20_000 - BOSS_TRUNG_LAU_DROP_PERCENT / 100) < 0.004, String(treasures));
  }
  assert.equal(found.size, highGear.length);
});

test("a bot walks up and strikes in a duel, even one that prefers bosses", async () => {
  const geometry = await loadWorldGeometry();
  const catalog = getCombatCatalog();
  for (const bossLove of [0.1, 0.9]) for (const schoolId of [0, 5]) {
    let seed = 7 + schoolId;
    const random = () => (seed = seed * 16_807 % 2_147_483_647) / 2_147_483_647;
    let now = start;
    const songshan = createSongshanState();
    const peers = new Map<PeerRecipient, GameWorld>();
    const enter = (name: string, school: number, x: number) => {
      const peerId: PeerRecipient = `peer:${crypto.randomUUID()}`;
      const { state } = initialWorld({ ...avatar, name }, now);
      const equipment = outfitBot({ ...avatar, name }, school, 3, random);
      const { maxHp, maxMp } = getCharacterStats(equipment, school);
      Object.assign(equipment.character, { hp: maxHp, mp: maxMp });
      state.combat = updateCombat({ ...state.combat, schoolId: school, position: { x, z: 322 } }, equipmentCombatCommand(equipment, school, true), catalog, now);
      const lookupPeer: Multiplayer["lookupPeer"] = id => {
        const world = peers.get(id);
        return world && { world, character: avatar, wake() {} };
      };
      const world = new GameWorld(state, equipment, geometry, random, { playerId: name, peerId, songshan, songshanGeneration: "test", lookupPeer }, avatar);
      peers.set(peerId, world);
      return { peerId, world };
    };
    const player = enter("Người", 0, 186), bot = enter("Bot", schoolId, 188);
    assert.ok(player.world.perform({ type: "duel", intent: { type: "challenge", target: bot.peerId } }).ok);
    assert.ok(bot.world.perform({ type: "duel", intent: { type: "answer", from: player.peerId, accept: true } }).ok);
    const body: BotBody = { world: bot.world, temper: { stance: 0.5, skill: 0.8, bossLove, reactionMs: 350 }, retargetAt: 0, restUntil: 0, order: 1, say() {} };
    for (let step = 1; step <= 500; step++) {
      now += 50;
      player.world.advance(now);
      bot.world.advance(now);
      if (step % 7 === 0) thinkInDuel(body, now, random);
    }
    const { player: { hp, maxHp }, position } = player.world.combatState();
    const { position: from } = bot.world.combatState();
    assert.ok(Math.hypot(position.x - from.x, position.z - from.z) < 17.9, `school ${schoolId} stayed in its corner`);
    assert.ok(hp < maxHp, `school ${schoolId} never struck`);
  }
});
