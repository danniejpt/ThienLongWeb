import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { EQUIPMENT_TEMPLATES, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { duelRecipient, skillTargetsGround, type PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type LuoyangCharacter } from "../lib/luoyang-character";
import { DUEL_ABSENCE_MS, DUEL_COUNTDOWN_MS, DUEL_INVITE_MS, DUEL_LIMIT_MS, DUEL_RESULT_MS } from "../lib/luoyang-online/duel";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const weapon = [...EQUIPMENT_TEMPLATES.values()].find(item => item.artifact && SHOP_OFFERS.some(offer => offer.itemId === item.itemId))!;
const geometry = loadWorldGeometry();
const start = 1_800_000_000_000;
const character: LuoyangCharacter = { ...defaultLuoyangAppearance("male"), name: "" };

type Options = { schools?: [number, number]; hp?: number; random?: () => number };

async function pair({ schools = [0, 0], random = () => 0.4, hp }: Options = {}) {
  const map = await geometry;
  const songshan = createSongshanState();
  const peers = new Map<PeerRecipient, GameWorld>();
  const ids = ["Kiều Phong", "Mộ Dung Phục"].map((name, index) => {
    const id: PeerRecipient = `peer:${randomUUID()}`;
    const { state, equipment } = initialWorld({ ...character, name }, start);
    state.combat.schoolId = schools[index];
    state.combat.position = { x: 186 + index * 2, z: 322 };
    state.combat.randomSeed = 1_234 + index;
    if (hp !== undefined) state.combat.player.hp = hp;
    const multiplayer = { playerId: name, peerId: id, songshan, songshanGeneration: "test", lookupPeer: (peer: PeerRecipient) => {
      const world = peers.get(peer);
      return world && { world, character: { ...character, name }, wake() {} };
    } };
    equipment.character.level = 89;
    equipment.wallet.knb = 1_000;
    const world = new GameWorld(state, equipment, map, random, multiplayer, { ...character, name });
    assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${weapon.itemId}` } }).ok);
    const bought = world.equipment.bag.items.find(item => item?.itemId === weapon.itemId)!;
    assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: bought.id } }).ok);
    peers.set(id, world);
    return id;
  }) as [PeerRecipient, PeerRecipient];
  const [first, second] = ids.map(id => peers.get(id)!);
  let now = start;
  const advance = (milliseconds: number) => {
    for (const until = now + milliseconds; now < until;) {
      now = Math.min(until, now + 50);
      first.advance(now);
      second.advance(now);
    }
  };
  return { map, songshan, peers, ids, first, second, advance, now: () => now };
}

function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16_807) % 2_147_483_647) / 2_147_483_647;
}

const look = (world: GameWorld) => world.view(0, false);

async function arena(options?: Options) {
  const match = await pair(options);
  const { first, second, ids, advance } = match;
  assert.equal(first.perform({ type: "duel", intent: { type: "challenge", target: ids[1] } }).ok, true);
  assert.equal(second.perform({ type: "duel", intent: { type: "answer", from: ids[0], accept: true } }).ok, true);
  advance(DUEL_COUNTDOWN_MS + 50);
  return match;
}

test("duel messages accept only player IDs", () => {
  const target = `peer:${randomUUID()}`;
  const message = (intent: object) => parseGameMessage({ type: "action", seq: 1, action: { type: "duel", intent } });
  assert.ok(message({ type: "challenge", target }));
  assert.ok(message({ type: "answer", from: target, accept: false }));
  assert.ok(message({ type: "leave" }));
  assert.equal(message({ type: "challenge", target: "mob:duel:x" }), null);
  assert.equal(message({ type: "answer", from: target }), null);
});

test("a challenge changes nothing until the other player accepts it", async () => {
  const { first, second, ids, advance } = await pair();
  first.perform({ type: "duel", intent: { type: "challenge", target: ids[1] } });
  advance(1_000);
  assert.equal(first.mapId(), "luoyang");
  assert.equal(look(first).duel?.sent?.peer, ids[1]);
  assert.equal(look(second).duel?.invite?.name, "Kiều Phong");
  assert.equal(first.perform({ type: "attack", target: duelRecipient(ids[1]) }).ok, false);

  second.perform({ type: "duel", intent: { type: "answer", from: ids[0], accept: false } });
  assert.equal(look(second).duel?.invite, undefined);
  assert.equal(look(first).duel?.sent, undefined);
  assert.match(look(first).duel?.notice?.text ?? "", /từ chối/);

  first.perform({ type: "duel", intent: { type: "challenge", target: ids[1] } });
  advance(DUEL_INVITE_MS + 50);
  assert.equal(look(second).duel?.invite, undefined);
  assert.equal(second.perform({ type: "duel", intent: { type: "answer", from: ids[0], accept: true } }).ok, false);
  assert.equal(second.mapId(), "luoyang");
});

test("accepting moves both players to a separate map and nobody can strike during the countdown", async () => {
  const { map, first, second, ids, advance } = await pair();
  first.perform({ type: "duel", intent: { type: "challenge", target: ids[1] } });
  second.perform({ type: "duel", intent: { type: "answer", from: ids[0], accept: true } });
  for (const world of [first, second]) {
    assert.equal(world.mapId(), "loidai");
    assert.ok(map.maps.loidai.canStand(look(world).position));
  }
  assert.equal(first.peerPosition().instance, second.peerPosition().instance);
  advance(1_000);
  assert.equal(first.perform({ type: "attack", target: duelRecipient(ids[1]) }).ok, false);
  advance(DUEL_COUNTDOWN_MS);
  assert.equal(first.perform({ type: "select", target: ids[1] }).ok, true);
  assert.equal(look(first).combat.selectedTarget, duelRecipient(ids[1]));
});

test("the yard wall stops a fighter", async () => {
  const { first, map, advance } = await arena();
  first.perform({ type: "move", direction: { x: -1, z: 0 } });
  for (let step = 0; step < 40; step++) {
    advance(250);
    first.perform({ type: "move", direction: { x: -1, z: 0 }, renew: true });
  }
  const { position } = look(first);
  assert.ok(position.x >= 13 && position.x < 14.5, String(position.x));
  assert.ok(map.maps.loidai.canStand(position));
});

test("damage reaches the opponent's own state, and a knockout returns both players", async () => {
  const { first, second, ids, advance } = await arena();
  const before = look(second).combat.player.hp;
  assert.equal(before, look(second).combat.player.maxHp);
  first.perform({ type: "goTo", point: { x: 37.5, z: 35 } });
  advance(4_000);
  assert.equal(first.perform({ type: "attack", target: duelRecipient(ids[1]) }).ok, true);
  for (let waited = 0; look(second).combat.player.hp === before && waited < 5_000; waited += 50) advance(50);
  const hurt = look(second).combat;
  assert.ok(hurt.player.hp < before);
  assert.equal(look(first).combat.mobs?.[duelRecipient(ids[1])]?.hp, hurt.player.hp);
  assert.ok(hurt.events.some(event => event.kind === "damage" && event.target === "player" && event.source === duelRecipient(ids[0])));

  for (let round = 0; !look(first).duel?.match?.outcome && round < 1_200; round++) {
    first.perform({ type: "attack", target: duelRecipient(ids[1]) });
    advance(200);
  }
  assert.deepEqual([look(first).duel?.match?.outcome?.result, look(second).duel?.match?.outcome?.result], ["won", "lost"]);
  assert.equal(second.perform({ type: "rebirth" }).ok, false);
  advance(DUEL_RESULT_MS + 100);
  for (const [index, world] of [first, second].entries()) {
    const view = look(world);
    assert.equal(view.map, "luoyang");
    assert.deepEqual(view.position, { x: 186 + index * 2, z: 322 });
    assert.ok(view.combat.player.hp > 0);
    assert.equal(view.combat.defeatedAt, undefined);
    assert.equal(view.duel?.match, undefined);
    assert.equal(view.combat.mobs, undefined);
  }
});

test("a match does not heal the wounds a player brought in", async () => {
  const { first, second, ids } = await pair({ hp: 700 });
  first.perform({ type: "duel", intent: { type: "challenge", target: ids[1] } });
  const wounded = look(second).combat.player.hp;
  assert.ok(wounded <= 700);
  second.perform({ type: "duel", intent: { type: "answer", from: ids[0], accept: true } });
  second.perform({ type: "duel", intent: { type: "leave" } });
  assert.equal(second.mapId(), "luoyang");
  assert.equal(look(second).combat.player.hp, wounded);
  assert.match(look(second).duel?.notice?.text ?? "", /nhận thua Kiều Phong/);
  assert.equal(look(first).combat.player.hp, look(first).combat.player.maxHp);
  assert.equal(look(first).duel?.match?.outcome?.result, "won");
});

test("poison, control and stolen resources cross between the two states without duplicates", async () => {
  const catalog = getCombatCatalog();
  let foreign = 0;
  let ownStatuses = 0;
  const hits = new Map<number, number>();
  for (const { id: school } of catalog.schools) {
    const match = await arena({ schools: [school, (school + 1) % catalog.schools.length], random: seeded(school + 1) });
    const { first, second, ids, advance } = match;
    const worlds = [first, second] as const;
    // Meet in the middle first, or a ranged school can win before a melee one arrives.
    for (const [index, world] of worlds.entries()) world.perform({ type: "goTo", point: { x: 29.1 + index * 1.8, z: 35 } });
    advance(3_000);
    for (let round = 0; round < 120 && !look(first).duel?.match?.outcome; round++) {
      for (const [index, world] of worlds.entries()) {
        const { combat } = look(world);
        const rival = duelRecipient(ids[1 - index]);
        world.perform({ type: "select", target: rival });
        const skills = catalog.schools.find(entry => entry.id === combat.schoolId)!.skills.filter(skill => !skill.passive);
        const skill = skills[(round + index) % skills.length];
        const foe = combat.mobs?.[rival]?.position ?? combat.position;
        world.perform({ type: "cast", skillId: skill.id, ground: skillTargetsGround(skill) ? foe : undefined });
        if (round % 5 === 0) world.perform({ type: "goTo", point: { x: 29.1 + index * 1.8, z: 35 } });
      }
      advance(250);
      for (const [index, world] of worlds.entries()) {
        const own = look(world).combat;
        const other = look(worlds[1 - index]).combat;
        const instances = own.statuses.player.map(entry => entry.instanceId);
        assert.equal(new Set(instances).size, instances.length);
        foreign += own.statuses.player.filter(entry => entry.source).length;
        ownStatuses += own.statuses.player.filter(entry => !entry.source).length;
        if (index === 1 && own.player.hp < own.player.maxHp) hits.set(school, (hits.get(school) ?? 0) + 1);
        for (const { source } of own.statuses.player) assert.ok(source === undefined || source === duelRecipient(ids[1 - index]));
        assert.ok(own.player.hp >= 0 && own.player.hp <= own.player.maxHp && Number.isFinite(own.player.hp));
        assert.ok(own.player.mp >= 0 && own.player.rage >= 0);
        assert.ok(match.map.maps.loidai.canStand(own.position) || own.flight, JSON.stringify(own.position));
        assert.equal(other.player.hp <= 0, other.defeatedAt !== undefined);
      }
    }
  }
  assert.ok(foreign > 100 && ownStatuses > 100, `${foreign} ${ownStatuses}`);
  assert.deepEqual(catalog.schools.map(school => school.id).filter(id => !hits.get(id)), []);
});

test("time out goes to the healthier fighter, or to nobody", async () => {
  const { first, second, advance } = await arena();
  advance(DUEL_LIMIT_MS + 50);
  assert.equal(look(first).duel?.match?.outcome?.result, "draw");
  assert.equal(look(second).duel?.match?.outcome?.ending, "timeout");
});

test("a lost connection forfeits, and a saved duelist comes back to the city", async () => {
  const { first, second, advance, now, map, songshan } = await arena();
  second.disconnect(now());
  advance(DUEL_ABSENCE_MS + 100);
  assert.equal(look(first).duel?.match?.outcome?.result, "won");
  advance(DUEL_RESULT_MS + 100);
  assert.equal(first.mapId(), "luoyang");

  const other = await arena();
  const saved = JSON.parse(JSON.stringify(other.first.checkpoint()));
  assert.equal(saved.state.map, "loidai");
  const restored = new GameWorld(saved.state, saved.equipment, map, undefined,
    { playerId: "again", songshan, songshanGeneration: "test" }, { ...character, name: "Kiều Phong" });
  assert.equal(restored.mapId(), "luoyang");
  assert.deepEqual(look(restored).position, { x: 186, z: 322 });
  assert.equal(look(restored).combat.mobs, undefined);
});
