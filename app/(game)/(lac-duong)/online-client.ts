import { LUOYANG_PATH } from "@/lib/luoyang-character";
import type { ChatRequest, WorldChat } from "@/lib/luoyang-online/chat";
import { PEER_EVENT_WINDOW_MS, type OnlinePlayer, type PeerCombatEvent, type WorldPet, type WorldPresence,
  type WorldPresenceMotion } from "@/lib/luoyang-online/presence";
import {
  GAME_PAGE_REVISION, GAME_PAGE_REVISION_HEADER, GAME_PROTOCOL_VERSION, MOB_MOTION_SCALE, MOB_MOTION_VERSION, PET_MOTION_VERSION,
  REALTIME_UPDATES_VERSION, ROUTE_HINT_VERSION,
  SESSION_REPLACED_MESSAGE, SNAPSHOT_DELTA_VERSION, SNAPSHOT_RESYNC_VERSION,
  needsReceipt, type ActionResult, type GameAction,
  type BossKillAnnouncement, type MobMotion, type ServerGameMessage, type WorldMotion, type WorldSnapshotDelta, type WorldView,
} from "@/lib/luoyang-online/protocol";
import { applyWorldSnapshotDelta } from "@/lib/luoyang-online/snapshot-delta";
import { CLIENT_ASSET_ROOT } from "./game-maps";

type Pending = ({ action: GameAction; id?: string } | { chat: ChatRequest; id?: undefined }) & { resolve: (result: ActionResult) => void };
type MotionFrameTime = { serverTime: number; receivedAt: number };
export type ClientPresence = Omit<WorldPresence, "players"> & { stream: number; clockOffset: number;
  players: (OnlinePlayer & { motionFrame: MotionFrameTime })[] };
type ConnectionFeatures = { snapshotDelta?: typeof SNAPSHOT_DELTA_VERSION; snapshotResync?: typeof SNAPSHOT_RESYNC_VERSION;
  realtimeUpdates?: typeof REALTIME_UPDATES_VERSION; routeHints?: typeof ROUTE_HINT_VERSION;
  mobMotion?: typeof MOB_MOTION_VERSION; petMotion?: typeof PET_MOTION_VERSION };
type Options = { url: string; signal: AbortSignal; snapshot: (view: WorldView) => void; presence: (view: ClientPresence) => void;
  chat: (message: WorldChat) => void; onAnnouncement: (message: BossKillAnnouncement) => void;
  onPetExperience?: (amounts: readonly number[]) => void;
  interrupted: (code: string, retrying: boolean) => void };

const finalReasons = new Set(["session_replaced", "login_required", "tab_active", "asset_version_mismatch", "character_required", "connection_replaced"]);
const CONNECT_TICKET_TIMEOUT_MS = 8_000;
const CONNECT_SNAPSHOT_TIMEOUT_MS = 20_000;
const RESYNC_TIMEOUT_MS = 3_000;
const REBASE_CLOCK_OFFSET_MS = 4;
const messageByCode: Record<string, string> = {
  session_replaced: SESSION_REPLACED_MESSAGE,
  login_required: "Phiên đã hết hạn. Vui lòng đăng nhập lại.",
  tab_active: "Nhân vật đang chơi ở một tab khác.",
  connection_replaced: "Phiên chơi đã nối lại ở một cửa sổ khác.",
  asset_version_mismatch: "Tài nguyên game đã thay đổi. Hãy tải lại trang.",
  character_required: "Chưa có dữ liệu nhân vật online.",
  game_unavailable: "Game server tạm thời chưa sẵn sàng.",
  connection_lost: "Đã mất kết nối với game server.",
  connection_slow: "Kết nối với game server không ổn định.",
  connection_timeout: "Game server phản hồi quá chậm.",
  movement_blocked: "Hiện tại nhân vật không thể di chuyển.",
  movement_locked: "Đang bị khống chế, không thể di chuyển.",
  invalid_path: "Không thể đi đến vị trí này.",
  invalid_target: "Mục tiêu không còn ở vị trí đó.",
  invalid_skill: "Chưa thể sử dụng kỹ năng này.",
  invalid_shortcuts: "Không thể lưu các ô trên thanh công cụ nhanh.",
  shortcut_school_changed: "Môn phái đã thay đổi. Hãy xếp lại kỹ năng.",
  combat_blocked: "Chưa thể thực hiện đòn này.",
  npc_out_of_range: "Hãy đến gần NPC để tiếp tục.",
  loot_unavailable: "Túi chiến lợi phẩm đã hết hoặc ngoài tầm nhặt.",
  mount_required: "Hãy trang bị thú cưỡi trong Tay nải.",
  encounter_unavailable: "Hiện tại chưa thể thách đấu Thiên Tử.",
  thien_tu_already_defeated: "Các hạ đã đánh bại Thiên Tử.",
  portal_unavailable: "Hãy đến gần cổng dịch chuyển.",
  rate_limited: "Thao tác quá nhanh. Hãy thử lại.",
};

