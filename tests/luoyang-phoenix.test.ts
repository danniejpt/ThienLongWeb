import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import * as THREE from "three";
import { createWalkSurface } from "../app/(game)/(lac-duong)/walk-surface";
import { EQUIPMENT_TEMPLATES, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { PHOENIX_CORNER_OF_GUILD, PHOENIX_CRYSTALS, PHOENIX_FLAG_POINT, PHOENIX_GATES, PHOENIX_NPC } from "../app/(game)/(lac-duong)/phoenix-map";
import { duelRecipient, type MobRecipient, type PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type LuoyangCharacter } from "../lib/luoyang-character";
import { WAR_PROTECT_MS, WAR_RELIVE_MS } from "../lib/luoyang-online/battlefield";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import type { GuildId } from "../lib/luoyang-online/guilds";
import { PHOENIX_FIRST_CAPTURE_POINTS, PHOENIX_FLAG_POINTS, PHOENIX_GOAL } from "../lib/luoyang-online/phoenix";
import { createPhoenixField, PHOENIX_AFTERMATH_MS, PHOENIX_CRYSTAL_BACK_MS, PHOENIX_FLAG_BACK_MS, PHOENIX_LIMIT_MS, PHOENIX_SEAL_MS,
  rollPhoenixPrize } from "../lib/luoyang-online/phoenix-war";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const weapon = [...EQUIPMENT_TEMPLATES.values()].find(item => item.artifact && SHOP_OFFERS.some(offer => offer.itemId === item.itemId))!;
const geometry = loadWorldGeometry();
const start = 1_800_000_000_000;
const character: LuoyangCharacter = { ...defaultLuoyangAppearance("male"), name: "" };
const look = (world: GameWorld) => world.view(0, false);

function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16_807) % 2_147_483_647) / 2_147_483_647;
}

