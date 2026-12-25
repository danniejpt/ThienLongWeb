import rankSource from "../../research/lac-duong-skills/skill-rank-16.json";
import { BASIC_STEALTH } from "./basic-skills";
import impactSource from "./snapshot-effects.json";
import { snapshotRound } from "./math";
import { trapSourceRows } from "./traps";
import type {
  ActionGate, CombatCatalog, CombatEffect, CombatSchool, CombatSkill, CombatStatus, DamageChannels, Recipient,
} from "./model";

interface RankParameter {
  column: number;
  kind: string;
  raw: number;
  historicalImpact?: {
    impactLogicId: number;
    persistent: boolean;
    presentationId: number;
    durationMsRaw: number;
    tickIntervalMsRaw: number;
  };
}

interface RankRow {
  schoolId: number;
  skillTemplateId: number;
  skillDataId: number;
  skillLogicId: number;
  passive: boolean;
  presentation: {
    chargeActionGroup: string | null;
    releaseActionGroup: string | null;
    projectileIdRaw: number;
  };
  timing: {
    cooldownMsRaw: number;
    cooldownGroupRaw: number;
    chargeMsRaw: number;
    channelMsRaw: number;
    attackCountOrChannelIntervalRaw: number;
    actionMsRaw: number;
    templateDelayRaw: number;
  };
  clientTemplateColumnsRaw: {
    xinFaId: string;
    weaponRequiredFlag: string;
    mountOrTransformRestriction: string;
    controlRestriction1: string;
    controlRestriction2: string;
    targetLifeState: string;
    targetSelectLogic: string;
    mouseSelectionType: string;
    hitRate?: string;
    criticalRate?: string;
    targetType: string;
    attitude: string;
    factionRelation: string;
    minRange: string;
    maxRange: string;
    aoeRadius: string;
    aoeAngle: string;
    aoeTargetCap: string;
    interferenceTimePercent: string;
    interferenceChance: string;
    interferenceTimeVariationPercent: string;
  };
  clientSkillDataConditionsRaw: {
    groups: [string, string, string][];
    targetLevel: string;
  };
  parameters: RankParameter[];
}

interface HistoricalImpact {
  logic: number;
  persistent: boolean;
  presentation: number;
  family: number;
  priority: number;
  nature: number;
  dispellable: boolean;
  requiresChannel: boolean;
  breakOnDamage: boolean;
  breakOnAction: boolean;
  breakOnMove: boolean;
  durationMs: number;
  intervalMs: number;
  values: number[];
}

const rankData = rankSource as unknown as {
  schools: Record<string, string>;
  attackTraitsRaw: Record<string, DamageChannels>;
  skills: RankRow[];
};

// Numeric reference rows matched to the rank export, plus children of periodic effects.
const impacts = impactSource.impacts as unknown as Record<number, HistoricalImpact>;
const collections = impactSource.collections as Record<string, { type: number; members: number[] }>;
const collectionEntries = Object.entries(collections);

const skillCollections: Record<number, readonly number[]> = {
  23: [403],
  34: [529],
  56: [0, 281, 282, 283, 291, 295, 298],
  57: [0, 341, 342, 343, 347, 351, 355, 358, 361],
  58: [0, 371, 372, 373, 377, 385, 388, 391, 395],
  59: [0, 461, 462, 463, 465, 467, 469, 471, 475, 478, 481, 487, 488],
  62: [401, 403, 404, 415, 418, 421, 426],
  69: [53, 59, 60, 61, 62, 373, 378, 404, 432, 437, 443, 462, 700, 701],
  97: [407],
};


export const schoolAttributeRates = [
  [7000, 2500, 761, 380, 825, 571, 650, 200, 4, 4],
  [5600, 2000, 825, 444, 571, 444, 750, 300, 6, 6],
  [6000, 2000, 761, 380, 761, 507, 800, 400, 6, 6],
  [4400, 3200, 444, 888, 444, 761, 700, 250, 5, 5],
  [5000, 4000, 380, 761, 507, 825, 750, 200, 4, 4],
  [5200, 3600, 444, 761, 444, 888, 600, 300, 6, 6],
  [5800, 2700, 634, 634, 634, 634, 900, 300, 3, 3],
  [5500, 2500, 761, 888, 698, 444, 800, 334, 7, 7],
  [5000, 3600, 444, 761, 507, 825, 750, 400, 5, 5],
] as const;

const casterParameters = new Set(["instantCaster", "casterImpact", "channelCaster"]);
const targetParameters = new Set(["instantTarget", "attackImpact", "targetImpact", "channelTarget"]);
const channelParameters = new Set(["channelExtra1", "channelExtra2", "channelCaster", "channelTarget"]);
const executableParameters = new Set([
  "instantExtra1", "instantExtra2", ...casterParameters, ...targetParameters, ...channelParameters,
]);
const conditionalEffectParameters = new Set([
  "comboImpact1", "comboImpact2", "comboImpact3", "noComboImpact", "targetBaseImpact1", "targetBaseImpact2",
  "effect1", "effect2", "effect3", "freezeImpact", "instantImpact", "trapDataId", "targetImpactCount",
]);
const controlLabels: Record<string, string> = {
  "39": "Vây khốn",
  "40": "Phong huyệt",
  "41": "Hôn mê",
  "42": "Thất minh",
  "43": "Định thân",
  "44": "Tán công",
  "45": "Hạn chế di chuyển",
  "46": "Hóa đá",
  "47": "Tê liệt",
  "48": "Thất minh",
  "49": "Hoảng sợ",
  "50": "Trói chân",
};

let catalog: CombatCatalog | undefined;


