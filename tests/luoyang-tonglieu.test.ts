import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { EQUIPMENT_TEMPLATES, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { otherSide, TONGLIEU_CAULDRONS, TONGLIEU_NPC, TONGLIEU_SIDES, TONGLIEU_STRUCTURES, type SideId } from "../app/(game)/(lac-duong)/tonglieu-map";
import { duelRecipient, type ArenaPoint, type PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type LuoyangCharacter } from "../lib/luoyang-character";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld } from "../lib/luoyang-online/state";
import {
  STRUCTURE_RULES, TONGLIEU_ABSENCE_MS, TONGLIEU_CAPTURE_MS, TONGLIEU_CAPTURE_POINTS, TONGLIEU_CART, TONGLIEU_FIGHT_MS, TONGLIEU_GATE_POINTS, TONGLIEU_MIN_POINTS,
  TONGLIEU_PREP_MS, TONGLIEU_PROTECT_MS, TONGLIEU_RELIVE_MS, TONGLIEU_RESULT_MS, tongLieuWindow,
} from "../lib/luoyang-online/tonglieu";
import { createTongLieuField, seatPoints, type TongLieuFighter } from "../lib/luoyang-online/tonglieu-field";
import { rollTongLieuReward } from "../lib/luoyang-online/tonglieu-rewards";
import { registerLuoyangAccount } from "../lib/luoyang-accounts";
import { closeLuoyangDatabase } from "../lib/luoyang-online/db";
import { loadTongLieuRewards, saveTongLieuRewards } from "../lib/luoyang-online/tonglieu-store";
import { GameWorld } from "../lib/luoyang-online/world";
import { temporaryDatabase } from "./temporary-database";

const geometry = loadWorldGeometry();
const weapon = [...EQUIPMENT_TEMPLATES.values()].find(item => item.artifact && SHOP_OFFERS.some(offer => offer.itemId === item.itemId))!;
/** Midnight in Vietnam, far from both daily matches. */
const start = Date.UTC(2026, 11, 26, 17);
const SIGNUP = 5_000;
const vietnam = (hour: number, minute = 0, second = 0) => Date.UTC(2026, 11, 27, hour - 7, minute, second);

function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16_807) % 2_147_483_647) / 2_147_483_647;
}

/** Stands in for a player's world, so that the rules can be tried without the whole combat engine. */
function dummy(id: string) {
  const body = { position: { x: 160, z: 160 } as ArenaPoint, hp: 10_000, maxHp: 10_000, hits: 0, slowed: 0 };
  const world = {
    warPosition: () => ({ position: body.position, alive: body.hp > 0 }),
    huntPlayer: () => ({ id, position: body.position, alive: body.hp > 0, hidden: false, damage(amount: number) { body.hp -= amount; body.hits++; } }),
    combatState: () => ({ player: { maxHp: body.maxHp } }),
    afflict() { body.slowed++; },
  } as unknown as GameWorld;
  return { body, world };
}

async function match(count: number, seed = 5) {
  const { maps } = await geometry;
  const news: string[] = [];
  const kept = new Map<string, unknown>();
  let now = start;
  const field = createTongLieuField({ terrain: maps.tonglieu, now, random: seeded(seed), announce: text => news.push(text),
    keepRewards: rewards => { for (const [id, reward] of rewards) kept.set(id, reward); } });
  const advance = (milliseconds: number, step = 100) => {
    for (const until = now + milliseconds; now < until;) {
      const next = Math.min(until, now + step);
      field.update(next, (next - now) / 1_000);
      now = next;
    }
  };
  const ids = Array.from({ length: count }, (_, index) => "p" + index);
  field.openNow(now, SIGNUP);
  for (const id of ids) field.signup(id, id, now);
  advance(SIGNUP);
  const bodies = new Map<string, ReturnType<typeof dummy>["body"]>();
  const enter = (id: string) => {
    const seat = field.seatFor(id);
    assert.ok(seat, id + " has a seat");
    const { body, world } = dummy(id);
    body.position = field.camp(seat.side).camp;
    bodies.set(id, body);
    return field.join({ world, id, peerId: `peer:${id}` as PeerRecipient, name: id }, seat, now);
  };
  return { field, news, kept, ids, advance, enter, bodies, now: () => now };
}