export function gameMessage(code: string | undefined) {
  return code && Object.hasOwn(messageByCode, code) ? messageByCode[code] : "Thao tác chưa thực hiện được.";
}

function getTabId() {
  const id = crypto.randomUUID();
  try {
    const key = "ld-lac-duong-tab-v1";
    const previous = sessionStorage.getItem(key);
    if (previous && /^[\da-f-]{36}$/i.test(previous)) return previous;
    sessionStorage.setItem(key, id);
  } catch { /* A fresh request can still acquire the lease. */ }
  return id;
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return; }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    function cancel() { window.clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

function waitForNetwork(signal: AbortSignal) {
  signal.throwIfAborted();
  if (navigator.onLine !== false) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    window.addEventListener("online", online, { once: true, signal });
    signal.addEventListener("abort", abort, { once: true });
    function online() {
      signal.removeEventListener("abort", abort);
      resolve();
    }
    function abort() { reject(signal.reason); }
  });
}

class ConnectionError extends Error {
  constructor(readonly code: string, readonly retryAfterMs = 0) { super(gameMessage(code)); }
}

const clockFields = new Set(["now", "at", "startedAt", "endsAt", "appliedAt", "expiresAt", "nextTickAt", "recoveryUntil",
  "dueAt", "defeatedAt", "combatUntil", "evadingUntil", "chainAt", "changesAt", "phaseAt", "hitAt", "respawnAt", "nextCheckAt", "immuneUntil"]);

function translateClock(value: object, offset: number, cooldowns = false) {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && typeof item === "object") translateClock(item, offset);
    }
    return;
  }
  const fields = value as Record<string, unknown>;
  for (const name of Object.keys(fields)) {
    const item = fields[name];
    if (typeof item === "number") {
      if (item !== 0 && (cooldowns || clockFields.has(name))) fields[name] = item + offset;
    } else if (item && typeof item === "object") {
      translateClock(item, offset, name === "cooldowns");
    }
  }
}

function worldClock(view: WorldView, offset: number): WorldView {
  // The newly decoded frame belongs to this connection until it is published.
  translateClock(view.combat, offset);
  translateClock(view.boss, offset);
  translateClock(view.mobs, offset);
  translateClock(view.bags, offset);
  if (view.activePet) translateClock(view.activePet, offset);
  return view;
}

function deltaClock(delta: WorldSnapshotDelta, offset: number) {
  const fields = delta.fields?.set;
  if (fields?.boss) translateClock(fields.boss, offset);
  if (fields?.bags) translateClock(fields.bags, offset);
  if (fields?.activePet) translateClock(fields.activePet, offset);
  if (delta.combat?.set) translateClock(delta.combat.set, offset);
  for (const entities of [delta.mobs, delta.combatMobs]) {
    if (entities?.add) translateClock(entities.add, offset);
    for (const [, patch] of entities?.change ?? []) {
      if (patch.set) translateClock(patch.set, offset);
    }
  }
}

function translatePeerClock(player: OnlinePlayer, offset: number) {
  if (player.challenging) return;
  if (player.cast) translateClock(player.cast, offset);
  if (player.flight) translateClock(player.flight, offset);
  if (player.jump) translateClock(player.jump, offset);
  if (player.statuses) translateClock(player.statuses, offset);
  if (player.pet) translateClock(player.pet, offset);
  if (player.defeatedAt !== undefined) player.defeatedAt += offset;
  if (player.recoveryUntil !== undefined) player.recoveryUntil += offset;
}