const advancedTemplateIds = new Set([1800, 1801, 1802, 1803, 1804, 1805, 1806, 1807, 1808]);
const cultivationDamage: Record<number, number> = {
  307: 5128, 336: 5144, 366: 5160, 396: 5176, 427: 5192, 456: 5208, 489: 5224, 517: 5240, 546: 5256,
};
const cultivationControl: Record<number, number> = {
  308: 5288, 337: 5304, 367: 5320, 397: 5336, 428: 5352, 457: 5368, 490: 5384, 518: 5400, 547: 5416,
};
const targetRules: Record<number, NonNullable<CombatSkill["targetRule"]>> = {
  318: "friendly", 334: "opponent", 408: "fallenAlly", 426: "living", 443: "opponent",
  469: "opponent", 496: "friendly", 514: "friendly", 515: "otherPlayer",
};
const simulationNotes: Record<number, string> = {
  335: "Dùng 15 mức tăng sát thương trong snapshot và nhánh tăng tốc khi trúng đòn",
  364: "Dùng nhánh từ 0 đến 3 đoạn Liên Kích và lao đến sát mục tiêu theo logic 81 của snapshot",
  365: "Dùng nhịp sát thương 900 ms của snapshot",
  382: "Hồi 55 Khí theo tooltip bậc 16. Tỷ lệ 35% lấy từ snapshot",
  395: "Dùng tê liệt 4 giây và Nội công bậc 16 từ snapshot",
  401: "Cộng Nội công theo tooltip bậc 16 trên nền đòn đánh của snapshot",
  426: "Giữ hai nhánh hồi máu và tấn công theo tooltip bậc 16",
  446: "Dùng nguyền rủa bậc 16 tương ứng 16534 trong snapshot, hiệu lực 12 giây và mỗi nhịp 1 giây trừ 111 Huyết",
  488: "Chọn ba hệ theo Lua của snapshot, giảm 100 điểm mỗi hệ trong 20 giây",
  516: "Dùng cặp hiệu ứng đóng băng và cường hóa từ bản ghi bậc 16 của snapshot",
};

function selectorKeys(values: number[], issues: Set<string>): string[] {
  return [...new Set(values.filter((value) => value > 0))].flatMap((value) => {
    if (collections[value]) return [String(value)];
    issues.add(`Chưa có tập hiệu ứng ${value}`);
    return [];
  });
}

function readConditions(row: RankRow, issues: Set<string>) {
  const cost: CombatSkill["cost"] = {};
  const requiredGroups: string[] = [];
  const removeGroups: string[] = [];
  let minimumHpPercent: number | undefined;
  let maximumEnemyLevel: number | undefined;
  let minimumComboSegments: number | undefined;
  let unsupported = false;

  for (const [code, value] of row.clientSkillDataConditionsRaw.groups) {
    const amount = Number(value);
    if (code === "-1") continue;
    if (code === "4" && amount >= 0) {
      cost.mp = (cost.mp ?? 0) + amount;
      continue;
    }
    if (code === "6" && amount >= 0 && amount <= 100) {
      cost.ragePercent = (cost.ragePercent ?? 0) + amount;
      continue;
    }
    if (code === "11" && amount >= 0 && amount <= 100) {
      cost.hpPercent = (cost.hpPercent ?? 0) + amount;
      continue;
    }
    if (code === "12" && amount >= 0 && amount <= 100) {
      minimumHpPercent = Math.max(minimumHpPercent ?? 0, amount);
      continue;
    }
    if (code === "13" && amount >= 0) {
      cost.hp = (cost.hp ?? 0) + amount;
      continue;
    }
    if (code === "3" && amount > 0 && row.clientTemplateColumnsRaw.factionRelation === "1") {
      maximumEnemyLevel = Math.min(maximumEnemyLevel ?? amount, amount);
      continue;
    }
    if (code === "7" && amount > 0 && (row.skillTemplateId === 342 || row.skillTemplateId === 347)) {
      minimumComboSegments = amount;
      continue;
    }
    if ((code === "0" || code === "9") && collections[value]) {
      const groups = code === "0" ? requiredGroups : removeGroups;
      groups.push(value);
      continue;
    }
    issues.add(`Điều kiện thi triển ${code} chưa được mô phỏng`);
    unsupported = true;
  }

  return {
    cost, unsupported, minimumComboSegments,
    ...(minimumHpPercent !== undefined ? { minimumHpPercent } : {}),
    ...(maximumEnemyLevel !== undefined ? { maximumEnemyLevel } : {}),
    ...(requiredGroups.length ? { requiredGroups } : {}),
    ...(removeGroups.length ? { removeGroups } : {}),
  };
}

function describeStatus(id: number, impact: HistoricalImpact, label: string): CombatStatus {
  // Snapshot collections match presentation IDs (type 0) or mutually exclusive families (type 1).
  const membership = collectionEntries.flatMap(([key, { type, members }]) => {
    const match = type === 0 ? impact.presentation : type === 1 ? impact.family : -1;
    return match > 0 && members.includes(match) ? [key] : [];
  });
  const controlGroup = membership.find((key) => controlLabels[key]);
  return {
    id, label: controlGroup ? controlLabels[controlGroup] : label,
    ...(impact.presentation > 0 ? { presentationId: impact.presentation } : {}),
    kind: impact.nature < 0 ? "debuff" : "buff",
    durationMs: impact.durationMs < 0 ? null : impact.durationMs,
    ...(controlGroup ? { group: controlGroup } : {}),
    ...(membership.length ? { collections: membership } : {}),
    ...(impact.family > 0 ? { exclusiveGroup: impact.family, priority: impact.priority } : {}),
    ...(impact.breakOnDamage ? { breakOnDamage: true } : {}),
    ...(impact.breakOnAction ? { breakOnAction: true } : {}),
    ...(impact.breakOnMove ? { breakOnMove: true } : {}),
    ...(impact.requiresChannel ? { requiresActiveChannel: true } : {}),
    dispellable: impact.dispellable,
  };
}

