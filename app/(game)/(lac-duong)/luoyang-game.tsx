"use client";

import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type DragEvent, type MouseEvent, type SyntheticEvent } from "react";
import { HOA_DANG_CENTER, HOA_DANG_HAMMER, HOA_DANG_ITEM, HOA_DANG_PROTECTION, HOA_DANG_REACH, isHoaDangItem,
  type HoaDangBag, type HoaDangIntent, type HoaDangPlayerView } from "@/lib/hoa-dang";
import { combatStatsFor, cooldownEndsAt } from "@/lib/lac-duong-combat/engine";
import { findCombatSkill, isPeerRecipient, isPetRecipient, SHORTCUT_KEYS, type PetRecipient } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS, recoveryCooldownKey } from "@/lib/lac-duong-combat/recovery-items";
import { BASIC_SHORTCUT_PROFILE, fillShortcuts, keyboardSlot } from "@/lib/lac-duong-combat/shortcuts";
import type { SongshanBag } from "@/lib/lac-duong-combat/songshan";
import { PET_SHOP_ITEMS, PET_SKILLS, petXpToNext, type PetInspection, type PetRoster } from "@/lib/lac-duong-pets";
import { APPEARANCE_SERVICE_NPCS, type AppearanceServiceChoice } from "@/lib/luoyang-appearance-services";
import { LUOYANG_PATH, luoyangPortrait, type LuoyangAppearance, type LuoyangCharacter } from "@/lib/luoyang-character";
import { appearanceServiceAtNpc, PHARMACY_NPC_ID, VAN_DIEU_DIEU_NPC_ID, type ServiceNpcId } from "@/lib/luoyang-npc-services";
import { ELEMENTAL_MEDICINE_GROUP, NPC_PHARMACY_MENU } from "@/lib/npc-pharmacy";
import { SECRET_FOOD_GROUP, SECRET_MEDICINE_GROUP } from "@/lib/secret-provisions";
import type { ChatRequest } from "@/lib/luoyang-online/chat";
import type { ActionResult, EquipmentIntent, GameAction, PetIntent, WorldView } from "@/lib/luoyang-online/protocol";
import { INITIAL_AUTO_SETTINGS, type AutoRongVietSettings } from "./auto-rong-viet";
import { AutoRongVietDialog } from "./auto-rong-viet-dialog";
import { AutoRongVietVoucherDialog } from "./auto-rong-viet-voucher-dialog";
import { AppearanceServiceDialog } from "./appearance-service-dialog";
import { BossKillBanner, useBossKillAnnouncements } from "./boss-kill-announcement";
import { CharacterPreview } from "./character-preview";
import { ChatPanel } from "./chat-panel";
import { ChatSpeech, useWorldChat } from "./chat-speech";
import { disposeClientAssets, loadClientAssets, mapX, mapZ, type CityLayout, type ClientAssets } from "./client-assets";
import { SECT_TRAINER_NAME } from "./combat-entities";
import { DuelPanel } from "./duel-panel";
import { CombatHotbarSlot, CombatOverlay, CombatSchoolDialog, readShortcutDrag, SHORTCUT_MIME, SkillBook } from "./combat-overlay";
import { createCityCombatSession } from "./combat-session";
import "./combat-cursors.css";
import { dismissTopLayer, frontDialogDismissal, raiseDialogWindow } from "./dialog-escape";
import { DisplaySettingsDialog } from "./display-settings-dialog";
import { equipmentAppearance } from "./equipment-appearance";
import {
  changeEquipmentGemWindow, closeEquipmentWindow, initialEquipmentDesktop, openEquipmentGemWindow, openEquipmentWindow,
  toggleEquipmentWindow,
} from "./equipment-desktop";
import { acceptBagItemDrag, draggedBagItem, EquipmentPanels, type EquipmentWindow, type GemWindow, type PendingDiscard } from "./equipment-panels";
import { EQUIPMENT_TEMPLATES, getBagItemName, getCharacterStats, getRecoveryItem, initialEquipmentState,
  type BagItem, type EquipmentAction, type EquipmentState } from "./equipment-state";
import { EquipmentTooltipScope, inventoryIconUrls } from "./equipment-tooltip";
import { EntryLoading } from "./entry-loading";
import type { WindowPoint } from "./equipment-window-layout";
import { TOUCH_DEVICE_MEDIA } from "./game-device";
import { GAME_CLOCK_STORAGE_KEY, GAME_START_HOUR } from "./game-time";
import {
  defaultDisplaySettings, GRAPHICS_STORAGE_KEY, restoreDisplaySettings, serializeDisplaySettings, type DisplaySettings,
} from "./graphics-settings";
import { createHudImages, loadHudInterface, preloadHudArtwork } from "./hud-assets";
import { BitmapWords, HudFontProvider } from "./hud-font";
import { HoaDangWindows, useHoaDangScene, type HoaniniPage } from "./hoa-dang-ui";
import type { HoaDangTarget } from "./hoa-dang-world";
import { HudMessages, useHudMessages } from "./hud-messages";
import { GAME_MAPS, isBattleMap, type GameMapId } from "./game-maps";
import { useItemDrag } from "./item-drag";
import { quoteTreatment } from "./long-ba-thien";
import { LootWindow } from "./loot-window";
import { NativeAction } from "./native-action";
import { NativeTop } from "./native-top";
import { GuideDialog } from "./guide-dialog";
import { NativeTooltips } from "./native-tooltip";
import { WEAPON_SKIN_SLOT } from "./shop-appearance";
import { NpcPharmacyPanel } from "./npc-pharmacy-panel";
import { NpcServiceMenu } from "./npc-service-menu";
import { PetNpcDialog } from "./pet-npc-dialog";
import { PetInspectMenu, PetPanel } from "./pet-panel";
import type { MapPoint } from "./navigation";
import { ReliveFade } from "./relive-fade";
import { HealerPanel, RelivePanel, ThienTuDialog, ThienTuRanking } from "./relive-panels";
import { ThienTuVictoryDialog } from "./thien-tu-victory-dialog";
import { SoundSettingsDialog } from "./sound-settings-dialog";
import type { ThienTuSpeech } from "./thien-tu-speech";
import { VanVuongDialog } from "./van-vuong-dialog";
import { PhoenixDialog, PhoenixPanel, phoenixMarkers } from "./phoenix-panel";
import { TongLieuDialog, tongLieuMarkers, TongLieuPanel } from "./tonglieu-panel";
import { StarterDialog } from "./starter-dialog";
import { HiddenWeaponDialog } from "./hidden-weapon-dialog";
import { TattooDialog } from "./tattoo-dialog";
import { EngravingDialog } from "./engraving-dialog";
import type { ForgeService } from "./forge-npcs";
import { RefineDialog } from "./refine-dialog";
import { SoulDialog } from "./soul-dialog";
import { isSoulSkill, soulSkillLevel } from "@/lib/lac-duong-combat/martial-soul";
import { TokenDialog } from "./token-dialog";
import { WarDialog, WarPanel } from "./war-panel";
import { startWorld, type HuntSpeech } from "./world";
import { useGameAudio } from "./use-game-audio";
import type { DuelView } from "@/lib/luoyang-online/duel";
import type { GuildId, WarIntent, WarView } from "@/lib/luoyang-online/guilds";
import type { PhoenixIntent, PhoenixView } from "@/lib/luoyang-online/phoenix";
import type { TongLieuIntent, TongLieuView } from "@/lib/luoyang-online/tonglieu";
import { gameMessage, openGameConnection, type ClientPresence, type OnlineGameConnection } from "./online-client";
import "./creature-board.css";

const FORGE_DIALOGS = { refine: RefineDialog, engraving: EngravingDialog, soul: SoulDialog } satisfies Record<ForgeService, unknown>;
const MAP_LOAD_ATTEMPTS = 3;
const NATIVE_HUD_WIDTH = 1024;
const NATIVE_HUD_HEIGHT = 600;
const CLOSED_WINDOWS = {};
const TEXT_INPUT_TYPES = new Set(["text", "search", "number", "email", "password", "tel", "url"]);

function isEditing(element: HTMLElement) {
  return element.isContentEditable || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement ||
    (element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type));
}

function clearControlFocus(root: HTMLElement) {
  const focused = root.ownerDocument.activeElement;
  if (focused instanceof HTMLElement && root.contains(focused) && !(focused instanceof HTMLDialogElement) &&
      !isEditing(focused)) focused.blur();
}

function clockStart() {
  const now = Date.now();
  try {
    const stored = Number(localStorage.getItem(GAME_CLOCK_STORAGE_KEY));
    if (Number.isSafeInteger(stored) && stored > 0 && stored <= now) return stored;
    localStorage.setItem(GAME_CLOCK_STORAGE_KEY, String(now));
  } catch {
    // The clock can still run for the current visit.
  }
  return now;
}

