import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { materialCount, rollUpgradeLoot, applyEquipmentAction, getCharacterStats, initialEquipmentState, ownedTokens, restoreEquipmentState, SHOP_OFFERS, tokenMaterialCount,
  type EquipmentAction, type EquipmentState } from "../app/(game)/(lac-duong)/equipment-state";
import { TOKEN_NPC } from "../app/(game)/(lac-duong)/token-npc";
import { getCombatCatalog } from "../lib/lac-duong-combat/catalog";
import { TOKEN_COOLDOWN_KEY, TOKEN_GRADES, TOKEN_JEWEL_COLORS, TOKEN_JEWEL_COSTS, TOKEN_LINES, TOKEN_MATERIALS, TOKEN_SKILLS, TOKEN_SLOT, TOKEN_STARS,
  tokenEffectId, tokenJewelCost, tokenJewelRefund, tokenJewelValue, tokenLineValue, tokenSkillEffect, tokenSkillText, type TokenData } from "../lib/lac-duong-combat/command-token";
import { combatStatsFor, createCombatState, updateCombat } from "../lib/lac-duong-combat/engine";
import { DUMMY_POSITION, type CombatState, type CombatStatus } from "../lib/lac-duong-combat/model";
import { createSongshanState } from "../lib/lac-duong-combat/songshan";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { equipmentCombatCommand } from "../lib/luoyang-online/equipment-combat";
import { loadWorldGeometry } from "../lib/luoyang-online/geometry";
import { parseGameMessage } from "../lib/luoyang-online/protocol";
import { initialWorld, START_POSITION } from "../lib/luoyang-online/state";
import { GameWorld } from "../lib/luoyang-online/world";

const avatar = { ...defaultLuoyangAppearance("male"), name: "Bá Vương" };
const catalog = getCombatCatalog();
const STRIKE = catalog.schools[0].skills.find(skill => skill.target === "dummy" && !skill.cost.rage && !skill.area &&
  skill.effects.some(effect => effect.kind === "damage"))!.id;

/** One character who keeps the outcome of each accepted action. */
function player(random = () => 0.999) {
  const made = { state: initialEquipmentState(avatar) };
  made.state.wallet = { knb: 50_000_000, gold: 5_000_000_000 };
  const act = (action: EquipmentAction, near = true) => {
    const outcome = applyEquipmentAction(made.state, action, { nearTokenNpc: near, nearGemNpc: true, random, schoolId: 0 });
    if (outcome.ok) made.state = outcome.state;
    return outcome;
  };
  const buy = (material: keyof typeof TOKEN_MATERIALS, quantity: number) => {
    const { itemId } = TOKEN_MATERIALS[material];
    assert.ok(act(material === "star" ? { type: "pickupLoot", item: { kind: "material", itemId, quantity } } : { type: "purchase", offerId: `knb-${itemId}`, quantity }).ok);
  };
  return { made, act, buy, token: () => ownedTokens(made.state)[0] };
}

function overlord() {
  const one = player();
  assert.ok(one.act({ type: "tokenClaim" }).ok);
  const itemId = one.token().id;
  for (let grade = 1; grade < 5; grade++) assert.ok(one.act({ type: "tokenUpgrade", itemId }).ok);
  return { ...one, itemId };
}

test("the tables match the recorded tooltips", () => {
  assert.equal(tokenLineValue("criticalAttack", 6), 7);
  assert.equal(tokenLineValue("internalAttackPercent", 6), 6);
  assert.equal(tokenLineValue("mysticResistanceReduction", 6), 22);
  assert.equal(tokenJewelValue({ id: "maxHp", level: 40 }), 10259);
  assert.equal(tokenJewelValue({ id: "mysticAttack", level: 29 }), 109);
  assert.equal(tokenJewelValue({ id: "poisonResistance", level: 20 }), 23);
  assert.equal(tokenJewelValue({ id: "evasion", level: 1 }), 42);
  assert.deepEqual([TOKEN_JEWEL_COSTS.length, TOKEN_JEWEL_COSTS[0], TOKEN_JEWEL_COSTS[9], TOKEN_JEWEL_COSTS[47], TOKEN_JEWEL_COSTS[48]], [49, 6, 12, 126, 142]);
  assert.deepEqual([2, 5, 20, 40, 49, 50].map(tokenJewelRefund), [6, 25, 240, 1326, 2328, 2454]);
  assert.equal(Object.values(TOKEN_LINES).reduce((sum, { weight }) => sum + weight, 0), 10_000);
});