function constructEffect(
  id: number, recipient: Recipient, issues: Set<string>, schoolId: number, lineage: number[] = [],
): CombatEffect | undefined {
  const impact = impacts[id];
  if (!impact || lineage.includes(id) || lineage.length >= 4) {
    issues.add(`Thiếu quy tắc hiệu ứng ${id}`);
    return;
  }
  const value = (slot: number) => impact.values[slot] ?? 0;
  const statusEffect = (label: string, change: Partial<CombatStatus> = {}): Extract<CombatEffect, { kind: "status" }> =>
    ({ kind: "status", recipient, status: { ...describeStatus(id, impact, label), ...change } });

  switch (impact.logic) {
    case 1:
      if (value(0) > 0) {
        return { kind: "damage", recipient, flat: value(0), flatOnly: true, schoolImpact: true, noCritical: true };
      }
      return;
    case 3:
      return {
        kind: "damage", recipient,
        schoolImpact: true,
        attackAdd: {
          external: value(0), internal: value(1), ice: value(2), fire: value(3), mystic: value(4), poison: value(5),
        },
        flat: value(6),
      };
    case 4: {
      if (value(3) !== 0) issues.add(`Hiệu ứng ${id} còn thay đổi điểm liên kích`);
      if (value(1) || value(2)) {
        return { kind: "resourceChange", recipient, hp: value(0), mp: value(1), rage: value(2) };
      }
      if (value(0) > 0) return { kind: "heal", recipient, amount: value(0) };
      if (value(0) < 0) return { kind: "damage", recipient, flat: -value(0), flatOnly: true };
      return;
    }
    case 5:
      if (id === 16734 && value(1) < 0) {
        return { kind: "drain", recipient, resource: "mp", amount: -value(1), percentOfMax: true };
      }
      if (value(1) || value(2) || value(3)) {
        issues.add(`Hiệu ứng ${id} thay đổi Khí, Nộ hoặc điểm liên kích theo phần trăm${recipient === "dummy" ? " và cần mục tiêu người chơi" : ""}`);
      }
      if (value(0) > 0 && recipient === "player") {
        return { kind: "heal", recipient, amount: value(0), percentOfMax: true };
      }
      if (value(0)) issues.add(`Chưa có mục tiêu có Huyết phù hợp cho hiệu ứng ${id}`);
      return;
    case 8:
      if (value(0) === 1) return { kind: "taunt", recipient };
      return;
    case 10: {
      // Native channel-link impact. SkillData schedules the separate damage impact.
      if (id === 16074) return statusEffect("Kim Đỉnh Miên Chưởng");
      if (impact.intervalMs <= 0 || impact.durationMs <= impact.intervalMs) {
        issues.add(`Chưa xác định lịch hiệu ứng lồng ${id}`);
        return;
      }
      const children = impact.values.filter((child) => child > 0);
      const tickEffects = children.flatMap((child) => {
        const step = constructEffect(child, recipient, issues, schoolId, [...lineage, id]);
        return step ? [step] : [];
      });
      if (tickEffects.length) {
        return statusEffect(`Hiệu ứng định kỳ ${id}`, { intervalMs: impact.intervalMs, tickEffects });
      }
      issues.add(`Chưa có nhịp hiệu lực cho ${id}`);
      return;
    }
    case 11: {
      if (impact.values.slice(12).some((amount) => amount !== 0)) {
        issues.add(`Hiệu ứng ${id} còn thay đổi giới hạn tài nguyên`);
      }
      if (!impact.values.slice(0, 12).some((amount) => amount !== 0)) return;
      return statusEffect(`Điều chỉnh công thủ ${id}`, {
        statChanges: {
          attack: { external: value(0), internal: value(2), ice: value(4), fire: value(6), mystic: value(8), poison: value(10) },
          defense: { external: value(1), internal: value(3), ice: value(5), fire: value(7), mystic: value(9), poison: value(11) },
        },
      });
    }
    case 12: {
      if (value(15)) issues.add(`Hiệu ứng ${id} còn thay đổi giới hạn điểm liên kích`);
      if (!impact.values.slice(0, 15).some(Boolean)) return;
      return statusEffect(`Điều chỉnh chỉ số theo tỷ lệ ${id}`, {
        statPercentChanges: {
          attack: { external: value(0), internal: value(2), ice: value(4), fire: value(6), mystic: value(8), poison: value(10) },
          defense: { external: value(1), internal: value(3), ice: value(5), fire: value(7), mystic: value(9), poison: value(11) },
        },
        ...(impact.values.slice(12, 15).some(Boolean) && {
          resourceLimitPercentChanges: { hp: value(12), mp: value(13), rage: value(14) },
        }),
      });
    }
    case 13:
      return statusEffect(`Điều chỉnh chính xác và hội công ${id}`, {
        statChanges: { accuracy: value(0), evasion: value(1), critical: value(2), criticalDefense: value(3) },
      });
    case 15: {
      const rates = schoolAttributeRates[schoolId];
      if (!rates) return;
      const [maxHp, maxMp, attackExternal, attackInternal, defenseExternal, defenseInternal, accuracy, evasion, critical, criticalDefense] = rates;
      const [strength, constitution, spirit, intellect, dexterity] = [value(0), value(1), value(2), value(3), value(4)];
      return statusEffect(impact.nature < 0 ? "Hư Nhược" : `Tăng thuộc tính cơ bản ${id}`, {
        resourceLimitChanges: { hp: snapshotRound(constitution * maxHp / 100), mp: snapshotRound(intellect * maxMp / 100) },
        statChanges: {
          attack: { external: snapshotRound(strength * attackExternal / 100), internal: snapshotRound(spirit * attackInternal / 100) },
          defense: { external: snapshotRound(constitution * defenseExternal / 100), internal: snapshotRound(intellect * defenseInternal / 100) },
          accuracy: snapshotRound(dexterity * accuracy / 100), evasion: snapshotRound(dexterity * evasion / 100),
          critical: snapshotRound(dexterity * critical / 100), criticalDefense: snapshotRound(dexterity * criticalDefense / 100),
        },
      });
    }
    case 13:
      return statusEffect(`Điều chỉnh chính xác và hội công ${id}`, {
        statChanges: { accuracy: value(0), evasion: value(1), critical: value(2), criticalDefense: value(3) },
      });
    case 14: {
      const actionLocks: ActionGate[] = [];
      if (value(0) === 0) actionLocks.push("action1");
      if (value(1) === 0) actionLocks.push("action2");
      const moveLocked = value(2) === 0;
      const immuneToDamage = value(3) === 1;
      const stealthLevel = Math.max(0, value(5));
      const unsupported = impact.values.slice(6).some((amount) => amount !== -1 && amount !== 0);
      if (unsupported) issues.add(`Hiệu ứng ${id} còn có quy tắc biến thân hoặc giới hạn riêng`);
      const speed = value(4);
      const hasSpeedChange = !unsupported && speed !== 0 && speed !== -1;
      if (!actionLocks.length && !moveLocked && !immuneToDamage && !hasSpeedChange && !stealthLevel) return;
      const label = stealthLevel ? "Tàng hình" : immuneToDamage ? "Miễn sát thương" : actionLocks.length || moveLocked
        ? `Hạn chế hành động ${id}` : speed > 0 ? "Tăng tốc chạy" : "Cương Ngạnh";
      return statusEffect(label, {
        actionLocks, moveLocked, immuneToDamage, ...(hasSpeedChange ? { movementSpeedPercent: speed } : {}),
        ...(stealthLevel > 0 && { stealthLevel }),
      });
    }
    case 17: {
      const immunityGroups = selectorKeys(impact.values.slice(1), issues);
      if (immunityGroups.length) return statusEffect(`Miễn hiệu ứng ${id}`, { immunityGroups, immunityPriority: value(0) });
      return;
    }
    case 18: {
      const groups = selectorKeys(impact.values.slice(2), issues);
      if (groups.length && value(1) > 0) return {
        kind: "cleanse", recipient, groups, limit: value(1), maximumPriority: value(0),
      };
      return;
    }
    case 19: {
      const skillIds = skillCollections[value(1)];
      if (recipient === "player" && value(0) === -1 && skillIds && value(3) === -1) {
        return statusEffect(`Tăng uy lực nhóm chiêu ${id}`, { impactPowerModifier: { skillIds, percent: value(2) } });
      }
      issues.add(`Hiệu ứng ${id} có giới hạn lượt hoặc thời lượng chưa được mô phỏng`);
      return;
    }
    case 20:
      return statusEffect("Hồi sinh khi gục", { revival: { hpPercent: value(0), mpPercent: value(1) } });
    case 21: {
      const skillIds = skillCollections[value(1)];
      if ((value(0) === -1 || value(0) > 0) && skillIds &&
          !value(4) && !value(6) && !impact.values.slice(8, 15).some(Boolean) &&
          !impact.values.slice(16).some(Boolean)) {
        return statusEffect(value(15) ? "Phá Triền" : `Điều chỉnh uy lực và tiêu hao ${id}`, {
          ...(value(15) && { hiddenFromHud: false }),
          skillModifier: {
            skillIds, chargePercent: 0, hitChancePercent: value(2), criticalChancePercent: value(3),
            powerPercent: value(5), costPercent: value(7), channelPercent: value(15),
            ...(value(0) > 0 && { uses: value(0) }),
          },
        });
      }
      issues.add(`Hiệu ứng ${id} sửa nhóm kỹ năng ${value(1)} và cần theo dõi ${value(0)} lượt áp dụng`);
      return;
    }
    case 29:
      if (impact.values.slice(2).some((amount) => amount !== 0)) {
        issues.add(`Lá chắn ${id} còn sửa tiêu hao hoặc tụ khí`);
      }
      return statusEffect(`Lá chắn ${id}`, { absorb: { amount: value(0), percent: value(1) } });
    case 26:
      return statusEffect(`Hộ thể ${id}`, {
        ...(value(0) > 0 && value(1) > 0 && { absorb: { amount: value(0), percent: value(1) } }),
        ...(value(2) > 0 && { damageReductionPercent: value(2) }),
        ...(value(3) > 0 && value(4) > 0 && value(5) > 0 && {
          reflectDamage: { percent: value(3), chancePercent: value(4), maxAmount: value(5) },
        }),
      });
    case 35:
      return statusEffect("Thất minh", { actionLocks: ["action1", "action2"], moveLocked: true, disoriented: true });
    case 36:
      return statusEffect("Dò bẫy", { trapDetection: value(0), hiddenFromHud: false });
    case 53:
      return { kind: "resetCooldowns", recipient, exceptGroups: impact.values.slice(0, 4) };
    case 54:
      return { kind: "revive", recipient, revival: { hpPercent: value(0), mpPercent: value(1) } };
    case 59: {
      if (!impact.values.slice(0, 9).some(Boolean)) return;
      return statusEffect(`Tư thế phòng thủ ${id}`, {
        ...(value(0) && { rageGainPercent: value(0) }),
        ...(value(7) && { resourceLimitChanges: { hp: value(7) } }),
        statChanges: {
          defense: { external: value(5), internal: value(6), ice: value(1), fire: value(2), mystic: value(3), poison: value(4) },
          evasion: value(8),
        },
      });
    }
    case 60: {
      if (id === 17314) return statusEffect("Lạc Thần Đồ");
      if (recipient !== "player") {
        issues.add(`Hiệu ứng ${id} cần một nhân vật biết tấn công để kích hoạt khi đánh trúng`);
        return;
      }
      const rageGain = value(0) ? { rageGainPercent: value(0) } : {};
      const targetImpact = value(2);
      const casterImpact = value(3);
      // The client supplies the missing heal at rank 16. The snapshot retains the matching
      // rank-16 curse (16534) even though the stance now references a different ID.
      const casterBonus: CombatEffect | undefined = casterImpact === 40964
        ? { kind: "resourceChange", recipient, hp: 0, mp: 55, rage: 0 } : undefined;
      if (id === 32411) {
        const speed = constructEffect(32413, recipient, issues, schoolId, [...lineage, id]);
        return statusEffect("Nộ Hỏa Liên Trảm", {
          attackChain: Array.from({ length: 15 }, (_, index) => {
            const stage = impacts[32415 + index];
            return { percent: stage.values[0], durationMs: stage.durationMs };
          }),
          ...(speed && { onHit: { chancePercent: value(1), effects: [speed] } }),
        });
      }
      const childEffects = [
        ...(targetImpact > 0 ? [constructEffect(targetImpact === 41534 ? 16534 : targetImpact, "dummy", issues, schoolId, [...lineage, id])] : []),
        ...(casterImpact > 0 ? [casterBonus ?? constructEffect(casterImpact, recipient, issues, schoolId, [...lineage, id])] : []),
      ].filter((effect): effect is CombatEffect => effect !== undefined);
      if (!value(1) || !childEffects.length) {
        issues.add(`Hiệu ứng ${id} chưa có nhánh đánh trúng chạy được trong sân thử`);
        const stance = statusEffect(`Trạng thái thi triển ${id}`, rageGain);
        const enablesSkill = rankData.skills.some(skill => skill.schoolId === schoolId &&
          skill.clientSkillDataConditionsRaw.groups.some(([code, group]) =>
            code === "0" && stance.status.collections?.includes(group)));
        if (enablesSkill) return stance;
        return;
      }
      return statusEffect(`Kích hoạt khi đánh trúng ${id}`, {
        ...rageGain, onHit: { chancePercent: value(1), effects: childEffects },
      });
    }
    case 61:
    case 93: {
      const skillIds = skillCollections[value(0)];
      if (!skillIds) {
        issues.add(`Thiếu nhóm kỹ năng ${value(0)} của hiệu ứng ${id}`);
        return;
      }
      if (value(1) || value(3) || value(4)) issues.add(`Hiệu ứng ${id} còn điều chỉnh thời gian thi triển hoặc hồi chiêu`);
      return statusEffect(`Điều chỉnh thi triển ${id}`, {
        ...(impact.logic === 93 && value(5) && { rageGainPercent: value(5) }),
        skillModifier: {
          skillIds, chargePercent: value(2),
          hitChancePercent: impact.logic === 61 ? value(5) : 0,
          criticalChancePercent: impact.logic === 61 ? value(6) : 0,
        },
      });
    }
    case 62:
      return statusEffect("Ổn định thi triển", { ignoreDisturbance: value(0) === 1 });
    case 64:
      if (recipient === "player" && value(1) > 0 && (value(0) > 0 || value(0) === -1)) {
        return statusEffect(`Bỏ qua phòng ngự nội và ngoại công ${id}`, { ignorePhysicalDefense: true });
      }
      return;
    case 65:
      if (recipient === "player" && id === 15754) {
        return statusEffect("Thế Liên kích", {
          comboBonus: { capacity: value(0), criticalChancePercent: value(1), points: value(2) },
        });
      }
      return;
    case 66:
      if (recipient === "player") {
        return statusEffect(`Dùng Khí hấp thu sát thương ${id}`, { manaShieldPercent: value(0) });
      }
      issues.add(`Cọc Gỗ không có Khí để kích hoạt lá chắn ${id}`);
      return;
    case 68:
      // An explosion scans hostile units around the struck target. The dummy is the arena's only enemy.
      if (recipient === "dummy" && value(0) > 0 && value(1) > 0 && value(2) > 0) {
        return constructEffect(value(2), recipient, issues, schoolId, [...lineage, id]);
      }
      return;
    case 69:
      if (value(0) === -1) {
        return statusEffect(`Tăng sát thương nhận vào ${id}`, { incomingDamagePercent: value(1) });
      }
      issues.add(`Chưa mô phỏng tăng sát thương theo nhóm kỹ năng ${value(0)} của hiệu ứng ${id}`);
      return;
    case 70:
      if (id === 16604 && value(4) > 0) {
        return { kind: "drain", recipient, resource: "rage", amount: value(4), transferPercent: value(5) };
      }
      if (recipient === "dummy" && value(0) > 0) {
        const damage: CombatEffect = {
          kind: "damage", recipient, flat: value(0), flatOnly: true, schoolImpact: true,
          ...(value(1) > 0 && { healthTransferPercent: value(1) }),
        };
        if (value(2) > 0) {
          return { kind: "sequence", recipient, effects: [
            damage, { kind: "drain", recipient, resource: "mp", amount: value(2), transferPercent: value(3) },
          ] };
        }
        return damage;
      }
      return;
    case 72:
      return statusEffect("Tăng uy lực môn phái", { schoolImpactPower: true });
    case 74:
      return statusEffect("Khiêu khích", { taunt: true, statChanges: { defense: { external: value(0) } } });
    case 92: {
      const skillIds = skillCollections[value(0)];
      if (!skillIds) {
        issues.add(`Thiếu nhóm kỹ năng ${value(0)} của hiệu ứng ${id}`);
        return;
      }
      return statusEffect("Dấu Chiêu Quân Xuất Tái", {
        kind: "debuff", incomingDamagePercent: recipient === "player" ? value(2) : value(1),
        incomingDamageSkillIds: skillIds,
      });
    }
    default:
      issues.add(`Chưa mô phỏng logic hiệu ứng ${impact.logic} (${id})`);
  }
}