function presenceEvents(view: ClientPresence, offset: number, recent: Map<string, PeerCombatEvent[]>) {
  const cutoff = view.serverTime + offset - PEER_EVENT_WINDOW_MS;
  const present = recent.size ? new Set<string>() : undefined;
  for (const [index, player] of view.players.entries()) {
    const previous = player.challenging ? undefined : recent.get(player.id);
    const events = previous?.length && previous[0].at < cutoff ? previous.filter(event => event.at >= cutoff) : previous;
    if (events?.length) {
      if (events !== previous) recent.set(player.id, events);
      present?.add(player.id);
    }
    const next = events?.length ? events : undefined;
    if (next !== player.events) view.players[index] = { ...player, events: next };
  }
  for (const id of recent.keys()) if (!present?.has(id)) recent.delete(id);
}

function receivePresenceEvents(batches: WorldPresence["events"], offset: number, recent: Map<string, PeerCombatEvent[]>) {
  for (const { id, events } of batches ?? []) {
    translateClock(events, offset);
    const previous = recent.get(id);
    recent.set(id, previous ? previous.concat(events) : events);
  }
}

function preparePresence({ events, players, ...view }: WorldPresence, stream: number, offset: number, receivedAt: number,
  recent: Map<string, PeerCombatEvent[]>): ClientPresence {
  receivePresenceEvents(events, offset, recent);
  const motionFrame = { serverTime: view.serverTime, receivedAt };
  const presence = { ...view, stream, clockOffset: offset, players: players.map(player => {
    translatePeerClock(player, offset);
    stampPetSample(player.pet, motionFrame);
    return { ...player, motionFrame };
  }) };
  presenceEvents(presence, offset, recent);
  return presence;
}

function withPresenceMotion(view: ClientPresence, motion: WorldPresenceMotion, indices: ReadonlyMap<string, number>,
  offset: number, receivedAt: number): ClientPresence {
  const players = view.players.slice();
  const motionFrame = { serverTime: motion.serverTime, receivedAt };
  function movePet(index: number, x: number, z: number, heading: number, moving: true | undefined, expectedId?: string) {
    const player = players[index];
    const pet = player?.pet;
    if (!pet || (expectedId !== undefined && expectedId !== pet.id)) return;
    const updated = updatePetPose(pet, x, z, heading, moving, motionFrame);
    if (updated === pet) return;
    if (player === view.players[index]) players[index] = { ...player, pet: updated };
    else player.pet = updated;
  }
  for (const replacement of motion.updates ?? []) {
    const index = indices.get(replacement.id);
    if (index === undefined) continue;
    translatePeerClock(replacement, offset);
    stampPetSample(replacement.pet, motionFrame);
    players[index] = { ...replacement, motionFrame };
  }
  for (const [id, x, z, heading, moving] of motion.players) {
    const index = typeof id === "number" ? id : indices.get(id);
    if (index === undefined || !players[index]) continue;
    const player = players[index];
    players[index] = { ...player, position: { x, z }, heading, motionFrame,
      moving: moving === undefined ? player.moving : moving === 1 ? true : undefined };
  }
  for (const pet of motion.pets ?? []) {
    const ownerId = pet.id.slice("peer:pet:".length, pet.id.lastIndexOf(":"));
    const index = indices.get(ownerId);
    if (index === undefined) continue;
    movePet(index, pet.position.x, pet.position.z, pet.heading, pet.moving, pet.id);
  }
  for (const [index, x, z, heading, moving] of motion.petMotion ?? []) {
    movePet(index, x, z, heading, moving === 1 ? true : undefined);
  }
  return { ...view, serverTime: motion.serverTime, clockOffset: offset, players };
}

const mobFrames = new WeakMap<WorldView["mobs"][number], MotionFrameTime>();
const petFrames = new WeakMap<WorldPet, MotionFrameTime>();

export function petMotionFrame(pet: WorldPet) {
  return petFrames.get(pet);
}

function stampPetSample(pet: WorldPet | undefined, frame: MotionFrameTime) {
  if (pet && !petFrames.has(pet)) petFrames.set(pet, frame);
}

function mergePetMotion(pet: WorldPet | undefined, movement: WorldMotion["pet"], frame: MotionFrameTime) {
  if (!pet || !movement || pet.id !== movement.id) return pet;
  const { position, heading, moving } = movement;
  return updatePetPose(pet, position.x, position.z, heading, moving, frame);
}

