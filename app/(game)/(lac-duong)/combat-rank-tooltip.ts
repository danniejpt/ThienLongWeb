import type { CombatEffect, CombatSkill } from "@/lib/lac-duong-combat/model";
import snapshot from "@/lib/lac-duong-combat/snapshot-effects.json";

type EffectKind = CombatEffect["kind"];
type Value = number | undefined;
type RankValues = Record<number, Value | readonly Value[]>;
type ImpactRow = { logic: number; values: readonly number[] };

const impacts: Readonly<Partial<Record<number, ImpactRow>>> = snapshot.impacts;
const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
const attributeColumn = { strength: 0, constitution: 1, spirit: 2, intellect: 3, dexterity: 4 };

function effectOf<K extends EffectKind>(effects: readonly CombatEffect[] | undefined, kind: K) {
  return effects?.find((effect): effect is Extract<CombatEffect, { kind: K }> => effect.kind === kind);
}

function statusOf(effects: readonly CombatEffect[] | undefined) {
  return effectOf(effects, "status")?.status;
}

const skillStatus = (skill: CombatSkill) => statusOf(skill.effects);
const proc = (skill: CombatSkill) => skillStatus(skill)?.onHit;
const procStatus = (skill: CombatSkill) => statusOf(proc(skill)?.effects);
const tickDamage = (skill: CombatSkill) => effectOf(skillStatus(skill)?.tickEffects, "damage");
const trapPlacement = (skill: CombatSkill) => skill.trap?.kind === "place" ? skill.trap : undefined;
const trapDamage = (skill: CombatSkill) => effectOf(trapPlacement(skill)?.effects, "damage")?.flat;

function attributeDelta(skill: CombatSkill, attribute: keyof typeof attributeColumn) {
  // Logic 15 uses the raw attribute before converting it to combat stats with school-specific rates.
  const row = skill.effects.flatMap(effect => effect.kind === "status" ? [impacts[effect.status.id]] : [])
    .find(impact => impact?.logic === 15);
  return row?.values[attributeColumn[attribute]];
}

function resistanceReduction(skill: CombatSkill) {
  const choices = effectOf(skill.effects, "randomStatus")?.choices ?? [];
  const values = new Set(choices.flatMap(status => Object.values(status.resistanceReduction ?? {})));
  return values.size === 1 ? values.values().next().value : undefined;
}