function isClientFreezeSkill(row: RankRow): boolean {
  const source = row.clientTemplateColumnsRaw;
  return row.skillTemplateId === 516 && row.skillDataId === 21116 && row.skillLogicId === 0 &&
    source.targetSelectLogic === "5" && source.mouseSelectionType === "1" &&
    source.factionRelation === "-1" && source.attitude === "-1" &&
    row.parameters.some(parameter => parameter.column === 25 && parameter.kind === "attackImpact" && parameter.raw === 21766) &&
    row.parameters.some(parameter => parameter.column === 31 && parameter.kind === "targetImpact" && parameter.raw === 21767);
}

function skillName(id: number, passive: boolean, effects: CombatEffect[]): string {
  if (passive) return `Bị động ${id}`;
  if (effects.some((effect) => effect.kind === "cleanse")) return `Giải hiệu ứng ${id}`;
  if (effects.some((effect) => effect.kind === "damage")) return `Công kích ${id}`;
  if (effects.some((effect) => effect.kind === "heal")) return `Hồi phục ${id}`;
  const status = effects.find((effect) => effect.kind === "status");
  if (status) return `${status.status.kind === "buff" ? "Cường hóa" : "Gây trạng thái"} ${id}`;
  return `Kỹ năng ${id}`;
}

function skillArea(source: RankRow["clientTemplateColumnsRaw"]): CombatSkill["area"] {
  // The snapshot scans from the caster for selector 4 and from the clicked X/Z for selector 7.
  const radius = Number(source.aoeRadius);
  const targetCap = Number(source.aoeTargetCap);
  const aroundCaster = source.targetSelectLogic === "4" && source.mouseSelectionType === "0";
  const aroundGround = source.targetSelectLogic === "7" && source.mouseSelectionType === "2" && Number(source.maxRange) > 0;
  if ((aroundCaster || aroundGround) && source.aoeAngle === "360"
    && Number.isFinite(radius) && radius > 0 && Number.isInteger(targetCap) && targetCap > 0) {
    return { center: aroundCaster ? "caster" : "ground", radius, angle: 360, targetCap };
  }
  return undefined;
}