function updatePetPose(pet: WorldPet, x: number, z: number, heading: number, moving: true | undefined, frame: MotionFrameTime) {
  if (pet.position.x === x && pet.position.z === z && pet.heading === heading && pet.moving === moving) return pet;
  const updated = { ...pet, position: { x, z }, heading, moving };
  stampPetSample(updated, frame);
  return updated;
}

export function mobMotionFrame(mob: WorldView["mobs"][number]) {
  return mobFrames.get(mob);
}

function stampMobSamples(view: WorldView, receivedAt: number) {
  const frame = { serverTime: view.serverTime, receivedAt };
  for (const mob of view.mobs) mobFrames.set(mob, frame);
  stampPetSample(view.activePet, frame);
}

function withMotion(view: WorldView, motion: WorldMotion, offset: number, receivedAt: number, mobIndices?: ReadonlyMap<string, number>): WorldView {
  const { serverTime, position, heading, walkGoal, fighters } = motion;
  const frame = { serverTime, receivedAt };
  let mobs = view.mobs;
  function merge(index: number | undefined, x: number, z: number, facing: number, phase: MobMotion[4], at: MobMotion[5]) {
    if (index === undefined) return;
    const mob = view.mobs[index];
    if (!mob) return;
    const nextPhase = phase ?? mob.phase;
    const phaseAt = at === undefined ? mob.phaseAt : at === 0 ? 0 : at + offset;
    if (mob.position.x === x && mob.position.z === z && mob.heading === facing &&
      mob.phase === nextPhase && mob.phaseAt === phaseAt) return;
    if (mobs === view.mobs) mobs = view.mobs.slice();
    const updated = { ...mob, position: { x, z }, heading: facing, phase: nextPhase, phaseAt };
    mobs[index] = updated;
    mobFrames.set(updated, frame);
  }
  if (motion.mobMotion && motion.mobMotion.snapshotId === view.snapshotId) {
    for (const [index, x, z, facing, phase, at] of motion.mobMotion.moves) {
      merge(index, x / MOB_MOTION_SCALE, z / MOB_MOTION_SCALE, facing / MOB_MOTION_SCALE, phase, at);
    }
  } else if (mobIndices && motion.mobs) {
    for (const [id, x, z, facing, phase, at] of motion.mobs) merge(mobIndices.get(id), x, z, facing, phase, at);
  }
  return {
    ...view, serverTime, position, heading, walkGoal, mobs, equipment: undefined,
    activePet: mergePetMotion(view.activePet, motion.pet, frame),
    boss: fighters ? { ...view.boss, positions: fighters } : view.boss,
  };
}

