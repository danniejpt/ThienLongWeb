"use client";

import { useCallback, useEffect, useState, type CSSProperties, type RefObject } from "react";
import {
  isMutatedPet, PET_BOOKS_BY_ITEM, PET_GROWTH_CHECK_FEE, PET_REBIRTH_SCROLL, PET_SKILLS, PET_SPECIES, petDisplayName, petGrowthLabel,
  petResetFee, petSkillLessonFee, type PetRecord, type PetRoster,
} from "@/lib/lac-duong-pets";
import { PET_RESET_FEES } from "@/lib/lac-duong-pets/source-data";
import type { ActionResult, PetIntent } from "@/lib/luoyang-online/protocol";
import { useSkillHover } from "./combat-overlay";
import { acceptBagItemDrag, draggedBagItem } from "./equipment-panels";
import { EquipmentItemIcon, useEquipmentItemHover } from "./equipment-tooltip";
import type { BagItem } from "./equipment-state";
import { BitmapText, BitmapWords } from "./hud-font";
import { Money } from "./money";
import { NpcMenuWindow } from "./npc-menu-window";
import { NpcServiceMenu } from "./npc-service-menu";
import { PetModelPreview } from "./pet-model-preview";
import { petSkillTooltipContent } from "./pet-skill-tooltip";
import client from "./pet-npc-ui.generated.json";
import "./pet-npc-dialog.css";

const NPC = "Vân Diêu Diêu";
const ART = "/assets/lac-duong-local/pets/npc/";
const { labels, layouts } = client;
const services = ["learn", "reset", "checkGrowth"] as const;
type Service = typeof services[number];
type Layout = keyof typeof layouts;

function acceptsServiceItem(service: Service | undefined, item: BagItem | null | undefined): item is BagItem {
  if (item?.kind !== "loot" || item.locked) return false;
  return service === "learn" ? PET_BOOKS_BY_ITEM.has(item.itemId)
    : service === "reset" && item.itemId === PET_REBIRTH_SCROLL.itemId;
}

function rect(layout: Layout, widget: string): CSSProperties {
  const [left, top, width, height] = (layouts[layout].rects as Record<string, number[]>)[widget];
  return { left, top, width, height };
}

function art(layout: Layout, name: string) {
  return `url("${ART}${layout}-${name}.png")`;
}

function button(layout: Layout, widget: string, name: string): CSSProperties {
  return {
    ...rect(layout, widget),
    "--ep-button": art(layout, name + "-normal"),
    "--ep-button-hot": art(layout, name + "-hover"),
    "--ep-button-pressed": art(layout, name + "-pushed"),
    "--ep-button-disabled": art(layout, name + "-disabled"),
  } as CSSProperties;
}