/** One fighter on each side, in the open and with the fight under way. */
async function duel() {
  const game = await match(2);
  const fighters = game.ids.map(game.enter);
  game.advance(TONGLIEU_PREP_MS + TONGLIEU_PROTECT_MS + 100);
  const [first, second] = fighters;
  const mob = (id: string) => game.field.structures().find(({ place }) => place!.id === id)!;
  const raze = (by: TongLieuFighter, id: string) => game.field.strike(by, mob(id).id, STRUCTURE_RULES[mob(id).place!.kind].maxHp * 2);
  const outers = (by: TongLieuFighter) => { for (const lane of ["tay", "trung", "dong"]) raze(by, `${otherSide(by.side)}-${lane}`); };
  return { ...game, first, second, mob, raze, outers };
}

test("registration opens twice a day in Vietnam time", () => {
  assert.deepEqual(tongLieuWindow(vietnam(3)), { opensAt: vietnam(12, 30), closesAt: vietnam(12, 40) });
  assert.equal(tongLieuWindow(vietnam(12, 35)).opensAt, vietnam(12, 30));
  assert.equal(tongLieuWindow(vietnam(12, 40)).opensAt, vietnam(21));
  assert.equal(tongLieuWindow(vietnam(23)).opensAt, vietnam(12, 30) + 86_400_000);
});

test("the timetable opens registration once, and nobody signing up calls the match off", async () => {
  const { maps } = await geometry;
  const news: string[] = [];
  const field = createTongLieuField({ terrain: maps.tonglieu, now: vietnam(12), announce: text => news.push(text) });
  field.update(vietnam(12, 29, 59), 0.1);
  assert.equal(field.phase(), "idle");
  assert.equal(field.signup("p", "p", vietnam(12, 29, 59)), false);
  field.update(vietnam(12, 30), 0.1);
  assert.equal(field.phase(), "signup");
  field.update(vietnam(12, 40), 0.1);
  assert.equal(field.phase(), "idle");
  assert.equal(field.until(), vietnam(21));
  assert.equal(news.length, 2);
});

test("sides differ by one at most and latecomers of a full match go first next time", async () => {
  const { field, ids, advance, enter, now } = await match(63);
  const seated = ids.filter(id => field.seatFor(id));
  assert.equal(seated.length, 60);
  assert.deepEqual(ids.filter(id => !field.seatFor(id)), ["p60", "p61", "p62"]);
  assert.equal(seated.filter(id => field.seatFor(id)!.side === "lieu").length, 30);
  assert.deepEqual(field.vacancies(), { lieu: 0, tong: 0 });
  enter("p0");
  advance(TONGLIEU_PREP_MS + TONGLIEU_FIGHT_MS + TONGLIEU_RESULT_MS + 1_000, 1_000);
  assert.equal(field.phase(), "idle");
  field.openNow(now(), SIGNUP);
  for (const id of [...ids.slice(0, 60), "p62"]) field.signup(id, id, now());
  advance(SIGNUP);
  assert.ok(field.seatFor("p62"));
  assert.equal(field.seatFor("p59"), undefined);
});

test("nobody leaves the camp early, enters the other camp or shoots from one", async () => {
  const { field, ids, enter, advance, bodies, now } = await match(2);
  const [first, second] = ids.map(enter);
  const open = { x: 159, z: 160 };
  assert.equal(field.outOfBounds(first, open), true);
  assert.equal(field.outOfBounds(first, field.camp(first.side).camp), false);
  assert.deepEqual(field.rivals(first, open, now(), new Set([second.peerId])), []);
  advance(TONGLIEU_PREP_MS + TONGLIEU_PROTECT_MS + 100);
  assert.equal(field.phase(), "fight");
  assert.equal(field.outOfBounds(first, open), false);
  assert.equal(field.outOfBounds(first, field.camp(second.side).camp), true);
  assert.deepEqual(field.rivals(first, open, now(), new Set([second.peerId])), [], "the rival is still in camp");
  bodies.get(second.id)!.position = open;
  assert.deepEqual(field.rivals(first, open, now(), new Set()), [second]);
  assert.deepEqual(field.rivals(first, field.camp(first.side).camp, now(), new Set([second.peerId])), []);
});

