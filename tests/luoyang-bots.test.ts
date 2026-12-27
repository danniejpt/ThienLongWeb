import assert from "node:assert/strict";
import test from "node:test";
import { GEM_ITEMS, getCharacterStats, SHOP_OFFERS } from "../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import type { PeerRecipient } from "../lib/lac-duong-combat/model";
import { CHARACTER_NAME_MAX, defaultLuoyangAppearance } from "../lib/luoyang-character";
import { botKit } from "../lib/luoyang-online/bots/brain";
import {
  botOverview, callWarBoss, changeBots, DEFAULT_BOTS, MAX_BOTS, readBotControl, saveBotStatus, validBotConfig,
} from "../lib/luoyang-online/bots/config";
import { botRole, createBotCrowd, type Bot, type BotCrowd } from "../lib/luoyang-online/bots/crowd";
import { BOT_TIERS, outfitBot } from "../lib/luoyang-online/bots/gear";
import { BOT_LINES, botLine, type BotMood } from "../lib/luoyang-online/bots/lines";
import { CHAT_MAX_LENGTH, type ChatRequest } from "../lib/luoyang-online/chat";
import { containsChatProfanity } from "../lib/luoyang-online/chat-profanity";
import { closeLuoyangDatabase } from "../lib/luoyang-online/db";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { createWarField } from "../lib/luoyang-online/guild-war";
import { createGameHunts } from "../lib/luoyang-online/world";
import { temporaryDatabase } from "./temporary-database";

const geometry = loadWorldGeometry();

function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16_807) % 2_147_483_647) / 2_147_483_647;
}

test("two guilds of any size get the same schools, healers and gear", () => {
  for (const size of [25, 30, 40]) {
    const roles = Array.from({ length: size }, (_, index) => botRole(index));
    const healers = roles.filter(role => role.schoolId === 4).length;
    assert.ok(healers >= Math.floor(size / 5) && healers <= Math.ceil(size / 5), `${size}: ${healers}`);
    assert.equal(new Set(roles.map(role => role.schoolId)).size, 9);
    for (let tier = 0; tier < BOT_TIERS.length; tier++) {
      const count = roles.filter(role => role.tier === tier).length;
      assert.ok(Math.abs(count - size / BOT_TIERS.length) <= 3, `${size} tier ${tier}: ${count}`);
    }
  }
});

test("bot gear never exceeds what the KNB shop sells", () => {
  const sold = new Set(SHOP_OFFERS.map(offer => offer.itemId));
  const bestGem = Math.max(...SHOP_OFFERS.filter(offer => offer.kind === "gem").map(offer => GEM_ITEMS.get(offer.itemId)!.level));
  const character = { ...defaultLuoyangAppearance("male"), name: "Thử Đồ" };
  for (const { id: school } of getCombatCatalog().schools) {
    const power = BOT_TIERS.map((_, tier) => {
      const state = outfitBot(character, school, tier, seeded(school * 10 + tier + 1));
      assert.ok(state.equipped[0], "a weapon");
      for (const item of Object.values(state.equipped)) {
        if (!item) continue;
        assert.ok(sold.has(item.itemId), String(item.itemId));
        assert.ok(item.stars === undefined || item.stars <= 9);
        for (const gem of item.sockets) if (gem !== null) assert.ok(GEM_ITEMS.get(gem)!.level <= bestGem);
      }
      return getCharacterStats(state, school).combatPower;
    });
    assert.ok(power[0] < power[1] && power[1] < power[3], `${school}: ${power}`);
  }
});

test("every line a bot can say is allowed in chat and fully filled in", () => {
  for (const [mood, lines] of Object.entries(BOT_LINES)) {
    for (const line of lines) {
      assert.equal(containsChatProfanity(line), false, line);
      assert.ok(line.length + CHARACTER_NAME_MAX * 2 <= CHAT_MAX_LENGTH, line);
    }
    const random = seeded(3);
    for (let round = 0; round < 40; round++) assert.doesNotMatch(botLine(mood as BotMood, random), /[{}]/);
  }
});

test("every school has attacks, buffs and a way to survive in its kit", () => {
  for (const { id, name, skills } of getCombatCatalog().schools) {
    const kit = botKit(id)!;
    assert.ok(kit.lightStep && kit.attacks.length >= 5 && kit.lasting.length && kit.stances.length, name);
    const used = new Set([...kit.attacks, ...kit.lasting, ...kit.stances, ...kit.bursts, ...kit.selfHeals, ...kit.allyHeals,
      kit.lightStep, kit.revive].map(skill => skill?.id));
    const left = skills.filter(skill => !skill.passive && skill.support !== "unavailable" && !skill.teleport && !skill.npcOnly && !used.has(skill.id));
    assert.ok(left.length <= 1, `${name}: ${left.map(skill => skill.id)}`);
  }
  assert.ok(botKit(4)!.allyHeals.length >= 2 && botKit(4)!.revive);
});

