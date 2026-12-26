import { rollBachLamHyLoot } from "../../app/(game)/(lac-duong)/equipment-state";
import { WAR_BOSS_POINT } from "../../app/(game)/(lac-duong)/war-map";
import { bachLamHySpawn } from "../lac-duong-combat/bach-lam-hy";
import type { ArenaPoint, PeerRecipient } from "../lac-duong-combat/model";
import { createSongshanState, SONGSHAN_RULES, type BossLootTier, type SongshanSpawn } from "../lac-duong-combat/songshan";
import { GUILDS, guildName, type GuildId, type WarScore, type WarView } from "./guilds";
import type { GameWorld } from "./world";

export const WAR_RELIVE_MS = 15_000;
export const WAR_PROTECT_MS = 10_000;
export const WAR_BOSS_RESPAWN_MS = 8 * 60_000;
/** Rivals further away than this cannot be reached by any skill. */
export const WAR_REACH = 26;
/** The nearest rivals take part in a turn. Area skills hit at most fifteen. */
export const WAR_CROWD = 14;
/** A called war ends this long after the boss falls, or when nobody manages to kill it. */
const CALL_AFTERMATH_MS = 30_000;
const CALL_LIMIT_MS = 20 * 60_000;
const LOOT_LIFETIME_MS = 90_000;
const WINNER_BONUS = 0.25;
const FEED_SIZE = 5;
const VIEW_MS = 500;
/** Bots fight like everyone else but leave no bags behind. */
export const BOT_ID_PREFIX = "bot:";
const BOSS_LINES = [
  "Bang nào dám xông vào Cổ Chiến Trường của ta?",
  "Các ngươi lo đánh lẫn nhau trước đi, rồi hẵng tính chuyện đánh ta!",
  "Chỉ có chừng này người thôi sao? Gọi cả bang hội tới đây!",
];

export type WarFighter = {
  world: GameWorld;
  id: string;
  peerId: PeerRecipient;
  name: string;
  guild: GuildId;
  kills: number;
  deaths: number;
  lastVictim?: string;
  /** Set once a fall has been scored, until the fighter stands again. */
  fallen?: true;
  protectedUntil: number;
  gate: number;
};

export type WarAnnouncer = (text: string) => void;

export function warBossSpawn(): SongshanSpawn {
  const { activity: _activity, ...spawn } = bachLamHySpawn("songshan");
  return { ...spawn, ...WAR_BOSS_POINT, title: "Boss Bang Chiến", maxHp: 12_000_000, noHealing: true, lines: BOSS_LINES };
}

