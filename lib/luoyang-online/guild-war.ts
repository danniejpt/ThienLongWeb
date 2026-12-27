import { rollBachLamHyLoot } from "../../app/(game)/(lac-duong)/equipment-state";
import { WAR_BOSS_POINT, WAR_GATES, WAR_NPC } from "../../app/(game)/(lac-duong)/war-map";
import { bachLamHySpawn } from "../lac-duong-combat/bach-lam-hy";
import type { PeerRecipient } from "../lac-duong-combat/model";
import { createSongshanState, SONGSHAN_RULES, type BossLootTier, type SongshanMob, type SongshanSpawn } from "../lac-duong-combat/songshan";
import { BOT_ID_PREFIX, createRoster, type Battlefield, type NewFighter, type WarFighter } from "./battlefield";
import { GUILDS, guildName, type GuildId, type WarScore, type WarView } from "./guilds";

export { BOT_ID_PREFIX, WAR_CROWD, WAR_PROTECT_MS, WAR_REACH, WAR_RELIVE_MS, type WarFighter } from "./battlefield";
export const WAR_BOSS_RESPAWN_MS = 8 * 60_000;
/** A called war ends this long after the boss falls, or when nobody manages to kill it. */
const CALL_AFTERMATH_MS = 30_000;
const CALL_LIMIT_MS = 20 * 60_000;
const LOOT_LIFETIME_MS = 90_000;
const WINNER_BONUS = 0.25;
const FEED_SIZE = 5;
const VIEW_MS = 500;
const BOSS_LINES = [
  "Bang nào dám xông vào Cổ Chiến Trường của ta?",
  "Các ngươi lo đánh lẫn nhau trước đi, rồi hẵng tính chuyện đánh ta!",
  "Chỉ có chừng này người thôi sao? Gọi cả bang hội tới đây!",
];

export type WarAnnouncer = (text: string) => void;

export function warBossSpawn(): SongshanSpawn {
  const { activity: _activity, ...spawn } = bachLamHySpawn("songshan");
  return { ...spawn, ...WAR_BOSS_POINT, title: "Boss Bang Chiến", maxHp: 12_000_000, noHealing: true, lines: BOSS_LINES };
}

export function createWarField(random: () => number, announce: WarAnnouncer = () => {}) {
  const roster = createRoster();
  const { fighters } = roster;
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

  const field = {
    map: "cochien",
    name: "Cổ Chiến Trường",
    gates: WAR_GATES,
    entrance: { x: WAR_NPC.point.x, z: WAR_NPC.point.z - 2 },
    hunt,
    ...roster,
    join: (fighter: NewFighter): WarFighter => roster.add(field, fighter),
    leave(peer: PeerRecipient) { fighters.delete(peer); },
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
    recordDamage: ({ id, guild }: WarFighter, _mob: SongshanMob, amount: number): void => field.recordBossDamage(id, guild, amount),
    defeated: ({ name }: WarFighter): void => field.bossDefeated(name),
    recordBossDamage(id: string, guild: GuildId, amount: number): void {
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
    bossDefeated(killer: string): void {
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
  } satisfies Battlefield & Record<string, unknown>;
  return field;
}

export type WarField = ReturnType<typeof createWarField>;