test("a token is claimed once, worn at once, and climbs all five grades", () => {
  const { made, act, token } = player();
  assert.equal(act({ type: "tokenClaim" }, false).ok, false, "far from the NPC");
  const { knb } = made.state.wallet;
  assert.ok(act({ type: "tokenClaim" }).ok);
  assert.equal(made.state.equipped[TOKEN_SLOT]?.itemId, TOKEN_GRADES[1].itemId);
  assert.equal(made.state.wallet.knb, knb - 1_000);
  assert.equal(act({ type: "tokenClaim" }).ok, false);
  const itemId = token().id;
  const bare = getCharacterStats(initialEquipmentState(avatar), 0).accuracy;
  for (const grade of [2, 3, 4, 5] as const) {
    assert.ok(act({ type: "tokenUpgrade", itemId }).ok);
    const { itemId: template, token: { jewels, lines } } = token();
    assert.deepEqual([template, jewels.length, lines.length], [TOKEN_GRADES[grade].itemId, TOKEN_GRADES[grade].jewels, TOKEN_GRADES[grade].lines]);
    assert.equal(getCharacterStats(made.state, 0).accuracy, bare + TOKEN_GRADES[grade].accuracy);
  }
  assert.equal(act({ type: "tokenUpgrade", itemId }).ok, false);
  assert.ok(act({ type: "unequip", slot: TOKEN_SLOT }).ok);
  assert.ok(act({ type: "equip", itemId }).ok);
});

test("stars stop at the first success and are certain after enough failures", () => {
  const { made, act, buy, token } = player();
  act({ type: "tokenClaim" });
  const itemId = token().id;
  assert.equal(act({ type: "tokenStar", itemId, tries: 1 }).ok, false, "no materials yet");
  buy("star", 9_999);
  const { gold } = made.state.wallet;
  assert.ok(act({ type: "tokenStar", itemId, tries: 50 }).ok);
  assert.deepEqual([token().token.stars, token().token.fails], [2, 0]);
  assert.equal(tokenMaterialCount(made.state, "star"), 9_999 - TOKEN_STARS[1].sure);
  assert.equal(made.state.wallet.gold, gold - 5 * 20_000);
  let tries = TOKEN_STARS[1].sure;
  for (let guard = 0; token().token.stars < 8 && guard < 100; guard++) assert.ok(act({ type: "tokenStar", itemId, tries: 50 }).ok);
  tries += [2, 3, 4, 5, 6, 7].reduce((sum, star) => sum + TOKEN_STARS[star as 2].sure, 0);
  assert.equal(token().token.stars, 8);
  assert.equal(tokenMaterialCount(made.state, "star"), 9_999 - tries);
  assert.equal(act({ type: "tokenStar", itemId, tries: 1 }).ok, false);

  const lucky = player(() => 0);
  lucky.act({ type: "tokenClaim" });
  lucky.buy("star", 1);
  assert.ok(lucky.act({ type: "tokenStar", itemId: lucky.token().id, tries: 50 }).ok);
  assert.deepEqual([lucky.token().token.stars, tokenMaterialCount(lucky.made.state, "star")], [2, 0]);
});

test("reforging changes only the picked lines and charges for each", () => {
  const { made, act, buy, token, itemId } = overlord();
  buy("reforge", 10);
  assert.ok(act({ type: "tokenReforge", itemId, lines: [0, 2] }).ok);
  assert.deepEqual(token().token.lines.map(line => line !== null), [true, false, true]);
  assert.equal(tokenMaterialCount(made.state, "reforge"), 8);
  for (const lines of [[], [0, 0], [3], [-1], [0.5]]) assert.equal(act({ type: "tokenReforge", itemId, lines }).ok, false, JSON.stringify(lines));
});