async function match(guilds: (GuildId | undefined)[]) {
  const map = await geometry;
  const random = seeded(7);
  const news: string[] = [];
  const phoenix = createPhoenixField(random, text => news.push(text));
  const songshan = createSongshanState();
  const peers = new Map<PeerRecipient, GameWorld>();
  const worlds = guilds.map((guild, index) => {
    const name = `Hiệp Khách ${index}`;
    const id: PeerRecipient = `peer:${randomUUID()}`;
    const { state, equipment } = initialWorld({ ...character, name }, start);
    state.combat.schoolId = 0;
    state.combat.position = { x: PHOENIX_NPC.point.x, z: PHOENIX_NPC.point.z - 2 };
    state.guild = guild;
    equipment.character.level = 89;
    equipment.wallet.knb = 1_000;
    const world = new GameWorld(state, equipment, map, random, { playerId: name, peerId: id, songshan, songshanGeneration: "test", phoenix,
      lookupPeer: peer => {
        const found = peers.get(peer);
        return found && { world: found, character: { ...character, name }, wake() {} };
      } }, { ...character, name });
    assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${weapon.itemId}` } }).ok);
    assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: world.equipment.bag.items.find(item => item?.itemId === weapon.itemId)!.id } }).ok);
    peers.set(id, world);
    return world;
  });
  let now = start;
  const advance = (milliseconds: number, step = 50) => {
    for (const until = now + milliseconds; now < until;) {
      now = Math.min(until, now + step);
      phoenix.hunt.updateShared(now, 0.05, [...phoenix.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), map.maps.phuonghoang);
      phoenix.update(now);
      for (const world of worlds) world.advance(now);
    }
  };
  /** Moves a fighter without the walk between two far corners. */
  const place = (world: GameWorld, point: { x: number; z: number }) => {
    const internal = world as unknown as { changeMap(map: string, point: { x: number; z: number }): void; lastPosition: object; state: { position: object } };
    internal.changeMap("phuonghoang", { ...point });
    internal.lastPosition = internal.state.position;
    advance(200);
  };
  const enter = (world: GameWorld, gate: number) => assert.ok(world.perform({ type: "phoenix", intent: { type: "enter", gate } }).ok);
  const crystal = (index: number) => [...phoenix.hunt.mobs()].find(mob => mob.spawn.id === "tru-" + PHOENIX_CRYSTALS[index].id)!;
  const points = (guild: GuildId) => { advance(600); return phoenix.view()!.scores.find(score => score.guild === guild)!.points; };
  /** Brings a crystal down with one real blow after wearing it out. */
  const capture = (world: GameWorld, index: number) => {
    const { x, z } = PHOENIX_CRYSTALS[index];
    place(world, { x: x + 2, z });
    const mob = crystal(index);
    const target: MobRecipient = `mob:${mob.id}`;
    for (let round = 0; mob.hp > 0 && round < 40; round++) {
      world.perform({ type: "attack", target });
      advance(500);
      if (mob.hp < mob.spawn.maxHp) mob.hp = Math.min(mob.hp, 1);
    }
    assert.equal(mob.hp, 0, "the crystal fell");
  };
  return { map, phoenix, news, worlds, peers: [...peers.keys()], advance, place, enter, crystal, capture, points, now: () => now };
}

test("phoenix messages accept only known guilds, camps and requests", () => {
  const message = (intent: object) => parseGameMessage({ type: "action", seq: 1, action: { type: "phoenix", intent } });
  for (const intent of [{ type: "join", guild: "bach-ho" }, { type: "enter", gate: null }, { type: "enter", gate: 7 }, { type: "flag" }, { type: "leave" }]) {
    assert.ok(message(intent), intent.type);
  }
  for (const intent of [{ type: "join", guild: "khac" }, { type: "enter", gate: 8 }, { type: "enter" }, { type: "flag", at: 1 }]) assert.equal(message(intent), null);
});

test("every camp reaches the banner and every crystal", async () => {
  const { phuonghoang } = (await geometry).maps;
  for (const { name, x, z } of PHOENIX_GATES) {
    assert.ok(phuonghoang.canStand({ x, z }), name);
    for (const goal of [PHOENIX_FLAG_POINT, ...PHOENIX_CRYSTALS]) {
      const end = phuonghoang.playerRoute({ x, z }, goal).at(-1);
      assert.ok(end && Math.hypot(end.x - goal.x, end.z - goal.z) < 1, `${name} to ${goal.x},${goal.z}`);
    }
  }
});

test("a player enters only beside the herald and with a guild, and leaves to the same place", async () => {
  const { worlds: [world], map, news, advance } = await match([undefined]);
  assert.equal(world.perform({ type: "phoenix", intent: { type: "enter", gate: 1 } }).ok, false);
  assert.ok(world.perform({ type: "phoenix", intent: { type: "join", guild: "chu-tuoc" } }).ok);
  assert.ok(world.perform({ type: "phoenix", intent: { type: "enter", gate: 1 } }).ok);
  advance(1_000);
  assert.equal(world.mapId(), "phuonghoang");
  const { position, phoenix } = look(world);
  assert.ok(map.maps.phuonghoang.canStand(position));
  assert.ok(Math.hypot(position.x - PHOENIX_GATES[1].x, position.z - PHOENIX_GATES[1].z) < 6);
  assert.equal(phoenix?.phase, "sealed");
  assert.ok(phoenix?.self);
  assert.equal(news.length, 1);
  assert.ok(world.perform({ type: "phoenix", intent: { type: "leave" } }).ok);
  assert.equal(world.mapId(), "luoyang");
  advance(1_000);
  assert.equal(look(world).phoenix?.phase, "idle");
  world.perform({ type: "goTo", point: { x: 168, z: 326 } });
  advance(5_000);
  assert.equal(world.perform({ type: "phoenix", intent: { type: "enter", gate: 1 } }).ok, false);
  assert.equal(look(world).phoenix, undefined);
});

test("players stand on the camps built over the lake, not on its bed", () => {
  const city = new THREE.Group();
  const floor = (name: string, x: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(x, 3.92, 0);
    city.add(mesh);
  };
  floor("Walk_Surface", 0);
  floor("石桥", 40);
  const heightAt = createWalkSurface(city, () => -8.41);
  assert.ok(Math.abs(heightAt(1, 1) - 3.92) < 1e-6);
  // The arch of an ordinary bridge this high stays overhead.
  assert.equal(heightAt(41, 1), -8.41);
});

test("without a choice a player starts at a camp of the own guild", async () => {
  const { worlds: [world] } = await match(["chu-tuoc"]);
  assert.ok(world.perform({ type: "phoenix", intent: { type: "enter", gate: null } }).ok);
  const { x, z } = look(world).position;
  assert.ok(PHOENIX_GATES.some(gate => gate.corner === PHOENIX_CORNER_OF_GUILD[2] && Math.hypot(x - gate.x, z - gate.z) < 6));
});

test("a crystal opens after the seal, changes hands when broken, and pays its owner", async () => {
  const { worlds: [first, second], enter, place, crystal, capture, points, advance, phoenix } = await match(["thanh-long", "bach-ho"]);
  enter(first, 0);
  enter(second, 2);
  const at = { x: PHOENIX_CRYSTALS[0].x + 2, z: PHOENIX_CRYSTALS[0].z };
  place(first, at);
  assert.equal(first.perform({ type: "attack", target: `mob:${crystal(0).id}` }).ok, false, "sealed");
  advance(PHOENIX_SEAL_MS);
  const full = crystal(0).hp;
  assert.ok(first.perform({ type: "attack", target: `mob:${crystal(0).id}` }).ok);
  advance(3_000);
  assert.ok(crystal(0).hp < full, "blows wear it down");
  assert.deepEqual(crystal(0).position, { x: PHOENIX_CRYSTALS[0].x, z: PHOENIX_CRYSTALS[0].z });
  assert.equal(crystal(0).phase, "idle", "a crystal never fights back");
  first.perform({ type: "cancel" });
  place(first, { x: 162, z: 150 });
  advance(14_000);
  assert.equal(crystal(0).hp, full, "left alone it mends");

  capture(first, 0);
  const before = points("thanh-long");
  assert.equal(before, PHOENIX_FIRST_CAPTURE_POINTS);
  advance(PHOENIX_CRYSTAL_BACK_MS + 1_000);
  assert.equal(phoenix.view()!.crystals[0].owner, "thanh-long");
  assert.equal(crystal(0).hp, full);
  assert.equal(crystal(0).spawn.title, "Thanh Long Bang");
  const early = points("thanh-long");
  advance(10_000);
  assert.ok(Math.abs(points("thanh-long") - early - 11) <= 1);
  assert.equal(points("bach-ho"), 0);

  place(first, at);
  assert.equal(first.perform({ type: "attack", target: `mob:${crystal(0).id}` }).ok, false, "own crystal");
  place(second, at);
  capture(second, 0);
  assert.equal(points("bach-ho"), 0, "only the first capture of a crystal is worth points");
  advance(PHOENIX_CRYSTAL_BACK_MS + 1_000);
  assert.equal(phoenix.view()!.crystals[0].owner, "bach-ho");
});

test("the banner is lifted, dropped by the fallen, picked up by anyone and paid for at an own crystal", async () => {
  const { worlds: [first, second], peers, enter, place, capture, points, advance, phoenix } = await match(["thanh-long", "bach-ho"]);
  enter(first, 0);
  enter(second, 2);
  advance(PHOENIX_SEAL_MS);
  assert.equal(phoenix.view()!.flag.state, "away");
  capture(first, 0);
  advance(PHOENIX_FLAG_BACK_MS);
  assert.equal(phoenix.view()!.flag.state, "standing");
  assert.equal(first.perform({ type: "phoenix", intent: { type: "flag" } }).ok, false, "too far away");
  place(second, PHOENIX_FLAG_POINT);
  assert.ok(second.perform({ type: "phoenix", intent: { type: "flag" } }).ok);
  place(first, { x: PHOENIX_FLAG_POINT.x + 1, z: PHOENIX_FLAG_POINT.z });
  assert.equal(first.perform({ type: "phoenix", intent: { type: "flag" } }).ok, false, "in someone's hands");
  advance(600);
  assert.ok(look(second).phoenix?.self?.carrying);
  assert.deepEqual([look(first).phoenix!.flag.state, look(first).phoenix!.flag.x], ["carried", PHOENIX_FLAG_POINT.x]);
  assert.equal(second.perform({ type: "mount" }).ok, false);

  for (let round = 0; look(second).combat.defeatedAt === undefined && round < 1_500; round++) {
    first.perform({ type: "attack", target: duelRecipient(peers[1]) });
    advance(200);
  }
  advance(600);
  assert.equal(phoenix.view()!.flag.state, "dropped");
  assert.equal(phoenix.view()!.ranking[0].name, "Hiệp Khách 0");
  assert.ok(first.perform({ type: "phoenix", intent: { type: "flag" } }).ok);
  const before = points("thanh-long");
  place(first, { x: PHOENIX_CRYSTALS[1].x + 3, z: PHOENIX_CRYSTALS[1].z });
  assert.ok(phoenix.carrying(phoenix.fighter(peers[0])!), "a crystal nobody holds takes no banner");
  place(first, { x: PHOENIX_CRYSTALS[0].x + 3, z: PHOENIX_CRYSTALS[0].z });
  assert.ok(points("thanh-long") >= before + PHOENIX_FLAG_POINTS);
  assert.equal(phoenix.view()!.flag.state, "away");

  advance(WAR_RELIVE_MS);
  const back = look(second);
  assert.equal(back.map, "phuonghoang");
  assert.ok(back.phoenix!.self!.protectedUntil! > start && WAR_PROTECT_MS > 0);
});

test("a bearer who leaves sends the banner home", async () => {
  const { worlds: [first, second], enter, place, advance, phoenix } = await match(["thanh-long", "bach-ho"]);
  enter(first, 0);
  enter(second, 2);
  advance(PHOENIX_FLAG_BACK_MS + 1_000, 200);
  place(first, PHOENIX_FLAG_POINT);
  assert.ok(first.perform({ type: "phoenix", intent: { type: "flag" } }).ok);
  first.leaveWar();
  advance(600);
  assert.equal(phoenix.view()!.flag.state, "away");
  advance(PHOENIX_FLAG_BACK_MS, 200);
  assert.deepEqual(phoenix.view()!.flag, { ...PHOENIX_FLAG_POINT, state: "standing" });
});

test("the match ends at the goal, pays those who fought and sends everybody home", async () => {
  const { worlds: [first, second, idler], enter, capture, advance, phoenix, news } = await match(["thanh-long", "bach-ho", "chu-tuoc"]);
  enter(first, 0);
  enter(second, 2);
  enter(idler, 4);
  advance(PHOENIX_SEAL_MS);
  for (const index of [0, 1, 2]) capture(first, index);
  capture(second, 3);
  for (let minute = 0; phoenix.view()!.phase === "running" && minute < 20; minute++) advance(60_000, 500);
  const view = phoenix.view()!;
  assert.equal(view.phase, "over");
  assert.equal(view.winner, "thanh-long");
  assert.equal(view.uncontested, undefined);
  assert.equal(view.scores[0].points, PHOENIX_GOAL);
  assert.match(news.at(-1)!, /Thanh Long Bang/);
  advance(1_000);
  for (const world of [first, second]) {
    const [bag] = look(world).bags;
    assert.ok(bag, "a prize lies at the winner's and the loser's feet");
    assert.equal(look(world).phoenix?.self?.prize, bag.groupId ?? bag.id, "the result offers the bag");
    assert.ok(parseGameMessage({ type: "action", seq: 1, id: randomUUID(), action: { type: "pickUp", lootId: bag.id, all: true } }));
    assert.ok(world.perform({ type: "pickUp", lootId: bag.id, all: true }).ok);
  }
  assert.deepEqual([first, second, idler].map(world => look(world).phoenix?.self?.rewarded), [true, true, undefined]);
  advance(1_000);
  assert.deepEqual([first, second, idler].map(world => look(world).phoenix?.self?.prize), [undefined, undefined, undefined]);
  assert.equal(look(idler).bags.length, 0, "standing around earns nothing");
  assert.equal(second.perform({ type: "attack", target: `mob:${[...phoenix.hunt.mobs()][0].id}` }).ok, false);
  advance(PHOENIX_AFTERMATH_MS, 500);
  for (const world of [first, second, idler]) assert.equal(world.mapId(), "luoyang");
  advance(1_000);
  assert.equal(phoenix.view()!.phase, "idle");
  assert.deepEqual(phoenix.view()!.scores.map(score => score.points), [0, 0, 0]);
  enter(first, 0);
  advance(1_000);
  assert.equal(phoenix.view()!.phase, "sealed");
});

test("a match against nobody pays nothing and still ends in time", async () => {
  const { worlds: [first], enter, capture, advance, phoenix } = await match(["thanh-long"]);
  enter(first, 0);
  advance(PHOENIX_SEAL_MS);
  capture(first, 0);
  advance(PHOENIX_LIMIT_MS, 1_000);
  advance(1_000);
  assert.equal(phoenix.view()!.phase, "over");
  assert.equal(phoenix.view()!.uncontested, true, "the result says why there is no prize");
  assert.equal(look(first).bags.length, 0);
});

test("prizes favour the winners and keep 11x gear rare", () => {
  const random = seeded(11);
  const rolls = 20_000;
  const high = (won: boolean, rank: number) => {
    let count = 0;
    for (let index = 0; index < rolls; index++) {
      const items = rollPhoenixPrize(random, won, rank);
      assert.ok(items.length > 0);
      count += Number(items.some(item => EQUIPMENT_TEMPLATES.get(item.itemId)?.requiredLevel! >= 100));
    }
    return count / rolls;
  };
  const winner = high(true, -1);
  assert.ok(winner > 0.02 && winner < 0.04, String(winner));
  assert.equal(high(false, 4), 0);
});
