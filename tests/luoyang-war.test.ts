import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EQUIPMENT_TEMPLATES, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { WAR_BOSS_POINT, WAR_GATES, warMapBounds, warNavigation, WAR_NPC } from "../app/(game)/(lac-duong)/war-map";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { duelRecipient, skillTargetsGround, type CombatState, type MobRecipient, type PeerRecipient } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance, type LuoyangCharacter } from "../lib/luoyang-character";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { createWarField, WAR_PROTECT_MS, WAR_RELIVE_MS } from "../lib/luoyang-online/guild-war";
import type { GuildId } from "../lib/luoyang-online/guilds";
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

async function crowd(members: { guild?: GuildId; school: number }[], random: () => number = seeded(7)) {
  const map = await geometry;
  const songshan = createSongshanState();
  const news: string[] = [];
  const war = createWarField(random, text => news.push(text));
  const peers = new Map<PeerRecipient, GameWorld>();
  const worlds = members.map(({ guild, school }, index) => {
    const name = `Hiệp Khách ${index}`;
    const id: PeerRecipient = `peer:${randomUUID()}`;
    const { state, equipment } = initialWorld({ ...character, name }, start);
    state.combat.schoolId = school;
    state.combat.position = { x: WAR_NPC.point.x, z: WAR_NPC.point.z - 2 };
    state.combat.randomSeed = 99 + index;
    state.guild = guild;
    equipment.character.level = 89;
    equipment.wallet.knb = 1_000;
    const world = new GameWorld(state, equipment, map, random, { playerId: name, peerId: id, songshan, songshanGeneration: "test", war,
      lookupPeer: peer => {
        const found = peers.get(peer);
        return found && { world: found, character: { ...character, name }, wake() {} };
      } }, { ...character, name });
    assert.ok(world.perform({ type: "equipment", intent: { type: "purchase", offerId: `knb-${weapon.itemId}` } }).ok);
    const bought = world.equipment.bag.items.find(item => item?.itemId === weapon.itemId)!;
    assert.ok(world.perform({ type: "equipment", intent: { type: "equip", itemId: bought.id } }).ok);
    peers.set(id, world);
    return world;
  });
  const ids = [...peers.keys()];
  let now = start;
  const advance = (milliseconds: number) => {
    for (const until = now + milliseconds; now < until;) {
      now = Math.min(until, now + 50);
      war.update(now);
      war.hunt.updateShared(now, 0.05, [...war.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), map.maps.cochien);
      for (const world of worlds) world.advance(now);
    }
  };
  return { map, war, news, worlds, ids, advance, now: () => now };
}

/** Put everyone next to each other through the same moves a player has. */
function gather(match: Awaited<ReturnType<typeof crowd>>, center = { x: 40, z: 40 }) {
  match.worlds.forEach((world, index) => {
    assert.ok(world.perform({ type: "war", intent: { type: "enter", gate: 0 } }).ok);
    world.perform({ type: "goTo", point: { x: center.x + (index % 4) * 0.8, z: center.z + Math.floor(index / 4) * 0.8 } });
  });
  match.advance(12_000);
}

test("war messages accept only known guilds and gates", () => {
  const message = (intent: object) => parseGameMessage({ type: "action", seq: 1, action: { type: "war", intent } });
  assert.ok(message({ type: "join", guild: "bach-ho" }));
  assert.ok(message({ type: "enter", gate: null }));
  assert.ok(message({ type: "enter", gate: 3 }));
  assert.ok(message({ type: "leave" }));
  assert.equal(message({ type: "join", guild: "khac" }), null);
  assert.equal(message({ type: "enter", gate: 4 }), null);
  assert.equal(message({ type: "enter" }), null);
});

test("every gate of the battlefield reaches the boss", async () => {
  const { cochien } = (await geometry).maps;
  assert.ok(cochien.canStand(WAR_BOSS_POINT));
  for (const gate of WAR_GATES) {
    assert.ok(cochien.canStand(gate), gate.name);
    assert.ok(cochien.playerRoute(gate, WAR_BOSS_POINT).length, gate.name);
  }
});

test("a player joins a guild and enters only beside the steward", async () => {
  const { worlds: [world], map, advance } = await crowd([{ school: 0 }]);
  assert.equal(world.perform({ type: "war", intent: { type: "enter", gate: 1 } }).ok, false);
  assert.ok(world.perform({ type: "war", intent: { type: "join", guild: "chu-tuoc" } }).ok);
  assert.ok(world.perform({ type: "war", intent: { type: "enter", gate: 1 } }).ok);
  assert.equal(world.mapId(), "cochien");
  const { position } = look(world);
  assert.ok(map.maps.cochien.canStand(position));
  assert.ok(Math.hypot(position.x - WAR_GATES[1].x, position.z - WAR_GATES[1].z) < 6);
  advance(1_000);
  assert.equal(look(world).war?.scores.find(score => score.guild === "chu-tuoc")?.members, 1);
  assert.ok(world.perform({ type: "war", intent: { type: "leave" } }).ok);
  assert.equal(world.mapId(), "luoyang");
  world.perform({ type: "goTo", point: { x: 176, z: 328 } });
  advance(4_000);
  assert.equal(world.perform({ type: "war", intent: { type: "enter", gate: 1 } }).ok, false);
});