export function createWarField(random: () => number, announce: WarAnnouncer = () => {}) {
  const fighters = new Map<PeerRecipient, WarFighter>();
  const bossDamage = new Map<string, { guild: GuildId; amount: number }>();
  const kills = new Map<GuildId, number>(GUILDS.map(guild => [guild.id, 0]));
  let feed: WarView["feed"] = [];
  let feedId = 0;
  let publicView: Omit<WarView, "self"> | undefined;
  let viewAt = -Infinity;
  let call: { at: number; endsAt: number; won?: true } | undefined;

  function damageByGuild() {
    const totals = new Map<GuildId, number>();
    for (const { guild, amount } of bossDamage.values()) totals.set(guild, (totals.get(guild) ?? 0) + amount);
    return totals;
  }

  function best<Key>(totals: Iterable<[Key, number]>) {
    let first: Key | undefined, most = 0;
    for (const [key, amount] of totals) if (amount > most) { first = key; most = amount; }
    return first;
  }

  function rollLoot({ damageShare, playerId }: BossLootTier) {
    if (!playerId || playerId.startsWith(BOT_ID_PREFIX)) return [];
    const top = best([...bossDamage].map(([id, { amount }]): [string, number] => [id, amount]));
    const winners = bossDamage.get(playerId)?.guild === best(damageByGuild());
    return rollBachLamHyLoot(random, { owner: playerId === top, damageShare: damageShare + (winners ? WINNER_BONUS : 0) });
  }

  const hunt = createSongshanState({ ...SONGSHAN_RULES, bagLifetimeMs: LOOT_LIFETIME_MS,
    respawnMs: { ...SONGSHAN_RULES.respawnMs, boss: WAR_BOSS_RESPAWN_MS } }, random, rollLoot);
  hunt.initialize([warBossSpawn()], {});
  let bossLife = hunt.bossMob()!.id;

  function report(text: string) {
    feed = [...feed, { id: ++feedId, text }].slice(-FEED_SIZE);
    viewAt = -Infinity;
  }

  return {
    hunt,
    fighters,
    fighter: (peer: PeerRecipient) => fighters.get(peer),
    join(fighter: Omit<WarFighter, "kills" | "deaths">) {
      const joined: WarFighter = { ...fighter, kills: 0, deaths: 0 };
      fighters.set(fighter.peerId, joined);
      return joined;
    },
    leave(peer: PeerRecipient) { fighters.delete(peer); },
    /** Living rivals this fighter can act on, nearest first. Rivals named in `wanted` are kept whatever the crowd. */
    rivals(self: WarFighter, from: ArenaPoint, now: number, wanted: ReadonlySet<string>): WarFighter[] {
      const near: { fighter: WarFighter; gap: number }[] = [];
      for (const fighter of fighters.values()) {
        if (fighter.guild === self.guild || fighter.protectedUntil > now) continue;
        const { position, alive } = fighter.world.warPosition(now);
        if (!alive) continue;
        const gap = Math.hypot(position.x - from.x, position.z - from.z);
        if (wanted.has(fighter.peerId)) near.push({ fighter, gap: gap - 1_000 });
        else if (gap <= WAR_REACH) near.push({ fighter, gap });
      }
      if (near.length > WAR_CROWD) near.sort((left, right) => left.gap - right.gap).length = WAR_CROWD;
      return near.map(({ fighter }) => fighter);
    },
    recordKill(killer: WarFighter, victim: WarFighter) {
      killer.kills++;
      killer.lastVictim = victim.name;
      victim.deaths++;
      victim.fallen = true;
      kills.set(killer.guild, kills.get(killer.guild)! + 1);
      report(`${killer.name} (${guildName(killer.guild)}) đã hạ ${victim.name}`);
    },
    recordDeath(victim: WarFighter) {
      victim.deaths++;
      victim.fallen = true;
      report(`${victim.name} (${guildName(victim.guild)}) gục dưới tay boss`);
    },
    recordBossDamage(id: string, guild: GuildId, amount: number) {
      const entry = bossDamage.get(id);
      if (entry) { entry.guild = guild; entry.amount += amount; }
      else bossDamage.set(id, { guild, amount });
    },
    /** Summons every guild's bots from Lạc Dương. Returns false while an earlier call still stands. */
    call(caller: string, now: number) {
      if (call) return false;
      call = { at: now, endsAt: now + CALL_LIMIT_MS };
      announce(`${caller} gọi bang chiến! Các bang mau về Sứ Giả Bang Chiến ở Lạc Dương để vào trận.`);
      return true;
    },
    calledAt: () => call?.at,
    bossDefeated(killer: string) {
      if (call) call.won = true;
      const winner = best(damageByGuild());
      bossDamage.clear();
      for (const guild of GUILDS) kills.set(guild.id, 0);
      const text = winner ? `${guildName(winner)} thắng trận bang chiến! ${killer} kết liễu boss tại Cổ Chiến Trường.`
        : `${killer} vừa hạ boss tại Cổ Chiến Trường!`;
      report(text);
      announce(text);
    },
    summonBoss(now: number) { return hunt.summonBoss(now); },
    update(now: number) {
      if (call?.won) { call.won = undefined; call.endsAt = Math.min(call.endsAt, now + CALL_AFTERMATH_MS); }
      if (call && now >= call.endsAt) call = undefined;
      const boss = hunt.bossMob()!;
      if (boss.id !== bossLife) {
        bossLife = boss.id;
        announce("Boss bang chiến đã xuất hiện tại Cổ Chiến Trường! Tìm Sứ Giả Bang Chiến ở Lạc Dương để vào trận.");
        bossDamage.clear();
      }
      if (now < viewAt + VIEW_MS && publicView) return;
      viewAt = now;
      const damage = damageByGuild();
      const members = new Map<GuildId, number>();
      for (const { guild } of fighters.values()) members.set(guild, (members.get(guild) ?? 0) + 1);
      const next: Omit<WarView, "self"> = {
        scores: GUILDS.map(({ id }): WarScore => ({ guild: id, members: members.get(id) ?? 0, kills: kills.get(id)!, bossDamage: Math.round(damage.get(id) ?? 0) })),
        boss: { name: boss.spawn.name, hp: boss.hp, maxHp: boss.spawn.maxHp, ...(boss.phase === "dead" && { nextAt: boss.respawnAt }) },
        feed,
      };
      if (JSON.stringify(next) !== JSON.stringify(publicView)) publicView = next;
    },
    view: () => publicView,
  };
}

export type WarField = ReturnType<typeof createWarField>;