test("jewels are set one per colour, raised, broken and replaced", () => {
  const { made, act, buy, token, itemId } = overlord();
  const before = getCharacterStats(made.state, 0);
  assert.ok(act({ type: "tokenJewel", itemId, slot: 0, jewel: "strength" }).ok);
  assert.equal(act({ type: "tokenJewel", itemId, slot: 1, jewel: "maxHp" }).ok, false, "a second red jewel");
  assert.equal(act({ type: "tokenJewel", itemId, slot: 1, jewel: "toString" }).ok, false);
  assert.equal(act({ type: "tokenJewel", itemId, slot: 4, jewel: "iceAttack" }).ok, false);
  assert.ok(act({ type: "tokenJewel", itemId, slot: 1, jewel: "iceAttack" }).ok);
  assert.equal(act({ type: "tokenJewelUp", itemId, slot: 0, levels: 1 }).ok, false, "no stones");
  buy("jewel", tokenJewelCost(1, 49));
  assert.ok(act({ type: "tokenJewelUp", itemId, slot: 0, levels: 49 }).ok);
  assert.equal(tokenMaterialCount(made.state, "jewel"), 0);
  assert.equal(act({ type: "tokenJewelUp", itemId, slot: 0, levels: 1 }).ok, false);
  const after = getCharacterStats(made.state, 0);
  assert.equal(after.strength, before.strength + 139);
  assert.ok(after.externalAttack > before.externalAttack, "strength from a jewel becomes attack");
  assert.equal(act({ type: "tokenJewel", itemId, slot: 0, jewel: "maxHp" }).ok, false, "break it first");
  assert.ok(act({ type: "tokenShatter", itemId, slot: 0 }).ok);
  assert.equal(tokenMaterialCount(made.state, "jewel"), 2_454);
  assert.equal(act({ type: "tokenShatter", itemId, slot: 0 }).ok, false);
  assert.ok(act({ type: "tokenJewel", itemId, slot: 0, jewel: "maxHp" }).ok);
  assert.deepEqual(token().token.jewels[0], { id: "maxHp", level: 1 });
});

test("only the top grade uses a skill, and the later ones are learned first", () => {
  const low = player();
  low.act({ type: "tokenClaim" });
  assert.equal(low.act({ type: "tokenSkill", itemId: low.token().id, skill: 1 }).ok, false);
  const { act, token, itemId, made } = overlord();
  assert.ok(act({ type: "tokenSkill", itemId, skill: 6 }).ok);
  assert.equal(act({ type: "tokenSkill", itemId, skill: 7 }).ok, false);
  assert.equal(act({ type: "tokenLearn", skill: 6 }).ok, false);
  for (const missing of [0, 12, 14, 18, 25]) assert.equal(act({ type: "tokenLearn", skill: missing }).ok, false);
  assert.ok(act({ type: "tokenLearn", skill: 7 }).ok);
  assert.ok(act({ type: "tokenSkill", itemId, skill: 7 }).ok);
  assert.deepEqual([token().token.skill, made.state.tokenSkills], [7, [7]]);
});

test("a finished token survives a save, and a forged one does not load", () => {
  const { made, act, buy, itemId } = overlord();
  buy("reforge", 3);
  act({ type: "tokenReforge", itemId, lines: [0, 1, 2] });
  act({ type: "tokenJewel", itemId, slot: 3, jewel: "evasion" });
  act({ type: "tokenLearn", skill: 24 });
  act({ type: "tokenSkill", itemId, skill: 24 });
  assert.deepEqual(restoreEquipmentState(JSON.stringify(made.state)), made.state);
  const forge = (change: (token: TokenData, state: EquipmentState) => void) => {
    const copy = structuredClone(made.state);
    change(copy.equipped[TOKEN_SLOT]!.token!, copy);
    return restoreEquipmentState(JSON.stringify(copy)).equipped[TOKEN_SLOT];
  };
  assert.ok(forge(() => {}));
  assert.equal(forge(token => { token.stars = 9 as 8; }), undefined);
  assert.equal(forge(token => { token.fails = 5; }), undefined);
  assert.equal(forge(token => { token.jewels[0] = { id: "accuracy", level: 1 }; }), undefined, "two yellow jewels");
  assert.equal(forge(token => { token.jewels[3]!.level = 51; }), undefined);
  assert.equal(forge(token => { token.lines.push("maxHp"); }), undefined);
  assert.equal(forge(token => { token.skill = 12; }), undefined);
  assert.equal(forge((_, state) => { state.tokenSkills = [1]; }), undefined);
  assert.equal(forge((_, state) => { delete state.equipped[TOKEN_SLOT]!.token; }), undefined);
});