test("guild mates cannot be struck, rivals can, and arrivals are sheltered", async () => {
  const match = await crowd([{ guild: "thanh-long", school: 0 }, { guild: "thanh-long", school: 0 }, { guild: "bach-ho", school: 0 }]);
  const { worlds: [first], ids, advance } = match;
  gather(match);
  assert.equal(first.perform({ type: "attack", target: duelRecipient(ids[1]) }).ok, false);
  assert.ok(look(first).combat.mobs?.[duelRecipient(ids[2])]);
  assert.equal(look(first).combat.mobs?.[duelRecipient(ids[1])], undefined);
  const before = look(match.worlds[2]).combat.player.hp;
  assert.ok(first.perform({ type: "attack", target: duelRecipient(ids[2]) }).ok);
  advance(3_000);
  assert.ok(look(match.worlds[2]).combat.player.hp < before);
  assert.equal(look(first).combat.mobs?.[duelRecipient(ids[2])]?.hp, look(match.worlds[2]).combat.player.hp);
});

test("a fallen fighter counts as a kill and returns at a gate under shelter", async () => {
  const match = await crowd([{ guild: "thanh-long", school: 0 }, { guild: "thanh-long", school: 1 }, { guild: "bach-ho", school: 4 }]);
  const { worlds: [first, second, victim], ids, advance, war, map } = match;
  gather(match);
  for (let round = 0; look(victim).combat.defeatedAt === undefined && round < 1_500; round++) {
    for (const world of [first, second]) world.perform({ type: "attack", target: duelRecipient(ids[2]) });
    advance(200);
  }
  assert.notEqual(look(victim).combat.defeatedAt, undefined);
  assert.equal(first.warState()!.kills + second.warState()!.kills, 1);
  assert.equal(victim.warState()!.deaths, 1);
  advance(600);
  assert.equal(war.view()?.scores.find(score => score.guild === "thanh-long")?.kills, 1);
  assert.equal(victim.perform({ type: "rebirth" }).ok, false);
  advance(WAR_RELIVE_MS);
  const back = look(victim);
  assert.equal(back.map, "cochien");
  assert.equal(back.combat.defeatedAt, undefined);
  assert.equal(back.combat.player.hp, back.combat.player.maxHp);
  assert.ok(map.maps.cochien.canStand(back.position));
  assert.ok(back.war?.self?.protectedUntil! > match.now() && back.war?.self?.protectedUntil! <= match.now() + WAR_PROTECT_MS);
});

test("twelve fighters of every school keep one truth about health and effects", async () => {
  const catalog = getCombatCatalog();
  const guilds: GuildId[] = ["thanh-long", "bach-ho", "chu-tuoc"];
  const match = await crowd(Array.from({ length: 12 }, (_, index) => ({ guild: guilds[index % 3], school: index % 9 })));
  const { worlds, ids, advance } = match;
  gather(match);
  let foreign = 0, hurt = 0;
  for (let round = 0; round < 160; round++) {
    worlds.forEach((world, index) => {
      const { combat, war } = look(world);
      if (combat.player.hp <= 0) return;
      assert.ok(war);
      const rival = Object.keys(combat.mobs ?? {}).find((id): id is MobRecipient => id.startsWith("mob:duel:") && combat.mobs![id as MobRecipient].hp > 0);
      if (!rival) return void world.perform({ type: "goTo", point: { x: 40, z: 40 } });
      world.perform({ type: "select", target: rival });
      const skills = catalog.schools.find(school => school.id === combat.schoolId)!.skills.filter(skill => !skill.passive);
      const skill = skills[(round + index) % skills.length];
      const { position } = combat.mobs![rival];
      world.perform({ type: "cast", skillId: skill.id, ground: skillTargetsGround(skill) ? position : undefined });
      if (round % 4 === 0) world.perform({ type: "goTo", point: position });
    });
    advance(250);
    worlds.forEach((world, index) => {
      const { player, statuses } = world.combatState();
      assert.ok(Number.isFinite(player.hp) && player.hp >= 0 && player.hp <= player.maxHp && player.mp >= 0 && player.rage >= 0);
      if (player.hp < player.maxHp) hurt++;
      for (const { source } of statuses.player) {
        if (!source) continue;
        foreign++;
        const caster = ids.findIndex(id => duelRecipient(id) === source);
        if (caster !== -1) assert.notEqual(worlds[caster].guild(), worlds[index].guild());
      }
    });
  }
  assert.ok(foreign > 100 && hurt > 100, `${foreign} ${hurt}`);
});