// Each key is the A value of a particular expression in that skill's client tooltip.
// The associated field supplies the rank-16 value used in combat. Arrays follow text order for repeated A values.
const rankValues: Readonly<Partial<Record<number, (skill: CombatSkill) => RankValues>>> = {
  291: s => ({ 2711: skillStatus(s)?.statChanges?.defense?.external }),
  292: s => ({ 30: skillStatus(s)?.rageGainPercent }),
  301: s => ({ 21: skillStatus(s)?.resourceLimitPercentChanges?.hp }),
  302: s => ({ 80: attributeDelta(s, "constitution") }),
  306: s => ({ 30: skillStatus(s)?.damageReductionPercent }),
  317: s => ({ 1523: skillStatus(s)?.statChanges?.defense?.external }),
  318: s => ({ 32: [skillStatus(s)?.revival?.hpPercent, skillStatus(s)?.revival?.mpPercent] }),
  319: s => ({ 1900: effectOf(s.effects, "resourceChange")?.rage }),
  321: s => ({ 235: attributeDelta(s, "constitution") }),
  322: s => ({ 58: proc(s)?.chancePercent, 2571: procStatus(s)?.statChanges?.attack?.external }),
  326: s => ({ 7: skillStatus(s)?.statChanges?.critical, 820: skillStatus(s)?.statChanges?.accuracy }),
  332: s => ({ 80: attributeDelta(s, "strength") }),
  346: s => ({ 363: skillStatus(s)?.statChanges?.evasion }),
  351: s => ({ 5390: effectOf(s.effects, "heal")?.amount }),
  352: s => ({ 1300: procStatus(s)?.statChanges?.accuracy }),
  360: s => ({ 9500: skillStatus(s)?.statChanges?.evasion }),
  362: s => ({ 80: attributeDelta(s, "dexterity") }),
  364: s => {
    const damage = s.combo?.withoutSegment;
    return { 33289: damage?.kind === "damage" ? damage.attackAdd?.external : undefined };
  },
  365: s => ({ 1184: tickDamage(s)?.attackAdd?.poison }),
  373: s => ({ 819: tickDamage(s)?.flat }),
  376: s => ({ 31: skillStatus(s)?.resourceLimitPercentChanges?.mp }),
  381: s => ({ 1149: skillStatus(s)?.statChanges?.attack?.external }),
  382: s => ({ 35: proc(s)?.chancePercent, 55: effectOf(proc(s)?.effects, "resourceChange")?.mp }),
  386: s => ({ 8: skillStatus(s)?.statChanges?.critical }),
  387: s => ({ 52: skillStatus(s)?.skillModifier?.powerPercent }),
  392: s => ({ 80: attributeDelta(s, "spirit") }),
  406: s => ({ 1540: effectOf(s.effects, "heal")?.amount }),
  407: s => ({ 6946: effectOf(s.effects, "heal")?.amount }),
  409: s => ({ 4800: skillStatus(s)?.absorb?.amount }),
  411: s => ({ 340: effectOf(skillStatus(s)?.tickEffects, "heal")?.amount }),
  413: s => ({ 1848: effectOf(s.effects, "resourceChange")?.mp }),
  421: s => ({ 530: tickDamage(s)?.flat }),
  422: s => ({ 80: attributeDelta(s, "intellect") }),
  423: s => ({ 3950: effectOf(s.effects, "heal")?.amount }),
  424: s => ({ 12: effectOf(s.effects, "heal")?.amount }),
  426: s => ({ 8470: effectOf(s.friendlyEffects, "heal")?.amount }),
  432: s => ({ 124.5: effectOf(statusOf(s.tickEffects)?.tickEffects, "damage")?.flat }),
  437: s => ({ 294: tickDamage(s)?.flat, 60: tickDamage(s)?.healthTransferPercent }),
  441: s => ({ 1200: skillStatus(s)?.statChanges?.accuracy }),
  443: s => ({ 200: effectOf(skillStatus(s)?.tickEffects, "drain")?.amount }),
  445: s => ({ 1822: skillStatus(s)?.statChanges?.defense?.internal }),
  447: s => ({ 640: effectOf(s.effects, "resourceChange")?.hp, 1600: effectOf(s.effects, "resourceChange")?.mp }),
  451: s => ({ 165: attributeDelta(s, "strength") }),
  455: s => ({ 2481: effectOf(markStatus(s)?.burst?.onDeath, "damage")?.attackAdd?.poison }),
  466: s => ({ 1300: skillStatus(s)?.statChanges?.accuracy }),
  471: s => ({ 2298: skillStatus(s)?.statChanges?.attack?.external }),
  477: s => ({ 8: skillStatus(s)?.statChanges?.critical }),
  481: s => ({ 20: skillStatus(s)?.statPercentChanges?.attack.external }),
  488: s => ({ 70: resistanceReduction(s) }),
  498: s => ({ 396: effectOf(proc(s)?.effects, "damage")?.flat }),
  501: s => ({ 8: skillStatus(s)?.statChanges?.critical }),
  506: s => ({ 1200: skillStatus(s)?.statChanges?.accuracy }),
  510: s => ({ 204: skillStatus(s)?.statChanges?.critical }),
  522: s => ({ 846: trapDamage(s) }),
  526: s => ({ 8: skillStatus(s)?.statChanges?.critical }),
  527: s => ({ 1562: trapDamage(s) }),
  528: s => ({ 80: attributeDelta(s, "intellect") }),
  529: s => ({ 2128: trapDamage(s) }),
  532: s => ({ 30: procStatus(s)?.movementSpeedPercent }),
  535: s => ({ 100: skillStatus(s)?.incomingDamagePercent }),
  537: s => ({ 100: skillStatus(s)?.skillModifier?.chargePercent }),
  538: s => ({ 1806: effectOf(s.effects, "resourceChange")?.mp }),
  541: s => {
    const sequence = effectOf(s.effects, "sequence")?.effects;
    return { 4168: effectOf(sequence, "damage")?.flat, 4062: effectOf(sequence, "drain")?.amount };
  },
  544: s => ({ 160: trapDamage(s) }),
  545: s => ({ 2030: effectOf(effectOf(skillStatus(s)?.tickEffects, "placeTrap")?.placement.effects, "damage")?.flat }),
};