export function openGameConnection({ url, signal, snapshot, presence, chat, onAnnouncement, onPetExperience, interrupted }: Options) {
  const tabId = getTabId();
  let socket: WebSocket | undefined;
  let established = false;
  let ready = false;
  let routeHints = false;
  let seq = 0;
  let presenceStream = 0;
  const pending = new Map<number, Pending>();
  let replay: Pending[] = [];
  let resolveFirst: (value: WorldView) => void;
  let rejectFirst: (cause: unknown) => void;
  const first = new Promise<WorldView>((resolve, reject) => { resolveFirst = resolve; rejectFirst = reject; });

  function drop(retry: boolean, code: string) {
    const outstanding = [...replay, ...pending.values()];
    pending.clear();
    replay = [];
    for (const entry of outstanding) {
      if (retry && entry.id) replay.push(entry);
      else entry.resolve({ ok: false, code });
    }
  }

  function transmit(entry: Pending) {
    if (!ready || !socket || socket.readyState !== WebSocket.OPEN) {
      entry.resolve({ ok: false, code: "connection_lost" });
      return;
    }
    const current = ++seq;
    pending.set(current, entry);
    if ("chat" in entry) {
      socket.send(JSON.stringify({ type: "chat", seq: current, chat: entry.chat }));
    } else {
      const action = !routeHints && entry.action.type === "goTo" ? { type: "goTo", point: entry.action.point } : entry.action;
      socket.send(JSON.stringify({ type: "action", seq: current, id: entry.id, action }));
    }
  }

  async function warm(wsUrl: URL): Promise<ConnectionFeatures> {
    const health = new URL("/healthz", wsUrl);
    health.protocol = wsUrl.protocol === "wss:" ? "https:" : "http:";
    const until = performance.now() + 100_000;
    let wait = 250;
    while (performance.now() < until) {
      signal.throwIfAborted();
      try {
        const response = await fetch(health, {
          cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
        });
        if (response.ok) {
          const health = await response.json();
          if (health.ready === true) return {
            snapshotDelta: health.snapshotDelta === SNAPSHOT_DELTA_VERSION ? SNAPSHOT_DELTA_VERSION : undefined,
            snapshotResync: health.snapshotResync === SNAPSHOT_RESYNC_VERSION ? SNAPSHOT_RESYNC_VERSION : undefined,
            realtimeUpdates: health.realtimeUpdates === REALTIME_UPDATES_VERSION ? REALTIME_UPDATES_VERSION : undefined,
            routeHints: health.routeHints === ROUTE_HINT_VERSION ? ROUTE_HINT_VERSION : undefined,
            mobMotion: health.snapshotDelta === SNAPSHOT_DELTA_VERSION && health.mobMotion === MOB_MOTION_VERSION ? MOB_MOTION_VERSION : undefined,
            petMotion: health.snapshotDelta === SNAPSHOT_DELTA_VERSION && health.petMotion === PET_MOTION_VERSION ? PET_MOTION_VERSION : undefined,
          };
        }
      } catch { /* Render can return its own loading page during a cold start. */ }
      await sleep(wait, signal);
      wait = Math.min(2500, Math.round(wait * 1.7));
    }
    throw new ConnectionError("game_unavailable");
  }

  async function connect(wsUrl: URL, mapVersion: string, features: ConnectionFeatures) {
    const response = await fetch(LUOYANG_PATH + "game/connect", {
      method: "POST", headers: { "Content-Type": "application/json", [GAME_PAGE_REVISION_HEADER]: GAME_PAGE_REVISION },
      body: JSON.stringify({ tabId }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(CONNECT_TICKET_TIMEOUT_MS)]),
    });
    const data = await response.json();
    if (!response.ok || typeof data.ticket !== "string") {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const retryAfterMs = response.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(60, retryAfter) * 1000 : 0;
      throw new ConnectionError(data.code ?? "game_unavailable", retryAfterMs);
    }
    signal.throwIfAborted();
    return new Promise<{ reason: string; receivedSnapshot: boolean }>(resolve => {
      const ws = new WebSocket(wsUrl);
      let latest: WorldView | undefined;
      let baseline: WorldView | undefined;
      let mobIndices: Map<string, number> | undefined;
      let latestPresence: ClientPresence | undefined;
      let presenceIndices: Map<string, number> | undefined;
      let stream = ++presenceStream;
      let resyncTimer: number | undefined;
      const recentPeerEvents = new Map<string, PeerCombatEvent[]>();
      let offset = 0;
      let clockSample = Infinity;
      socket = ws;
      ready = false;
      routeHints = features.routeHints === ROUTE_HINT_VERSION;
      seq = 0;
      let reason = "connection_lost";
      let finished = false;
      const heartbeat = window.setInterval(() => {
        if (ready && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "heartbeat" }));
      }, 2000);
      const timeout = window.setTimeout(() => {
        reason = "connection_timeout";
        ws.close();
      }, CONNECT_SNAPSHOT_TIMEOUT_MS);
      function requestSnapshot() {
        if (resyncTimer !== undefined) return;
        if (!ready || !features.snapshotResync) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: "resync" }));
        resyncTimer = window.setTimeout(() => {
          reason = "connection_timeout";
          ws.close();
        }, RESYNC_TIMEOUT_MS);
      }
      function resetPresence() {
        latestPresence = undefined;
        presenceIndices = undefined;
        recentPeerEvents.clear();
        stream = ++presenceStream;
      }
      function adjustPresenceClock(adjustment: number) {
        if (!adjustment) return;
        for (const [id, events] of recentPeerEvents) {
          const aligned = structuredClone(events);
          translateClock(aligned, adjustment);
          recentPeerEvents.set(id, aligned);
        }
        if (latestPresence) {
          const players = structuredClone(latestPresence.players);
          for (let index = 0; index < players.length; index++) {
            const player = players[index];
            translatePeerClock(player, adjustment);
            const previous = latestPresence.players[index].pet;
            if (previous) stampPetSample(player.pet, petMotionFrame(previous) ?? player.motionFrame);
          }
          latestPresence = { ...latestPresence, clockOffset: latestPresence.clockOffset + adjustment, players };
        }
      }
      function finish(reason: string) {
        if (finished) return;
        finished = true;
        window.clearInterval(heartbeat);
        window.clearTimeout(timeout);
        window.clearTimeout(resyncTimer);
        window.removeEventListener("offline", offline);
        signal.removeEventListener("abort", offline);
        const receivedSnapshot = ready;
        ready = false;
        resolve({ reason, receivedSnapshot });
      }
      function offline() {
        finish("connection_lost");
        ws.close();
      }
      window.addEventListener("offline", offline);
      signal.addEventListener("abort", offline, { once: true });
      ws.onopen = () => {
        if (finished || signal.aborted) { ws.close(); return; }
        ws.send(JSON.stringify({ type: "authenticate", version: GAME_PROTOCOL_VERSION, mapVersion, ticket: data.ticket, ...features }));
      };
      ws.onmessage = event => {
        if (finished || signal.aborted) return;
        const receivedAt = performance.now();
        let message: ServerGameMessage;
        try { message = JSON.parse(event.data); } catch { ws.close(); return; }
        if (message.type === "closed") {
          reason = message.code;
          ws.close();
          return;
        }
        if (message.type === "result") {
          const entry = pending.get(message.seq);
          if (entry) {
            pending.delete(message.seq);
            entry.resolve(message.result);
          }
          return;
        }
        if (message.type === "move-ack") {
          if (features.realtimeUpdates) for (const [sequence, entry] of pending) {
            if (sequence > message.seq) break;
            if ("action" in entry && entry.action.type === "move" && entry.action.renew) {
              pending.delete(sequence);
              entry.resolve({ ok: true });
            }
          }
          return;
        }
        if (message.type === "motion") {
          if (resyncTimer === undefined && latest?.map === message.map && message.serverTime >= latest.serverTime) {
            clockSample = Math.min(clockSample, receivedAt - message.serverTime);
            if (message.mobs?.length) mobIndices ??= new Map(latest.mobs.map((mob, index) => [mob.id, index]));
            latest = withMotion(latest, message, offset, receivedAt, mobIndices);
            snapshot(latest);
          }
          return;
        }
        if (message.type === "presence") {
          if (ready && resyncTimer === undefined && latest?.map === message.map &&
              (!latestPresence || message.serverTime >= latestPresence.serverTime)) {
            latestPresence = preparePresence(message, stream, offset, receivedAt, recentPeerEvents);
            presenceIndices = undefined;
            // Movement playback still uses the original server frame time.
            presence(latestPresence);
          }
          return;
        }
        if (message.type === "presence-motion") {
          if (ready && resyncTimer === undefined && features.snapshotDelta && latestPresence?.map === message.map &&
              message.serverTime >= latestPresence.serverTime) {
            presenceIndices ??= new Map(latestPresence.players.map((player, index) => [player.id, index]));
            receivePresenceEvents(message.events, offset, recentPeerEvents);
            latestPresence = withPresenceMotion(latestPresence, message, presenceIndices, offset, receivedAt);
            presenceEvents(latestPresence, offset, recentPeerEvents);
            presence(latestPresence);
          }
          return;
        }
        if (message.type === "chat") {
          if (ready) chat(message);
          return;
        }
        if (message.type === "boss-kill-announcement") {
          if (ready) onAnnouncement(message);
          return;
        }
        if ((message.type === "snapshot" || message.type === "snapshot-delta") && message.petExperience) {
          const amounts = message.petExperience;
          delete message.petExperience;
          onPetExperience?.(amounts);
        }
        if (message.type === "snapshot-delta") {
          if (resyncTimer !== undefined) return;
          if (!features.snapshotDelta || !baseline) { requestSnapshot(); return; }
          let current: WorldView | undefined;
          try {
            deltaClock(message, offset);
            current = applyWorldSnapshotDelta(baseline, message);
          } catch { /* Request a new baseline for an unusable delta. */ }
          if (!current) { requestSnapshot(); return; }
          clockSample = Math.min(clockSample, receivedAt - message.serverTime);
          if (clockSample < offset - REBASE_CLOCK_OFFSET_MS) {
            const adjustment = clockSample - offset;
            current = worldClock(structuredClone(current), adjustment);
            offset = clockSample;
            adjustPresenceClock(adjustment);
          }
          stampMobSamples(current, receivedAt);
          baseline = latest = current;
          if (message.mobs?.order) mobIndices = undefined;
          snapshot(current);
          return;
        }
        if (message.type !== "snapshot") return;
        const firstOnSocket = !ready;
        if (resyncTimer !== undefined || (latest && latest.map !== message.map)) {
          window.clearTimeout(resyncTimer);
          resyncTimer = undefined;
          resetPresence();
        }
        // A late first snapshot must not shift cast effects and cooldowns for the whole connection.
        // Apply a better sample only with a complete authoritative view.
        clockSample = Math.min(clockSample, receivedAt - message.serverTime);
        adjustPresenceClock(clockSample - offset);
        offset = clockSample;
        const current = worldClock(message, offset);
        stampMobSamples(current, receivedAt);
        baseline = latest = current;
        mobIndices = undefined;
        ready = true;
        if (firstOnSocket) {
          window.clearTimeout(timeout);
          for (const entry of replay.splice(0)) transmit(entry);
        }
        snapshot(current);
        if (!established) {
          established = true;
          resolveFirst(current);
        }
      };
      ws.onclose = event => {
        const serverReason = (event.code === 1008 || event.code === 1013) && /^[a-z_]{1,40}$/.test(event.reason)
          ? event.reason : undefined;
        finish(serverReason ?? reason);
      };
    });
  }

  async function run() {
    try {
      if (!url) throw new ConnectionError("game_unavailable");
      const wsUrl = new URL(url);
      if (!["ws:", "wss:"].includes(wsUrl.protocol) || wsUrl.pathname !== "/play" || wsUrl.search || wsUrl.hash ||
        (location.protocol === "https:" && wsUrl.protocol !== "wss:")) throw new ConnectionError("game_unavailable");
      const manifest = await fetch(CLIENT_ASSET_ROOT + "online-world.json", { signal, cache: "no-cache" });
      if (!manifest.ok) throw new ConnectionError("asset_version_mismatch");
      const { version } = await manifest.json();
      if (typeof version !== "string" || !/^[\da-f]{64}$/.test(version)) throw new ConnectionError("asset_version_mismatch");
      let features = await warm(wsUrl);
      let retries = 0;
      while (!signal.aborted) {
        let reason: string;
        let retryAfterMs = 0;
        try {
          if (established) await waitForNetwork(signal);
          const closed = await connect(wsUrl, version, features);
          if ((features.petMotion || features.mobMotion || features.routeHints || features.snapshotResync || features.realtimeUpdates || features.snapshotDelta) &&
              !closed.receivedSnapshot && closed.reason === "invalid_action") {
            // The health check and the WebSocket can reach different versions during a rolling restart.
            features = features.petMotion ? { ...features, petMotion: undefined }
              : features.mobMotion ? { ...features, mobMotion: undefined }
              : features.snapshotResync || features.routeHints ? { ...features, snapshotResync: undefined, routeHints: undefined }
              : features.realtimeUpdates ? { snapshotDelta: features.snapshotDelta } : {};
            continue;
          }
          reason = closed.reason;
          if (closed.receivedSnapshot) retries = 0;
        } catch (error) {
          reason = error instanceof ConnectionError ? error.code
            : error instanceof Error && error.name === "TimeoutError" ? "connection_timeout" : "game_unavailable";
          if (error instanceof ConnectionError) retryAfterMs = error.retryAfterMs;
        }
        if (signal.aborted) break;
        const retry = !finalReasons.has(reason) && retries < (established ? 6 : 4);
        drop(retry, reason);
        if (established) interrupted(reason, retry);
        if (!retry) throw new ConnectionError(reason);
        await sleep(Math.max(retryAfterMs, Math.min(3500, 350 * 2 ** retries++)), signal);
      }
    } catch (error) {
      drop(false, error instanceof ConnectionError ? error.code : "connection_lost");
      rejectFirst(error);
    }
  }
  signal.addEventListener("abort", () => {
    ready = false;
    socket?.close();
    drop(false, "connection_lost");
    rejectFirst(signal.reason);
  }, { once: true });
  void run();

  return {
    first,
    send(action: GameAction) {
      return new Promise<ActionResult>(resolve => transmit({ action, id: needsReceipt(action) ? crypto.randomUUID() : undefined, resolve }));
    },
    sendChat(chat: ChatRequest) {
      return new Promise<ActionResult>(resolve => transmit({ chat, resolve }));
    },
  };
}

export type OnlineGameConnection = ReturnType<typeof openGameConnection>;