test("the boss fights, falls to the crowd, rewards players and names the winning guild", async () => {
  const match = await crowd([{ guild: "thanh-long", school: 8 }, { guild: "thanh-long", school: 5 }, { guild: "bach-ho", school: 3 }]);
  const { worlds, war, advance, news } = match;
  gather(match, { x: WAR_BOSS_POINT.x - 8, z: WAR_BOSS_POINT.z });
  const boss = () => war.hunt.bossMob()!;
  let struck = false;
  for (let round = 0; boss().phase !== "dead" && round < 900; round++) {
    if (struck) boss().hp = Math.min(boss().hp, 20);
    worlds.slice(0, 2).forEach(world => {
      if (!world.perform({ type: "attack", target: `mob:${boss().id}` }).ok) world.perform({ type: "goTo", point: { x: WAR_BOSS_POINT.x - 8, z: WAR_BOSS_POINT.z } });
    });
    advance(200);
    struck ||= worlds.some(world => world.combatState().events.some(event => event.source === `mob:${boss().id}` && event.kind === "damage"));
  }
  assert.equal(boss().phase, "dead");
  assert.ok(struck, "the boss struck back");
  assert.ok(worlds.every(world => world.warState()!.deaths < 10), "a fall is scored once");
  assert.ok(news.some(text => text.includes("Thanh Long Bang thắng")), news.join("|"));
  assert.ok(["Hiệp Khách 0", "Hiệp Khách 1"].some(id => [...war.hunt.bagsFor(id)].length));
  advance(1_000);
  assert.ok(war.view()?.boss.nextAt);
  assert.ok(war.summonBoss(match.now()));
  advance(1_000);
  assert.equal(boss().hp, boss().spawn.maxHp);
});

test("a skill that cuts the boss's maximum health earns its guild the credit", async () => {
  const match = await crowd([{ guild: "bach-ho", school: 5 }]);
  gather(match, { x: WAR_BOSS_POINT.x - 8, z: WAR_BOSS_POINT.z });
  const { worlds: [world], war, advance } = match;
  const boss = war.hunt.bossMob()!;
  const amount = Math.round(boss.spawn.maxHp * 0.8);
  (world as unknown as { combat: { applyEncounter(change: (state: CombatState) => CombatState): void } }).combat.applyEncounter(state => ({
    ...state, nextId: state.nextId + 1, unreadEvents: [...state.unreadEvents ?? [],
      { id: state.nextId, at: state.now, kind: "healthClamp", target: `mob:${boss.id}`, label: "Giảm Huyết tối đa", amount }] }));
  advance(1_000);
  assert.ok(boss.hp <= amount);
  const credited = war.view()!.scores.find(score => score.guild === "bach-ho")!.bossDamage;
  assert.ok(Math.abs(credited - (boss.spawn.maxHp - boss.hp)) < 5, `${boss.spawn.maxHp - boss.hp} lost, ${credited} credited`);
});

test("a saved fighter comes back to the city with no trace of the battle", async () => {
  const match = await crowd([{ guild: "thanh-long", school: 0 }, { guild: "bach-ho", school: 5 }]);
  gather(match);
  assert.ok(match.worlds[0].perform({ type: "attack", target: duelRecipient(match.ids[1]) }).ok);
  match.advance(1_000);
  const saved = JSON.parse(JSON.stringify(match.worlds[0].checkpoint()));
  const again = new GameWorld(saved.state, saved.equipment, match.map, () => 0.4, { playerId: "x", songshan: createSongshanState(), songshanGeneration: "test" });
  assert.equal(again.mapId(), "luoyang");
  assert.equal(again.guild(), "thanh-long");
  const { mobs, statuses, pendingHits, selectedTarget } = again.combatState();
  assert.equal(JSON.stringify([mobs, statuses, pendingHits, selectedTarget]).includes("mob:duel:"), false);
});

test("The browser's battlefield files match the ground the server walks on", async () => {
  const folder = "public/assets/lac-duong-local/";
  const songshan = JSON.parse(readFileSync(folder + "songshan/layout.json", "utf8"));
  const layout = JSON.parse(readFileSync(folder + "cochien/layout.json", "utf8"));
  const { cells, ...grid } = warNavigation({ ...songshan.navigation, cells: Uint8Array.from(readFileSync(folder + "songshan/nav.bin")) }, songshan.bounds);
  assert.deepEqual(layout.bounds, warMapBounds(songshan.bounds));
  assert.deepEqual({ ...layout.navigation, url: "" }, { ...grid, url: "" });
  assert.ok(Buffer.from(cells).equals(readFileSync(folder + "cochien/nav.bin")));
  for (const { name, x, z } of [...WAR_GATES, { name: "boss", ...WAR_BOSS_POINT }]) {
    assert.equal(cells[Math.floor(z / grid.cellSize) * grid.columns + Math.floor(x / grid.cellSize)], 0, name);
  }
});