function trapFor(row: RankRow, issues: Set<string>): CombatSkill["trap"] {
  const read = (kind: string) => row.parameters.find(parameter => parameter.kind === kind)?.raw;
  if (row.skillLogicId === 261 && read("detonatedTrapTypeId") === 65) {
    // IDCollections row 65 matches type 6 and class 2 (Bát Trận Đồ).
    const range = Number(row.clientTemplateColumnsRaw.aoeRadius);
    if (Number.isFinite(range) && range > 0) return { kind: "detonate", range, subtype: 2 };
  }
  if (row.skillLogicId !== 260 || read("trapTrackingBuffReference") !== 9) return;
  const trapId = read("trapDataId");
  const limit = read("maxTrapsOfSameType");
  const source = trapId === undefined ? undefined : trapSourceRows[trapId];
  if (!source || limit === undefined || limit <= 0) return;

  const effects = source.effects.flatMap(id => {
    const effect = constructEffect(id, "dummy", issues, row.schoolId);
    return effect ? [effect] : [];
  });
  if (!effects.length) return;
  const variant = (entry: typeof source.defensive) => {
    const effect = constructEffect(entry.id, "dummy", issues, row.schoolId);
    return effect ? { ...effect, chancePercent: entry.chancePercent } : undefined;
  };
  return {
    kind: "place", limit, subtype: source.subtype, lifetimeMs: source.lifetimeMs,
    intervalMs: source.intervalMs, triggerRadius: source.triggerRadius, effectRadius: source.effectRadius,
    targetCap: source.targetCap,
    activationCount: source.activationCount, triggerOnExpiry: source.triggerOnExpiry, effects,
    defensive: variant(source.defensive), offensive: variant(source.offensive),
  };
}