function markStatus(skill: CombatSkill) {
  const effect = skill.effects.find(effect => effect.kind === "status" && effect.status.burst);
  return effect?.kind === "status" ? effect.status : undefined;
}

function replaceLine(source: string, phrase: string, replacement: string) {
  return source.split("#r").map(line => line.includes(phrase) ? "#cFFFFFF" + replacement : line).join("#r");
}

const seconds = (ms: number) => numberFormat.format(ms / 1000) + " giây";
const highlight = (expression: string) => "#c54FF00" + expression + "#cFFFFFF";


const tooltipWording: Readonly<Partial<Record<number, (text: string, skill: CombatSkill) => string>>> = {
  292: text => text.replace("Trạng thái phòng thủ tăng thêm Nộ Khí", "Trạng thái phòng thủ tăng lượng Nộ nhận được"),
  306: (text, skill) => {
    const duration = skillStatus(skill)?.durationMs;
    return duration == null ? text : replaceLine(text.replace("#rCự ly hiệu quả: 0-15m", ""),
      "Kỹ năng bảo vệ 1 mục tiêu", "Giảm " + highlight("{A:30 B:0}") + "% sát thương nhận vào của bản thân trong " + seconds(duration) + ".");
  },
  319: text => text.replace(/làm giảm đi Nộ Khí của đối phương (.*? điểm)(?=#r|$)/,
    "rút tối đa $1 Nộ của đối phương"),
  387: (text, skill) => {
    const status = skillStatus(skill);
    const cost = status?.skillModifier?.costPercent;
    return status?.durationMs == null || cost === undefined ? text : replaceLine(text, "tất cả kỹ năng tấn công",
      "Trong " + seconds(status.durationMs) + ", các chiêu được cường hóa tăng " + highlight("{A:52 B:0}") +
      "% phần công hoặc sát thương cộng thêm và tốn thêm " + numberFormat.format(cost) + "% tài nguyên.");
  },
  409: (text, skill) => {
    const absorb = skillStatus(skill)?.absorb;
    return !absorb ? text : replaceLine(text, "điểm sinh mệnh, hấp thụ",
      "Tạo hộ thể hấp thụ " + numberFormat.format(absorb.percent) + "% sát thương cho đến khi hết dung lượng " +
      highlight("{A:4800 B:30}") + " điểm.");
  },
  411: (text, skill) => {
    const interval = skillStatus(skill)?.intervalMs;
    return interval === undefined ? text : text.replace("mỗi 0 giây", "mỗi " + seconds(interval));
  },
  424: (text, skill) => text.replace("Thời gian vận khí: 1 giây#r", "Thời gian vận khí: " + seconds(skill.chargeMs) + "#r")
    .replace("Đơn thể trị liệu  hồi phục lượng Huyết ", "Hồi phục ")
    .replace(/(\{A:12 B:[^}]+\}#cFFFFFF)%/, "$1% Huyết tối đa của bản thân."),
  426: text => text.replace("}điểm", "} điểm").replace("}#cFFFFFFđiểm", "}#cFFFFFF điểm"),
  455: (text, skill) => {
    const status = markStatus(skill);
    const mark = status?.burst;
    const opening = skillStatus(skill)?.durationMs;
    const deathBlind = statusOf(mark?.onDeath)?.durationMs;
    const expiryBlind = statusOf(mark?.onExpire)?.durationMs;
    const duration = status?.durationMs;
    if (!mark || opening == null || duration == null || deathBlind == null || expiryBlind == null) return text;
    return replaceLine(text, "Đơn thể (phạm vi)", "Đánh một mục tiêu, cộng " + highlight("{A:6204 B:35}") +
      " điểm Độc công, gây Thất Minh " + seconds(opening) + " và đánh dấu trong " + seconds(duration) + ". " +
      "Khi mục tiêu chết, dấu lan tới tối đa " + mark.targetCap + " địch khác trong " + mark.radius + " m, cộng " +
      highlight("{A:2481 B:12}") + " điểm Độc công và gây Thất Minh " + seconds(deathBlind) +
      ". Khi dấu hết hạn, chỉ lan Thất Minh " + seconds(expiryBlind) + ".");
  },
  481: text => text.replace("làm giảm đi nội ngoại công", "làm giảm Nội công, Ngoại công, Nội thủ và Ngoại thủ"),
  498: (text, skill) => {
    const duration = skillStatus(skill)?.durationMs;
    return duration == null ? text : replaceLine(text, "Trạng thái công kích khiến cho phạm vi",
      "Trong " + seconds(duration) + ", đòn đánh trúng gây thêm " + highlight("{A:396 B:2.4}") + " điểm sát thương lên mục tiêu.");
  },
  527: (text, skill) => {
    const trap = trapPlacement(skill);
    const silence = statusOf(trap?.effects)?.durationMs;
    return !trap || silence == null ? text : replaceLine(text, "Sắp đặt cạm bẫy",
      "Bẫy tự nổ sau " + seconds(trap.lifetimeMs) + ", gây " + highlight("{A:1562 B:9}") +
      " điểm sát thương lên tối đa " + trap.targetCap + " mục tiêu trong " + trap.effectRadius +
      " m và gây Tán Công trong " + seconds(silence) + ". Mục tiêu vẫn di chuyển được.");
  },
  529: (text, skill) => {
    const trap = trapPlacement(skill);
    return !trap ? text : text.replace("khoảng cách trong vòng 4m", "bán kính " + trap.effectRadius + " m");
  },
  535: text => text.replace("sát thương nhận được tối đa", "mục tiêu chịu thêm"),
  537: text => text.replace("giảm thời gian phục hồi thi triển cạm bẫy", "giảm thời gian tụ khí để đặt bẫy"),
  545: text => text.replace("}điểm", "} điểm").replace("}#cFFFFFFđiểm", "}#cFFFFFF điểm"),
};

function verifiedDirectValues(skill: CombatSkill) {
  const effects = [...skill.effects, ...skill.tickEffects, ...(skill.friendlyEffects ?? []), ...(skill.combo?.effects ?? [])];
  const values = effects.flatMap(effect => {
    if (effect.kind === "damage") {
      return [...(effect.flat ? [effect.flat] : []), ...Object.values(effect.attackAdd ?? {})];
    }
    if (effect.kind === "status") {
      const { statChanges } = effect.status;
      return [...Object.values(statChanges?.attack ?? {}), ...Object.values(statChanges?.defense ?? {})];
    }
    return [];
  });
  return new Set(values.map(Math.abs));
}

export function renderRankTooltip(source: string | undefined, skill: CombatSkill) {
  if (!source) return source;
  const values = rankValues[skill.id]?.(skill) ?? {};
  const text = tooltipWording[skill.id]?.(source, skill) ?? source;
  const verified = verifiedDirectValues(skill);
  const occurrences = new Map<number, number>();

  return text.replace(/\{A:([+-]?\d+(?:\.\d+)?)\s+B:[^}]*\}/g, (expression, base: string) => {
    const key = Number(base);
    if (!Object.hasOwn(values, key)) return verified.has(Math.abs(key)) ? base : expression;

    const field = values[key];
    const occurrence = occurrences.get(key) ?? 0;
    occurrences.set(key, occurrence + 1);
    const value = typeof field === "number" ? field : field?.[occurrence];
    if (value !== undefined && Number.isFinite(value)) {
      return numberFormat.format(key < 0 ? -Math.abs(value) : Math.abs(value));
    }
    return expression;
  });
}