test("towers open in order and pay those who brought them down", async () => {
  const { field, first, second, mob, raze, outers, advance } = await duel();
  const enemy = second.side;
  const own = STRUCTURE_RULES.outer.own;
  assert.equal(field.attackable(first, mob(enemy + "-tay").id), true);
  assert.equal(field.attackable(first, mob(first.side + "-tay").id), false, "never a tower of one's own side");
  assert.equal(field.strike(first, mob(enemy + "-thanh-long").id, 1_000), 0);
  assert.equal(field.strike(first, mob(enemy + "-tay").id, 1_000), 1_000);
  outers(first);
  assert.equal(first.seat.earned, 3 * own * 2, "the last blow doubles the share");
  assert.equal(field.points(first.side), 3 * STRUCTURE_RULES.outer.team);
  assert.equal(field.attackable(first, mob(enemy + "-bach-ho").id), false, "the side still lacks points");
  while (field.points(first.side) < TONGLIEU_GATE_POINTS) { field.recordKill(first, second); first.seat.felled.clear(); }
  assert.equal(field.attackable(first, mob(enemy + "-bach-ho").id), true);
  assert.equal(field.attackable(first, mob(enemy + "-chu-soai").id), false);
  const before = mob(enemy + "-bach-ho").hp;
  assert.equal(field.strike(first, mob(enemy + "-bach-ho").id, 1_000), 800, "Huyền Vũ shields the others");
  assert.equal(mob(enemy + "-bach-ho").hp, before - 800);
  for (const kind of ["huyen-vu", "thanh-long", "bach-ho", "chu-tuoc"]) raze(first, `${enemy}-${kind}`);
  for (const kind of ["thanh-long", "bach-ho", "chu-tuoc"]) raze(first, `${enemy}-${kind}`);
  assert.equal(field.attackable(first, mob(enemy + "-chu-soai").id), true);
  raze(first, enemy + "-chu-soai");
  assert.equal(field.phase(), "result");
  advance(600);
  assert.equal(field.view()!.result!.winner, first.side);
  assert.equal(field.view()!.result!.ending, "commander");
});

test("kills, streaks and helpers are scored, and farming one victim is not", async () => {
  const { field, first, second, advance } = await duel();
  field.recordHit(first, second, 25_000);
  assert.equal(seatPoints(first.seat), 2);
  assert.equal(seatPoints(second.seat), 1);
  field.recordHeal(first, 10_000);
  assert.equal(seatPoints(first.seat), 3);
  field.recordKill(first, second);
  assert.equal(first.seat.earned, 10);
  field.recordKill(first, second);
  assert.equal(first.seat.earned, 22, "a streak pays two more each time");
  field.recordKill(first, second);
  assert.equal(first.seat.earned, 22, "the third kill of the same rival in three minutes pays nothing");
  assert.equal(first.seat.kills, 3);
  advance(181_000, 1_000);
  field.recordKill(first, second);
  assert.equal(first.seat.earned, 22 + 16);
  field.recordKill(second, first);
  assert.equal(first.seat.streak, 0);
});