function specialSkillEffects(row: RankRow, issues: Set<string>): CombatEffect[] | undefined {
  const id = row.skillTemplateId;
  const fromSnapshot = (impactId: number, recipient: Recipient) => {
    const effect = constructEffect(impactId, recipient, issues, row.schoolId);
    return effect ? [effect] : [];
  };

  if (cultivationDamage[id]) {
    return fromSnapshot(cultivationDamage[id], "dummy").map(effect =>
      effect.kind === "damage" ? { ...effect, schoolImpact: undefined, cultivation: true } : effect);
  }
  if (cultivationControl[id]) {
    const impactId = cultivationControl[id];
    return [{ kind: "status", recipient: "dummy", status: {
      ...describeStatus(impactId, impacts[impactId], "Khống chế"),
      kind: "debuff", actionLocks: ["action1", "action2"], blocksSkillUse: true, moveLocked: true,
      dispellable: false, bypassImmunity: true, hiddenFromHud: false, cultivationDuration: true,
    } }];
  }

  switch (id) {
    case 334:
      return [...fromSnapshot(29983, "dummy"), { kind: "moveTarget", recipient: "dummy", mode: "pull" }];
    case 335:
      return fromSnapshot(32411, "player");
    case 353:
      return fromSnapshot(15734, "player");
    case 365:
      return [{ kind: "status", recipient: "player", status: {
        ...describeStatus(29599, impacts[29599], "Hoành Tảo Càn Khôn"),
        actionLocks: ["action1", "action2"], blocksSkillUse: true, immuneToControl: true, hiddenFromHud: false,
        intervalMs: impacts[29599].intervalMs, tickArea: { radius: 5, targetCap: 6 },
        tickEffects: [...fromSnapshot(29583, "dummy"), ...fromSnapshot(29567, "dummy")],
      } }];
    case 393:
      return fromSnapshot(16064, "player");
    case 395:
      return [
        ...fromSnapshot(29616, "dummy").map(effect => effect.kind === "damage"
          ? { ...effect, masteryBonus: { channel: "internal" as const, perLevel: 40 } } : effect),
        ...fromSnapshot(29632, "dummy").map(effect => effect.kind === "status"
          ? { ...effect, status: { ...effect.status, label: "Tê liệt", hiddenFromHud: false } } : effect),
      ];
    case 401:
      return [{ kind: "damage", recipient: "dummy", attackAdd: { internal: 697 },
        masteryBonus: { channel: "internal", perLevel: 3 } }];
    case 426:
      return [{ kind: "damage", recipient: "dummy", flat: 9301, flatOnly: true,
        masteryBonus: { channel: "flat", perLevel: 100 } }];
    case 455: {
      const blind = fromSnapshot(5617, "dummy");
      return [
        ...fromSnapshot(29466, "dummy"),
        ...fromSnapshot(29468, "dummy"),
        { kind: "status", recipient: "dummy", status: {
          ...describeStatus(29470, impacts[29470], "Nhất Nhật Táng Mệnh Tán"),
          kind: "debuff", hiddenFromHud: false,
          burst: { radius: 5, targetCap: 6, onDeath: [...fromSnapshot(29456, "dummy"), ...blind], onExpire: blind },
        } },
      ];
    }
    case 488: {
      // Script 808236 has three resistance combinations and draws the last one twice.
      const choices = [5653, 5669, 5685, 5685].map(impactId => {
        const impact = impacts[impactId];
        const channels = ["ice", "fire", "mystic", "poison"] as const;
        return {
          ...describeStatus(impactId, impact, "Giảm kháng"), kind: "debuff" as const,
          hiddenFromHud: false,
          resistanceReduction: Object.fromEntries(channels.flatMap((channel, index) =>
            impact.values[5 + index * 2] < 0 ? [[channel, -impact.values[5 + index * 2]]] : [])),
        };
      });
      return [{ kind: "randomStatus", recipient: "dummy", choices }];
    }
    case 503:
      return fromSnapshot(2345, "player");
    case 515:
      return [...fromSnapshot(29999, "dummy").map(effect => effect.kind === "status"
        ? { ...effect, status: { ...effect.status, kind: "debuff" as const, label: "Đóng băng" } } : effect),
        { kind: "moveTarget", recipient: "dummy", mode: "swap" }];
    case 516:
      return [
        ...fromSnapshot(5701, "dummy").map(effect => effect.kind === "status"
          ? { ...effect, status: { ...effect.status, label: "Đóng băng", hiddenFromHud: false } } : effect),
        ...fromSnapshot(29660, "dummy"),
      ];
    case 545:
      return [{ kind: "status", recipient: "player", status: {
        ...describeStatus(29644, impacts[29644], "Bộ Bộ Sinh Hoa"), kind: "buff", hiddenFromHud: false,
        intervalMs: impacts[29644].intervalMs,
        tickEffects: [{ kind: "placeTrap", recipient: "player", placement: {
          kind: "place", limit: 8, subtype: 10, lifetimeMs: 30_000, intervalMs: 500,
          triggerRadius: 2, effectRadius: 3, targetCap: 3, activationCount: 1, triggerOnExpiry: false,
          effects: [{ kind: "damage", recipient: "dummy", flat: 2030, flatOnly: true, noCritical: true }],
        } }],
      } }];
  }
}