test("bots join both guilds, fight, heal and taunt, then leave when asked", async () => {
  const map = await geometry;
  const random = seeded(11);
  const war = createWarField(random);
  const said: ChatRequest[] = [];
  const crowd: BotCrowd = createBotCrowd({ geometry: map, random, say: (_bot, request) => { said.push(request); return true; },
    context: { ...createGameHunts(map, random), songshanGeneration: "test", war, lookupPeer: (id: PeerRecipient) => {
      const bot = crowd.find(id);
      return bot && { world: bot.world, character: bot.character, wake() {} };
    } } });
  crowd.configure({ guilds: { "thanh-long": 10, "bach-ho": 10 }, place: "war" });
  let now = 1_800_000_000_000;
  const casts = new Set<number>();
  const seen = new Map<string, number>();
  const run = (seconds: number) => {
    for (const until = now + seconds * 1_000; now < until;) {
      now += 50;
      war.hunt.updateShared(now, 0.05, [...war.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), map.maps.cochien, 72);
      war.update(now);
      crowd.advance(now);
      for (const bot of crowd.all()) {
        const { events, nextId } = bot.world.combatState();
        for (const event of events) if (event.id > (seen.get(bot.id) ?? 0) && event.kind === "cast" && !event.source && event.skillId) casts.add(event.skillId);
        seen.set(bot.id, nextId - 1);
      }
    }
  };
  run(45);
  assert.deepEqual(crowd.status(), { "thanh-long": 10, "bach-ho": 10, "chu-tuoc": 0 });
  const bots = [...crowd.all()] as Bot[];
  assert.equal(new Set(bots.map(bot => bot.character.name)).size, 20);
  assert.ok(bots.every(bot => bot.world.mapId() === "cochien" && bot.world.combatState().player.armed));
  assert.ok(war.view()!.scores.reduce((sum, score) => sum + score.kills, 0) > 0, "someone fell");
  assert.ok(casts.size > 60, `${casts.size} skills`);
  assert.ok([407, 423, 424].some(id => casts.has(id)), "a healer healed");
  // Background route searches shift the count by one or two from run to run.
  assert.ok(said.length > 3, `${said.length} lines`);
  // A skill can also cut the boss's maximum health. Its guild gets the credit for that too.
  const { hp, spawn: { maxHp } } = war.hunt.bossMob()!;
  war.update(now + 5_000);
  const credited = war.view()!.scores.reduce((sum, score) => sum + score.bossDamage, 0);
  assert.ok(hp > 0 && hp < maxHp && Math.abs(maxHp - hp - credited) < 5, `${maxHp - hp} lost, ${credited} credited`);

  crowd.configure({ guilds: { "thanh-long": 3, "bach-ho": 2 }, place: "city" });
  run(4);
  assert.deepEqual(crowd.status(), { "thanh-long": 3, "bach-ho": 2, "chu-tuoc": 0 });
  assert.equal(war.fighters.size, 0);
  assert.ok([...crowd.all()].every(bot => bot.world.mapId() === "luoyang" && bot.world.combatState().player.hp > 0));
});

test("the admin page and the game server exchange bot settings through the database", async t => {
  const previous = process.env.LUOYANG_DATABASE_PATH;
  t.after(() => {
    closeLuoyangDatabase();
    if (previous === undefined) delete process.env.LUOYANG_DATABASE_PATH;
    else process.env.LUOYANG_DATABASE_PATH = previous;
  });
  process.env.LUOYANG_DATABASE_PATH = temporaryDatabase(t).path;
  assert.deepEqual(await readBotControl(), { config: DEFAULT_BOTS, bossCalls: 0 });
  assert.equal((await botOverview()).status, null);
  await saveBotStatus({ bots: { "thanh-long": 1, "bach-ho": 2, "chu-tuoc": 0 }, players: 1, war: null });
  assert.equal((await botOverview()).status?.bots["bach-ho"], 2);
  assert.ok(await changeBots(config => ({ ...config, guilds: { ...config.guilds, "chu-tuoc": 20 } })));
  assert.equal(await changeBots(config => ({ ...config, guilds: { ...config.guilds, "chu-tuoc": 21 } })), undefined);
  await callWarBoss();
  const { config, bossCalls } = await readBotControl();
  assert.equal(config.guilds["chu-tuoc"], 20);
  assert.equal(bossCalls, 1);
  assert.equal(validBotConfig({ guilds: { "thanh-long": MAX_BOTS + 1 }, place: "war" }), false);
  assert.equal(validBotConfig({ guilds: { "thanh-long": -1 }, place: "war" }), false);
});
