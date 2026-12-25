import { isPeerRecipient, type CombatCatalog, type CombatEffect, type CombatSkill, type CombatState,
  type CombatStatus, type CombatStatusDisplay } from "@/lib/lac-duong-combat/model";
import { renderRankTooltip } from "./combat-rank-tooltip";

const ASSETS = "/assets/lac-duong-local/combat/";

type ClientText = { description: string; icon?: string };
type Manifest = {
  skills: Record<number, ClientText & { name: string; tooltip: string; manualId: number; manualRequirement: number;
    showCastName: boolean; actionType?: number }>;
  manuals: Record<number, ClientText & { schoolId: number; name: string; lastSegment: number }>;
  statuses: Record<number, ClientText & { hidden: boolean }>;
};

function iconUrl(icon?: string) {
  return icon && /^[a-zA-Z0-9_]+$/.test(icon) ? ASSETS + "icons/" + icon + ".png" : undefined;
}

export async function loadCombatClientMedia(catalog: CombatCatalog, signal: AbortSignal) {
  const response = await fetch(ASSETS + "catalog.json", { signal });
  if (!response.ok) throw new Error("Thiếu bộ tài nguyên kỹ năng trích từ client.");
  const manifest: Manifest = await response.json();
  const names = new Map(Object.values(manifest.skills).map(({ name }) => [name.toLocaleLowerCase("vi"), name]));
  const fallbackArt = new Map<number, Pick<CombatSkill, "name" | "iconUrl">>();

  function presentStatus<T extends CombatStatusDisplay["status"]>(status: T) {
    const data = status.presentationId === undefined ? undefined : manifest.statuses[status.presentationId];
    const nativeIcon = iconUrl(data?.icon);
    const fallback = fallbackArt.get(status.id);
    const image = nativeIcon ?? status.iconUrl ?? fallback?.iconUrl;
    const nativeTitle = nativeIcon ? data?.description.match(/^([^:\r\n]{1,48}):\s/)?.[1] : undefined;
    const label = nativeTitle ? names.get(nativeTitle.toLocaleLowerCase("vi")) ?? nativeTitle : fallback?.name ?? status.label;
    return {
      ...status,
      label,
      iconUrl: image,
      clientDescription: nativeIcon ? data?.description : status.clientDescription,
      hiddenFromHud: status.hiddenFromHud ?? (data?.hidden || !image),
    };
  }

  function attachStatus(status: CombatStatus, skill: Pick<CombatSkill, "name" | "iconUrl">): CombatStatus {
    const data = status.presentationId === undefined ? undefined : manifest.statuses[status.presentationId];
    if (data && !data.hidden && !data.icon && skill.iconUrl) fallbackArt.set(status.id, skill);
    const attach = (effect: CombatEffect) => attachEffect(effect, skill);
    return {
      ...presentStatus(status),
      tickEffects: status.tickEffects?.map(attach),
      ...(status.onHit && { onHit: { ...status.onHit, effects: status.onHit.effects.map(attach) } }),
      ...(status.burst && { burst: { ...status.burst,
        onDeath: status.burst.onDeath.map(attach), onExpire: status.burst.onExpire.map(attach) } }),
    };
  }

  function attachEffect(effect: CombatEffect, skill: Pick<CombatSkill, "name" | "iconUrl">): CombatEffect {
    if (effect.kind === "status") return { ...effect, status: attachStatus(effect.status, skill) };
    if (effect.kind === "randomStatus") return { ...effect, choices: effect.choices.map(status => attachStatus(status, skill)) };
    if (effect.kind === "sequence") return { ...effect, effects: effect.effects.map(child => attachEffect(child, skill)) };
    if (effect.kind === "placeTrap") return { ...effect, placement: { ...effect.placement,
      effects: effect.placement.effects.map(child => attachEffect(child, skill)) } };
    return effect;
  }

  const enriched: CombatCatalog = {
    basicSkills: catalog.basicSkills,
    schools: catalog.schools.map(school => ({
      ...school,
      manuals: Object.entries(manifest.manuals).filter(([, data]) => data.schoolId === school.id)
        .map(([id, data]) => ({ id: Number(id), name: data.name, lastSegment: data.lastSegment,
          clientDescription: data.description, iconUrl: iconUrl(data.icon) })),
      skills: school.skills.map(skill => {
        const data = manifest.skills[skill.id];
        if (!data?.name) throw new Error(`Thiếu thông tin kỹ năng ${skill.id} từ client.`);
        const { effects, tickEffects, friendlyEffects, combo } = skill;
        const art = { name: data.name, iconUrl: iconUrl(data.icon) };
        const attach = (effect: CombatEffect) => attachEffect(effect, art);
        return { ...skill, ...art, clientDescription: data.description,
          clientTooltip: renderRankTooltip(data.tooltip, skill),
          manualId: data.manualId, manualRequirement: data.manualRequirement, showCastName: data.showCastName,
          presentation: skill.presentation && { ...skill.presentation, actionType: data.actionType },
          effects: effects.map(attach), tickEffects: tickEffects.map(attach),
          ...(friendlyEffects && { friendlyEffects: friendlyEffects.map(attach) }),
          ...(combo && { combo: { ...combo, effects: combo.effects.map(attach),
            ...(combo.withoutSegment && { withoutSegment: attach(combo.withoutSegment) }) } }) };
      }),
    })),
  };

  // Combat deltas retain the same status payloads when health, movement and time change.
  const statusViews = new WeakMap<CombatState["statuses"], CombatState["statuses"]>();
  const peerBuffViews = new WeakMap<readonly CombatStatusDisplay[], CombatStatusDisplay[]>();

  function presentStatuses(entries: CombatState["statuses"]) {
    let shown = statusViews.get(entries);
    if (!shown) {
      shown = Object.fromEntries(Object.entries(entries).map(([recipient, statuses]) => [
        recipient, statuses.map(entry => ({ ...entry, status: presentStatus(entry.status) })),
      ])) as CombatState["statuses"];
      statusViews.set(entries, shown);
    }
    return shown;
  }

  function presentPeerBuffs(entries: readonly CombatStatusDisplay[]) {
    let shown = peerBuffViews.get(entries);
    if (!shown) {
      shown = entries.map(entry => ({ ...entry, status: presentStatus(entry.status) }));
      peerBuffViews.set(entries, shown);
    }
    return shown;
  }

  return {
    catalog: enriched,
    presentPeerBuffs,
    iconUrls: [...(enriched.basicSkills ?? []), ...enriched.schools.flatMap(school => [...school.skills, ...(school.manuals ?? [])])]
      .flatMap(entry => entry.iconUrl ?? []),
    presentState(state: CombatState): CombatState {
      const statuses = presentStatuses(state.statuses);
      const target = state.selectedTarget;
      const peer = isPeerRecipient(target) ? state.peers?.[target] : undefined;
      const peers = peer?.buffs ? { ...state.peers, [peer.id]: {
        ...peer, buffs: presentPeerBuffs(peer.buffs),
      } } : state.peers;
      return { ...state, statuses, peers };
    },
  };
}