function toSkill(row: RankRow): CombatSkill {
  const source = row.clientTemplateColumnsRaw;
  const timing = row.timing;
  const id = row.skillTemplateId;
  const mobility = row.skillLogicId === 15 && id >= 23 && id <= 31 ? "lightStep" : undefined;
  const approach = id === 364 && row.skillLogicId === 81;
  const teleport = row.skillLogicId === 2 && source.mouseSelectionType === "6" &&
    (id === 503 || (row.parameters.some(parameter => parameter.kind === "teleportPresentationReference" && parameter.raw === 1209) &&
    row.parameters.every(parameter => parameter.kind === "teleportPresentationReference" || parameter.raw < 0)));
  const issues = new Set<string>();
  const trap = trapFor(row, issues);
  const { unsupported, minimumComboSegments, ...conditions } = readConditions(row, issues);
  const specialEffects = specialSkillEffects(row, issues);
  const effects: CombatEffect[] = specialEffects ?? [];
  const tickEffects: CombatEffect[] = [];
  const minimumSegments = minimumComboSegments ?? (approach ? 0 : undefined);
  const comboEffects = minimumSegments === undefined ? [] : row.parameters.flatMap(parameter => {
    if (!/^comboImpact[123]$/.test(parameter.kind)) return [];
    const effect = constructEffect(parameter.raw, "dummy", issues, row.schoolId);
    return effect ? [effect] : [];
  });
  const noSegment = minimumSegments === 0 && row.parameters.find(parameter => parameter.kind === "noComboImpact");
  const withoutSegment = noSegment ? constructEffect(noSegment.raw, "dummy", issues, row.schoolId) : undefined;
  const combo = comboEffects.length === 3 && minimumSegments !== undefined
    ? { minimumSegments, effects: comboEffects, ...(withoutSegment && { withoutSegment }) } : undefined;
  const comboGain = id === 341 ? 1 : id === 355 ? 3 : undefined;
  const selfSelected = source.targetSelectLogic === "0" && source.mouseSelectionType === "0";
  const clientFreeze = isClientFreezeSkill(row);
  // The native single-unit selector can direct friendly skills to a living player.
  const selectsFriendlyTarget = !row.passive && source.targetSelectLogic === "5" && source.mouseSelectionType === "1" &&
    source.targetLifeState === "0" && source.attitude === "1" && source.factionRelation === "0" &&
    (source.targetType === "0" || source.targetType === "-1");
  const targetRule = targetRules[id] ?? (selectsFriendlyTarget ? "friendly" : undefined);
  const hostile = !mobility && !selfSelected && (source.factionRelation === "1" || clientFreeze ||
    targetRule === "opponent" || targetRule === "otherPlayer" || targetRule === "fallenAlly");
  const area = skillArea(source);
  const target = targetRule === "living" ? "either" : hostile && !area ? "dummy" : "self";
  const maxRange = area?.center === "caster" ? area.radius : Math.max(0, Number(source.maxRange));
  const intervalMs = timing.channelMsRaw > 0 ? Math.max(0, timing.attackCountOrChannelIntervalRaw) : 0;
  const npcOnly = id === 287 || id === 304 || id === 305;
  const maximumEnemyLevel = npcOnly && Number(row.clientSkillDataConditionsRaw.targetLevel) > 0
    ? Number(row.clientSkillDataConditionsRaw.targetLevel) : conditions.maximumEnemyLevel;
  let targetingUnsupported = false;
  if (!targetRule && !row.passive && !selfSelected && source.targetLifeState !== "0") {
    targetingUnsupported = true;
    issues.add("Chiêu cần mục tiêu đã chết, sân thử chưa có mục tiêu này");
  } else if (!targetRule && !row.passive && hostile && source.targetType === "0") {
    targetingUnsupported = true;
    issues.add("Chiêu cần người chơi đối địch, Cọc Gỗ là mục tiêu loại quái");
  } else if (!targetRule && !row.passive && !selfSelected && source.targetType === "1") {
    targetingUnsupported = true;
    issues.add("Chiêu cần trân thú, sân thử chưa có mục tiêu này");
  } else if (!targetRule && !row.passive && !selfSelected && ((!hostile && source.targetType === "2") ||
      (hostile && (!maxRange || !["-1", "2"].includes(source.targetType))))) {
    targetingUnsupported = true;
    issues.add("Sân thử chưa có mục tiêu phù hợp với loại và phe trong cấu hình chiêu");
  }

  if (["4", "6", "7"].includes(source.targetSelectLogic) && !area) {
    targetingUnsupported = true;
    issues.add(source.targetSelectLogic === "7" ? "Kỹ năng cần chọn điểm đất"
      : source.targetSelectLogic === "6" ? "Kỹ năng cần quét quanh mục tiêu đã chọn"
      : "Chưa xác minh vùng tác động quanh người thi triển");
  }
  if (!row.passive && !mobility && !trap && !teleport && !combo && !specialEffects && ![0, 1, 3, 4].includes(row.skillLogicId)) {
    issues.add(`Kỹ năng dùng logic thi triển riêng ${row.skillLogicId}`);
  }

  const targetImpactCount = row.skillLogicId === 4
    ? row.parameters.find(parameter => parameter.kind === "targetImpactCount")?.raw : undefined;
  for (const parameter of trap || specialEffects ? [] : row.parameters) {
    if (parameter.raw <= 0) continue;
    if (comboGain !== undefined && (parameter.raw === 813 || parameter.raw === 776)) continue;
    if (combo && /^(comboImpact[123]|noComboImpact)$/.test(parameter.kind)) continue;
    if (targetImpactCount !== undefined && parameter.kind === "targetImpactCount") continue;
    if (!executableParameters.has(parameter.kind)) {
      if (conditionalEffectParameters.has(parameter.kind)) issues.add("Kỹ năng có nhánh điều kiện riêng");
      continue;
    }
    const history = parameter.historicalImpact;
    const impact = impacts[parameter.raw];
    if (!history || !impact || impact.logic !== history.impactLogicId || impact.persistent !== history.persistent
      || impact.presentation !== history.presentationId || impact.durationMs !== history.durationMsRaw
      || impact.intervalMs !== history.tickIntervalMsRaw) {
      issues.add(`Chưa nối được hiệu ứng ${parameter.raw} với snapshot`);
      continue;
    }
    const recipient = casterParameters.has(parameter.kind) || !hostile ? "player" : "dummy";
    const chanceKind = parameter.kind === "casterImpact" ? "casterImpactChancePercent" :
      parameter.kind === "targetImpact" ? "targetImpactChancePercent" : null;
    const chancePercent = chanceKind ? row.parameters.find((candidate) => candidate.kind === chanceKind)?.raw : undefined;
    if (chancePercent === 0) continue;
    let effect = constructEffect(parameter.raw, recipient, issues, row.schoolId);
    if (!effect) continue;
    if (parameter.kind === "targetImpact" && targetImpactCount !== undefined && targetImpactCount > 1) {
      effect = { kind: "sequence", recipient, effects: [effect], times: targetImpactCount };
    }
    const phase = channelParameters.has(parameter.kind) ? tickEffects : effects;
    phase.push(chancePercent !== undefined && chancePercent >= 0 ? { ...effect, chancePercent } : effect);
  }

  const hasAction = Boolean(mobility || trap || teleport || combo) || effects.length + (intervalMs > 0 ? tickEffects.length : 0) > 0;
  const isMastery = row.passive && (row.skillLogicId === 8 || row.skillLogicId === 9);
  if (!hasAction && !row.passive && !issues.size) issues.add("Chưa có hiệu ứng chạy được trong sân thử");
  let support: CombatSkill["support"] = "unavailable";
  if (isMastery || (hasAction && !unsupported && !targetingUnsupported)) {
    support = issues.size ? "partial" : "supported";
  }
  const note = issues.size ? [...issues].join(". ") : cultivationDamage[id] || cultivationControl[id]
    ? "Dùng mốc bậc 16 của snapshot và nội suy chênh lệch Tâm pháp, Tu luyện trong sân thử"
    : simulationNotes[id];

  return {
    id, rankId: row.skillDataId, rank: 16,
    manualId: Number(source.xinFaId),
    name: mobility ? "Khinh công" : skillName(id, row.passive, effects.concat(tickEffects)),
    passive: row.passive,
    support,
    ...(source.hitRate === "100" ? { hitChancePercent: 100 } : {}),
    ...(source.criticalRate === "0" ? { criticalChancePercent: 0 } : {}),
    ...(mobility ? { mobility } : {}),
    ...(teleport ? { teleport: true } : {}),
    ...(approach ? { approach: true } : {}),
    ...(trap ? { trap } : {}),
    ...(area ? { area } : {}),
    ...(note && { note }),
    target,
    ...(Number(source.attitude) < 0 && { startsCombat: true }),
    ...(targetRule && { targetRule }),
    ...(targetRule === "living" && { friendlyEffects: [{ kind: "heal", recipient: "player", amount: 8470, masteryBonus: 40 }] }),
    ...(npcOnly && { npcOnly: true }),
    ...(combo && { combo }),
    ...(comboGain !== undefined && { comboGain }),
    cooldownMs: Math.max(0, timing.cooldownMsRaw),
    cooldownGroup: timing.cooldownGroupRaw < 0 ? null : timing.cooldownGroupRaw,
    chargeMs: Math.max(0, timing.chargeMsRaw),
    channelMs: Math.max(0, timing.channelMsRaw),
    intervalMs,
    actionMs: Math.max(0, timing.actionMsRaw),
    delayMs: Math.max(0, timing.templateDelayRaw),
    range: { min: Math.max(0, Number(source.minRange)), max: maxRange },
    presentation: {
      chargeActionGroup: row.presentation.chargeActionGroup,
      releaseActionGroup: row.presentation.releaseActionGroup,
      projectileId: row.presentation.projectileIdRaw,
      ...([3, 125].includes(row.presentation.projectileIdRaw) ? { impactOnlyProjectile: true } : {}),
      mountedRestricted: source.mountOrTransformRestriction === "1",
    },
    requiresWeapon: source.weaponRequiredFlag === "1",
    actionRestrictions: [source.controlRestriction1 === "1", source.controlRestriction2 === "1"],
    ...conditions,
    ...(maximumEnemyLevel !== undefined && { maximumEnemyLevel }),
    ...(clientFreeze && { requiredGroups: [...new Set([...(conditions.requiredGroups ?? []), "61"])] }),
    disturbance: {
      fraction: Number(source.interferenceTimePercent),
      chancePercent: Number(source.interferenceChance),
      variancePercent: Number(source.interferenceTimeVariationPercent),
    },
    effects, tickEffects,
  };
}

