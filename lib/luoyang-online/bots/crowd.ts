import { randomUUID } from "node:crypto";
import { getCharacterStats } from "../../../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../../lac-duong-combat/catalog";
import { updateCombat } from "../../lac-duong-combat/engine";
import type { PeerRecipient } from "../../lac-duong-combat/model";
import { CHARACTER_NAME_MAX, CHARACTER_OPTIONS, HAIR_COLORS, type HairColor, type LuoyangCharacter } from "../../luoyang-character";
import type { GameMapId } from "../../../app/(game)/(lac-duong)/game-maps";
import type { ChatRequest } from "../chat";
import { equipmentCombatCommand } from "../equipment-combat";
import type { WorldGeometry } from "../geometry";
import { BOT_ID_PREFIX } from "../guild-war";
import { GUILDS, guildGate, guildName, type GuildId } from "../guilds";
import type { OnlinePlayer } from "../presence";
import { initialWorld } from "../state";
import { GameWorld, type Multiplayer } from "../world";
import { returnToSteward, thinkInCity, thinkInDuel, thinkInWar, type BotBody } from "./brain";
import type { BotConfig } from "./config";
import { BOT_TIERS, outfitBot } from "./gear";
import { botLine, botName } from "./lines";

const STEP_MS = 100;
/** Dressing a bot takes a few milliseconds, so newcomers arrive one by one. */
const SPAWN_EVERY_MS = 60;
/** Lets a guild chatter without flooding the chat window. */
const CROWD_CHAT_MS = 2_200;
const BOT_CHAT_MS = 25_000;
/** Fighters at the gate leave together, this long after the first of them arrived. */
const WAVE_MS = 7_000;
const WAVE_SPREAD_MS = 3_000;
/** With nobody on the field yet, a guild waits for most of its members, but not forever. */
const OPENING_SHARE = 0.8;
const OPENING_LIMIT_MS = 60_000;
/** Bots who cannot find the way to the steward are let in after this long. */
const CALL_PATIENCE_MS = 90_000;
const HEALER_EVERY = 5;
const HEALER_SCHOOL = 4;
const FIGHTER_SCHOOLS = [0, 5, 1, 3, 7, 8, 2, 6];

export type Bot = BotBody & {
  /** The public ID, like a player's. */
  id: string;
  peerId: PeerRecipient;
  /** Arrival order, so that a roster never reshuffles. */
  order: number;
  character: LuoyangCharacter;
  guild: GuildId;
  tier: number;
  schoolId: number;
  thinkAt: number;
  stepAt: number;
  chatAt: number;
  kills: number;
  deaths: number;
  /** Number of deaths when this bot last set out from its gate. */
  marchedAt?: number;
  presencePlayer?: { map: GameMapId; peer: OnlinePlayer; encoded?: string };
};

type Say = (bot: Bot, request: ChatRequest, now: number) => boolean;

/** Guilds of the same size get the same schools and the same spread of gear, one healer in every five. */
export function botRole(index: number) {
  const schoolId = index % HEALER_EVERY === 1 ? HEALER_SCHOOL
    : FIGHTER_SCHOOLS[(index - Math.floor((index + HEALER_EVERY - 2) / HEALER_EVERY)) % FIGHTER_SCHOOLS.length];
  return { schoolId, tier: (index + Math.floor(index / BOT_TIERS.length)) % BOT_TIERS.length };
}

const pick = <Item>(items: readonly Item[], random: () => number) => items[Math.floor(random() * items.length)];