function PetServiceList({ pets, selectedId, activeId, onChoose, onClose }: {
  pets: readonly PetRecord[];
  selectedId?: string;
  activeId?: string | null;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState(selectedId);
  const chosen = pets.find(pet => pet.id === choice && pet.id !== activeId);
  const title = labels.list.replace(/^#g[\da-f]{6}/i, "");
  return <NpcMenuWindow title={title}
    className="ld-pet-service-list" onClose={onClose} draggable>
    <button type="button" className="ld-pet-service-button ld-pet-service-help"
      style={{ ...rect("list", "Help"), backgroundImage: art("list", "help-normal") }}
      aria-label="Trợ giúp" aria-disabled="true" tabIndex={-1} />
    <div className="ld-pet-service-rows ld-pet-service-scroll" style={{ ...rect("list", "List"), backgroundImage: art("list", "box") }}
      aria-label={title}>
      {pets.map(pet => {
        const active = pet.id === activeId;
        return <button key={pet.id} type="button" disabled={active} aria-pressed={pet.id === chosen?.id}
          data-active={active || undefined} onClick={() => setChoice(pet.id)} onDoubleClick={() => onChoose(pet.id)}>
          <BitmapText className="ld-equip-npc-text" value={petDisplayName(pet)} />
        </button>;
      })}
    </div>
    <div className="ld-pet-service-piece" style={{ ...rect("list", "Choose_Blank"), backgroundImage: art("list", "footer") }} />
    <button type="button" className="ld-pet-service-button" style={button("list", "Choose_Button", "accept")}
      disabled={!chosen} onClick={() => { if (chosen) onChoose(chosen.id); }}>
      <BitmapText className="ld-equip-npc-text" value={labels.choose} />
    </button>
    <button type="button" className="ld-pet-service-button" style={button("list", "Refuse_Button", "cancel")} onClick={onClose}>
      <BitmapText className="ld-equip-npc-text" value={labels.cancel} />
    </button>
  </NpcMenuWindow>;
}

export function PetNpcDialog({ roster, bag, send, onOpenBag, onClose, itemUseRef }: {
  roster?: PetRoster;
  bag: readonly (BagItem | null)[];
  send: (intent: PetIntent) => Promise<ActionResult>;
  onOpenBag: () => void;
  onClose: () => void;
  itemUseRef: RefObject<((item: BagItem) => boolean) | null>;
}) {
  const [service, setService] = useState<Service>();
  const [petId, setPetId] = useState<string>();
  const [itemId, setItemId] = useState<string>();
  const [choosePet, setChoosePet] = useState(false);
  const [help, setHelp] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ service: Service; petId: string; text: string; growthResult?: boolean }>();
  const [turn, setTurn] = useState(0);
  const hover = useEquipmentItemHover();
  const skillHover = useSkillHover("right");
  const growthCheck = service === "checkGrowth";
  const activeId = roster?.activePetId;
  const ownedPets = roster?.pets ?? [];
  const pets = service === "reset" ? ownedPets.filter(entry => entry.id !== activeId && !isMutatedPet(entry)) : ownedPets;
  const pet = pets.find(entry => entry.id === petId && entry.id !== activeId);
  const storedItem = bag.find(entry => entry?.id === itemId);
  const item = acceptsServiceItem(service, storedItem) ? storedItem : undefined;
  const skill = service === "learn" && item ? PET_BOOKS_BY_ITEM.get(item.itemId) : undefined;
  const message = feedback && feedback.service === service && feedback.petId === pet?.id ? feedback : undefined;
  const layout = service === "learn" ? "learn" : "study";
  const carryLevel = pet && PET_SPECIES.get(pet.speciesId)?.carryLevel;
  const fee = growthCheck ? PET_GROWTH_CHECK_FEE : !pet ? 0 : service === "reset"
    ? item ? petResetFee(pet) : PET_RESET_FEES[carryLevel ?? 0] ?? 0
    : skill ? petSkillLessonFee(pet, skill.id) : 0;

  const placeItem = useCallback((candidate: BagItem | null | undefined) => {
    if (pending || !acceptsServiceItem(service, candidate)) return false;
    setItemId(candidate.id);
    setFeedback(undefined);
    return true;
  }, [pending, service]);

  useEffect(() => {
    if (service !== "learn" && service !== "reset") return;
    itemUseRef.current = placeItem;
    return () => {
      if (itemUseRef.current === placeItem) itemUseRef.current = null;
    };
  }, [itemUseRef, placeItem, service]);

  if (petId && !pet) {
    setPetId(undefined);
    setItemId(undefined);
    setFeedback(undefined);
    setChoosePet(true);
  }

  function back() {
    hover.clear();
    skillHover.clear();
    setService(undefined);
    setFeedback(undefined);
    setPetId(undefined);
    setItemId(undefined);
    setChoosePet(false);
    setHelp(false);
  }

  const canExecute = pet && !pending && (growthCheck ? !message?.growthResult : !!item);

  async function execute() {
    if (!canExecute || !pet || !service) return;
    const intent: PetIntent | undefined = growthCheck ? { type: service, petId: pet.id }
      : item && { type: service, petId: pet.id, itemId: item.id };
    if (!intent) return;
    setPending(true);
    hover.clear();
    try {
      const result = await send(intent);
      if (result.ok && service === "learn") {
        setItemId(undefined);
        setFeedback(undefined);
      } else if (result.ok && !growthCheck) {
        back();
      } else if (result.ok && result.pet) {
        setFeedback({ service, petId: pet.id, growthResult: true, text: petGrowthLabel(pet.speciesId, result.pet.growth) });
      } else if (result.message) {
        setFeedback({ service, petId: pet.id, text: result.message });
      }
    } finally {
      setPending(false);
    }
  }

  if (!service) return <NpcServiceMenu title={NPC} text={[labels.greeting]}
    choices={services.map(id => ({ label: labels[id], select: () => {
      setService(id);
      setChoosePet(true);
      if (id !== "checkGrowth") onOpenBag();
    } }))} onClose={onClose} />;

  const [nameLeft, nameTop, nameWidth, nameHeight] = layouts[layout].rects.Function_Frame_PetHead;
  const promptText = message?.text ?? (growthCheck ? labels.growthPrompt : service === "reset" ? labels.resetSlot : labels.slot);
  const feeUnit = fee < 100 ? "copper" : fee < 10_000 ? "silver" : "gold";

  return <div className="ld-equipment-layers ld-service-menu-layer ld-pet-npc-layer" data-equipment-panel
    data-layout={layout}>
    <NpcMenuWindow title={growthCheck ? labels.growthTitle : labels[service]} className="ld-pet-service-window" onClose={back} draggable>
      <button type="button" className="ld-pet-service-button ld-pet-service-help" style={button(layout, "Help", "help")}
        aria-label="Trợ giúp" aria-expanded={help} onClick={() => setHelp(open => !open)} />
      {help && <p className="ld-equip-help-popover" role="status">
        <BitmapWords className="ld-equip-npc-text" value={growthCheck ? labels.checkGrowth : labels.slot} />
      </p>}
      <div className="ld-pet-service-piece" style={{ ...rect(layout, "PetModel_Frame"), backgroundImage: art(layout, "model-frame") }} />
      <div className="ld-pet-service-preview" style={rect(layout, "PetModel")} data-model={!!pet || undefined}>
        <PetModelPreview speciesId={pet?.speciesId} turn={turn} />
      </div>
      <img className="ld-pet-service-piece" style={rect(layout, "Function_Frame_PetHead")}
        src="/assets/lac-duong-local/pets/ui/stage-head.png" alt="" draggable={false} />
      <button type="button" className="ld-pet-service-pick"
        style={{ left: nameLeft + nameWidth / 2, top: nameTop, minWidth: nameWidth, height: nameHeight }}
        disabled={pending} onClick={() => setChoosePet(true)} aria-label={pet ? `${labels.choose} ${petDisplayName(pet)}` : labels.choose}>
        {growthCheck && pet && <BitmapText className="ld-equip-npc-text" value={petDisplayName(pet)} />}
      </button>
      {([-1, 1] as const).map(value => <button key={value} type="button" className="ld-pet-service-button"
        style={value < 0 ? button(layout, "Model_TurnLeft", "turn-left") : button(layout, "Model_TurnRight", "turn-right")}
        aria-label={value < 0 ? "Xoay trái" : "Xoay phải"} aria-disabled={!pet}
        onPointerDown={event => {
          if (!pet || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setTurn(value);
        }}
        onPointerUp={() => setTurn(0)} onPointerCancel={() => setTurn(0)} onLostPointerCapture={() => setTurn(0)}
        onKeyDown={event => { if (pet && (event.key === " " || event.key === "Enter")) setTurn(value); }}
        onKeyUp={() => setTurn(0)} onBlur={() => setTurn(0)} />)}
      {service === "learn" && Array.from({ length: 12 }, (_, index) => {
        const id = pet?.skillIds[index];
        const position = rect(layout, "Skill" + String(index + 1).padStart(2, "0"));
        const skill = id === undefined ? undefined : PET_SKILLS.get(id);
        return skill && pet ? <button type="button" className="ld-pet-service-button ld-pet-service-slot" key={index} style={position}
          aria-label={skill.name} {...skillHover.bind(petSkillTooltipContent(skill, pet.level, pet.temperament))}>
          <img src={`/assets/lac-duong-local/pets/ui/skill-${id}.png`} alt="" draggable={false} />
        </button> : <span className="ld-pet-service-piece ld-pet-service-slot" key={index} style={position} />;
      })}
      <div className="ld-pet-service-text" style={rect(layout, "Text1")} role={message ? "status" : undefined}>
        {message?.growthResult && <BitmapWords className="ld-equip-npc-text" value={labels.growthResult} />}
        <BitmapWords className={message?.growthResult ? "ld-equip-npc-text ld-pet-service-growth-result" : "ld-equip-npc-text"}
          value={message?.growthResult ? promptText + "." : promptText} />
      </div>
      {!growthCheck && <button type="button" className="ld-pet-service-slot ld-pet-service-button"
          style={rect(layout, "Skill1")} aria-label={labels.slot} disabled={pending}
          {...(item && hover.bind<HTMLButtonElement>(`pet-service-${item.id}`, { kind: item.kind, itemId: item.itemId, item }))}
          onClick={onOpenBag} onContextMenu={event => {
            event.preventDefault();
            setItemId(undefined);
            hover.clear();
          }}
          onDragOver={acceptBagItemDrag} onDrop={event => {
            event.preventDefault();
            const drag = draggedBagItem(event);
            const candidate = drag?.tab === "items" ? bag[drag.index] : undefined;
            if (candidate && candidate.id === drag?.itemId) placeItem(candidate);
          }}>
          {item && <EquipmentItemIcon kind={item.kind} itemId={item.itemId} />}
        </button>}
      <div className="ld-pet-service-fee" data-unit={feeUnit}
        style={{ ...rect(layout, "Static3"), backgroundImage: art(layout, "fee-field") }}>
        <BitmapText className="ld-equip-npc-text" value={service === "learn" ? labels.learnFee : labels.fee} />
        {(fee > 0 || service === "learn") && <Money copper={fee} currency="jiaozi" bitmap />}
      </div>
      <div className="ld-pet-service-piece" style={{ ...rect(layout, "Blank"), backgroundImage: art(layout, "footer") }} />
      <button type="button" className="ld-pet-service-button" style={button(layout, "Accept", "accept")}
        disabled={pending || (growthCheck && !canExecute)} aria-disabled={!canExecute} onClick={() => void execute()}>
        <BitmapText className="ld-equip-npc-text" value={growthCheck ? labels.growthAccept : labels.accept} />
      </button>
      <button type="button" className="ld-pet-service-button" style={button(layout, "Cancel", "cancel")} onClick={back}>
        <BitmapText className="ld-equip-npc-text" value={labels.cancel} />
      </button>
    </NpcMenuWindow>
    {choosePet && <PetServiceList pets={pets} selectedId={pet?.id} activeId={activeId}
      onClose={() => setChoosePet(false)}
      onChoose={id => {
        if (pending || id === activeId || !pets.some(entry => entry.id === id)) return;
        if (id !== petId) setFeedback(undefined);
        setPetId(id);
        if (growthCheck) setChoosePet(false);
      }} />}
    {skillHover.tooltip}
  </div>;
}