export function getDefaultAttackSkill(school: CombatSchool | undefined): CombatSkill | undefined {
  if (!school) return undefined;
  const firstManualId = school.manuals?.[0]?.id ?? school.skills.find(skill => (skill.manualId ?? -1) >= 0)?.manualId;
  if (firstManualId === undefined) return undefined;
  return school.skills.find(skill => skill.manualId === firstManualId && !skill.passive && !skill.mobility &&
    (skill.target === "dummy" || skill.target === "either"));
}

export function getCombatCatalog(): CombatCatalog {
  if (catalog) return catalog;
  const schools: CombatSchool[] = Object.entries(rankData.schools).map(([key, name]) => {
    const id = Number(key);
    const raw = rankData.attackTraitsRaw[key]!;
    // The snapshot normalizes the six numeric channels with 1,000,000 as the divisor.
    const traits: DamageChannels = {
      external: raw.external / 1_000_000, internal: raw.internal / 1_000_000,
      ice: raw.ice / 1_000_000, fire: raw.fire / 1_000_000,
      mystic: raw.mystic / 1_000_000, poison: raw.poison / 1_000_000,
    };
    return {
      id, name, traits, manualCount: 8,
      skills: rankData.skills.filter(row => row.schoolId === id && !advancedTemplateIds.has(row.skillTemplateId)).map(toSkill),
    };
  });
  catalog = { schools, basicSkills: [BASIC_STEALTH] };
  return catalog;
}