test("a cauldron is taken when only one side stands there, and all three send a cart", async () => {
  const { field, first, second, bodies, advance } = await duel();
  const [west] = TONGLIEU_CAULDRONS;
  const mine = bodies.get(first.id)!, theirs = bodies.get(second.id)!;
  mine.maxHp = theirs.maxHp = 1;
  mine.hp = theirs.hp = 1e9;
  mine.position = theirs.position = { x: west.x, z: west.z };
  advance(TONGLIEU_CAPTURE_MS + 500);
  assert.equal(field.cauldrons()[0].owner, undefined, "contested");
  theirs.position = field.camp(second.side).camp;
  advance(TONGLIEU_CAPTURE_MS + 200);
  assert.equal(field.cauldrons()[0].owner, first.side);
  assert.equal(first.seat.earned, TONGLIEU_CAPTURE_POINTS.own);
  assert.equal(field.points(first.side), TONGLIEU_CAPTURE_POINTS.team);
  for (const { x, z } of TONGLIEU_CAULDRONS.slice(1)) { mine.position = { x, z }; advance(TONGLIEU_CAPTURE_MS + 200); }
  assert.equal(field.cart(first.side), undefined);
  mine.position = field.camp(first.side).camp;
  advance(TONGLIEU_CART.holdMs + 200);
  const cart = field.cart(first.side)!;
  assert.ok(cart);
  assert.equal(field.attackable(second, cart.id), true);
  const centre = TONGLIEU_STRUCTURES.findIndex(place => place.side === second.side && place.lane === "trung");
  advance(40_000);
  assert.ok(field.view()!.structures[centre].hp < 100, "the cart reaches the middle tower and wears it down");
  assert.ok(field.points(first.side) > TONGLIEU_CAPTURE_POINTS.team * 3, "held cauldrons keep paying");
});

test("towers hit intruders by a share of their health and spare the protected", async () => {
  const { field, ids, enter, bodies, advance } = await match(2);
  const [first, second] = ids.map(enter);
  const tower = TONGLIEU_STRUCTURES.find(place => place.side === second.side && place.lane === "tay")!;
  const body = bodies.get(first.id)!;
  body.position = { x: tower.x + 4, z: tower.z };
  advance(TONGLIEU_PREP_MS - 200);
  assert.equal(body.hits, 0, "the preparation is peaceful");
  first.protectedUntil = Infinity;
  advance(3_000);
  assert.equal(body.hits, 0);
  first.protectedUntil = 0;
  advance(200);
  assert.equal(body.hits, 1);
  assert.equal(body.hp, 10_000 * (1 - STRUCTURE_RULES.outer.percent / 100));
  const turtle = TONGLIEU_STRUCTURES.find(place => place.side === second.side && place.kind === "huyen-vu")!;
  body.position = { x: turtle.x + 3, z: turtle.z };
  advance(200);
  assert.equal(body.slowed, 1);
});

test("time running out goes to the healthier commander, then towers, then points", async () => {
  const hurt = await duel();
  hurt.outers(hurt.first);
  hurt.advance(TONGLIEU_FIGHT_MS, 1_000);
  assert.equal(hurt.field.phase(), "result");
  assert.equal(hurt.field.view()!.result!.ending, "points");
  assert.equal(hurt.field.view()!.result!.winner, hurt.first.side);
  const even = await duel();
  even.advance(TONGLIEU_FIGHT_MS, 1_000);
  assert.equal(even.field.view()!.result!.ending, "draw");
  assert.equal(even.field.view()!.result!.winner, undefined);
});

test("a dropped connection keeps the seat for three minutes, leaving gives it up", async () => {
  const { field, first, second, advance, enter, outers, now } = await duel();
  outers(first);
  const { earned } = first.seat;
  field.leave(first, now(), true);
  assert.equal(field.vacancies()[first.side], 30, "bots may stand in");
  advance(TONGLIEU_ABSENCE_MS - 1_000, 1_000);
  const back = enter(first.id);
  assert.equal(back.side, first.side);
  assert.equal(back.seat.earned, earned);
  field.leave(back, now(), true);
  advance(TONGLIEU_ABSENCE_MS + 1_000, 1_000);
  assert.equal(field.seatFor(first.id), undefined);
  field.leave(second, now(), false);
  assert.equal(field.seatFor(second.id), undefined);
});

