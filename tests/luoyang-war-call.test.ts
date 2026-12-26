import assert from "node:assert/strict";
import test from "node:test";
import { WAR_GATES, WAR_NPC } from "../app/(game)/(lac-duong)/war-map";
import type { PeerRecipient } from "../lib/lac-duong-combat/model";
import { createBotCrowd, type BotCrowd } from "../lib/luoyang-online/bots/crowd";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { createWarField } from "../lib/luoyang-online/guild-war";
import { GUILDS, guildGate } from "../lib/luoyang-online/guilds";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { createGameHunts } from "../lib/luoyang-online/world";

test("a call brings the roaming guilds back to the steward, and each sets out from its gate together", async () => {
  assert.ok(parseGameMessage({ type: "action", seq: 1, action: { type: "war", intent: { type: "call" } } }));
  const map = await loadWorldGeometry();
  let seed = 5;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const news: string[] = [];
  const war = createWarField(random, text => news.push(text));
  const crowd: BotCrowd = createBotCrowd({ geometry: map, random, say: () => true,
    context: { ...createGameHunts(map, random), songshanGeneration: "test", war, lookupPeer: (id: PeerRecipient) => {
      const bot = crowd.find(id);
      return bot && { world: bot.world, character: bot.character, wake() {} };
    } } });
  crowd.configure({ guilds: { "thanh-long": 8, "bach-ho": 8 }, place: "city" });
  let now = 1_800_000_000_000;
  const firstMarch = new Map<string, number[]>();
  const run = async (seconds: number, until = () => false) => {
    for (const end = now + seconds * 1_000; now < end && !until();) {
      now += 50;
      war.hunt.updateShared(now, 0.05, [...war.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), map.maps.cochien, 72);
      war.update(now);
      crowd.advance(now);
      for (const bot of crowd.all()) {
        if (bot.marchedAt !== 0 || firstMarch.get(bot.guild)?.includes(bot.order)) continue;
        firstMarch.set(bot.guild, [...firstMarch.get(bot.guild) ?? [], bot.order]);
      }
      // Long routes are planned between frames.
      do await new Promise(resolve => setImmediate(resolve)); while ([...crowd.all()].some(bot => bot.planning));
    }
  };
  const position = (bot: { world: { combatState(): { position: { x: number; z: number } } } }) => bot.world.combatState().position;
  const gap = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.hypot(from.x - to.x, from.z - to.z);

  await run(100);
  const bots = [...crowd.all()];
  assert.equal(bots.length, 16);
  assert.ok(bots.every(bot => bot.world.mapId() === "luoyang"));
  assert.ok(bots.filter(bot => gap(position(bot), WAR_NPC.point) > 40).length >= 12, "most bots wander away from the arena");

  assert.ok(war.call("Tiêu Phong", now));
  assert.equal(war.call("Tiêu Phong", now), false);
  await run(1);
  assert.ok(bots.some(bot => !bot.world.warState()), "they run back instead of appearing there");
  let held = false;
  await run(125, () => {
    for (const bot of bots) {
      if (!bot.holding || !bot.world.warState() || bot.world.combatState().player.hp <= 0) continue;
      held = true;
      assert.ok(gap(position(bot), WAR_GATES[guildGate(bot.guild)]) < 25, "waits at its own gate");
    }
    return bots.every(bot => bot.world.warState());
  });
  assert.ok(held);
  assert.ok(bots.every(bot => bot.world.warState()), "everyone answered");
  await run(12);
  for (const { id } of GUILDS.slice(0, 2)) assert.ok(firstMarch.get(id)!.length >= 6, `${id} set out as a group`);

  const boss = war.hunt.bossMob()!;
  await run(120, () => { if (boss.hp < boss.spawn.maxHp) boss.hp = Math.min(boss.hp, 1_000); return boss.phase === "dead"; });
  assert.equal(boss.phase, "dead");
  assert.ok(news.some(text => text.includes("gọi bang chiến")));
  await run(33);
  assert.equal(war.calledAt(), undefined);
  assert.equal(war.fighters.size, 0);
  assert.ok(bots.every(bot => bot.world.mapId() === "luoyang"));
});
