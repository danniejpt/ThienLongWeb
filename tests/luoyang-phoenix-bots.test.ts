import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PHOENIX_NPC } from "../app/(game)/(lac-duong)/phoenix-map";
import type { PeerRecipient } from "../lib/lac-duong-combat/model";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { createBotCrowd, PHOENIX_BOTS, type BotCrowd } from "../lib/luoyang-online/bots/crowd";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { createWarField } from "../lib/luoyang-online/guild-war";
import { PHOENIX_AFTERMATH_MS, createPhoenixField } from "../lib/luoyang-online/phoenix-war";
import { initialWorld } from "../lib/luoyang-online/state";
import { createGameHunts, GameWorld } from "../lib/luoyang-online/world";

/** A full match takes a minute to play out, so the usual run is small and stops early. PHOENIX_REPORT=1 plays a full one and prints it. */
const FULL = !!process.env.PHOENIX_REPORT;
const SIZE = FULL ? PHOENIX_BOTS : 5;

test("bots answer a player, take crystals, carry the banner and go home when it is over", async () => {
  const map = await loadWorldGeometry();
  let seed = 5;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const phoenix = createPhoenixField(random);
  const war = createWarField(random);
  const context = { ...createGameHunts(map, random), songshanGeneration: "test", war, phoenix, lookupPeer: (id: PeerRecipient) => {
    const bot = crowd.find(id);
    return bot && { world: bot.world, character: bot.character, wake() {} };
  } };
  const crowd: BotCrowd = createBotCrowd({ geometry: map, random, say: () => true, context });
  crowd.configure({ guilds: { "thanh-long": SIZE, "bach-ho": SIZE, "chu-tuoc": SIZE }, place: "city" });
  let now = 1_800_000_000_000;
  const character = { ...defaultLuoyangAppearance("male"), name: "Người Chơi" };
  const { state, equipment } = initialWorld(character, now);
  state.combat.schoolId = 0;
  state.combat.position = { x: PHOENIX_NPC.point.x, z: PHOENIX_NPC.point.z - 2 };
  state.guild = "thanh-long";
  const player = new GameWorld(state, equipment, map, random, { ...context, playerId: "player", peerId: `peer:${randomUUID()}` }, character);
  let slowest = 0, frames = 0, spent = 0;
  const run = async (seconds: number, until = () => false) => {
    for (const end = now + seconds * 1_000; now < end && !until();) {
      now += 50;
      const began = performance.now();
      for (const field of [war, phoenix]) {
        field.hunt.updateShared(now, 0.05, [...field.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), map.maps[field.map], 72);
        field.update(now);
      }
      crowd.advance(now);
      player.advance(now);
      const took = performance.now() - began;
      slowest = Math.max(slowest, took); spent += took; frames++;
      do await new Promise(resolve => setImmediate(resolve)); while ([...crowd.all()].some(bot => bot.planning));
    }
  };

  await run(5);
  const bots = [...crowd.all()];
  assert.equal(bots.length, 3 * SIZE);
  assert.equal(phoenix.fighters.size, 0, "nobody goes in without a player");
  assert.ok(player.perform({ type: "phoenix", intent: { type: "enter", gate: 0 } }).ok);
  await run(40);
  assert.equal(phoenix.fighters.size, 3 * SIZE + 1);
  const seen = new Set<string>();
  const texts = new Set<string>();
  let turnovers = 0;
  let owners = "";
  const started = now;
  await run(20 * 60, () => {
    const view = phoenix.view()!;
    const next = view.crystals.map(crystal => crystal.owner ?? "-").join();
    if (next !== owners) { owners = next; turnovers++; }
    seen.add(view.flag.state);
    for (const { text } of view.feed) texts.add(text);
    const done = turnovers >= 4 && view.scores.every(score => score.points > 0) && view.ranking.length > 0 &&
      [...texts].some(text => text.includes("về trụ"));
    return view.phase === "over" || (!FULL && done);
  });
  const view = phoenix.view()!;
  if (FULL) {
    assert.equal(view.phase, "over");
    console.log({ minutes: (now - started) / 60_000, turnovers, scores: view.scores, ranking: view.ranking, winner: view.winner,
      deliveries: [...texts].filter(text => text.includes("về trụ")).length, average: spent / frames, slowest });
  }
  assert.ok(view.scores.every(score => score.points > 0), JSON.stringify(view.scores));
  assert.ok(turnovers >= 4, `crystals changed hands ${turnovers} times`);
  assert.ok(seen.has("carried") && [...texts].some(text => text.includes("về trụ")), "someone brought the banner home");
  assert.ok(view.ranking.length > 0);
  if (FULL) await run(PHOENIX_AFTERMATH_MS / 1_000 + 2);
  else {
    // Bots do not keep a match alive among themselves.
    assert.ok(player.perform({ type: "phoenix", intent: { type: "leave" } }).ok);
    await run(4);
  }
  assert.equal(phoenix.fighters.size, 0);
  assert.ok(bots.every(bot => bot.world.mapId() === "luoyang"));
  assert.equal(phoenix.view()!.phase, "idle");
});

test("a guild without bots gets as many as the others for the match, and gives them back", async () => {
  const map = await loadWorldGeometry();
  let wanted = true;
  const phoenix = Object.assign(createPhoenixField(Math.random), { wantsBots: () => wanted });
  const crowd = createBotCrowd({ geometry: map, random: Math.random, say: () => true,
    context: { ...createGameHunts(map, Math.random), songshanGeneration: "test", war: createWarField(Math.random), phoenix, lookupPeer: () => undefined } });
  crowd.configure({ guilds: { "thanh-long": 3, "bach-ho": 2 }, place: "city" });
  let now = 1_800_000_000_000;
  const run = () => { for (const until = now + 5_000; now < until;) crowd.advance(now += 50); };
  run();
  assert.deepEqual(crowd.status(), { "thanh-long": 3, "bach-ho": 3, "chu-tuoc": 3 });
  wanted = false;
  run();
  assert.deepEqual(crowd.status(), { "thanh-long": 3, "bach-ho": 2, "chu-tuoc": 0 });
  crowd.configure({ guilds: {}, place: "city" });
  wanted = true;
  run();
  assert.equal(crowd.count(), 0);
});