test("only players with enough points are paid, once, even when they are away at the end", async () => {
  const { field, first, second, kept, outers, advance, now } = await duel();
  outers(first);
  assert.ok(seatPoints(first.seat) >= TONGLIEU_MIN_POINTS);
  advance(TONGLIEU_FIGHT_MS - 60_000 - TONGLIEU_PROTECT_MS, 1_000);
  field.leave(first, now(), true);
  advance(70_000, 1_000);
  const reward = field.takeReward(first.id)!;
  assert.deepEqual([reward.won, reward.rank], [true, 1]);
  assert.deepEqual([...kept], [[first.id, reward]], "put aside in case the server restarts");
  assert.equal(field.takeReward(first.id), undefined);
  assert.equal(field.takeReward(second.id), undefined, "no points, no reward");
});

test("a reward outlives a restart of the game server and is paid once", async t => {
  const before = process.env.LUOYANG_DATABASE_PATH;
  closeLuoyangDatabase();
  t.after(() => {
    closeLuoyangDatabase();
    if (before === undefined) delete process.env.LUOYANG_DATABASE_PATH;
    else process.env.LUOYANG_DATABASE_PATH = before;
  });
  const file = temporaryDatabase(t);
  process.env.LUOYANG_DATABASE_PATH = file.path;
  await registerLuoyangAccount("p0", "nguoi-vang", { salt: Buffer.alloc(16), hash: Buffer.alloc(32) }, file.open());
  const won = { at: start - 1_000, won: true, rank: 2, points: 300, items: rollTongLieuReward(2, true, seeded(4)) };
  await saveTongLieuRewards(new Map([["p0", { ...won, at: start - 9_000, rank: 9 }]]));
  await saveTongLieuRewards(new Map([["p0", won]]));
  const kept = await loadTongLieuRewards(start);
  assert.deepEqual([...kept], [["p0", won]], "only the last match counts");

  const { field, worlds: [world], advance, ask } = await players([0]);
  field.restoreRewards(kept);
  advance(200);
  assert.equal(look(world).tonglieu!.reward!.rank, 2);
  assert.ok(ask(world, "claim").ok);
  // The next restart reads the same row again.
  field.restoreRewards(await loadTongLieuRewards(start));
  advance(200);
  assert.equal(look(world).tonglieu!.reward, undefined);
  assert.equal(ask(world, "claim").ok, false);
  assert.equal((await loadTongLieuRewards(start + 31 * 86_400_000)).size, 0, "old rewards are cleared away");
});

test("rewards follow the rank and the outcome", () => {
  const knb = (items: ReturnType<typeof rollTongLieuReward>) => items.reduce((sum, item) => sum + ("knbValue" in item ? item.knbValue : 0), 0);
  const amounts = [1, 2, 3, 4, 10, 11, 30].map(rank => [true, false].map(won => knb(rollTongLieuReward(rank, won, seeded(rank)))));
  assert.deepEqual(amounts, [[50_000, 30_000], [35_000, 20_000], [35_000, 20_000], [25_000, 15_000], [25_000, 15_000], [15_000, 10_000], [15_000, 10_000]]);
  const never = () => 0.999_999;
  assert.equal(rollTongLieuReward(30, false, never).length, 1);
  assert.equal(rollTongLieuReward(30, true, never).length, 1 + 1 + 1);
  // With every chance met, the best rank gets each kind of rare gear once.
  assert.equal(rollTongLieuReward(1, true, () => 0).filter(item => "affixes" in item).length, 4);
});

test("the wire format accepts only the four requests", () => {
  const parse = (intent: unknown, id?: string) => parseGameMessage({ type: "action", seq: 1, ...(id && { id }), action: { type: "tonglieu", intent } });
  for (const type of ["signup", "cancel", "leave"]) assert.ok(parse({ type }));
  assert.ok(parse({ type: "claim" }, randomUUID()));
  assert.equal(parse({ type: "claim" }), null, "a claim must carry its receipt number");
  for (const intent of [{ type: "win" }, { type: "claim", rank: 1 }, null]) assert.equal(parse(intent), null);
});

const look = (world: GameWorld) => world.view(0, false);