function fight(skill: number, stars: TokenData["stars"], seconds: number, each?: (state: CombatState) => void) {
  const { made, act, itemId } = overlord();
  if (skill > 6) act({ type: "tokenLearn", skill });
  assert.ok(act({ type: "tokenSkill", itemId, skill }).ok);
  made.state.equipped[TOKEN_SLOT]!.token!.stars = stars;
  let now = 1_800_000_000_000;
  let state: CombatState = { ...createCombatState(now), schoolId: 0, randomSeed: 7 };
  const run = (command: Parameters<typeof updateCombat>[1]) => { state = updateCombat(state, command, catalog, now); };
  run({ ...equipmentCombatCommand(made.state, 0, true), armed: true });
  run({ type: "selectTarget", selected: true, target: "dummy" });
  state.position = { x: DUMMY_POSITION.x + 1, z: DUMMY_POSITION.z };
  const seen = new Map<number, CombatStatus>();
  const starts: number[] = [];
  let ready = 0;
  for (let step = 0; step < seconds * 5; step++) {
    now += 200;
    state.player.mp = state.player.maxMp;
    run({ type: "advance" });
    if (step % 5 === 0) run({ type: "cast", skillId: STRIKE });
    for (const list of [state.statuses.dummy, state.statuses.player]) for (const { status } of list) if (status.id >= 7_000_000) seen.set(status.id, status);
    if ((state.cooldowns[TOKEN_COOLDOWN_KEY] ?? 0) > ready) { ready = state.cooldowns[TOKEN_COOLDOWN_KEY]; starts.push(now); }
    each?.(state);
  }
  return { state, seen, starts, run: (command: Parameters<typeof updateCombat>[1]) => { run(command); return state; } };
}

test("every skill goes off in a fight, never inside its cooldown", () => {
  for (const { id, name } of TOKEN_SKILLS.values()) {
    const { seen, starts } = fight(id, 8, 240);
    assert.ok(starts.length > 1, name);
    const { cooldownMs } = tokenSkillEffect(tokenEffectId({ skill: id, stars: 8 })!)!;
    for (let index = 1; index < starts.length; index++) assert.ok(starts[index] - starts[index - 1] >= cooldownMs, name);
    assert.ok(seen.size > 0, name);
    for (const { iconUrl } of seen.values()) assert.ok(iconUrl && existsSync(new URL("../public" + iconUrl, import.meta.url)), name);
    assert.ok(tokenSkillText(id, 1).includes("21%"));
  }
});

test("the new kinds of status do what they say", () => {
  const { state, run } = fight(1, 1, 1);
  const status = (rest: Partial<CombatStatus>, kind: CombatStatus["kind"] = "buff"): CombatStatus => ({ id: 1, label: "Thử", kind, durationMs: 60_000, ...rest });
  const plain = structuredClone(state);
  plain.statuses.player = [];
  plain.player.stats.attack = { external: 100, internal: 100, ice: 10, fire: 20, mystic: 30, poison: 40 };
  const under = (value: CombatStatus) => updateCombat(plain, { type: "applyStatus", recipient: "player", status: value }, catalog, plain.now);
  assert.deepEqual(combatStatsFor(under(status({ convertElements: "mystic" })), "player").attack, { external: 100, internal: 100, ice: 0, fire: 0, mystic: 100, poison: 0 });
  const { accuracy, evasion } = combatStatsFor(plain, "player");
  assert.equal(combatStatsFor(under(status({ accuracyPercent: -10 }, "debuff")), "player").accuracy, accuracy - Math.round(accuracy / 10));
  assert.equal(combatStatsFor(under(status({ evasionPercent: 10 })), "player").evasion, evasion + Math.round(evasion / 10));
  assert.deepEqual(combatStatsFor(under(status({ immuneChannels: ["fire"] })), "player").immune, ["fire"]);
  assert.ok(run({ type: "advance" }));
  let used = 0;
  fight(23, 8, 240, ({ statuses }) => { used = Math.max(used, 2 - (statuses.player.find(({ status: { criticalHits } }) => criticalHits)?.remainingSkillUses ?? 2)); });
  assert.equal(used, 1, "the first sure hit is spent and the second ends the effect");
});