export default function LuoyangGame({ profile, gameUrl }: { profile: LuoyangCharacter; gameUrl: string }) {
  const [mobile] = useState(() => typeof window !== "undefined" && window.matchMedia(TOUCH_DEVICE_MEDIA).matches);
  const deviceQuality = mobile ? "low" : "medium";
  const game = useRef<HTMLElement>(null);
  const { audio, soundSettings, applySoundSettings } = useGameAudio();
  const [soundOpen, setSoundOpen] = useState(false);
  const itemDrag = useItemDrag(game);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reliveFadeId = useId();
  const hud = useRef<HTMLDivElement>(null);
  const playerLabel = useRef<HTMLSpanElement>(null);
  const speechAnchor = useRef<HTMLDivElement>(null);
  const huntSpeechAnchor = useRef<HTMLDivElement>(null);
  const hoaniniCooldown = useRef({ nextAt: -Infinity });
  const mapLayer = useRef<HTMLDivElement>(null);
  const petServiceItemUse = useRef<((item: BagItem) => boolean) | null>(null);
  const world = useRef<ReturnType<typeof startWorld> | null>(null);
  const connection = useRef<OnlineGameConnection | null>(null);
  const connectionPaused = useRef(false);
  const live = useRef<WorldView | undefined>(undefined);
  const nearbyPlayers = useRef<ClientPresence | undefined>(undefined);
  const sendCombat = useRef<(action: GameAction) => Promise<ActionResult>>(
    async () => ({ ok: false, code: "connection_lost" }));
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [reconnecting, setReconnecting] = useState(false);
  const [reconnectNotice, setReconnectNotice] = useState(false);
  const [hudImages] = useState(createHudImages);
  const [hudInterface, setHudInterface] = useState<Awaited<ReturnType<typeof loadHudInterface>>>({ font: null, labels: undefined });
  const [equipmentMounted, setEquipmentMounted] = useState(false);
  const [entryStep, setEntryStep] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [layout, setLayout] = useState<CityLayout | null>(null);
  const [mapId, setMapId] = useState<GameMapId>("luoyang");
  const currentMap = useRef<GameMapId>("luoyang");
  const [travelling, setTravelling] = useState<GameMapId | null>(null);
  const [loot, setLoot] = useState<readonly SongshanBag[] | null>(null);
  const [hoaDangLoot, setHoaDangLoot] = useState<HoaDangBag>();
  const activeHoaDangLoot = useRef<HoaDangBag | undefined>(undefined);
  const [collecting, setCollecting] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapCoordinates, setMapCoordinates] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [display, setDisplay] = useState(defaultDisplaySettings);
  const activeDisplay = useRef(display);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [autoOpen, setAutoOpen] = useState(false);
  const autoDialogPosition = useRef<WindowPoint>(null);
  const [autoSettings, setAutoSettings] = useState(INITIAL_AUTO_SETTINGS);
  const activeAutoSettings = useRef(autoSettings);
  const startedAt = useRef<number | null>(null);
  const [gameHour, setGameHour] = useState(GAME_START_HOUR);
  const [equipmentState, setEquipmentState] = useState(() => initialEquipmentState(profile));
  const currentEquipment = useRef(equipmentState);
  const [appearance, setAppearance] = useState<LuoyangAppearance>(profile);
  const currentAppearance = useRef<LuoyangAppearance>(profile);
  const [previewAppearance, setPreviewAppearance] = useState<LuoyangAppearance>();
  const [serviceNpc, setServiceNpc] = useState<{ id: ServiceNpcId; page: "menu" | "intro" | "service" }>();
  const [servicePending, setServicePending] = useState(false);
  const pendingService = useRef(false);
  const [pharmacySellMode, setPharmacySellMode] = useState(false);
  const [desktop, setDesktop] = useState(initialEquipmentDesktop);
  const { windows, openingOrder } = desktop;
  const [characterPreviewOpened, setCharacterPreviewOpened] = useState(false);
  const characterOpen = !!windows.character;
  useEffect(() => {
    if (characterOpen && !mobile) setCharacterPreviewOpened(true);
  }, [characterOpen, mobile]);
  const [discard, setDiscard] = useState<PendingDiscard | null>(null);
  const [voucherId, setVoucherId] = useState<string>();
  const [petRoster, setPetRoster] = useState<PetRoster>();
  const [petOpen, setPetOpen] = useState(false);
  const [selectedPetId, setSelectedPetId] = useState<string>();
  const [petInspection, setPetInspection] = useState<PetInspection>();
  const [petInspectMenu, setPetInspectMenu] = useState<{ target: PetRecipient; x: number; y: number }>();
  const [petGroundSkillId, setPetGroundSkillId] = useState<number>();
  const petInspectionRequest = useRef(0);
  const petFoodAvailable = useMemo(() => equipmentState.bag.items.some(item => item?.kind === "loot" &&
    !item.locked && PET_SHOP_ITEMS.get(item.itemId)?.kind === "food"), [equipmentState.bag.items]);
  const voucher = equipmentState.bag.items.find(item => item?.kind === "voucher" && item.id === voucherId);
  const voucherOpen = voucher?.kind === "voucher";
  const [combat] = useState(() => createCityCombatSession({
    send: action => { void sendCombat.current(action); },
    saveShortcuts: (schoolId, slots) => sendCombat.current({ type: "setShortcuts", schoolId, slots }),
  }));
  const { messages, showMessage } = useHudMessages(combat);
  const { announcement, receiveAnnouncement, finishAnnouncement } = useBossKillAnnouncements(status === "ready");
  const { lines: chatLines, speeches, nodes: speechNodes, position: positionChat, receive: receiveChat,
    notify: chatNotice, clearSpeech } = useWorldChat();
  const { state: combatState, bindings, anchors, petSkillFloats, groundSkillId } = useSyncExternalStore(
    combat.subscribe, combat.snapshot, combat.snapshot);
  const [schoolDialogOpen, setSchoolDialogOpen] = useState(false);
  const [healerOpen, setHealerOpen] = useState(false);
  const [vanVuongOpen, setVanVuongOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [nearHoaDang, setNearHoaDang] = useState(false);
  const [hoaniniPage, setHoaniniPage] = useState<HoaniniPage>();
  const [hoaDangTarget, setHoaDangTarget] = useState<HoaDangTarget>();
  const [hoaDangPlayer, setHoaDangPlayer] = useState<HoaDangPlayerView>();
  const [bachLamHyMap, setBachLamHyMap] = useState<GameMapId>();
  const [thienTuOpen, setThienTuOpen] = useState<"challenge" | "refused" | "completed">();
  const [warOpen, setWarOpen] = useState(false);
  const [phoenixOpen, setPhoenixOpen] = useState(false);
  const [phoenix, setPhoenix] = useState<{ view: PhoenixView; clockOffset: number }>();
  const [tongLieuOpen, setTongLieuOpen] = useState(false);
  const [tongLieu, setTongLieu] = useState<{ view: TongLieuView; clockOffset: number }>();
  const [starterOpen, setStarterOpen] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [tattooOpen, setTattooOpen] = useState(false);
  const [forge, setForge] = useState<ForgeService>();
  const [hiddenWeaponOpen, setHiddenWeaponOpen] = useState(false);
  const [starterTaken, setStarterTaken] = useState(false);
  const [guild, setGuild] = useState<GuildId>();
  const [war, setWar] = useState<{ view: WarView; clockOffset: number }>();
  const [duel, setDuel] = useState<{ view: DuelView; clockOffset: number }>();
  const [thienTuVictory, setThienTuVictory] = useState<WorldView["boss"]["victory"]>();
  const [rankingOpen, setRankingOpen] = useState(false);
  const [thienTuSpeech, setThienTuSpeech] = useState<ThienTuSpeech>();
  const [huntSpeech, setHuntSpeech] = useState<HuntSpeech>();
  const dead = combatState.defeatedAt !== undefined;
  const ready = status === "ready" && !travelling && !dead;
  const victoryOpen = ready && thienTuVictory === "pending";
  const canInteract = ready && !reconnecting && !victoryOpen;
  const appearanceKind = appearanceServiceAtNpc(serviceNpc?.id);
  const appearanceNpc = appearanceKind && APPEARANCE_SERVICE_NPCS[appearanceKind];
  const { scene: hoaDangScene, read: readHoaDang, reload: reloadHoaDang } = useHoaDangScene(canInteract && nearHoaDang && mapId === "luoyang");
  const mapName = GAME_MAPS[mapId].name;
  const school = combat.catalog.schools.find(entry => entry.id === combatState.schoolId);
  // There are 40 martial soul skills. The book lists only those the worn soul has learned.
  const wornEffects = combatState.player.equipmentEffects;
  const knownBasicSkills = useMemo(() => combat.catalog.basicSkills?.filter(({ id }) => !isSoulSkill(id) || soulSkillLevel(wornEffects, id)), [combat.catalog, wornEffects]);
  const ForgeDialog = forge && FORGE_DIALOGS[forge];
  const stats = useMemo(() => getCharacterStats(equipmentState, combatState.schoolId), [equipmentState, combatState.schoolId]);
  const underMedicine = combatState.statuses.player.some(({ status }) => status.group && [ELEMENTAL_MEDICINE_GROUP, SECRET_FOOD_GROUP, SECRET_MEDICINE_GROUP].includes(status.group));
  const boosted = underMedicine ? combatStatsFor(combatState, "player") : undefined;
  const displayedStats = boosted ? { ...stats, externalAttack: boosted.attack.external, internalAttack: boosted.attack.internal,
    iceAttack: boosted.attack.ice, fireAttack: boosted.attack.fire, mysticAttack: boosted.attack.mystic, poisonAttack: boosted.attack.poison,
    externalDefense: boosted.defense.external, internalDefense: boosted.defense.internal, accuracy: boosted.accuracy, evasion: boosted.evasion,
    criticalAttack: boosted.critical, criticalDefense: boosted.criticalDefense, iceResistanceReduction: boosted.penetration.ice, fireResistanceReduction: boosted.penetration.fire,
    mysticResistanceReduction: boosted.penetration.mystic, poisonResistanceReduction: boosted.penetration.poison } : stats;
  const resources = status === "ready" ? combatState.player : { ...equipmentState.character, maxHp: stats.maxHp, maxMp: stats.maxMp };
  const character = { ...equipmentState.character, name: profile?.name ?? equipmentState.character.name,
    school: school?.name ?? equipmentState.character.school,
    hp: resources.hp, mp: resources.mp, rage: resources.rage };
  const playerPortrait = luoyangPortrait(profile?.avatarId);
  const selected = combatState.selectedTarget;
  const selectedPeer = selected && isPeerRecipient(selected) && !isPetRecipient(selected) ? combatState.peers?.[selected] : undefined;
  const ownPet = live.current?.activePet;
  const ownPetRecord = ownPet && petRoster?.pets.find(pet => pet.id === petRoster.activePetId);
  const targetPet = isPetRecipient(selected) ? ownPet?.id === selected ? ownPet :
    nearbyPlayers.current?.players.find(peer => peer.pet?.id === selected)?.pet : undefined;
  const activeShortcuts = bindings[combatState.schoolId ?? BASIC_SHORTCUT_PROFILE];
  const canFillShortcuts = !!school && fillShortcuts(school, activeShortcuts).some((id, index) => id !== (activeShortcuts?.[index] ?? null));
  const groundSkill = findCombatSkill(combat.catalog, combatState.schoolId, groundSkillId);
  const groundSkillName = groundSkill?.name ?? (petGroundSkillId !== undefined ? PET_SKILLS.get(petGroundSkillId)?.name : undefined);
  const readGuideDestinations = useCallback(() => world.current?.guideDestinations() ?? [], []);
  const sendAction = useCallback(async (action: GameAction): Promise<ActionResult> => {
    if (connectionPaused.current) return { ok: false, code: "connection_lost" };
    const cancelCastPreview = action.type === "cast" ? world.current?.previewCast(action.skillId, action.ground) : undefined;
    const stopSteering = action.type === "cast" || action.type === "attack" || action.type === "mount" || action.type === "leap" ||
      (action.type === "pet" && action.intent.type === "summon") ||
      (action.type === "hoaDang" && (action.intent.type === "break" || action.intent.type === "place"))
      ? world.current?.captureSteeringStop() : undefined;
    const result = await connection.current?.send(action);
    if (!result?.ok) cancelCastPreview?.();
    if (!result) return { ok: false, code: "connection_lost" };
    if (connectionPaused.current || result.code === "connection_lost") return result;
    if (result.hoaDang) {
      const update = result.hoaDang;
      setHoaDangPlayer(current => current && current.serverTime > update.serverTime ? current : update);
    }
    if (result.walkStopped) {
      stopSteering?.();
      if (result.ok && action.type === "pet" && action.intent.type === "summon") {
        const { petId } = action.intent;
        const pet = live.current?.pets?.pets.find(entry => entry.id === petId);
        if (pet) world.current?.preloadPet(pet.speciesId, petId);
      }
    }
    if (result.message) {
      if (result.code !== "combat_blocked") showMessage(result.message);
    }
    else if (!result.ok && action.type !== "move" && action.type !== "select" && result.code !== "path_rate_limited") {
      showMessage(gameMessage(result.code));
    }
    if (result.ok && action.type === "equipment") {
      const intent = action.intent;
      if (intent.type === "equip") audio.playUi(9);
      if (intent.type === "treatAtHealer") audio.playUi(7);
      if (intent.type === "composeGem" && intent.confirmed) audio.playUi(13);
      // The client plays SoundUI 14 when a sale updates its buyback list.
      if (intent.type === "sellAtPharmacy") audio.playUi(14);
    }
    return result;
  }, [audio, showMessage]);
  const send = useCallback(async (action: GameAction) => (await sendAction(action)).ok, [sendAction]);
  const sendPet = useCallback((intent: PetIntent) => sendAction({ type: "pet", intent }), [sendAction]);
  const closePetInspection = useCallback(() => {
    world.current?.closePetInspection();
    petInspectionRequest.current++;
    setPetInspection(undefined);
    setPetInspectMenu(undefined);
  }, []);
  const togglePetPanel = useCallback(() => {
    closePetInspection();
    setSelectedPetId(undefined);
    setPetOpen(open => !open);
  }, [closePetInspection]);
  const openPetPanel = useCallback(() => {
    raiseDialogWindow(game.current?.querySelector<HTMLElement>(".ld-pet-panel:not([data-inspect])"));
    setPetOpen(true);
  }, []);
  const openFightingPet = useCallback(() => {
    const id = live.current?.pets?.activePetId;
    if (!id) return;
    closePetInspection();
    setSelectedPetId(id);
    openPetPanel();
  }, [closePetInspection, openPetPanel]);
  async function inspectSelectedPet() {
    if (!petInspectMenu) return;
    const request = ++petInspectionRequest.current;
    setPetInspectMenu(undefined);
    const result = await sendPet({ type: "inspect", target: petInspectMenu.target });
    if (!result.ok || !result.pet || request !== petInspectionRequest.current) return;
    closePetPanel();
    setPetInspection(result.pet);
  }
  const closePetPanel = useCallback(() => {
    setPetOpen(false);
    setSelectedPetId(undefined);
  }, []);
  const activatePet = useCallback((intent: PetIntent): Promise<ActionResult> => {
    if (intent.type === "cast") {
      const effect = PET_SKILLS.get(intent.skillId)?.effect;
      if (effect?.kind === "attack" && effect.radius) {
        const aiming = !!world.current?.aimPetSkill(intent.petId, intent.skillId, effect.radius);
        if (aiming) closePetPanel();
        else showMessage("Cần xuất chiến trân thú để dùng kỹ năng.");
        return Promise.resolve({ ok: aiming });
      }
    }
    return sendPet(intent);
  }, [closePetPanel, sendPet, showMessage]);
  const sendHoaDang = useCallback(async (intent: HoaDangIntent) => {
    const sent = await send({ type: "hoaDang", intent });
    if (sent) reloadHoaDang();
    return sent;
  }, [send, reloadHoaDang]);
  const mapMarkers = useMemo(() => phoenix?.view.self ? phoenixMarkers(phoenix.view) : tongLieu?.view.self && tongLieuMarkers(tongLieu.view), [phoenix, tongLieu]);
  const playerPoint = useMemo(() => {
    const [x, z] = mapCoordinates.split("  ").map(Number);
    return mapCoordinates ? { x, z } : undefined;
  }, [mapCoordinates]);
  const sendPhoenix = useCallback((intent: PhoenixIntent) => { void sendAction({ type: "phoenix", intent }); }, [sendAction]);
  const sendTongLieu = useCallback((intent: TongLieuIntent) => { void sendAction({ type: "tonglieu", intent }); }, [sendAction]);
  const sendWar = useCallback((intent: WarIntent) => { void sendAction({ type: "war", intent }); }, [sendAction]);
  const sendUpgrade = useCallback((intent: EquipmentIntent) => sendAction({ type: "equipment", intent }), [sendAction]);
  const takeStarterSet = useCallback(() => sendAction({ type: "starterSet" }), [sendAction]);
  const sendChat = useCallback((request: ChatRequest): Promise<ActionResult> =>
    (!connectionPaused.current ? connection.current?.sendChat(request) : undefined) ??
      Promise.resolve({ ok: false, code: "connection_lost" }), []);
  useEffect(() => { sendCombat.current = sendAction; }, [sendAction]);
  const releaseSpirit = useCallback(() => { void send({ type: "rebirth" }); }, [send]);

  const act = useCallback((action: EquipmentAction) => {
    if (action.type === "pickupLoot" || action.type === "grantHoaDang" || action.type === "consumeHoaDang" || action.type === "grantSet") return Promise.resolve(false);
    if (action.type === "useLoot") {
      const item = currentEquipment.current.bag.items.find(entry => entry?.id === action.itemId);
      const petItem = item?.kind === "loot" && PET_SHOP_ITEMS.get(item.itemId);
      if (petItem && item) {
        if (item.locked) {
          showMessage("Hãy mở khóa vật phẩm trong Tay nải.");
          return Promise.resolve(false);
        }
        if (petItem.kind === "egg") return sendPet({ type: "hatch", itemId: item.id }).then(result => {
          if (result.ok) {
            closePetInspection();
            setSelectedPetId(result.pet?.id);
            openPetPanel();
          }
          return result.ok;
        });
        if (petItem.kind === "food") {
          const petId = live.current?.pets?.activePetId;
          if (petId) return sendPet({ type: "feed", petId, itemId: item.id }).then(result => result.ok);
          closePetInspection();
          openPetPanel();
          return Promise.resolve(true);
        }
        if (petItem.kind === "skill" || petItem.kind === "reset") {
          if (!petServiceItemUse.current?.(item)) {
            showMessage(petItem.kind === "skill" ? "Đến gặp Vân Diêu Diêu để luyện kỹ năng trân thú."
              : "Đến gặp Vân Diêu Diêu để hoàn đồng trân thú.");
          }
          return Promise.resolve(true);
        }
      }
      if (item?.kind === "loot" && isHoaDangItem(item.itemId)) {
        if (item.locked) {
          showMessage("Hãy mở khóa vật phẩm trong Tay nải.");
          return Promise.resolve(false);
        }
        if (item.itemId === HOA_DANG_ITEM) return sendHoaDang({ type: "place" });
        if (item.itemId === HOA_DANG_PROTECTION) return sendHoaDang({ type: "protect" });
        showMessage("Chọn Long Đăng đang sáng của người khác để dùng búa.");
        return Promise.resolve(true);
      }
    }
    const expectedRevision = action.expectedRevision ?? (action.type === "useRecovery" ? undefined : currentEquipment.current.revision);
    const intent = action.type === "treatAtHealer" ? { type: action.type, expectedRevision } : { ...action, expectedRevision };
    return send({ type: "equipment", intent });
  }, [closePetInspection, openPetPanel, send, sendHoaDang, sendPet, showMessage]);

  async function runService(action: () => Promise<boolean>) {
    if (!canInteract || pendingService.current) return false;
    pendingService.current = true;
    setServicePending(true);
    try { return await action(); }
    finally {
      pendingService.current = false;
      setServicePending(false);
    }
  }

  const useRecovery = useCallback((itemId: number) => { void act({ type: "useRecovery", itemId }); }, [act]);
  const activateCombatSlot = useCallback((index: number) => combat.activateSlot(index, useRecovery), [combat, useRecovery]);
  const clearCombatSlot = useCallback((index: number) => combat.changeSlot(index, null), [combat]);

  function changeAutoSettings(next: AutoRongVietSettings) {
    activeAutoSettings.current = next;
    setAutoSettings(next);
    if (!next.enabled) world.current?.stopAutoMovement();
    void send({ type: "autoSettings", settings: next });
  }

  const raiseEquipmentPanel = useCallback((kind: EquipmentWindow) => {
    raiseDialogWindow(game.current?.querySelector<HTMLElement>(`.ld-equipment-layer [role="dialog"][data-window="${kind}"]`));
  }, []);

  const openWindow = useCallback((kind: Exclude<EquipmentWindow, "gem">) => {
    raiseEquipmentPanel(kind);
    setDesktop(current => openEquipmentWindow(current, kind));
  }, [raiseEquipmentPanel]);

  const updateHoaDangLoot = useCallback((bag?: HoaDangBag) => {
    const previous = activeHoaDangLoot.current;
    if (previous === bag) return;
    activeHoaDangLoot.current = bag;
    setHoaDangLoot(bag);
    if (bag?.id !== previous?.id) {
      if (bag) openWindow("loot");
      else setDesktop(current => closeEquipmentWindow(current, "loot"));
    }
  }, [openWindow]);

  useEffect(() => {
    if (!hoaDangLoot || !hoaDangScene) return;
    function closeExpiredBag() {
      if (activeHoaDangLoot.current?.id === hoaDangLoot?.id) updateHoaDangLoot();
    }
    if (!hoaDangScene.bags.some(bag => bag.id === hoaDangLoot.id)) {
      closeExpiredBag();
      return;
    }
    const timer = window.setTimeout(closeExpiredBag, Math.max(0, hoaDangLoot.expiresAt - hoaDangScene.serverTime));
    return () => window.clearTimeout(timer);
  }, [hoaDangLoot, hoaDangScene, updateHoaDangLoot]);

  const openHoaDangTarget = useCallback((target: HoaDangTarget) => {
    if (target.kind === "bag") {
      const bag = readHoaDang()?.bags.find(entry => entry.id === target.lampId);
      if (!bag) return;
      world.current?.closeLoot();
      setHoaDangTarget(undefined);
      if (activeHoaDangLoot.current?.id === bag.id) {
        raiseEquipmentPanel("loot");
      } else updateHoaDangLoot(bag);
      return;
    }
    updateHoaDangLoot();
    setHoaDangTarget(target);
  }, [raiseEquipmentPanel, readHoaDang, updateHoaDangLoot]);

  const updateLoot = useCallback((bags: readonly SongshanBag[] | null) => {
    if (bags) updateHoaDangLoot();
    setLoot(bags);
    if (activeHoaDangLoot.current) return;
    if (bags) openWindow("loot");
    else setDesktop(current => closeEquipmentWindow(current, "loot"));
  }, [openWindow, updateHoaDangLoot]);

  const closeWindow = useCallback((which: EquipmentWindow) => {
    if (which === "loot") {
      if (activeHoaDangLoot.current) updateHoaDangLoot();
      else if (world.current) world.current.closeLoot();
      else updateLoot(null);
      return;
    }
    if (which === "pharmacy") setPharmacySellMode(false);
    setDesktop(current => closeEquipmentWindow(current, which));
  }, [updateHoaDangLoot, updateLoot]);

  const closeServiceNpc = useCallback(() => {
    setServiceNpc(undefined);
    setPreviewAppearance(undefined);
    closeWindow("pharmacy");
  }, [closeWindow]);

  async function confirmAppearance(choice: AppearanceServiceChoice) {
    if (await runService(() => send({ type: "changeAppearance", choice }))) closeServiceNpc();
  }

  const toggleWindow = useCallback((which: Exclude<EquipmentWindow, "gem">) => {
    setDesktop(current => toggleEquipmentWindow(current, which));
  }, []);

  function changeGem(previous: GemWindow, changes: Partial<GemWindow>) {
    setDesktop(current => changeEquipmentGemWindow(current, previous, changes));
  }

  function applyDisplay(next: DisplaySettings, fullscreen: boolean | undefined) {
    activeDisplay.current = next;
    setDisplay(next);
    world.current?.setDisplaySettings(next);
    setDisplayOpen(false);
    try {
      localStorage.setItem(GRAPHICS_STORAGE_KEY, serializeDisplaySettings(next));
    } catch {
      // Keeping this choice in memory still allows it to take effect for the session.
    }
    const element = game.current;
    if (element && fullscreen !== undefined && fullscreen !== (document.fullscreenElement === element)) {
      const operation = fullscreen ? element.requestFullscreen() : document.exitFullscreen();
      void operation.catch(() => showMessage("Trình duyệt chưa chuyển được chế độ toàn màn hình."));
    }
  }

  function setGameTime(hour: number) {
    const start = world.current?.jumpToGameHour(hour);
    if (start === undefined) return;
    startedAt.current = start;
    try {
      localStorage.setItem(GAME_CLOCK_STORAGE_KEY, String(start));
    } catch {
      // The chosen time is still active for this visit.
    }
  }

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(GRAPHICS_STORAGE_KEY);
    } catch {
      // Use the device default when storage is unavailable.
    }
    const next = restoreDisplaySettings(saved, deviceQuality);
    activeDisplay.current = next;
    setDisplay(next);

  }, [deviceQuality]);

  useEffect(() => {
    if (status !== "ready") return;
    world.current?.setEquipmentAppearance(equipmentAppearance(equipmentState.equipped));
    combat.syncEquipment(equipmentState);
  }, [combat, equipmentState, status]);

  useEffect(() => {
    if (status === "ready") world.current?.setPlayerAppearance(previewAppearance ?? appearance);
  }, [appearance, previewAppearance, status]);

  useEffect(() => {
    if (dead || victoryOpen) closeServiceNpc();
  }, [closeServiceNpc, dead, victoryOpen]);

  useEffect(() => {
    if (!ready) return;
    const held = new Map<string, { button: HTMLButtonElement; alt: boolean }>();
    const controller = new AbortController();
    const { signal } = controller;
    function clearPressed() {
      for (const { button } of held.values()) delete button.dataset.keyPressed;
      held.clear();
    }
    function captureCombatKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select"))) return;
      const index = keyboardSlot(event);
      if (index === null) return;
      event.preventDefault();
      if (!canInteract || connectionPaused.current || event.repeat || mapOpen || displayOpen || soundOpen || autoOpen || discard || voucherOpen) return;
      if (!combat.key(event, useRecovery) || activeShortcuts?.[index] == null || held.has(event.code)) return;
      const button = hud.current?.querySelector<HTMLButtonElement>(
        `button.ld-combat-key[aria-keyshortcuts="${SHORTCUT_KEYS[index]}"]:enabled`);
      if (button) {
        button.dataset.keyPressed = "";
        audio.playUi(Number(button.dataset.uiSound ?? 17));
        held.set(event.code, { button, alt: event.altKey });
      }
    }
    function releaseCombatKey(event: KeyboardEvent) {
      for (const [code, { button, alt }] of held) {
        if (code !== event.code && (!alt || event.altKey)) continue;
        delete button.dataset.keyPressed;
        held.delete(code);
      }
    }
    window.addEventListener("keydown", captureCombatKey, { capture: true, signal });
    window.addEventListener("keyup", releaseCombatKey, { capture: true, signal });
    window.addEventListener("blur", clearPressed, { signal });
    document.addEventListener("visibilitychange", clearPressed, { signal });
    return () => { controller.abort(); clearPressed(); };
  }, [activeShortcuts, audio, autoOpen, canInteract, combat, discard, displayOpen, mapOpen, ready, soundOpen, useRecovery, voucherOpen]);

  useEffect(() => {
    if (status !== "ready") return;
    const keyboard = (navigator as Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void>; unlock: () => void } }).keyboard;
    if (!keyboard?.lock || !game.current) return;
    const element = game.current;
    let requested = false;
    let active = true;
    function updateLock() {
      if (document.fullscreenElement !== element) {
        if (requested) keyboard?.unlock();
        requested = false;
        return;
      }
      requested = true;
      void keyboard?.lock?.([...SHORTCUT_KEYS.slice(0, 10), "Tab", "Escape"]).then(() => {
        if (!active || document.fullscreenElement !== element) keyboard.unlock();
      }).catch(() => undefined);
    }
    document.addEventListener("fullscreenchange", updateLock);
    updateLock();
    return () => {
      active = false;
      document.removeEventListener("fullscreenchange", updateLock);
      if (requested) keyboard.unlock();
    };
  }, [status]);

  const gameWindowKey = useEffectEvent((event: KeyboardEvent) => {
    if ((event.key !== "Tab" && event.key !== "Escape") || event.altKey || event.ctrlKey || event.metaKey) return;
    const root = game.current;
    if (!root || (event.key === "Escape" && event.isComposing)) return;
    event.preventDefault();
    if (event.repeat || event.isComposing) return;

    // Top-layer windows can restore their trigger on close. Clear that focus after React removes the window.
    const clearRestoredFocus = () => requestAnimationFrame(() => clearControlFocus(root));
    if (event.key === "Tab") {
      event.stopPropagation();
      clearControlFocus(root);
      if (!event.shiftKey && (mapOpen || status === "ready" && !travelling && !connectionPaused.current)) {
        if (mapOpen) clearRestoredFocus();
        setMapOpen(open => !open);
      }
      return;
    }

    if (mapOpen) {
      setMapOpen(false);
    } else if (!dismissTopLayer(root)) {
      const dismiss = frontDialogDismissal(root);
      const focused = root.ownerDocument.activeElement;
      if (dismiss) dismiss();
      else if (focused instanceof HTMLElement && root.contains(focused) && isEditing(focused)) focused.blur();
      else if (canInteract && !connectionPaused.current && !world.current?.cancelPetGroundAim() && !combat.key(event)) {
        if (combat.current().selected) world.current?.clearCombatTarget();
      }
    }
    clearRestoredFocus();
  });

  useLayoutEffect(() => {
    const capture = (event: KeyboardEvent) => gameWindowKey(event);
    window.addEventListener("keydown", capture, true);
    return () => window.removeEventListener("keydown", capture, true);
  }, []);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (connectionPaused.current || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (!canInteract || mapOpen || autoOpen || displayOpen || soundOpen || discard || voucherOpen) return;
      if (!event.repeat && event.altKey && (event.code === "KeyA" || event.code === "KeyC")) {
        event.preventDefault();
        toggleWindow(event.code === "KeyA" ? "bag" : "character");
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [autoOpen, canInteract, discard, displayOpen, mapOpen, soundOpen, toggleWindow, voucherOpen]);

  useEffect(() => {
    const surface = canvas.current;
    const overlay = hud.current;
    if (!surface || !overlay) return;
    const resize = () => fitHud(surface, overlay);
    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(surface);
    return () => observer.disconnect();
  }, [attempt]);

  useEffect(() => {
    const element = game.current;
    if (!element) return;
    function preventLabelSelection(event: Event) {
      const target = event.target instanceof HTMLElement ? event.target
        : event.target instanceof Node ? event.target.parentElement : null;
      if (target instanceof HTMLTextAreaElement || target?.isContentEditable
        || (target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type))) return;
      event.preventDefault();
    }
    element.addEventListener("selectstart", preventLabelSelection);
    return () => element.removeEventListener("selectstart", preventLabelSelection);
  }, []);

  useEffect(() => {
    if (!canvas.current) return;
    const surface: HTMLCanvasElement = canvas.current;
    const controller = new AbortController();
    const { signal } = controller;
    let instance: ReturnType<typeof startWorld> | undefined;
    let switching = false;
    let sceneFailed = false;
    let reconnectTimer: number | undefined;
    let resumeMapLoad: (() => void) | undefined;

    function stopReconnectTimer() {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }

    function releaseMapLoad() {
      resumeMapLoad?.();
      resumeMapLoad = undefined;
    }

    async function waitForConnection() {
      while (connectionPaused.current && !sceneFailed && !signal.aborted) {
        await new Promise<void>(resolve => { resumeMapLoad = resolve; });
      }
    }

    /** One dropped download among dozens should not cost the player the whole scene. What did arrive comes from the browser cache. */
    async function loadMap(mapId: GameMapId) {
      for (let attempt = 1; ; attempt++) {
        try {
          const [assets, minimap] = await Promise.all([loadClientAssets(signal, mapId, currentAppearance.current, mobile), hudImages.mapImage(mapId, mobile)]);
          return { assets, minimap };
        } catch (error) {
          if (signal.aborted || sceneFailed || attempt === MAP_LOAD_ATTEMPTS) throw error;
          console.warn("Tải lại cảnh " + mapId, error);
          await new Promise(resolve => setTimeout(resolve, attempt * 1_000));
        }
      }
    }

    function disposeWorld() {
      instance?.dispose();
      instance = undefined;
      world.current = null;
    }

    async function mount(assets: ClientAssets, minimap: string | undefined, spawnAt?: MapPoint, walkingKeys?: readonly string[]) {
      const cityLayout = assets.layout;
      let lastCoordinates = "";
      let lastX: number | undefined;
      let lastZ: number | undefined;
      let lastHeading: number | undefined;
      let lastLabelTransform = "";
      let wasNearHoaDang: boolean | undefined;
      let mountedWorld: ReturnType<typeof startWorld> | undefined;
      try {
        signal.throwIfAborted();
        startedAt.current ??= clockStart();
        disposeWorld();
        mountedWorld = startWorld(surface, assets, {
          onPosition(x, z, heading) {
            const layer = mapLayer.current;
            if (lastHeading !== heading) {
              layer?.style.setProperty("--ld-map-heading", (Math.PI - heading) + "rad");
              lastHeading = heading;
            }
            if (lastX === x && lastZ === z) return;
            if (lastX !== x) layer?.style.setProperty("--ld-map-x", mapX(cityLayout.bounds, x) + "%");
            if (lastZ !== z) layer?.style.setProperty("--ld-map-z", mapZ(cityLayout.bounds, z) + "%");
            lastX = x;
            lastZ = z;
            const bag = activeHoaDangLoot.current;
            if (bag && Math.hypot(x - cityLayout.bounds.minX - bag.position.x,
              z - cityLayout.bounds.minZ - bag.position.z) > HOA_DANG_REACH) updateHoaDangLoot();
            const near = assets.mapId === "luoyang" &&
              Math.hypot(x - cityLayout.bounds.minX - HOA_DANG_CENTER.x, z - cityLayout.bounds.minZ - HOA_DANG_CENTER.z) < 60;
            if (near !== wasNearHoaDang) {
              wasNearHoaDang = near;
              setNearHoaDang(near);
            }
            const value = Math.floor(x - cityLayout.bounds.minX) + "  " + Math.floor(z - cityLayout.bounds.minZ);
            if (lastCoordinates !== value) {
              lastCoordinates = value;
              setMapCoordinates(value);
            }
          },
          onPlayerLabel(x, y, visible) {
            const label = playerLabel.current;
            if (!label) return;
            if (label.hidden === visible) label.hidden = !visible;
            if (!visible) return;
            const transform = `translate3d(${x.toFixed(2)}vw, ${y.toFixed(2)}vh, 0)`;
            if (lastLabelTransform !== transform) {
              label.style.transform = transform;
              lastLabelTransform = transform;
            }
          },
          onChatSpeechFrame: positionChat,
          onToggleMap() { setMapOpen(open => !open); },
          onGemNpcOpen() {
            raiseEquipmentPanel("gem");
            setDesktop(openEquipmentGemWindow);
          },
          onGemNpcLeave() { closeWindow("gem"); },
          onHealer(open) {
            setHealerOpen(open);
          },
          onVanVuong(open) {
            setVanVuongOpen(open);
          },
          onWarSteward: setWarOpen,
          onPhoenixHerald: setPhoenixOpen,
          onTongLieuEnvoy: setTongLieuOpen,
          onStarterNpc: setStarterOpen,
          onTokenNpc: setTokenOpen,
          onTattooNpc: setTattooOpen,
          onForgeNpc: setForge,
          onHiddenWeaponNpc: setHiddenWeaponOpen,
          onServiceNpc(id, open) {
            closeServiceNpc();
            if (!open) return;
            if (id === VAN_DIEU_DIEU_NPC_ID) {
              setPetOpen(false);
              closePetInspection();
            }
            setServiceNpc({ id, page: "menu" });
          },
          onHoanini(open) {
            if (open) {
              setHoaDangTarget(undefined);
              updateHoaDangLoot();
            }
            setHoaniniPage(open ? "greeting" : undefined);
          },
          onHoaDangTarget: openHoaDangTarget,
          onPetInspect(target, point) {
            petInspectionRequest.current++;
            setPetInspection(undefined);
            setPetInspectMenu(target && point ? { target, ...point } : undefined);
          },
          onPetInspectMenuClose() { setPetInspectMenu(undefined); },
          onPetGroundAim: setPetGroundSkillId,
          onCombatTrainer(open) {
            setSchoolDialogOpen(open);
          },
          onThienTu(mode) {
            if (mode) {
              setSchoolDialogOpen(false);
              setHealerOpen(false);
            }
            setThienTuOpen(mode);
          },
          onThienTuSpeech: setThienTuSpeech,
          onThienTuSpeechPosition(point) {
            const anchor = speechAnchor.current;
            if (!anchor) return;
            anchor.hidden = !point;
            if (!point) return;
            const x = Math.round(point.x * window.innerWidth / 100);
            const y = Math.round(point.y * window.innerHeight / 100);
            anchor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
            anchor.style.setProperty("--ld-paopao-offset", Math.round(point.offset) + "px");
          },
          onHuntSpeech(speech) {
            setHuntSpeech(speech);
            if (speech && speech.voiceDurationMs === undefined) chatNotice(speech.name + ": " + speech.text);
          },
          onHuntSpeechPosition(point) {
            const anchor = huntSpeechAnchor.current;
            if (!anchor) return;
            anchor.hidden = !point;
            if (!point) return;
            const x = Math.round(point.x * window.innerWidth / 100);
            const y = Math.round(point.y * window.innerHeight / 100);
            anchor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          },
          onGameHour: setGameHour,
          onLoot: updateLoot,
          onMovementBlocked: () => showMessage(gameMessage("movement_locked")),
          onAppearanceNotice: showMessage,
          onContextLost() {
            sceneFailed = true;
            instance?.pause();
            disposeWorld();
            stopReconnectTimer();
            releaseMapLoad();
            setReconnecting(false);
            setReconnectNotice(false);
            setTravelling(null);
            setErrorMessage("Trình duyệt đã mất kết nối với bộ dựng hình 3D.");
            setStatus("error");
          },
        }, {
          display: activeDisplay.current,
          mobile,
          clockStartedAt: startedAt.current,
          equipment: equipmentAppearance(currentEquipment.current.equipped),
          combat,
          audio,
          spawnAt,
          walkingKeys,
          playerLevel: () => currentEquipment.current.character.level,
          readHoaDang,
          hoaniniCooldown: hoaniniCooldown.current,
          online: { current: () => live.current, presence: () => nearbyPlayers.current, send: sendAction },
        });
        instance = mountedWorld;
        world.current = mountedWorld;
        currentMap.current = assets.mapId;
        game.current?.style.setProperty("--ld-map-image", minimap ? `url("${minimap}")` : "none");
        setMapId(assets.mapId);
        setLayout(cityLayout);
        await mountedWorld.ready;
        if (!sceneFailed && !signal.aborted && instance === mountedWorld) setStatus("ready");
      } catch (error) {
        if (!mountedWorld) disposeClientAssets(assets);
        else if (instance === mountedWorld) disposeWorld();
        throw error;
      }
    }

    async function travel(destination: GameMapId, preserveWalking: boolean) {
      if (switching || signal.aborted || !instance) return;
      if (destination === currentMap.current) return;
      setAutoOpen(false);
      switching = true;
      instance.pause(preserveWalking);
      const carriedKeys = mobile && preserveWalking ? new Set(instance.walkingKeys()) : undefined;
      const keyEvents = carriedKeys?.size ? new AbortController() : undefined;
      if (carriedKeys && keyEvents) {
        const options = { signal: keyEvents.signal };
        window.addEventListener("keyup", event => carriedKeys.delete(event.code), options);
        window.addEventListener("blur", () => carriedKeys.clear(), options);
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) carriedKeys.clear();
        }, options);
      }
      if (mobile) disposeWorld();
      setTravelling(destination);
      setMapOpen(false);
      setSchoolDialogOpen(false);
      setHealerOpen(false);
      setVanVuongOpen(false);
      setWarOpen(false);
      setPhoenixOpen(false);
      setTongLieuOpen(false);
      closeServiceNpc();
      setHoaniniPage(undefined);
      setHoaDangTarget(undefined);
      setThienTuOpen(undefined);
      setRankingOpen(false);
      setThienTuSpeech(undefined);
      setHuntSpeech(undefined);
      clearSpeech();
      closeWindow("loot");
      closeWindow("gem");
      try {
        let target = destination;
        let rebuilt = false;
        for (;;) {
          const { assets, minimap } = await loadMap(target);
          await waitForConnection();
          const view = live.current;
          if (!sceneFailed && !signal.aborted && view?.map === target) {
            try {
              await mount(assets, minimap, view.position, instance?.walkingKeys() ?? (carriedKeys && [...carriedKeys]));
              return;
            } catch (error) {
              if (rebuilt || signal.aborted || sceneFailed) throw error;
              console.warn("Dựng lại cảnh " + target, error);
              rebuilt = true;
              continue;
            }
          }
          disposeClientAssets(assets);
          if (sceneFailed || signal.aborted || !view || (instance && view.map === currentMap.current)) return;
          target = view.map;
          setTravelling(target);
        }
      } catch (error) {
        if (signal.aborted || sceneFailed) return;
        console.error("Không mở được cảnh " + destination, error);
        sceneFailed = true;
        setErrorMessage("Chưa mở được cảnh " + GAME_MAPS[destination].name + ".");
        setStatus("error");
      } finally {
        keyEvents?.abort();
        switching = false;
        if (!signal.aborted) {
          setTravelling(null);
          followServerMap(live.current, true);
        }
      }
    }

    function followServerMap(view: WorldView | undefined, resume: boolean) {
      if (!view || !instance || switching || sceneFailed || connectionPaused.current) return;
      if (view.map !== currentMap.current) void travel(view.map, resume);
      else if (resume) instance.resume();
    }

    function accept(view: WorldView) {
      if (sceneFailed) return;
      const previous = live.current;
      const entered = view.challenging && !previous?.challenging;
      live.current = view;
      if (view.pets !== previous?.pets) setPetRoster(view.pets);
      if (view.hoaDang && view.hoaDang !== previous?.hoaDang) {
        const update = { ...view.hoaDang, serverTime: view.serverTime };
        setHoaDangPlayer(current => current && current.serverTime > update.serverTime ? current : update);
        for (const key of ["lastPlace", "lastBreak"] as const) {
          const completed = update[key];
          if (completed && completed.at !== previous?.hoaDang?.[key]?.at && view.serverTime - completed.at < 5_000) {
            showMessage(completed.message);
            if (completed.ok) reloadHoaDang();
          }
        }
      }
      if (!previous || previous.bachLamHyMap !== view.bachLamHyMap) setBachLamHyMap(view.bachLamHyMap);
      if (view.duel !== previous?.duel) {
        setDuel(view.duel && { view: view.duel, clockOffset: performance.now() - view.serverTime });
        const notice = view.duel?.notice;
        if (previous && notice && notice.id !== previous.duel?.notice?.id) showMessage(notice.text);
      }
      if (view.guild !== previous?.guild) setGuild(view.guild);
      if (view.starterSet !== previous?.starterSet) setStarterTaken(!!view.starterSet);
      if (view.war !== previous?.war) setWar(view.war && { view: view.war, clockOffset: performance.now() - view.serverTime });
      if (view.phoenix !== previous?.phoenix) setPhoenix(view.phoenix && { view: view.phoenix, clockOffset: performance.now() - view.serverTime });
      if (view.tonglieu !== previous?.tonglieu) setTongLieu(view.tonglieu && { view: view.tonglieu, clockOffset: performance.now() - view.serverTime });
      setThienTuVictory(view.boss.victory);
      if (view.boss.victory === "pending") {
        setThienTuOpen(undefined);
        setRankingOpen(false);
      }
      if (entered) showMessage("Đã vào khu vực khiêu chiến Thiên Tử.");
      if (view.equipment) {
        if (!mobile) void hudImages.load(inventoryIconUrls(view.equipment));
        currentEquipment.current = view.equipment;
        setEquipmentState(view.equipment);
      }
      if (view.appearance) {
        const next = view.appearance;
        const previous = currentAppearance.current;
        if (next.gender !== previous.gender || next.hairId !== previous.hairId || next.faceId !== previous.faceId ||
            next.hairColor !== previous.hairColor || next.avatarId !== previous.avatarId) {
          currentAppearance.current = next;
          setAppearance(next);
        }
      }
      combat.receive(view.combat, view.shortcuts);
      const resumed = connectionPaused.current;
      if (resumed) {
        connectionPaused.current = false;
        stopReconnectTimer();
        releaseMapLoad();
        setReconnecting(false);
        setReconnectNotice(false);
        if (activeAutoSettings.current.enabled) void send({ type: "autoSettings", settings: activeAutoSettings.current });
      }
      followServerMap(view, resumed);
    }

    async function open() {
      setTravelling(null);
      const online = openGameConnection({
        url: gameUrl, signal, snapshot: accept,
        presence(view) { nearbyPlayers.current = view; },
        chat: receiveChat,
        onAnnouncement: receiveAnnouncement,
        onPetExperience(amounts) {
          const lines = amounts.map(amount => `Trân thú nhận được ${amount} điểm kinh nghiệm`);
          showMessage(lines);
          chatNotice(lines);
        },
        interrupted(code, retrying) {
          if (sceneFailed) return;
          if (!connectionPaused.current) {
            connectionPaused.current = true;
            clearSpeech();
            if (retrying) instance?.suspendNetwork();
          }
          if (retrying) {
            setReconnecting(true);
            reconnectTimer ??= window.setTimeout(() => setReconnectNotice(true), 800);
            return;
          }
          sceneFailed = true;
          instance?.pause();
          nearbyPlayers.current = undefined;
          stopReconnectTimer();
          releaseMapLoad();
          setReconnecting(false);
          setReconnectNotice(false);
          setTravelling(null);
          setErrorMessage(gameMessage(code));
          setStatus("error");
        },
      });
      connection.current = online;
      const interfaceReady = Promise.all([loadHudInterface(signal), combat.loadMedia(signal)]);
      void interfaceReady.catch(() => undefined);
      const first = await online.first;
      signal.throwIfAborted();
      setEquipmentMounted(true);
      setEntryStep(1);
      let target = live.current ?? first;
      for (;;) {
        setMapId(target.map);
        const { assets, minimap } = await loadMap(target.map);
        if (!signal.aborted) setEntryStep(2);
        const [loadedInterface, skillIcons] = await interfaceReady.catch(error => {
          disposeClientAssets(assets);
          throw error;
        });
        await waitForConnection();
        if (signal.aborted || sceneFailed) {
          disposeClientAssets(assets);
          return;
        }
        const latest = live.current ?? target;
        if (latest.map === target.map) {
          if (!signal.aborted) setHudInterface(loadedInterface);
          await mount(assets, minimap, latest.position);
          if (!mobile && !signal.aborted) preloadHudArtwork(hudImages, skillIcons, signal);
          return;
        }
        disposeClientAssets(assets);
        target = latest;
      }
    }
    void open().catch(error => {
      if (signal.aborted || sceneFailed) return;
      sceneFailed = true;
      stopReconnectTimer();
      console.error("Lạc Dương 3D", error);
      setErrorMessage(error instanceof Error ? error.message : "Trình duyệt chưa mở được cảnh 3D.");
      setStatus("error");
    });
    return () => {
      controller.abort();
      stopReconnectTimer();
      releaseMapLoad();
      connectionPaused.current = false;
      connection.current = null;
      live.current = undefined;
      nearbyPlayers.current = undefined;
      disposeWorld();
      if (playerLabel.current) playerLabel.current.hidden = true;
      if (speechAnchor.current) speechAnchor.current.hidden = true;
      if (huntSpeechAnchor.current) huntSpeechAnchor.current.hidden = true;
    };
  }, [attempt, audio, chatNotice, clearSpeech, closeWindow, closeServiceNpc, combat, gameUrl, hudImages, mobile, openHoaDangTarget, positionChat,
    raiseEquipmentPanel, receiveAnnouncement, readHoaDang, receiveChat, reloadHoaDang, send, sendAction, showMessage, updateHoaDangLoot, updateLoot]);

  function retry() {
    setReconnecting(false);
    setReconnectNotice(false);
    setLayout(null);
    setMapOpen(false);
    setSchoolDialogOpen(false);
    setHealerOpen(false);
    setVanVuongOpen(false);
    setWarOpen(false);
    setPhoenixOpen(false);
    setTongLieuOpen(false);
    closeServiceNpc();
    setHoaniniPage(undefined);
    setHoaDangTarget(undefined);
    setThienTuOpen(undefined);
    setRankingOpen(false);
    setThienTuSpeech(undefined);
    setHuntSpeech(undefined);
    closeWindow("gem");
    closeWindow("loot");
    setDiscard(null);
    setMapCoordinates("");
    setEntryStep(0);
    setStatus("loading");
    setAttempt(value => value + 1);
  }

  function travelOnMap(event: MouseEvent<HTMLButtonElement>) {
    if (!mapOpen || !layout || event.detail === 0) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const { minX, minZ, maxX, maxZ } = layout.bounds;
    const moving = world.current?.goTo(minX + (maxX - minX) * (event.clientX - left) / width,
      minZ + (maxZ - minZ) * (event.clientY - top) / height);
    if (moving) setMapOpen(false);
  }

  function visitGate() {
    if (world.current?.goToGate()) setMapOpen(false);
    else if (combat.canMove()) showMessage("Chưa tìm được đường đến cổng.");
  }

  function toggleMount() {
    world.current?.toggleMount();
  }

  async function collectLoot(lootId: string, all = false) {
    if (collecting) return;
    setCollecting(true);
    try {
      await send({ type: "pickUp", lootId, ...(all && { all }) });
    } finally {
      setCollecting(false);
    }
  }

  async function collectHoaDangLoot(itemId?: number) {
    const bag = activeHoaDangLoot.current;
    if (!bag || !bag.items.length || collecting) return;
    setCollecting(true);
    try {
      const intent: HoaDangIntent = { type: "collect", lampId: bag.id, ...(itemId !== undefined && { itemId }) };
      if (!await sendHoaDang(intent) || activeHoaDangLoot.current?.id !== bag.id) return;
      const remaining = itemId === undefined ? [] : bag.items.filter(item => item.itemId !== itemId);
      updateHoaDangLoot(remaining.length ? { ...bag, items: remaining } : undefined);
    } finally {
      setCollecting(false);
    }
  }

  function onGroundDrop(event: DragEvent<HTMLCanvasElement>) {
    if (connectionPaused.current || !acceptBagItemDrag(event) || !windows.bag || discard) return;
    const dragged = draggedBagItem(event);
    if (!dragged) return;
    const current = currentEquipment.current;
    const item = current.bag[dragged.tab][dragged.index];
    if (!item || item.id !== dragged.itemId || item.locked) return;
    if (dragged.tab === "quest") {
      showMessage("Đây là vật phẩm nhiệm vụ, không được tiêu hủy.");
      return;
    }
    if (item.kind === "voucher") {
      showMessage("Không thể tiêu hủy phiếu thưởng Auto Rồng Việt.");
      return;
    }
    setDiscard({
      itemId: item.id, name: getBagItemName(item), quantity: item.kind === "equipment" ? 1 : item.quantity,
      revision: current.revision,
    });
  }

  function blockPausedInteraction(event: SyntheticEvent) {
    if (!connectionPaused.current) return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <main ref={game} className="ld-game" aria-label={mapName} {...itemDrag.handlers} onContextMenuCapture={event => event.preventDefault()}
      onClickCapture={event => {
        itemDrag.handlers.onClickCapture(event);
        if (event.defaultPrevented) return;
        const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>("button:not(:disabled)");
        if (button && button.getAttribute("aria-disabled") !== "true") audio.playUi(Number(button.dataset.uiSound ?? 17));
      }}
      onDragOver={event => {
        if (connectionPaused.current || status !== "ready" || !event.dataTransfer.types.includes(SHORTCUT_MIME) ||
          !(event.target instanceof Element) || event.target.closest(".ld-native-action")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={event => {
        if (connectionPaused.current || status !== "ready" || !event.dataTransfer.types.includes(SHORTCUT_MIME) ||
          !(event.target instanceof Element) || event.target.closest(".ld-native-action")) return;
        event.preventDefault();
        const drag = readShortcutDrag(event.dataTransfer);
        if (drag) combat.removeShortcut(drag.fromIndex, drag.id);
      }}>
      <ReliveFade id={reliveFadeId} />
      <canvas key={attempt} ref={canvas} className="ld-world" aria-label={"Cảnh 3D " + mapName}
        style={dead ? { filter: `url("#${reliveFadeId}")` } : undefined}
        data-ground-aim={groundSkillId !== undefined || petGroundSkillId !== undefined || undefined}
        onDragOver={status === "ready" && !reconnecting ? acceptBagItemDrag : undefined}
        onDrop={status === "ready" && !reconnecting ? onGroundDrop : undefined} />
      <img ref={itemDrag.preview} className="ld-item-drag-preview" alt="" aria-hidden="true" draggable={false} />
      <div className="ld-gameplay-ui" inert={reconnecting || status === "error"}
        onClickCapture={blockPausedInteraction} onKeyDownCapture={blockPausedInteraction} onSubmitCapture={blockPausedInteraction}
        onPointerDownCapture={blockPausedInteraction} onChangeCapture={blockPausedInteraction}>
        <HudFontProvider font={hudInterface.font}><EquipmentTooltipScope labels={hudInterface.labels}>
        <NativeTooltips root={game} />
        <span ref={playerLabel} className="ld-world-player-label" hidden aria-hidden="true">{character.name}</span>
        <ChatSpeech active={status === "ready" && !travelling} map={mapId} speeches={speeches} nodes={speechNodes} />
        <div ref={speechAnchor} className="ld-world-npc-speech" hidden>
          {thienTuSpeech && <div className="ld-paopao" key={thienTuSpeech.at} data-speaker={thienTuSpeech.speaker}>
            <BitmapWords value={thienTuSpeech.text} className="ld-paopao-word" />
          </div>}
        </div>
        <div ref={huntSpeechAnchor} className="ld-world-npc-speech ld-world-player-speech" hidden>
          {huntSpeech && <div className={huntSpeech.voiceDurationMs === undefined ? "ld-paopao" : "ld-paopao ld-paopao-voiced"}
            key={huntSpeech.at} data-speaker={huntSpeech.name}>
            <BitmapWords value={huntSpeech.text} className="ld-paopao-word" />
          </div>}
        </div>
        <div ref={hud} className="ld-native-hud">
          <ChatPanel active={status === "ready" && !travelling}
            shortcuts={!mapOpen && !reconnecting && !autoOpen && !displayOpen && !soundOpen && !discard && !rankingOpen && !victoryOpen && !voucherOpen}
            hasSchool={combatState.schoolId !== null} lines={chatLines} send={sendChat} onNotice={chatNotice} />
          <NativeTop player={{ ...character, maxHp: resources.maxHp, maxMp: resources.maxMp, maxRage: resources.maxRage }}
            portrait={playerPortrait}
            pet={ownPet && { ...ownPet, xp: ownPetRecord?.xp ?? 0, maxXp: petXpToNext(ownPet.level), now: combatState.now,
              buffs: combat.presentPeerBuffs(ownPet.buffs) }}
            onSelectPet={ownPet ? () => world.current?.selectPet(ownPet.id) : undefined} onTogglePet={openFightingPet}
            onPetAction={ownPetRecord && canInteract ? type => { void sendPet({ type, petId: ownPetRecord.id }); } : undefined}
            autoOpen={autoOpen && ready} autoEnabled={autoSettings.enabled} onOpenAuto={() => setAutoOpen(true)}
            guideOpen={guideOpen && ready} onToggleGuide={() => setGuideOpen(open => !open)}
            mapOpen={mapOpen} shopOpen={!!windows.shop} ready={ready} onMapOpenChange={setMapOpen}
            onToggleShop={() => toggleWindow("shop")} onSelectPlayer={() => world.current?.selectPlayer()}
            onTravel={travelOnMap} mapLayerRef={mapLayer} mapCoordinates={mapCoordinates} gameHour={gameHour}
            onSetGameHour={setGameTime} mapId={mapId} onGate={visitGate} markers={mapMarkers} readGuideDestinations={readGuideDestinations}
            onGuideNavigate={(point, npc) => ready && currentMap.current === mapId && (world.current?.goToGuidePoint(point, npc) ?? false)} />
          <NativeAction ready={ready} mounted={combatState.mounted} bagOpen={!!windows.bag} characterOpen={!!windows.character}
            onToggleMount={toggleMount} onToggleBag={() => toggleWindow("bag")} onToggleCharacter={() => toggleWindow("character")}
            petOpen={petOpen} onTogglePet={togglePetPanel}
            petActions={ownPetRecord && canInteract ? { record: ownPetRecord, now: combatState.now, cooldowns: combatState.cooldowns,
              aimingSkillId: petGroundSkillId, onCast: skillId => { void activatePet({ type: "cast", petId: ownPetRecord.id, skillId }); } } : undefined}
            skillsOpen={!!windows.skills} onToggleSkills={() => toggleWindow("skills")} onOpenDisplay={() => setDisplayOpen(true)}
            onOpenSound={() => setSoundOpen(true)}
            renderCombatSlot={(index, className, style) => {
              const id = activeShortcuts?.[index] ?? undefined;
              const recovery = id === undefined ? undefined : RECOVERY_ITEMS.get(id);
              const skill = findCombatSkill(combat.catalog, combatState.schoolId, id);
              const endsAt = skill ? cooldownEndsAt(combatState, skill)
                : recovery ? combatState.cooldowns[recoveryCooldownKey(recovery)] ?? 0 : 0;
              const cooldownMs = Math.max(0, Math.ceil((endsAt - combatState.now) / 1000)) * 1000;
              return <CombatHotbarSlot index={index} className={className} backgroundPositionX={style?.backgroundPositionX}
                skill={skill} cooldownMs={cooldownMs} recovery={recovery}
                recoveryItem={recovery && getRecoveryItem(equipmentState, recovery.id)}
                disabled={!ready} onShortcut={activateCombatSlot} onBind={combat.changeSlot}
                onMoveShortcut={combat.moveShortcut} onClearShortcut={clearCombatSlot} />;
            }} />
          {status === "ready" && <CombatOverlay state={combatState} catalog={combat.catalog} anchors={anchors} petSkillFloats={petSkillFloats}
            player={{ ...character, portrait: playerPortrait }} petTargetSpecies={targetPet?.speciesId}
            onCancelBuff={canInteract ? instanceId => { void send({ type: "cancelBuff", instanceId }); } : undefined}
            onPracticeTarget={mapId === "luoyang" ? role => combat.command({ type: "setPracticeTarget", role }) : undefined}
            onPracticeAction={mapId === "luoyang" ? action => combat.command({ type: "practiceAction", action }) : undefined} />}
        </div>
        {status === "ready" && schoolDialogOpen && <div className="ld-equipment-layers">
          <CombatSchoolDialog schools={combat.catalog.schools} currentSchoolId={combatState.schoolId}
            npcName={SECT_TRAINER_NAME} onClose={() => setSchoolDialogOpen(false)} onJoin={schoolId => {
              if (!world.current?.isNearCombatTrainer()) return;
              combat.join(schoolId);
              setSchoolDialogOpen(false);
              openWindow("skills");
            }} />
        </div>}
        {equipmentMounted && <div data-equipment-panel className="ld-equipment-layer">
          <EquipmentPanels state={{ ...equipmentState, character }} characterStats={displayedStats}
            windows={status === "ready" ? windows : CLOSED_WINDOWS} openingOrder={openingOrder} onClose={closeWindow}
            onGemChange={changeGem} onMessage={showMessage} discard={status === "ready" ? discard : null}
            onDiscardClose={closed => setDiscard(current => current === closed ? null : current)}
            onUseVoucher={setVoucherId}
            onSellItem={canInteract && windows.pharmacy ? itemId => {
              void runService(() => act({ type: "sellAtPharmacy", itemId }));
            } : undefined}
            pharmacySellMode={pharmacySellMode}
            renderPharmacy={canInteract ? placement => <NpcPharmacyPanel placement={placement}
              gold={equipmentState.wallet.gold} jiaozi={equipmentState.wallet.jiaozi}
              buyback={equipmentState.npcShopBuyback ?? []} pending={servicePending}
              sellMode={pharmacySellMode} onSellModeChange={setPharmacySellMode} onClose={closeServiceNpc}
              onBuy={(templateId, quantity) => { void runService(() => act({ type: "buyMedicine", templateId, quantity })); }}
              onBuyback={saleId => { void runService(() => act({ type: "buyBackAtPharmacy", saleId })); }} /> : undefined}
            act={act} graphicsQuality={display.quality} cooldownState={combatState}
            characterVisual={(characterOpen || (!mobile && characterPreviewOpened)) && <CharacterPreview {...equipmentAppearance(equipmentState.equipped)}
              appearance={previewAppearance ?? appearance} visible={ready && characterOpen}
              weaponName={EQUIPMENT_TEMPLATES.get((equipmentState.equipped[WEAPON_SKIN_SLOT] ?? equipmentState.equipped[0])?.itemId ?? 0)?.name}
              quality={display.quality} />}
            renderLoot={ready && hoaDangLoot ? placement => <LootWindow key={hoaDangLoot.id} busy={collecting} placement={placement}
              items={hoaDangLoot.items.map(item => ({ id: String(item.itemId), item }))}
              message={hoaDangLoot.items.length ? undefined : "Bọc Hoa Đăng này trống."}
              onClose={() => closeWindow("loot")} onTake={id => { void collectHoaDangLoot(Number(id)); }}
              onTakeAll={() => { void collectHoaDangLoot(); }} /> : ready && loot?.length ? placement =>
              <LootWindow key={loot[0].groupId ?? loot[0].id} busy={collecting} placement={placement}
              items={loot}
              onClose={() => closeWindow("loot")} onTake={id => { void collectLoot(id); }}
              onTakeAll={() => { void collectLoot(loot[0].id, true); }} /> : undefined}
            renderSkills={placement => <SkillBook key={combatState.schoolId ?? "no-school"} school={school} basicSkills={knownBasicSkills}
              npcName={SECT_TRAINER_NAME} onClose={() => closeWindow("skills")} onCast={combat.cast}
              onFillShortcuts={canFillShortcuts ? combat.fillEmptySlots : undefined} placement={placement} />} />
        </div>}
        {canInteract && serviceNpc?.id === PHARMACY_NPC_ID && serviceNpc.page === "menu" &&
          <NpcServiceMenu title={NPC_PHARMACY_MENU.name} text={NPC_PHARMACY_MENU.greeting} onClose={closeServiceNpc}
            choices={[{ label: NPC_PHARMACY_MENU.menuLabel, select: () => {
              setServiceNpc({ id: PHARMACY_NPC_ID, page: "service" });
              setDesktop(current => openEquipmentWindow(current, "pharmacy"));
            } }]} />}
        {canInteract && serviceNpc?.id === VAN_DIEU_DIEU_NPC_ID &&
          <PetNpcDialog roster={petRoster} bag={equipmentState.bag.items} send={sendPet} onClose={closeServiceNpc}
            itemUseRef={petServiceItemUse} onOpenBag={() => setDesktop(current => openEquipmentWindow(current, "bag"))} />}
        {canInteract && serviceNpc && appearanceNpc && appearanceKind && (serviceNpc.page === "service"
          ? <AppearanceServiceDialog key={appearanceKind} kind={appearanceKind} appearance={appearance}
            pending={servicePending} onPreview={setPreviewAppearance} onConfirm={confirmAppearance} onClose={closeServiceNpc} />
          : <NpcServiceMenu key={appearanceKind} title={appearanceNpc.name} onClose={closeServiceNpc}
            text={[serviceNpc.page === "intro" ? appearanceNpc.guide : appearanceNpc.greeting]}
            onBack={serviceNpc.page === "intro" ? () => setServiceNpc({ id: serviceNpc.id, page: "menu" }) : undefined}
            choices={serviceNpc.page === "menu" ? [
              { label: appearanceNpc.introduction, select: () => setServiceNpc({ id: serviceNpc.id, page: "intro" }) },
              { label: appearanceNpc.option, select: () => setServiceNpc({ id: serviceNpc.id, page: "service" }) },
            ] : undefined} />)}
        {ready && healerOpen && <HealerPanel fee={quoteTreatment(character.level, combatState)}
          onTreat={fee => act({ type: "treatAtHealer", fee })} onClose={() => setHealerOpen(false)} />}
        {!mapOpen && victoryOpen && <ThienTuVictoryDialog disabled={reconnecting}
          onConfirm={() => send({ type: "confirmThienTuVictory" })} />}
        {ready && vanVuongOpen && !rankingOpen && !victoryOpen && <VanVuongDialog bachLamHyMap={bachLamHyMap}
          onRanking={() => setRankingOpen(true)} onClose={() => setVanVuongOpen(false)} />}
        {ready && tokenOpen && !victoryOpen && <TokenDialog state={equipmentState} send={sendUpgrade} onClose={() => setTokenOpen(false)} />}
        {ready && tattooOpen && !victoryOpen && <TattooDialog state={equipmentState} send={sendUpgrade} onClose={() => setTattooOpen(false)} />}
        {ready && ForgeDialog && !victoryOpen && <ForgeDialog state={equipmentState} send={sendUpgrade} onClose={() => setForge(undefined)} />}
        {ready && hiddenWeaponOpen && !victoryOpen && <HiddenWeaponDialog state={equipmentState} send={sendUpgrade} onClose={() => setHiddenWeaponOpen(false)} />}
        {ready && starterOpen && !victoryOpen && <StarterDialog taken={starterTaken} take={takeStarterSet} onClose={() => setStarterOpen(false)}
          school={school?.name} />}
        {ready && warOpen && !victoryOpen && <WarDialog guild={guild} war={war?.view} send={sendWar} onClose={() => setWarOpen(false)} />}
        {status === "ready" && !reconnecting && !travelling && war?.view.self &&
          <WarPanel guild={guild} war={war.view} clockOffset={war.clockOffset} send={sendWar} />}
        {ready && phoenixOpen && !victoryOpen && <PhoenixDialog guild={guild} view={phoenix?.view} send={sendPhoenix} onClose={() => setPhoenixOpen(false)} />}
        {status === "ready" && !reconnecting && !travelling && phoenix?.view.self &&
          <PhoenixPanel guild={guild} view={phoenix.view} clockOffset={phoenix.clockOffset} send={sendPhoenix}
            position={playerPoint} onFlag={() => world.current?.takePhoenixFlag()} onPrize={id => world.current?.openLootBag(id)} />}
        {ready && tongLieuOpen && !victoryOpen && <TongLieuDialog view={tongLieu?.view} clockOffset={tongLieu?.clockOffset ?? 0} send={sendTongLieu}
          onClose={() => setTongLieuOpen(false)} />}
        {status === "ready" && !reconnecting && !travelling && tongLieu &&
          <TongLieuPanel view={tongLieu.view} clockOffset={tongLieu.clockOffset} send={sendTongLieu} position={playerPoint} />}
        {ready && guideOpen && !rankingOpen && !victoryOpen && <GuideDialog onClose={() => setGuideOpen(false)} />}
        {canInteract && mapId === "luoyang" && <HoaDangWindows npcPage={hoaniniPage} onNpcPageChange={setHoaniniPage}
          scene={hoaDangScene} player={hoaDangPlayer} target={hoaDangTarget} closeTarget={() => setHoaDangTarget(undefined)}
          hasHammer={equipmentState.bag.items.some(item => item?.kind === "loot" && item.itemId === HOA_DANG_HAMMER && !item.locked)}
          hasProtection={equipmentState.bag.items.some(item => item?.kind === "loot" && item.itemId === HOA_DANG_PROTECTION && !item.locked)}
          send={sendHoaDang} />}
        {ready && rankingOpen && !victoryOpen && <ThienTuRanking onClose={() => setRankingOpen(false)} />}
        {ready && thienTuOpen && !rankingOpen && !victoryOpen && <ThienTuDialog canChallenge={thienTuOpen === "challenge"}
          completed={thienTuOpen === "completed"} onClose={() => setThienTuOpen(undefined)}
          onRanking={() => setRankingOpen(true)}
          onChallenge={() => {
            if (!world.current?.beginThienTu()) setThienTuOpen(undefined);
          }} />}
        {!mapOpen && status === "ready" && combatState.defeatedAt !== undefined && !duel?.view.match && !war?.view.self && !isBattleMap(mapId) &&
          <RelivePanel key={combatState.defeatedAt} defeatedAt={combatState.defeatedAt} busy={!!travelling} onRelease={releaseSpirit} />}
        {status === "ready" && !reconnecting && !travelling && <DuelPanel duel={duel?.view} clockOffset={duel?.clockOffset ?? 0}
          selectedPeer={selectedPeer && !selectedPeer.challenging && !isBattleMap(mapId) ? selectedPeer : undefined}
          schoolName={id => combat.catalog.schools.find(entry => entry.id === id)?.name}
          send={intent => { void sendAction({ type: "duel", intent }); }} />}
        <div className="ld-hud-notifications">
          <BossKillBanner announcement={announcement} onFinished={finishAnnouncement} />
          <HudMessages messages={messages}
            hint={ready && groundSkillName ? `Chọn điểm trên mặt đất cho ${groundSkillName}. Esc để hủy.` : undefined} />
        </div>
        {autoOpen && ready && <AutoRongVietDialog settings={autoSettings} equipment={equipmentState}
          catalog={combat.catalog} schoolId={combatState.schoolId} position={autoDialogPosition}
          onChange={changeAutoSettings} onClose={() => setAutoOpen(false)} />}
        {canInteract && petOpen && <PetPanel roster={petRoster} selectedPetId={selectedPetId} onSelectPet={setSelectedPetId}
          playerLevel={character.level} foodAvailable={petFoodAvailable} send={activatePet} onClose={closePetPanel} />}
        {canInteract && petInspectMenu && <PetInspectMenu x={petInspectMenu.x} y={petInspectMenu.y}
          onInspect={() => { void inspectSelectedPet(); }} onClose={closePetInspection} />}
        {canInteract && petInspection && <PetPanel key={petInspection.id} inspection={petInspection}
          playerLevel={character.level} foodAvailable={false} onClose={closePetInspection} />}
        {ready && !victoryOpen && voucherOpen && <AutoRongVietVoucherDialog key={voucher.id} item={voucher} onClose={() => setVoucherId(undefined)}
          onSubmit={zaloPhone => sendAction({ type: "equipment", intent: { type: "submitAutoVoucher", itemId: voucher.id, zaloPhone,
            expectedRevision: currentEquipment.current.revision } })} />}
        </EquipmentTooltipScope></HudFontProvider>
      </div>
      {travelling && <div className="ld-scene-transition" role="status" aria-label={"Đang đến " + GAME_MAPS[travelling].name}>
        <div className="ld-scene-transition-board"><span>Đến {GAME_MAPS[travelling].name}</span></div>
      </div>}
      {status === "loading" && <EntryLoading mapName={mapName} step={entryStep} onSettings={() => setDisplayOpen(true)} />}
      {status === "ready" && reconnectNotice && <div className="ld-reconnect-status" role="status">Đang kết nối lại…</div>}
      {status === "error" && (
        <div className="ld-bootstrap" role="status">
          <div>
            <p>{errorMessage}</p>
            <button type="button" onClick={retry}>Thử lại</button>
            <a href={LUOYANG_PATH}>Về sảnh</a>
            <button type="button" onClick={() => setDisplayOpen(true)}>Thiết lập hiển thị</button>
          </div>
        </div>
      )}
      {displayOpen && (!dead || status !== "ready") && <DisplaySettingsDialog value={display} deviceQuality={deviceQuality}
        fullscreen={document.fullscreenEnabled ? document.fullscreenElement === game.current : undefined}
        onApply={applyDisplay} onClose={() => setDisplayOpen(false)} />}
      {soundOpen && <SoundSettingsDialog value={soundSettings} onClose={() => setSoundOpen(false)} onApply={value => {
        applySoundSettings(value);
        setSoundOpen(false);
      }} />}
    </main>
  );
}

function fitHud(surface: HTMLCanvasElement, overlay: HTMLDivElement) {
  const { width, height } = surface.getBoundingClientRect();
  if (width === 0 || height === 0) return;
  const scale = Math.min(1, width / NATIVE_HUD_WIDTH, height / NATIVE_HUD_HEIGHT);
  overlay.style.width = width / scale + "px";
  overlay.style.height = height / scale + "px";
  surface.parentElement?.style.setProperty("--ld-hud-scale", String(scale));
}