/** Real player worlds around one field. */
async function players(schools: number[]) {
  const map = await geometry;
  const field = createTongLieuField({ terrain: map.maps.tonglieu, now: start, random: seeded(11) });
  const songshan = createSongshanState();
  const peers = new Map<PeerRecipient, GameWorld>();
  const random = seeded(3);
  const character = (index: number): LuoyangCharacter => ({ ...defaultLuoyangAppearance("male"), name: "Hiệp Khách " + index });
  function connect(index: number, saved?: Pick<ReturnType<typeof initialWorld>, "state" | "equipment">) {
    const id: PeerRecipient = `peer:${randomUUID()}`;
    const { state, equipment } = saved ?? initialWorld(character(index), start);
    if (!saved) {
      state.combat.schoolId = schools[index];
      state.combat.position = { x: TONGLIEU_NPC.point.x, z: TONGLIEU_NPC.point.z - 2 };
      equipment.character.level = 89;
      equipment.wallet.knb = 1_000;
    }
    const world = new GameWorld(state, equipment, map, random, { playerId: "p" + index, peerId: id, songshan, songshanGeneration: "test", tonglieu: field,
      lookupPeer: peer => { const found = peers.get(peer); return found && { world: found, character: character(index), wake() {} }; } }, character(index));
    if (!saved) {
      assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${weapon.itemId}` } }).ok);
      assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: world.equipment.bag.items.find(item => item?.itemId === weapon.itemId)!.id } }).ok);
    }
    peers.set(id, world);
    return world;
  }
  const worlds = schools.map((_, index) => connect(index));
  let now = start;
  const advance = (milliseconds: number) => {
    for (const until = now + milliseconds; now < until;) {
      now = Math.min(until, now + 100);
      field.update(now, 0.1);
      for (const world of worlds) world.advance(now);
    }
  };
  advance(100);
  const ask = (world: GameWorld, type: "signup" | "cancel" | "claim" | "leave") => world.perform({ type: "tonglieu", intent: { type } });
  const teleport = (world: GameWorld, position: ArenaPoint) => { (world as unknown as { combat: { command(command: object, now: number): void } }).combat.command({ type: "syncPosition", position }, now); };
  return { field, worlds, connect, advance, ask, teleport, now: () => now };
}

test("a player signs up at the steward, fights, comes home and collects", async () => {
  const { field, worlds, advance, ask, teleport, now } = await players([0, 5]);
  assert.equal(ask(worlds[0], "signup").ok, false, "registration is closed");
  field.openNow(now(), SIGNUP);
  assert.ok(ask(worlds[0], "signup").ok);
  assert.ok(ask(worlds[1], "signup").ok);
  advance(600);
  assert.equal(look(worlds[0]).tonglieu!.signed, true);
  assert.equal(look(worlds[0]).tonglieu!.signups, 2);
  advance(SIGNUP);
  const [first, second] = worlds.map(world => world.tongLieuState()!);
  assert.equal(second.side, otherSide(first.side));
  assert.equal(look(worlds[0]).map, "tonglieu");
  assert.equal(worlds[0].peerPresentation().side, first.side);
  const { camp } = TONGLIEU_SIDES.find(({ id }) => id === first.side)!;
  const camped = worlds[0].combatState().position;
  assert.ok(Math.hypot(camped.x - camp.x, camped.z - camp.z) < 14);
  teleport(worlds[0], { x: 159, z: 160 });
  advance(200);
  const held = worlds[0].combatState().position;
  assert.ok(Math.hypot(held.x - camp.x, held.z - camp.z) < 14, "still in camp before the signal");

  advance(TONGLIEU_PREP_MS + TONGLIEU_PROTECT_MS);
  // Both meet in the open.
  teleport(worlds[0], { x: 159, z: 175 });
  teleport(worlds[1], { x: 160, z: 175 });
  advance(200);
  const rival = duelRecipient(second.peerId);
  assert.ok(worlds[0].perform({ type: "select", target: rival }).ok);
  for (let turn = 0; turn < 400 && !first.seat.kills; turn++) {
    worlds[0].perform({ type: "attack", target: rival });
    advance(200);
  }
  assert.equal(first.seat.kills, 1);
  assert.ok(first.seat.dealt > 0);
  assert.equal(second.seat.deaths, 1);
  advance(TONGLIEU_RELIVE_MS + 300);
  assert.ok(worlds[1].combatState().player.hp > 0, "revived in camp");
  assert.ok(second.protectedUntil > now());

  // A tower in range can be struck, one that is closed never shows up as a target.
  const tower = TONGLIEU_STRUCTURES.find(place => place.side === second.side && place.lane === "trung")!;
  worlds[0].advance(now());
  teleport(worlds[0], { x: tower.x + 2, z: tower.z });
  advance(200);
  const mob = Object.values(worlds[0].combatState().mobs ?? {}).find(({ name }) => name === tower.name)!;
  assert.ok(mob, "the outer tower is a target");
  assert.ok(worlds[0].perform({ type: "select", target: mob.id }).ok);
  for (let turn = 0; turn < 40 && field.view()!.structures[TONGLIEU_STRUCTURES.indexOf(tower)].hp === 100; turn++) {
    worlds[0].perform({ type: "attack", target: mob.id });
    advance(300);
  }
  assert.ok(field.view()!.structures[TONGLIEU_STRUCTURES.indexOf(tower)].hp < 100);

  for (const lane of ["tay", "trung", "dong"]) {
    const structure = field.structures().find(({ place }) => place!.id === `${second.side}-${lane}`)!;
    field.strike(first, structure.id, 1e9);
  }
  for (let left = field.until() - now(); left > 0; left = 0) for (let at = now(); field.phase() === "fight"; at += 1_000) { field.update(at, 1); for (const world of worlds) world.advance(at); }
  assert.equal(field.phase(), "result");
  const shown = look(worlds[0]).tonglieu!;
  assert.equal(shown.result!.winner, first.side);
  const reward = shown.reward!;
  assert.equal(reward.rank, 1);
  const end = field.until();
  for (const at of [end, end + 100]) { field.update(at, 0.1); for (const world of worlds) world.advance(at); }
  assert.equal(look(worlds[0]).map, "luoyang");
  assert.equal(worlds[0].tongLieuState(), undefined);

  field.openNow(end + 100, SIGNUP);
  assert.equal(ask(worlds[0], "signup").code, "tonglieu_reward", "the last reward comes first");
  const before = worlds[0].equipment;
  const claimed = ask(worlds[0], "claim");
  assert.ok(claimed.ok, claimed.message ?? "claimed");
  assert.equal(worlds[0].equipment.bag.items.filter(Boolean).length > before.bag.items.filter(Boolean).length, true);
  assert.equal(ask(worlds[0], "claim").ok, false);
  assert.ok(ask(worlds[0], "signup").ok);
});

test("the steward is needed, a school is needed and leaving forfeits", async () => {
  const { field, worlds, advance, ask, teleport, now } = await players([0, 1]);
  field.openNow(now(), SIGNUP);
  teleport(worlds[0], { x: 187, z: 257 });
  assert.equal(ask(worlds[0], "signup").code, "npc_out_of_range");
  assert.ok(ask(worlds[1], "signup").ok);
  assert.ok(ask(worlds[1], "cancel").ok);
  assert.ok(ask(worlds[1], "signup").ok);
  advance(SIGNUP + 200);
  assert.ok(worlds[1].tongLieuState());
  assert.ok(ask(worlds[1], "leave").ok);
  assert.equal(look(worlds[1]).map, "luoyang");
  advance(500);
  assert.equal(worlds[1].tongLieuState(), undefined, "no way back in");
});

test("someone who reconnects walks back into the same seat", async () => {
  const { field, worlds, connect, advance, ask, now } = await players([3]);
  field.openNow(now(), SIGNUP);
  assert.ok(ask(worlds[0], "signup").ok);
  advance(SIGNUP + 200);
  const { side, seat } = worlds[0].tongLieuState()!;
  seat.earned = 77;
  worlds[0].leaveTongLieu(true);
  assert.equal(look(worlds[0]).map, "luoyang");
  worlds[0] = connect(0);
  advance(300);
  const again: { side: SideId; seat: typeof seat } = worlds[0].tongLieuState()!;
  assert.equal(again.side, side);
  assert.equal(again.seat.earned, 77);
});