test("tokens come only from the NPC, and the star material only from bosses and events", () => {
  const tokens = new Set(Object.values(TOKEN_GRADES).map(({ itemId }) => itemId));
  assert.ok(!SHOP_OFFERS.some(({ itemId }) => tokens.has(itemId)));
  const { star, reforge, jewel } = TOKEN_MATERIALS;
  for (const { itemId } of [reforge, jewel]) assert.equal(SHOP_OFFERS.find(offer => offer.itemId === itemId)?.category, "token");
  assert.ok(!SHOP_OFFERS.some(({ itemId }) => itemId === star.itemId));
  const { made, act } = player();
  assert.equal(act({ type: "purchase", offerId: `knb-${star.itemId}` }).ok, false);
  let turn = 0;
  const drops = Array.from({ length: 200 }, () => rollUpgradeLoot(() => (turn++ % 200) / 200));
  const drop = drops.find(({ itemId }) => itemId === star.itemId)!;
  assert.ok(act({ type: "pickupLoot", item: drop }).ok);
  assert.equal(materialCount(made.state, star), drop.quantity);
  const icons = [...Object.values(TOKEN_GRADES), ...Object.values(TOKEN_JEWEL_COLORS), ...Object.values(TOKEN_MATERIALS), ...TOKEN_SKILLS.values()];
  for (const { icon } of icons) assert.ok(existsSync(new URL(`../public/assets/lac-duong-local/equipment-icons/${icon}.png`, import.meta.url)), icon);
});

test("the server accepts token requests only beside the NPC, and only well-formed ones", async () => {
  const geometry = await loadWorldGeometry();
  const { luoyang } = geometry.maps;
  assert.ok(luoyang.canStand(TOKEN_NPC.point) && luoyang.playerRoute(START_POSITION, TOKEN_NPC.point).length);
  const enter = (position: { x: number; z: number }) => {
    const made = initialWorld(avatar, 1_800_000_000_000);
    made.state.combat.schoolId = 0;
    made.state.combat.position = position;
    return new GameWorld(made.state, made.equipment, geometry, Math.random, { playerId: "a", songshan: createSongshanState(), songshanGeneration: "test" }, avatar);
  };
  const claim = { type: "equipment", intent: { type: "tokenClaim" } } as const;
  assert.equal(enter({ x: 220, z: 295 }).perform(claim).ok, false);
  const near = enter({ x: TOKEN_NPC.point.x, z: TOKEN_NPC.point.z + 2 });
  assert.ok(near.perform(claim).ok);
  assert.ok(near.equipment.equipped[TOKEN_SLOT]?.token);
  const message = (intent: object) => parseGameMessage({ type: "action", seq: 1, id: "00000000-0000-4000-8000-000000000001", action: { type: "equipment", intent } });
  assert.ok(message({ type: "tokenStar", itemId: "item-1", tries: 50 }));
  assert.ok(message({ type: "tokenReforge", itemId: "item-1", lines: [0, 1, 2] }));
  assert.ok(message({ type: "purchase", offerId: "knb-1", quantity: 9_999 }));
  assert.equal(message({ type: "tokenClaim", stars: 8 }), null);
  assert.equal(message({ type: "tokenStar", itemId: "item-1", tries: 51 }), null);
  assert.equal(message({ type: "tokenReforge", itemId: "item-1", lines: [0, 1, 2, 0] }), null);
  assert.equal(message({ type: "tokenJewel", itemId: "item-1", slot: 4, jewel: "maxHp" }), null);
});
