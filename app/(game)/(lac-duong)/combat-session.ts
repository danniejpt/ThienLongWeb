import { BASIC_STEALTH_ID, MOUNT_SKILL } from "@/lib/lac-duong-combat/basic-skills";
import { getCombatCatalog, getDefaultAttackSkill } from "@/lib/lac-duong-combat/catalog";
import { canQueueSkill, canStartSkill, combatAllowsMovement, combatDisorientation, createCombatState, isHostileTarget,
  nextCombatDeadline, recoverPlayerRage, updateCombat } from "@/lib/lac-duong-combat/engine";
import { findCombatSkill, isMobRecipient, SHORTCUT_KEYS, skillTargetsGround, type ArenaBounds, type ArenaPoint, type CombatCommand,
  type CombatMobTarget, type CombatState, type CombatStatusDisplay, type GroundTarget,
  type Recipient, type ShortcutSlots } from "@/lib/lac-duong-combat/model";
import { RECOVERY_ITEMS } from "@/lib/lac-duong-combat/recovery-items";
import { BASIC_SHORTCUT_PROFILE, canBindShortcut, EMPTY_SHORTCUTS, fillShortcuts, keyboardSlot, readShortcutBindings } from "@/lib/lac-duong-combat/shortcuts";
import { loadCombatClientMedia } from "./combat-client-media";
import { equipmentCombatCommand } from "@/lib/luoyang-online/equipment-combat";
import type { ActionResult, GameAction } from "@/lib/luoyang-online/protocol";
import type { EquipmentState } from "./equipment-state";

const SCHOOL_KEY = "ld-lac-duong-school-v1";
const SHORTCUT_KEY = "ld-lac-duong-combat-shortcuts-v1";
const HUD_STEP = 80;
const RESULT_DURATION = 2_000;
export const COMBAT_FLOAT_MS = 1_800;
const RECOVERY_INTERVAL_MS = 3_000; // Obj_Human::HeartBeat_Recover in the server snapshot.
const REPEAT_REQUEST_MS = 180;

const validSlot = (index: number) => Number.isInteger(index) && index >= 0 && index < SHORTCUT_KEYS.length;
export type CombatAnchor = { x: number; y: number };
export type CombatAnchors = Partial<Record<Recipient, CombatAnchor>>;
export type PetSkillFloat = { key: string; text: string; at: number; shownAt: number; anchor: CombatAnchor };
type ShortcutBindings = Record<number, ShortcutSlots>;

