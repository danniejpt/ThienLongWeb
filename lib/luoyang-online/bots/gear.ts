import {
  applyEquipmentAction, canEquipGem, EQUIPMENT_TEMPLATES, GEM_ITEMS, initialEquipmentState, SHOP_OFFERS,
  type EquipmentAction, type EquipmentState, type PrimaryAllocation,
} from "../../../app/(game)/(lac-duong)/equipment-state";
import { getCombatCatalog } from "../../lac-duong-combat/catalog";
import type { LuoyangCharacter } from "../../luoyang-character";

/** Milestones of a character who only ever shops with KNB. Better gems and ten-star gear come from events and bosses. */
export const BOT_TIERS = [
  { name: "Tân thủ", armor: 0.45, gems: 0, mount: false, outfit: false, weaponSkin: false },
  { name: "Khá", armor: 1, gems: 1, mount: true, outfit: false, weaponSkin: false },
  { name: "Mạnh", armor: 1, gems: 2, mount: true, outfit: true, weaponSkin: false },
  { name: "Cao thủ", armor: 1, gems: 4, mount: true, outfit: true, weaponSkin: true },
] as const;

type Style = "external" | "internal";
const EXTERNAL_SCHOOLS = new Set([0, 1, 2, 7]);
const WEAPONS = [10300004, 10300004, 10300004, 10302004, 10302004, 10302004, 10304004, 10305004, 10304004];
const SOCKET_MATERIAL = 30900010;
const SUPPLIES = [31000000, 31000002];
const PURSE = { knb: 5_000_000, gold: 500_000_000 };

const gearOffers = SHOP_OFFERS.filter(offer => offer.kind === "equipment" && !offer.category).flatMap(offer => {
  const template = EQUIPMENT_TEMPLATES.get(offer.itemId);
  return template && template.equipPoint !== 0 ? [{ offer, template }] : [];
});
const gemOffers = SHOP_OFFERS.filter(offer => offer.kind === "gem");
const appearanceOffers = (category: "mount" | "outfit" | "weaponSkin") => SHOP_OFFERS.filter(offer => offer.category === category);

const pick = <Item>(items: readonly Item[], random: () => number) => items[Math.floor(random() * items.length)];

function gemScore(itemId: number, style: Style) {
  const stats = GEM_ITEMS.get(itemId)?.stats ?? {};
  const wrong = style === "external" ? "internalAttack" : "externalAttack";
  return Object.keys(stats).some(stat => stat === wrong) ? 1 : 0;
}

/** Everything a bot wears is bought and set through the same actions a player uses. */
export function outfitBot(character: LuoyangCharacter, schoolId: number, tierIndex: number, random: () => number): EquipmentState {
  const tier = BOT_TIERS[tierIndex];
  const style: Style = EXTERNAL_SCHOOLS.has(schoolId) ? "external" : "internal";
  let state = initialEquipmentState(character);
  state.character.school = getCombatCatalog().schools.find(school => school.id === schoolId)!.name;
  state.wallet = { ...state.wallet, ...PURSE };
  const act = (action: EquipmentAction) => {
    const outcome = applyEquipmentAction(state, action, { nearGemNpc: true, random, schoolId });
    if (outcome.ok) state = outcome.state;
    return outcome.ok;
  };
  const newest = (itemId: number) => [...state.bag.items, ...state.bag.materials].findLast(item => item?.itemId === itemId);

  function wear(offerId: string, itemId: number, gems: number, slot?: number) {
    if (!act({ type: "purchase", offerId })) return;
    const bought = newest(itemId);
    if (!bought) return;
    const template = EQUIPMENT_TEMPLATES.get(itemId)!;
    const families = new Set<string>();
    const fitting = gemOffers.filter(gem => canEquipGem(template.equipPoint, gem.itemId))
      .map(gem => ({ gem, order: gemScore(gem.itemId, style) + random() * 0.9 })).sort((left, right) => left.order - right.order);
    for (const { gem } of fitting) {
      const family = GEM_ITEMS.get(gem.itemId)!.family;
      if (families.size >= gems) break;
      if (families.has(family)) continue;
      if (!act({ type: "purchase", offerId: gem.id }) || !act({ type: "purchase", offerId: `knb-${SOCKET_MATERIAL}` })) break;
      if (act({ type: "socket", equipmentId: bought.id, gemId: newest(gem.itemId)!.id, materialId: newest(SOCKET_MATERIAL)?.id })) families.add(family);
    }
    act({ type: "equip", itemId: bought.id, slot });
  }

  const points = state.character.unspentPoints;
  const main = Math.floor(points * (0.45 + random() * 0.25));
  const agility = Math.floor(points * random() * 0.12);
  const allocation: PrimaryAllocation = { [style === "external" ? "strength" : "spirit"]: main, agility, vitality: points - main - agility };
  act({ type: "allocatePoints", points: allocation });

  const weapon = WEAPONS[schoolId];
  wear(`knb-${weapon}`, weapon, tier.gems);
  const bySlot = new Map<number, typeof gearOffers>();
  for (const entry of gearOffers) {
    const list = bySlot.get(entry.template.equipPoint);
    if (list) list.push(entry); else bySlot.set(entry.template.equipPoint, [entry]);
  }
  for (const [point, entries] of bySlot) {
    // Rings and charms come in pairs.
    for (const slot of point === 6 || point === 11 ? [6, 11] : point === 12 || point === 13 ? [12, 13] : [point]) {
      if (state.equipped[slot] || random() > tier.armor) continue;
      const suited = entries.filter(({ template }) => template.rollOptions[style === "external" ? "externalAttack" : "internalAttack"]);
      const { offer } = pick(suited.length ? suited : entries, random);
      wear(offer.id, offer.itemId, tier.gems, slot);
    }
  }
  for (const [wanted, category] of [[tier.mount, "mount"], [tier.outfit, "outfit"], [tier.weaponSkin, "weaponSkin"]] as const) {
    if (!wanted) continue;
    const offer = pick(appearanceOffers(category), random);
    if (offer) wear(offer.id, offer.itemId, 0);
  }
  restock(act);
  return state;
}

function restock(act: (action: EquipmentAction) => boolean) {
  for (const itemId of SUPPLIES) act({ type: "purchase", offerId: `knb-${itemId}` });
}
export const BOT_SUPPLIES = { hp: SUPPLIES[0], mp: SUPPLIES[1] };
