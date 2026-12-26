import assert from "node:assert/strict";
import test from "node:test";
import { restoreEquipmentState, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { STARTER_NPC } from "../app/(game)/(lac-duong)/starter-npc";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { CITY_HAUNTS } from "../lib/luoyang-online/bots/brain";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld, START_POSITION } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const geometry = loadWorldGeometry();
const start = 1_800_000_000_000;
const character = { ...defaultLuoyangAppearance("female"), name: "Tân Thủ" };
const take = { type: "starterSet" } as const;

async function player(schoolId: number | null, prepare?: (made: ReturnType<typeof initialWorld>) => void) {
  const made = initialWorld(character, start);
  made.state.combat.schoolId = schoolId;
  made.state.combat.position = { x: STARTER_NPC.point.x, z: STARTER_NPC.point.z + 2 };
  prepare?.(made);
  return new GameWorld(made.state, made.equipment, await geometry, Math.random, { playerId: "a", songshan: createSongshanState(), songshanGeneration: "test" }, character);
}

test("every school receives one full shop set and nothing is charged", async () => {
  const shop = new Set(SHOP_OFFERS.map(offer => offer.itemId));
  for (const { id, name } of getCombatCatalog().schools) {
    const world = await player(id);
    const { wallet, bag, character: { unspentPoints } } = world.equipment;
    assert.ok(world.perform(take).ok, name);
    const { equipped } = world.equipment;
    const pieces = Object.values(equipped).filter(item => item !== undefined);
    assert.ok(pieces.length >= 16, `${name} ${pieces.length}`);
    assert.ok(equipped[0], "a weapon");
    assert.ok(pieces.every(item => shop.has(item.itemId) && item.sockets.filter(Boolean).length <= 4));
    assert.ok(pieces.filter(item => item.sockets.filter(Boolean).length === 4).length >= 10, name);
    assert.equal(new Set(pieces.map(item => item.id)).size, pieces.length);
    assert.deepEqual(world.equipment.wallet, wallet);
    assert.deepEqual(world.equipment.bag, bag);
    assert.equal(world.equipment.character.unspentPoints, unspentPoints);
    assert.deepEqual(restoreEquipmentState(JSON.stringify(world.equipment)).equipped, equipped, "the set survives a save");
  }
});

test("the set is given once, even after coming back", async () => {
  const world = await player(4);
  assert.equal(world.view(0, false).starterSet, undefined);
  assert.ok(world.perform(take).ok);
  assert.equal(world.view(0, false).starterSet, true);
  const before = world.equipment;
  assert.equal(world.perform(take).code, "starter_set_taken");
  assert.equal(world.equipment, before);
  const saved = JSON.parse(JSON.stringify(world.checkpoint()));
  const again = new GameWorld(saved.state, saved.equipment, await geometry, Math.random, { playerId: "a", songshan: createSongshanState(), songshanGeneration: "test" }, character);
  assert.equal(again.perform(take).code, "starter_set_taken");
});

test("the set needs a school, the officer and room in the bag, and never replaces worn gear", async () => {
  assert.equal((await player(null)).perform(take).code, "starter_set_school");
  assert.equal((await player(0, ({ state }) => { state.combat.position = { x: 220, z: 295 }; })).perform(take).code, "npc_out_of_range");
  const donor = await player(0);
  assert.ok(donor.perform(take).ok);
  const worn = donor.equipment.equipped;
  const dressed = await player(0, ({ equipment }) => { equipment.equipped = structuredClone(worn); equipment.nextId = 1_000; });
  assert.ok(dressed.perform(take).ok);
  assert.deepEqual(dressed.equipment.equipped, worn);
  assert.equal(dressed.equipment.bag.items.filter(item => item?.kind === "equipment").length, Object.keys(worn).length);
  const full = await player(0, ({ equipment }) => {
    equipment.equipped = structuredClone(worn);
    equipment.nextId = 1_000;
    equipment.bag.items = equipment.bag.items.map((_, index) => ({ ...structuredClone(worn[0]!), id: `item-${index + 500}` }));
  });
  assert.equal(full.perform(take).ok, false);
  assert.equal(full.view(0, false).starterSet, undefined);
  assert.deepEqual(full.equipment.equipped, worn);
});

test("the browser can ask for the set but cannot choose what is in it", () => {
  const message = (action: object) => parseGameMessage({ type: "action", seq: 1, action });
  assert.ok(message(take));
  assert.equal(message({ ...take, items: [] }), null);
  assert.equal(message({ type: "equipment", intent: { type: "grantSet", items: [] } }), null);
});

test("the officer and every place bots visit can be reached from the arrival point", async () => {
  const { luoyang } = (await geometry).maps;
  for (const point of [STARTER_NPC.point, ...CITY_HAUNTS]) {
    assert.ok(luoyang.canStand(point) && luoyang.playerRoute(START_POSITION, point).length, JSON.stringify(point));
  }
});