export function createCityCombatSession({ initialState, now: time = () => performance.now(), send, saveShortcuts, random, recoveryAt }: {
  initialState?: CombatState;
  now?: () => number;
  send?: (action: GameAction) => void;
  saveShortcuts?: (schoolId: number | null, slots: ShortcutSlots) => Promise<ActionResult>;
  random?: () => number;
  recoveryAt?: number;
} = {}) {
  let catalog = getCombatCatalog();
  let media: Awaited<ReturnType<typeof loadCombatClientMedia>> | undefined;
  let state = initialState ?? createCombatState();
  let bindings = readShortcutBindings(null, catalog);
  let savedOnlineBindings: ShortcutBindings | undefined;
  const pendingShortcutBindings: ShortcutBindings = {};
  let anchors: CombatAnchors = {};
  let petSkillFloats: readonly PetSkillFloat[] = [];
  let nextPetFloatExpiry = Infinity;
  let groundSkillId: number | undefined;
  let snapshot = { state, bindings, anchors, petSkillFloats, groundSkillId };
  let nextHudUpdate = 0;
  let nextRecoveryAt = recoveryAt;
  let equipmentInitialized = !!initialState;
  let latestEquipment: EquipmentState | undefined;
  let stopWalking = false;
  let defaultAttackLocked = false;
  let defaultActionId: number | undefined;
  let queuedManualSkill: { id: number; ground?: ArenaPoint } | undefined;
  let pendingSelection: { target: Recipient | null; expiresAt: number } | undefined;
  let lastSkillRequest: { id: number; target: Recipient | null; at: number } | undefined;
  let lastAttackRequest: { target: Recipient; at: number } | undefined;
  const listeners = new Set<() => void>();

  function publish() {
    snapshot = { state: media?.presentState(state) ?? state, bindings, anchors, petSkillFloats, groundSkillId };
    for (const listener of listeners) listener();
  }

  function clearAttack() {
    defaultAttackLocked = false;
    defaultActionId = undefined;
    queuedManualSkill = undefined;
  }

  function selectTarget(target: Recipient | null, now: number) {
    if (!send) {
      if (target !== state.selectedTarget) command(target ? { type: "selectTarget", selected: true, target }
        : { type: "selectTarget", selected: false }, now);
      return;
    }
    const pending = pendingSelection && now < pendingSelection.expiresAt ? pendingSelection : undefined;
    if ((pending ? pending.target : state.selectedTarget) === target) return;
    pendingSelection = { target, expiresAt: now + REPEAT_REQUEST_MS };
    send({ type: "select", target });
  }

  function applyCommand(command: CombatCommand, now: number) {
    const previousSchool = state.schoolId;
    const previousTarget = state.selectedTarget;
    state = updateCombat(state, command, catalog, now, random);
    if (state.selectedTarget !== previousTarget || state.schoolId !== previousSchool || state.player.hp <= 0 ||
      command.type === "reset" || command.type === "setPracticeTarget" ||
      (command.type === "interrupt" && command.reason === "cancel")) clearAttack();
    if (state.schoolId !== previousSchool || state.player.hp <= 0 || command.type === "reset") groundSkillId = undefined;
    return state;
  }

  function command(command: CombatCommand, now = time()) {
    if (send) {
      if (command.type === "selectTarget") selectTarget(command.selected ? command.target ?? "dummy" : null, now);
      if (command.type === "interrupt" && command.reason === "cancel") send({ type: "cancel" });
      if (command.type === "setPracticeTarget") send({ type: "practiceTarget", role: command.role ?? null });
      if (command.type === "practiceAction") send({ type: "practiceAction", command: command.action });
      return state;
    }
    const next = applyCommand(command, now);
    publish();
    return next;
  }

  function toggleMount(now = time()) {
    if (send) { send({ type: "mount" }); return true; }
    const previousCastId = state.cast?.id;
    const { cast } = applyCommand({ type: "toggleMount" }, now);
    const started = cast?.skillId === MOUNT_SKILL.id && cast.id !== previousCastId;
    if (started) {
      clearAttack();
      groundSkillId = undefined;
      stopWalking = true;
    }
    publish();
    return started;
  }

  function dismount(now = time()) {
    if (send) return;
    if (state.mounted || state.cast?.skillId === MOUNT_SKILL.id) {
      command({ type: "setMounted", mounted: false }, now);
    }
  }

  function currentSchool() {
    return catalog.schools.find(school => school.id === state.schoolId);
  }

  function shortcutProfile() {
    return state.schoolId ?? BASIC_SHORTCUT_PROFILE;
  }

  function currentSkill(id: number | undefined) {
    return findCombatSkill(catalog, state.schoolId, id);
  }

  function defaultAttackSkill() {
    return getDefaultAttackSkill(currentSchool());
  }

  function bindSchoolSkills(schoolId: number) {
    const school = currentSchool();
    if (school && !bindings[schoolId]) bindings = { ...bindings, [schoolId]: fillShortcuts(school) };
  }

  function saveBindings() {
    try { localStorage.setItem(SHORTCUT_KEY, JSON.stringify(bindings)); } catch { /* Current bindings remain active. */ }
  }

  function reconcileOnlineBindings() {
    const next = { ...savedOnlineBindings, ...pendingShortcutBindings };
    const schoolId = state.schoolId;
    const school = currentSchool();
    if (schoolId !== null && school && !next[schoolId]) next[schoolId] = fillShortcuts(school);
    for (const profile of Object.keys(next).map(Number)) {
      const previous = bindings[profile];
      const slots = next[profile];
      if (previous?.length === slots.length && slots.every((id, index) => id === previous[index])) {
        next[profile] = previous;
      }
    }
    bindings = next;
  }

  function updateShortcutSlots(slots: ShortcutSlots) {
    const schoolId = state.schoolId;
    const profile = shortcutProfile();
    bindings = { ...bindings, [profile]: slots };
    if (send && saveShortcuts) pendingShortcutBindings[profile] = slots;
    publish();
    if (!send) saveBindings();
    else if (saveShortcuts) {
      const settled = () => {
        if (pendingShortcutBindings[profile] !== slots) return;
        delete pendingShortcutBindings[profile];
        // The server sends the authoritative snapshot before the receipt.
        reconcileOnlineBindings();
        publish();
      };
      void saveShortcuts(schoolId, slots).then(settled, settled);
    }
  }

  function load(schoolName: string) {
    if (send) return;
    clearAttack();
    groundSkillId = undefined;
    let savedSchool = catalog.schools.find(school => school.name === schoolName)?.id;
    try {
      bindings = readShortcutBindings(localStorage.getItem(SHORTCUT_KEY), catalog);
      const rawSchool = localStorage.getItem(SCHOOL_KEY);
      if (rawSchool !== null && catalog.schools.some(school => school.id === Number(rawSchool))) savedSchool = Number(rawSchool);
    } catch {
      // Playing in memory still works when storage is disabled.
    }
    if (savedSchool !== undefined) {
      state = updateCombat(state, { type: "joinSchool", schoolId: savedSchool }, catalog, time(), random);
      if (!bindings[savedSchool]) {
        bindSchoolSkills(savedSchool);
        saveBindings();
      }
    }
    publish();
  }

  function join(schoolId: number) {
    if (send) { send({ type: "joinSchool", schoolId }); return; }
    if (state.schoolId === schoolId) return;
    const next = updateCombat(state, { type: "joinSchool", schoolId }, catalog, time(), random);
    if (next.schoolId !== schoolId) return;
    state = next;
    clearAttack();
    groundSkillId = undefined;
    bindSchoolSkills(schoolId);
    try { localStorage.setItem(SCHOOL_KEY, String(schoolId)); } catch { /* Current session retains the school. */ }
    saveBindings();
    if (latestEquipment) syncEquipment(latestEquipment);
    else publish();
  }

  function changeSlot(index: number, id: number | null) {
    if (!validSlot(index) || (id !== null && !canBindShortcut(catalog, state.schoolId, id))) return;
    const slots = [...(bindings[shortcutProfile()] ?? EMPTY_SHORTCUTS)];
    if (slots[index] === id) return;
    slots[index] = id;
    updateShortcutSlots(slots);
  }

  function moveShortcut(fromIndex: number, toIndex: number, id: number) {
    if (fromIndex === toIndex || !validSlot(fromIndex) || !validSlot(toIndex)) return;
    const current = bindings[shortcutProfile()];
    if (!current || current[fromIndex] !== id || current[toIndex] === id) return;
    const slots = [...current];
    slots[fromIndex] = current[toIndex] ?? null;
    slots[toIndex] = id;
    updateShortcutSlots(slots);
  }

  function fillEmptySlots() {
    const school = currentSchool();
    if (!school) return;
    const current = bindings[school.id] ?? EMPTY_SHORTCUTS;
    const slots = fillShortcuts(school, current);
    if (slots.some((id, index) => id !== current[index])) updateShortcutSlots(slots);
  }

  function removeShortcut(index: number, id: number) {
    if (id === slotId(index)) changeSlot(index, null);
  }

  function dispatchSkill(skillId: number, now: number, automatic: boolean, ground?: GroundTarget): boolean {
    const firstNewEvent = state.nextId;
    const next = applyCommand({ type: "cast", skillId, ground }, now);
    const cast = next.events.at(-1)?.kind === "blocked" ? undefined : next.events.find(event =>
      event.id >= firstNewEvent && event.kind === "cast" && event.skillId === skillId);
    if (cast) {
      stopWalking = true;
      if (skillId === BASIC_STEALTH_ID) defaultAttackLocked = false;
      defaultActionId = automatic ? cast.castId : undefined;
      if (!automatic) queuedManualSkill = undefined;
      if (ground) groundSkillId = undefined;
    }
    publish();
    return !!cast;
  }

  function settleDeadlines(now: number) {
    if (nextCombatDeadline(state) <= now) command({ type: "advance" }, now);
  }

  function defaultOccupiesAction(now: number) {
    return defaultActionId !== undefined &&
      (state.cast ? state.cast.id === defaultActionId : state.recoveryUntil > now);
  }

  function cast(skillId: number, now = time()) {
    if (combatDisorientation(state, now)) return;
    if (send) {
      const skill = currentSkill(skillId);
      if (!skill || state.player.hp <= 0) return;
      if (skillTargetsGround(skill) && skill.support !== "unavailable") {
        if (groundSkillId === skill.id) return;
        groundSkillId = skill.id;
        publish();
      } else {
        cancelGroundTarget();
        const target = pendingSelection && now < pendingSelection.expiresAt ? pendingSelection.target : state.selectedTarget;
        if (lastSkillRequest?.id === skillId && lastSkillRequest.target === target &&
          (now - lastSkillRequest.at < REPEAT_REQUEST_MS || state.cast?.skillId === skillId)) return;
        lastSkillRequest = { id: skillId, target, at: now };
        send({ type: "cast", skillId });
      }
      return;
    }
    settleDeadlines(now);
    if (state.player.hp <= 0) return;
    const skill = currentSkill(skillId);
    if (skill && skillTargetsGround(skill) && skill.support !== "unavailable") {
      groundSkillId = skillId;
      queuedManualSkill = undefined;
      publish();
      return;
    }
    cancelGroundTarget();
    const defaultSkill = defaultAttackSkill();
    if (defaultSkill?.id === skillId && isHostileTarget(state, state.selectedTarget)) {
      if (defaultOccupiesAction(now)) return;
      if (dispatchSkill(skillId, now, true)) defaultAttackLocked = true;
      return;
    }
    if (defaultOccupiesAction(now) && skill) {
      const earliestStart = Math.max(now, state.recoveryUntil, state.cast?.endsAt ?? now);
      if (canQueueSkill(state, skill, earliestStart)) {
        queuedManualSkill = { id: skill.id };
        return;
      }
    }
    dispatchSkill(skillId, now, false);
  }

  function castAt(ground: GroundTarget, now = time()) {
    if (combatDisorientation(state, now)) return false;
    if (send) {
      if (groundSkillId === undefined) return false;
      send({ type: "cast", skillId: groundSkillId, ground: { x: ground.x, z: ground.z } });
      cancelGroundTarget();
      return true;
    }
    settleDeadlines(now);
    const skill = currentSkill(groundSkillId);
    if (!skill) return false;
    if (!skill.teleport && defaultOccupiesAction(now)) {
      const earliestStart = Math.max(now, state.recoveryUntil, state.cast?.endsAt ?? now);
      if (canQueueSkill(state, skill, earliestStart, ground)) {
        queuedManualSkill = { id: skill.id, ground };
        groundSkillId = undefined;
        publish();
        return true;
      }
    }
    return dispatchSkill(skill.id, now, false, ground);
  }

  function cancelGroundTarget() {
    if (groundSkillId === undefined) return false;
    groundSkillId = undefined;
    publish();
    return true;
  }

  function runQueuedManual(now: number): boolean {
    if (queuedManualSkill === undefined) return false;
    if (state.cast || state.recoveryUntil > now) return true;
    const { id, ground } = queuedManualSkill;
    const skill = currentSkill(id);
    queuedManualSkill = undefined;
    return !!skill && canStartSkill(state, skill, now, ground) && dispatchSkill(skill.id, now, false, ground);
  }

  function attackDefault(now = time(), target = state.selectedTarget) {
    if (send) {
      if (!target || (lastAttackRequest?.target === target && now - lastAttackRequest.at < REPEAT_REQUEST_MS)) return;
      lastAttackRequest = { target, at: now };
      send({ type: "attack", target });
      return;
    }
    settleDeadlines(now);
    if (runQueuedManual(now)) return;
    const skill = defaultAttackSkill();
    if (skill) dispatchSkill(skill.id, now, true);
  }

  function lockDefaultAttack() {
    defaultAttackLocked = isHostileTarget(state, state.selectedTarget) && !!defaultAttackSkill();
  }

  function tickDefaultAttack(now: number, paused: boolean) {
    if (send) return;
    if (groundSkillId !== undefined) return;
    if (queuedManualSkill === undefined && (!defaultAttackLocked || paused)) return;
    settleDeadlines(now);
    if (runQueuedManual(now) || !defaultAttackLocked || paused || !isHostileTarget(state, state.selectedTarget)) return;
    const skill = defaultAttackSkill();
    if (skill && canStartSkill(state, skill, now)) dispatchSkill(skill.id, now, true);
  }

  function slotId(index: number) {
    return bindings[shortcutProfile()]?.[index] ?? null;
  }

  function activateSlot(index: number, useRecovery?: (itemId: number) => void, now = time()) {
    const id = slotId(index);
    if (id === null) return;
    if (RECOVERY_ITEMS.has(id)) useRecovery?.(id);
    else cast(id, now);
  }

  function mayRepeatSkill(id: number, now: number) {
    if (RECOVERY_ITEMS.has(id)) return false;
    if (!send) return queuedManualSkill === undefined && !defaultOccupiesAction(now);
    if (lastSkillRequest?.id === id && now - lastSkillRequest.at < REPEAT_REQUEST_MS) return false;
    const skill = currentSkill(id);
    return !!skill && !skillTargetsGround(skill) && canStartSkill(state, skill, now);
  }

  function syncEquipment(equipment: EquipmentState) {
    if (send) return;
    latestEquipment = equipment;
    command(equipmentCombatCommand(equipment, state.schoolId, !equipmentInitialized));
    equipmentInitialized = true;
  }

  function tick(now: number, position: ArenaPoint, walked: boolean) {
    if (send) return state;
    nextRecoveryAt ??= now + RECOVERY_INTERVAL_MS;
    const ticks = Math.max(0, Math.floor((now - nextRecoveryAt) / RECOVERY_INTERVAL_MS) + 1);
    nextRecoveryAt += ticks * RECOVERY_INTERVAL_MS;
    const previousEvents = state.nextId;
    const shownTime = snapshot.state.now;
    if (!state.flight && (state.position.x !== position.x || state.position.z !== position.z)) {
      applyCommand({ type: "syncPosition", position, ordinaryMovement: walked }, now);
    }
    const deadline = nextCombatDeadline(state);
    const timed = !!state.cast || !!state.flight || state.recoveryUntil > shownTime ||
      state.events.some(event => event.at + RESULT_DURATION > shownTime) ||
      Object.values(state.cooldowns).some(endsAt => endsAt > shownTime) || deadline < Infinity;
    const distanceChanged = state.selectedTarget !== null && Math.round(state.distance * 10) !== Math.round(snapshot.state.distance * 10);
    const recoveryDue = ticks > 0 && state.schoolId !== null && state.player.hp > 0 && state.player.rage < state.player.maxRage;
    if (now >= deadline || recoveryDue || ((timed || distanceChanged) && now >= nextHudUpdate)) {
      applyCommand({ type: "advance" }, now);
      state = recoverPlayerRage(state, ticks);
      nextHudUpdate = now + HUD_STEP;
      publish();
    } else if (state.nextId !== previousEvents) publish();
    return state;
  }

  function setAnchors(next: CombatAnchors) {
    const moved = (recipient: Recipient) => {
      const a = anchors[recipient];
      const b = next[recipient];
      if (!a || !b) return a !== b;
      return Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5;
    };
    const recipients = new Set([...Object.keys(anchors), ...Object.keys(next)] as Recipient[]);
    if (![...recipients].some(moved)) return;
    const firstVisible = [...recipients].some(recipient => !anchors[recipient] && !!next[recipient]);
    anchors = next;
    if (firstVisible && state.events.some(event => event.target && event.at + RESULT_DURATION > state.now)) publish();
  }

  function updatePetSkillFloats(now: number, additions?: readonly PetSkillFloat[]) {
    if (!additions?.length && now < nextPetFloatExpiry) return;
    const current = petSkillFloats.filter(event => now - event.at < COMBAT_FLOAT_MS);
    for (const event of additions ?? []) {
      if (!current.some(entry => entry.key === event.key)) current.push(event);
    }
    petSkillFloats = current;
    nextPetFloatExpiry = current.reduce((next, event) => Math.min(next, event.at + COMBAT_FLOAT_MS), Infinity);
    publish();
  }

  return {
    get catalog() { return catalog; },
    async loadMedia(signal: AbortSignal) {
      const loaded = await loadCombatClientMedia(catalog, signal);
      signal.throwIfAborted();
      media = loaded;
      catalog = loaded.catalog;
      publish();
      return loaded.iconUrls;
    },
    presentPeerBuffs: (entries: readonly CombatStatusDisplay[] | undefined) => entries && (media?.presentPeerBuffs(entries) ?? entries),
    command, selectTarget, toggleMount, dismount, join, load, changeSlot, moveShortcut, removeShortcut, fillEmptySlots, cast, defaultAttackSkill, attackDefault, lockDefaultAttack,
    stopDefaultAttack: clearAttack, tickDefaultAttack, castAt, cancelGroundTarget,
    aimingAtGround: () => groundSkillId !== undefined,
    groundTargetSkill: () => currentSkill(groundSkillId),
    aimingToTeleport: () => currentSkill(groundSkillId)?.teleport === true,
    syncEquipment, tick, setAnchors, updatePetSkillFloats,
    online: Boolean(send),
    recoveryAt: () => nextRecoveryAt,
    castGround(skillId: number, ground: GroundTarget, now: number) {
      groundSkillId = skillId;
      return castAt(ground, now);
    },
    receive(next: CombatState, shortcuts?: ShortcutBindings) {
      const shortcutsChanged = shortcuts !== savedOnlineBindings;
      if (!send || (next === state && !shortcutsChanged)) return;
      const schoolChanged = next.schoolId !== state.schoolId;
      state = next;
      if (pendingSelection?.target === next.selectedTarget) pendingSelection = undefined;
      if (schoolChanged || next.player.hp <= 0) groundSkillId = undefined;
      if (shortcutsChanged || schoolChanged) {
        savedOnlineBindings = shortcuts;
        reconcileOnlineBindings();
      }
      publish();
    },
    applyEncounter(step: (current: CombatState) => CombatState) {
      if (send) return;
      const previous = state;
      state = step(previous);
      if (state === previous) return;
      if (previous.selectedTarget !== state.selectedTarget || state.player.hp <= 0 || !!previous.mobs !== !!state.mobs) {
        clearAttack();
      }
      if (state.player.hp <= 0) groundSkillId = undefined;
      if (previous.nextId !== state.nextId || previous.selectedTarget !== state.selectedTarget || !!previous.mobs !== !!state.mobs) publish();
    },
    syncMobs(mobs: readonly CombatMobTarget[], bounds: ArenaBounds, now: number) {
      if (send) return;
      const previous = state;
      applyCommand({ type: "syncMobs", mobs, bounds }, now);
      const target = state.selectedTarget;
      const claimChanged = isMobRecipient(target) && previous.mobs?.[target]?.claimed !== state.mobs?.[target]?.claimed;
      if (previous.nextId !== state.nextId || previous.selectedTarget !== target || claimChanged) publish();
    },
    leaveScene() {
      clearAttack();
      stopWalking = false;
      groundSkillId = undefined;
      anchors = {};
      petSkillFloats = [];
      nextPetFloatExpiry = Infinity;
      command({ type: "leaveScene" });
    },
    current: (): CombatState => state,
    canMove: (now = time()) => combatAllowsMovement(state, now),
    takeWalkStop() {
      const requested = stopWalking;
      stopWalking = false;
      return requested;
    },
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    activateSlot,
    key(event: KeyboardEvent, useRecovery?: (itemId: number) => void) {
      if (event.isComposing || (event.target && event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select")))) return false;
      if (event.key === "Escape" && cancelGroundTarget()) return true;
      if (event.key === "Escape" && send && (state.cast || state.selectedTarget)) {
        if (!event.repeat) send({ type: "cancel" });
        return true;
      }
      if (event.key === "Escape" && (state.cast || defaultAttackLocked || queuedManualSkill !== undefined)) {
        clearAttack();
        if (state.cast) command({ type: "interrupt", reason: "cancel" });
        return true;
      }
      const index = keyboardSlot(event);
      if (index === null) return false;
      const id = slotId(index);
      const now = time();
      if (id !== null && (!event.repeat || mayRepeatSkill(id, now))) {
        activateSlot(index, useRecovery, now);
      }
      return index < 10 || id !== null;
    },
  };
}

export type CityCombatSession = ReturnType<typeof createCityCombatSession>;