export function createBotCrowd({ geometry, context, say, random = Math.random }: {
  geometry: WorldGeometry; context: Omit<Multiplayer, "playerId" | "peerId">; say: Say; random?: () => number;
}) {
  const guilds = new Map<GuildId, Bot[]>(GUILDS.map(guild => [guild.id, []]));
  const byPeer = new Map<PeerRecipient, Bot>();
  let config: BotConfig = { guilds: {}, place: "war" };
  let nextSpawnAt = 0;
  let nextOrder = 0;
  let lastNow = 0;
  let nextChatAt = 0;
  const waves = new Map<GuildId, { since: number; leaveAt: number }>();

  function* all() { for (const bots of guilds.values()) yield* bots; }

  function spawn(guild: GuildId, index: number, now: number) {
    const { schoolId, tier } = botRole(index);
    const gender = random() < (schoolId === HEALER_SCHOOL ? 0.85 : 0.4) ? "female" : "male";
    const taken = new Set([...all()].map(bot => bot.character.name));
    const options = CHARACTER_OPTIONS[gender];
    const character: LuoyangCharacter = {
      name: botName(gender, taken, random, CHARACTER_NAME_MAX), gender, hairId: pick(options.hair, random).id,
      faceId: pick(options.face, random).id, avatarId: pick(options.avatar, random).id,
      hairColor: pick(Object.keys(HAIR_COLORS) as HairColor[], random),
    };
    const { state } = initialWorld(character, now);
    state.combat.schoolId = schoolId;
    state.combat.position = { x: 175 + random() * 20, z: 326 + random() * 10 };
    state.guild = guild;
    const id = randomUUID();
    const peerId: PeerRecipient = `peer:${id}`;
    const equipment = outfitBot(character, schoolId, tier, random);
    const { maxHp, maxMp } = getCharacterStats(equipment, schoolId);
    Object.assign(equipment.character, { hp: maxHp, mp: maxMp });
    state.combat = updateCombat(state.combat, equipmentCombatCommand(equipment, schoolId, true), getCombatCatalog(), now);
    const world = new GameWorld(state, equipment, geometry, random, { ...context, playerId: BOT_ID_PREFIX + id, peerId }, character);
    const bot: Bot = {
      id, peerId, order: nextOrder++, character, guild, tier, schoolId, world, kills: 0, deaths: 0,
      temper: { stance: random(), skill: 0.55 + tier * 0.1 + random() * 0.1, bossLove: random(), reactionMs: 480 - tier * 60 + random() * 160 },
      retargetAt: 0, restUntil: 0, thinkAt: now + random() * 500, stepAt: now, chatAt: now + random() * BOT_CHAT_MS,
      say(mood, names) {
        const at = lastNow;
        if (at < bot.chatAt || at < nextChatAt) return;
        const rival = pick(GUILDS.filter(other => other.id !== guild && (guilds.get(other.id)!.length || other.id === "bach-ho")), random);
        const bang = guildName(mood === "arrive" ? guild : rival?.id ?? guild);
        const channel = mood !== "heal" && random() < 0.25 ? "scene" : "near";
        // A refused line, such as one sent too soon, also waits for its next turn.
        bot.chatAt = at + BOT_CHAT_MS * (0.6 + random());
        if (say(bot, { channel, text: botLine(mood, random, { ...names, bang }) }, at)) nextChatAt = at + CROWD_CHAT_MS * (0.5 + random());
      },
    };
    guilds.get(guild)!.push(bot);
    byPeer.set(peerId, bot);
  }

  function remove(bot: Bot) {
    bot.world.leaveDuel();
    bot.world.leaveWar();
    byPeer.delete(bot.peerId);
    const bots = guilds.get(bot.guild)!;
    bots.splice(bots.indexOf(bot), 1);
  }

  function balance(now: number) {
    if (now < nextSpawnAt) return;
    nextSpawnAt = now + SPAWN_EVERY_MS;
    let smallest: GuildId | undefined, share = 1;
    for (const { id } of GUILDS) {
      const bots = guilds.get(id)!, wanted = config.guilds[id] ?? 0;
      if (bots.length > wanted) remove(bots.at(-1)!);
      else if (bots.length < wanted && bots.length / wanted < share) { smallest = id; share = bots.length / wanted; }
    }
    if (smallest) spawn(smallest, guilds.get(smallest)!.length, now);
  }

  function notice(bot: Bot) {
    const self = bot.world.warState();
    if (!self) { bot.kills = bot.deaths = 0; return; }
    if (self.kills > bot.kills) bot.say("kill", { ten: self.lastVictim });
    else if (self.deaths > bot.deaths) bot.say("death");
    bot.kills = self.kills;
    bot.deaths = self.deaths;
  }

  const marching = (bot: Bot) => bot.marchedAt !== undefined && bot.marchedAt === bot.world.warState()?.deaths;

  /** Keeps arrivals at the gate until the guild sets out together. */
  function holdForGuild(bot: Bot, now: number) {
    if (marching(bot) || bot.world.combatState().player.hp <= 0) return false;
    let wave = waves.get(bot.guild);
    if (!wave) {
      wave = { since: now, leaveAt: now + WAVE_MS + random() * WAVE_SPREAD_MS };
      waves.set(bot.guild, wave);
      bot.say("rally");
    }
    const members = guilds.get(bot.guild)!;
    const waiting = members.filter(member => member.world.warState() && !marching(member) && member.world.combatState().player.hp > 0);
    if (now < wave.since + OPENING_LIMIT_MS && waiting.length < members.length * OPENING_SHARE && !members.some(marching)) {
      wave.leaveAt = Math.max(wave.leaveAt, now + WAVE_MS);
    }
    if (now < wave.leaveAt) return true;
    waves.delete(bot.guild);
    for (const member of waiting) {
      member.marchedAt = member.world.warState()!.deaths;
      member.restUntil = 0;
      member.thinkAt = Math.min(member.thinkAt, now + random() * 400);
    }
    bot.say("march");
    return false;
  }

  function think(bot: Bot, now: number) {
    const { world } = bot;
    const duel = world.duelState();
    if (duel?.match) {
      if (!duel.match.outcome) thinkInDuel(bot, now, random);
      return;
    }
    if (duel?.invite) {
      world.perform({ type: "duel", intent: { type: "answer", from: duel.invite.peer, accept: true } });
      return;
    }
    const calledAt = context.war!.calledAt();
    if (config.place === "city" && calledAt === undefined) {
      if (world.warState()) world.leaveWar();
      thinkInCity(bot, geometry.maps.luoyang, now, random);
      return;
    }
    if (!world.warState()) {
      if (config.place === "city" && !returnToSteward(bot, now) && now < calledAt! + CALL_PATIENCE_MS) return;
      world.enterWar(guildGate(bot.guild));
      bot.marchedAt = undefined;
      bot.say("arrive");
      return;
    }
    bot.holding = holdForGuild(bot, now);
    if (!bot.holding && random() < 0.004) bot.say(random() < 0.3 ? "boss" : "taunt");
    thinkInWar(bot, context.war!, now, random);
  }

  return {
    configure(next: BotConfig) { config = next; },
    all,
    find: (peer: PeerRecipient) => byPeer.get(peer),
    count: () => byPeer.size,
    advance(now: number) {
      lastNow = now;
      balance(now);
      for (const bot of all()) {
        if (now < bot.stepAt) continue;
        // Half of the crowd steps on each frame.
        bot.stepAt = Math.max(bot.stepAt + STEP_MS, now + STEP_MS / 2);
        bot.world.advance(now);
        notice(bot);
        if (now >= bot.thinkAt) {
          bot.thinkAt = now + bot.temper.reactionMs * (0.7 + random() * 0.6);
          think(bot, now);
        }
        bot.world.forgetChanges();
      }
    },
    /** Someone spoke to this bot, or near it. */
    hear(bot: Bot, now: number) {
      if (random() < 0.7) say(bot, { channel: "near", text: botLine("reply", random) }, now);
    },
    status: () => Object.fromEntries(GUILDS.map(({ id }) => [id, guilds.get(id)!.length])) as Record<GuildId, number>,
  };
}

export type BotCrowd = ReturnType<typeof createBotCrowd>;
