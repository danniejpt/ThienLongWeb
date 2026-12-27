import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { AUTO_RONG_VIET_VOUCHER_NAME } from "../lac-duong-combat/auto-rong-viet-voucher";
import type { PeerRecipient } from "../lac-duong-combat/model";
import type { LuoyangAppearance, LuoyangCharacter } from "../luoyang-character";
import { redeemGameTicket } from "./auth";
import type { ChatRequest } from "./chat";
import { createChatRoom } from "./chat-room";
import { readBotControl, saveBotStatus } from "./bots/config";
import { createBotCrowd, type Bot } from "./bots/crowd";
import { audit, luoyangDatabase, type AuditEvent } from "./db";
import type { WorldGeometry } from "./geometry";
import { createWarField } from "./guild-war";
import { createPhoenixField } from "./phoenix-war";
import { createTongLieuField } from "./tonglieu-field";
import { loadTongLieuRewards, saveTongLieuRewards } from "./tonglieu-store";
import { createMobMotion } from "./mob-motion";
import { createGameMetrics } from "./performance";
import type { OnlinePlayer, PeerCombatEvent, WorldPresence, WorldPresenceMotion } from "./presence";
import {
  GAME_PROTOCOL_VERSION, MAX_GAME_MESSAGE_BYTES, MOB_MOTION_VERSION, PATH_REQUEST_INTERVAL_MS, PET_MOTION_VERSION,
  REALTIME_UPDATES_VERSION, ROUTE_HINT_VERSION, SNAPSHOT_DELTA_VERSION,
  SNAPSHOT_RESYNC_VERSION, needsReceipt, parseGameMessage,
  type ActionEnvelope, type BossKillAnnouncement, type GameAction, type ServerGameMessage, type WorldMotion, type WorldView,
} from "./protocol";
import { makeWorldSnapshotDelta } from "./snapshot-delta";
import { applyLiveActions, claimWorld, pruneOnlineHistory, runWorldFrame, type WorldLease } from "./store";
import { createGameHunts, GameWorld, MOB_VIEW_EXIT_RANGE, type PreparedRoute, WORLD_VIEW_EXIT_RANGE, WORLD_VIEW_RANGE } from "./world";
import { samePetDetails, samePetMotion } from "./world-pet";

const CLOCK = () => Math.floor(performance.timeOrigin + performance.now());
const SOCKET_PING_MS = 2_000;
const SOCKET_IDLE_MS = 12_000;
const RECONNECT_GRACE_MS = 5_000;
const SOCKET_AUTH_FRAME_MS = 5_000;
const SOCKET_AUTH_PROCESS_MS = 12_000;
const SOCKET_REPLACEABLE_BUFFER_BYTES = 24 * 1024;
const SOCKET_MAX_BUFFER_BYTES = 512 * 1024;
const LIVE_FRAME_MS = 50;
const FRAME_POLL_MS = 15;
const NEAR_PEER_RANGE = 32;
const CROWDED_ROSTER_SIZE = 32;
const CROWDED_PEER_RANGE = 12;
const CROWDED_STEERING_RANGE = 8;
const PRIORITY_TURN_RADIANS = 0.45;
const PRIORITY_TURN_COSINE = Math.cos(PRIORITY_TURN_RADIANS);
const MOVE_ACK_BATCH_MS = 400;
const FULL_SNAPSHOT_MS = 1_000;
const RESYNC_INTERVAL_MS = 750;
const MOB_SNAPSHOT_MS = 500;
const CHECKPOINT_MS = 650;
const MOVEMENT_CHECKPOINT_MS = 2_500;
const LEASE_REFRESH_MS = 2_500;
const ROUTINE_SAVE_RETRY_MS = 100;
const MAX_ROUTINE_SAVES = 2;
const JOIN_CHECKPOINT_STAGGER_MS = 500;
const METRICS_LOG_MS = 30_000;
const IDLE_FRAME_MS = 900;
const DISCONNECTED_FRAME_MS = 400;
const BOT_CONTROL_MS = 1_500;
/** Registration is shorter when the administrator opens it by hand. */
const TONGLIEU_CALLED_SIGNUP_MS = 2 * 60_000;
const COMBAT_AND_MOVEMENT_ACTIONS: readonly GameAction["type"][] = ["move", "goTo", "select", "attack", "cast", "leap", "jump", "cancel"];
const IMMEDIATE_ACTIONS = new Set<GameAction["type"]>([
  ...COMBAT_AND_MOVEMENT_ACTIONS, "pickUp", "challenge", "confirmThienTuVictory", "mount", "outfitVisibility", "setShortcuts", "hoaDang", "duel", "war", "phoenix", "tonglieu",
  "changeAppearance", "cancelBuff", "pet",
]);
const SERVER_ANNOUNCEMENTS = {
  "thien-tu-defeat": [
    (name: string) => `Tin từ Lạc Dương! ${name} vừa kích sát Thiên Tử, danh chấn giang hồ!`,
    (name: string) => `Thiên Tử đã bại dưới tay ${name}! Quần hùng Lạc Dương xin chúc mừng!`,
    (name: string) => `Quần hùng truyền tin: ${name} vừa đánh bại Thiên Tử trong trận tỷ thí!`,
  ],
  "thien-tu-victory": [
    (name: string) => `Tin từ Lạc Dương! Thiên Tử vừa hạ ${name} trong trận tỷ thí!`,
    (name: string) => `${name} đã bại dưới tay Thiên Tử! Tin truyền khắp giang hồ.`,
    (name: string) => `Quần hùng hay tin Thiên Tử vừa đánh bại ${name} tại Lạc Dương!`,
  ],
  "bach-lam-hy-defeat": [
    (name: string) => `Giang hồ truyền tin! ${name} vừa kích sát kiếm khách Bạch Lâm Hy!`,
    (name: string) => `Bạch Lâm Hy đã bại dưới tay ${name}! Bằng hữu khắp nơi xin chúc mừng!`,
    (name: string) => `Một trận so kiếm làm chấn động giang hồ: ${name} vừa đánh bại Bạch Lâm Hy!`,
  ],
  "auto-voucher-picked-up": [
    (name: string) => `Giang hồ truyền tin! ${name} vừa nhặt được ${AUTO_RONG_VIET_VOUCHER_NAME} từ Bạch Lâm Hy!`,
  ],
  "hoa-dang-voucher-picked-up": [
    (name: string) => `Giang hồ truyền tin! ${name} vừa nhặt được ${AUTO_RONG_VIET_VOUCHER_NAME} từ Hội Hoa Đăng của Hoanini!`,
  ],
};

type PresencePlayer = { map: WorldView["map"]; peer: OnlinePlayer; encoded?: string };
type PresenceViewer = Pick<ReturnType<GameWorld["peerPosition"]>, "map" | "instance" | "position" | "challenging"> & {
  source: PresenceSource; order: number; column: number; row: number; player?: PresencePlayer; events?: readonly PeerCombatEvent[];
  petPosition?: NonNullable<OnlinePlayer["pet"]>["position"];
};
type RouteSearch = { command: ActionEnvelope; controller: AbortController; retried?: true; ready?: { plan?: PreparedRoute } };

type Channel = {
  /** The public ID that other players know this character by. */
  id: string;
  lease: WorldLease;
  socket: WebSocket;
  world: GameWorld;
  character: LuoyangCharacter;
  revision: number;
  pending: ActionEnvelope[];
  liveAudit: AuditEvent[];
  lastSeq: number;
  lastHeardAt: number;
  lastPingAt?: number;
  realtimeUpdates: boolean;
  compactMobMotion: boolean;
  compactPetMotion: boolean;
  snapshotResync: boolean;
  resyncPending?: true;
  nextResyncAt: number;
  moveAck?: { seq: number; dueAt: number };
  steeringHeading?: number;
  presencePlayer?: PresencePlayer;
  publishedPresence?: { map: PresencePlayer["map"]; players: PresencePlayer[]; playerSlots: Map<string, number>; eventIds: Map<string, number> };
  nextFrameAt: number;
  nextCheckpointAt: number;
  nextMovementCheckpointAt: number;
  nextLeaseAt: number;
  nextSaveAttemptAt?: number;
  lastSnapshotAt: number;
  snapshotId?: number;
  fullView?: WorldView;
  visibleMobIds?: Set<string>;
  mobMotion?: ReturnType<typeof createMobMotion>;
  lastMotion?: WorldMotion;
  savedMap: WorldView["map"];
  equipmentRevision: number;
  wake: boolean;
  inputFrameQueued?: boolean;
  routeSearch?: RouteSearch;
  detachedAt?: number;
  handoff?: true;
  processing?: Promise<void>;
  saving?: Promise<void>;
  issue?: string;
};

/** Bots appear to other players exactly like a connected character. */
type PresenceSource = Pick<Channel, "world" | "character" | "presencePlayer"> & { id: string };

type PeerPresentation = Omit<OnlinePlayer, "id" | "name" | "appearance" | "events">;

function samePeerDetails(before: PeerPresentation, after: PeerPresentation, includeMoving = true) {
  if (before.guild !== after.guild || before.challenging !== after.challenging || before.inCombat !== after.inCombat || before.mounted !== after.mounted ||
      (includeMoving && before.moving !== after.moving) || before.defeatedAt !== after.defeatedAt || before.recoveryUntil !== after.recoveryUntil ||
      before.schoolId !== after.schoolId || before.stealthed !== after.stealthed || before.actionBlocked !== after.actionBlocked ||
      before.hoaDangBreaking !== after.hoaDangBreaking || before.hoaDangPlacing !== after.hoaDangPlacing ||
      before.jump !== after.jump || before.weaponShowcase !== after.weaponShowcase ||
      before.relocatedId !== after.relocatedId || before.flight?.startedAt !== after.flight?.startedAt ||
      before.flight?.endsAt !== after.flight?.endsAt || before.cast?.id !== after.cast?.id ||
      before.cast?.phase !== after.cast?.phase || before.cast?.endsAt !== after.cast?.endsAt ||
      !samePetDetails(before.pet, after.pet)) return false;
  const left = before.equipment, right = after.equipment;
  if (left !== right && (left?.weaponId !== right?.weaponId || left?.weaponGemId !== right?.weaponGemId ||
      left?.weaponSkinId !== right?.weaponSkinId ||
      left?.outfitId !== right?.outfitId || left?.mountId !== right?.mountId || left?.armorId !== right?.armorId)) return false;
  const previousStatuses = before.statuses;
  const statuses = after.statuses;
  return previousStatuses?.length === statuses?.length && (!statuses || statuses.every((status, index) => {
    const previous = previousStatuses![index];
    return status.instanceId === previous.instanceId && status.appliedAt === previous.appliedAt && status.expiresAt === previous.expiresAt;
  }));
}

function sameAppearance(before: LuoyangAppearance, after: LuoyangAppearance) {
  return before.gender === after.gender && before.hairId === after.hairId && before.faceId === after.faceId &&
    before.hairColor === after.hairColor && before.avatarId === after.avatarId;
}

function presencePlayer(source: PresenceSource, now: number): PresencePlayer {
  const { map, ...presentation } = source.world.peerPresentation(now);
  const previous = source.presencePlayer;
  const { x, z } = presentation.position;
  const { name, ...appearance } = source.character;
  if (previous?.map === map && previous.peer.position.x === x && previous.peer.position.z === z &&
      previous.peer.heading === presentation.heading && samePeerDetails(previous.peer, presentation) &&
      samePetMotion(previous.peer.pet, presentation.pet) &&
      sameAppearance(previous.peer.appearance, appearance)) return previous;
  return source.presencePlayer = {
    map, peer: { id: source.id, name, appearance, ...presentation, position: { x, z } },
  };
}

function parse(raw: RawData, binary: boolean) {
  if (binary || !Buffer.isBuffer(raw)) return null;
  try { return parseGameMessage(JSON.parse(raw.toString("utf8"))); } catch { return null; }
}

// Fine enough for interpolation without transmitting the simulation's full precision.
const motionCoordinate = (value: number) => Math.round(value * 100) / 100;

function peerMotion(id: string | number, before: OnlinePlayer, after: OnlinePlayer): WorldPresenceMotion["players"][number] {
  const tuple: WorldPresenceMotion["players"][number] = [id, motionCoordinate(after.position.x), motionCoordinate(after.position.z),
    motionCoordinate(after.heading)];
  if (typeof id === "number" && before.moving !== after.moving) tuple[4] = after.moving ? 1 : 0;
  return tuple;
}

function peerPoseChanged(before: OnlinePlayer, after: OnlinePlayer) {
  return before.position.x !== after.position.x || before.position.z !== after.position.z ||
    before.heading !== after.heading || before.moving !== after.moving;
}

function appendPresenceMovement(frame: WorldPresenceMotion, index: number, before: OnlinePlayer, after: OnlinePlayer,
  { realtimeUpdates, compactPetMotion }: Pick<Channel, "realtimeUpdates" | "compactPetMotion">) {
  if (peerPoseChanged(before, after)) frame.players.push(peerMotion(realtimeUpdates ? index : after.id, before, after));
  const pet = after.pet;
  if (!pet || samePetMotion(before.pet, pet)) return;
  const x = motionCoordinate(pet.position.x), z = motionCoordinate(pet.position.z);
  const heading = motionCoordinate(pet.heading);
  if (compactPetMotion) (frame.petMotion ??= []).push([index, x, z, heading, pet.moving ? 1 : 0]);
  else (frame.pets ??= []).push({ id: pet.id, position: { x, z }, heading, moving: pet.moving });
}

function sameMotion(before: WorldMotion, after: WorldMotion) {
  if (before.map !== after.map || before.heading !== after.heading ||
      before.position.x !== after.position.x || before.position.z !== after.position.z ||
      before.walkGoal?.x !== after.walkGoal?.x || before.walkGoal?.z !== after.walkGoal?.z || !samePetMotion(before.pet, after.pet)) return false;
  const previousMobs = before.mobs ?? [];
  const mobs = after.mobs ?? [];
  if (previousMobs.length !== mobs.length || mobs.some(([id, x, z, heading, phase, phaseAt], index) => {
    const previous = previousMobs[index];
    return previous[0] !== id || previous[1] !== x || previous[2] !== z || previous[3] !== heading ||
      previous[4] !== phase || previous[5] !== phaseAt;
  })) return false;
  const previousFighters = before.fighters ?? {};
  const fighters = Object.entries(after.fighters ?? {});
  return Object.keys(previousFighters).length === fighters.length && fighters.every(([id, position]) => {
    const previous = previousFighters[id as keyof typeof previousFighters];
    return previous?.x === position?.x && previous?.z === position?.z;
  });
}

function nextLiveFrameAt(previous: number, now: number) {
  if (previous <= now - LIVE_FRAME_MS || previous > now + LIVE_FRAME_MS) return now + LIVE_FRAME_MS;
  return previous <= now ? previous + LIVE_FRAME_MS : previous;
}

function withinPresenceRange(viewer: { x: number; z: number }, position: { x: number; z: number }, range: number) {
  const dx = viewer.x - position.x;
  const dz = viewer.z - position.z;
  return dx * dx + dz * dz <= range * range;
}

function nearPeer(viewer: { x: number; z: number }, peer: OnlinePlayer, range: number) {
  return withinPresenceRange(viewer, peer.position, range) || (!!peer.pet && withinPresenceRange(viewer, peer.pet.position, range));
}

export function createGameService(geometry: WorldGeometry, origins: ReadonlySet<string>, { songshan, arena } = createGameHunts(geometry),
  { bots: withBots = false } = {}) {
  const worlds = new Map<string, Channel>();
  const peerChannels = new Map<PeerRecipient, Channel>();
  const steeringUpdates = new Map<Channel, number>();
  const metrics = createGameMetrics();
  const commandReceivedAt = metrics && new WeakMap<ActionEnvelope, number>();
  const chat = createChatRoom(WORLD_VIEW_RANGE);
  const songshanGeneration = randomUUID();
  const war = createWarField(Math.random, announceWar);
  const phoenix = createPhoenixField(Math.random, announceWar);
  const tonglieu = createTongLieuField({ terrain: geometry.maps.tonglieu, now: CLOCK(), announce: announceWar,
    keepRewards: rewards => { void saveTongLieuRewards(rewards).catch(() => console.error("Lạc Dương could not store the Tống Liêu rewards")); } });
  if (withBots) {
    void loadTongLieuRewards(CLOCK()).then(tonglieu.restoreRewards).catch(() => console.error("Lạc Dương could not load the Tống Liêu rewards"));
  }
  const crowd = createBotCrowd({ geometry, context: { songshan, arena, songshanGeneration, war, phoenix, tonglieu, lookupPeer },
    say: (bot, request, now) => speak(botSpeaker(bot), request, now).ok });
  let nextControlAt = 0;
  let controlling = false;
  let bossCalls: number | undefined;
  let tongLieuCalls: number | undefined;
  let sharedFrameAt = CLOCK();
  let nextSharedFrameAt = sharedFrameAt + LIVE_FRAME_MS;
  let sendDistantMotion = false;
  let nextPingAt = sharedFrameAt + SOCKET_PING_MS;
  const upgrades = new Map<string, { permits: number; at: number }>();
  let lastPrune = 0;
  let draining = false;
  let routineSaves = 0;
  const wss = new WebSocketServer({
    noServer: true, maxPayload: MAX_GAME_MESSAGE_BYTES,
    perMessageDeflate: {
      threshold: 12 * 1024, concurrencyLimit: 4, serverNoContextTakeover: true, clientNoContextTakeover: true,
      zlibDeflateOptions: { level: 1, memLevel: 4 },
    },
  });
  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/healthz") {
      response.writeHead(404).end();
      return;
    }
    const origin = request.headers.origin;
    if (origin && origins.has(origin)) response.setHeader("Access-Control-Allow-Origin", origin);
    response.writeHead(draining ? 503 : 200, {
      "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin",
    }).end(JSON.stringify({ ready: !draining, version: GAME_PROTOCOL_VERSION, snapshotDelta: SNAPSHOT_DELTA_VERSION,
      snapshotResync: SNAPSHOT_RESYNC_VERSION,
      routeHints: ROUTE_HINT_VERSION,
      mobMotion: MOB_MOTION_VERSION,
      petMotion: PET_MOTION_VERSION,
      realtimeUpdates: REALTIME_UPDATES_VERSION }));
  });

  function canSend(socket: WebSocket, replaceable: boolean) {
    if (socket.readyState !== WebSocket.OPEN) return false;
    const buffered = socket.bufferedAmount;
    metrics?.socketBuffer(buffered);
    if (buffered > SOCKET_MAX_BUFFER_BYTES) {
      metrics?.count("close.connection_slow");
      socket.close(1013, "connection_slow");
      return false;
    }
    if (replaceable && buffered > SOCKET_REPLACEABLE_BUFFER_BYTES) {
      metrics?.count("sendSkipped.backpressure");
      return false;
    }
    return true;
  }

  function sendEncoded(socket: WebSocket, type: ServerGameMessage["type"], payload: string, compress = false) {
    metrics?.send(type, payload);
    socket.send(payload, { compress });
  }

  function send(socket: WebSocket, message: ServerGameMessage) {
    if (!canSend(socket, message.type === "motion")) return false;
    sendEncoded(socket, message.type, JSON.stringify(message));
    return true;
  }

  function close(socket: WebSocket, code: string) {
    send(socket, { type: "closed", code });
    if (socket.readyState !== WebSocket.OPEN) return;
    metrics?.count(`close.${code}`);
    socket.close(1008, code);
  }

  function detach(channel: Channel, now: number) {
    channel.detachedAt ??= now;
    channel.routeSearch?.controller.abort();
    channel.nextFrameAt = 0;
  }

  function canResume(channel: Channel, now: number) {
    return !draining && !channel.wake && !channel.issue && channel.detachedAt !== undefined &&
      now < channel.detachedAt + RECONNECT_GRACE_MS && now < channel.lease.expiresAt;
  }

  function lookupPeer(id: PeerRecipient) {
    const bot = crowd.find(id);
    if (bot) return { world: bot.world, character: bot.character, wake() {} };
    const peer = peerChannels.get(id);
    if (!peer || peer.wake || peer.socket.readyState !== WebSocket.OPEN || peer.lease.expiresAt <= CLOCK()) return;
    return { world: peer.world, character: peer.character, wake: () => { peer.nextFrameAt = 0; } };
  }

  function connectedPeers() {
    return [...peerChannels.keys()].flatMap(id => lookupPeer(id) ?? []);
  }

  const botSpeaker = (bot: Bot) => ({ peer: undefined, bot, ...bot.world.peerPosition(), accountId: bot.id, id: bot.id,
    name: bot.character.name, level: bot.world.equipment.character.level });

  function chatPlayers(now: number) {
    return [...worlds.values()].flatMap(peer => {
      if (peer.wake || peer.socket.readyState !== WebSocket.OPEN || peer.lease.expiresAt <= now) return [];
      return [{ peer, bot: undefined, ...peer.world.peerPosition(), accountId: peer.lease.accountId, id: peer.lease.writerId,
        name: peer.character.name, level: peer.world.equipment.character.level }];
    });
  }

  type Speaker = ReturnType<typeof botSpeaker> | ReturnType<typeof chatPlayers>[number];

  function speak(sender: Speaker, request: ChatRequest, now: number) {
    // Bots need no copy of what other bots say.
    const listeners: Speaker[] = sender.bot ? [sender, ...chatPlayers(now)] : [...chatPlayers(now), ...[...crowd.all()].map(botSpeaker)];
    const self = listeners.find(player => player.id === sender.id) ?? sender;
    const result = chat.route(self, listeners, request, now);
    if (!result.ok) return result;
    let answering: Bot | undefined;
    for (const player of result.recipients) {
      if (player.peer) send(player.peer.socket, { ...result.message, mine: player === self });
      else if (!sender.bot && (result.message.channel === "private" || result.message.channel === "near")) answering ??= player.bot;
    }
    if (answering) {
      const bot = answering;
      setTimeout(() => { if (crowd.find(bot.peerId)) crowd.hear(bot, CLOCK()); }, randomInt(1_200, 3_500)).unref();
    }
    return result;
  }

  function sendChat(channel: Channel, seq: number, request: ChatRequest, now: number) {
    const sender = chatPlayers(now).find(player => player.peer === channel);
    const result = sender ? speak(sender, request, now) : { ok: false, code: "connection_lost" } as const;
    send(channel.socket, { type: "result", seq, result: result.ok ? { ok: true, chatTarget: result.message.target } : result });
  }

  function announceToServer(kind: keyof typeof SERVER_ANNOUNCEMENTS, name: string) {
    const lines = SERVER_ANNOUNCEMENTS[kind];
    announceWar(lines[randomInt(lines.length)](name));
  }

  function announceWar(text: string) {
    const message: BossKillAnnouncement = { type: "boss-kill-announcement", text };
    const now = CLOCK();
    for (const channel of worlds.values()) {
      if (!channel.wake && channel.lease.expiresAt > now) send(channel.socket, message);
    }
  }

  server.on("upgrade", (request, socket, head) => {
    if (draining || request.url !== "/play" || !request.headers.origin || !origins.has(request.headers.origin)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const at = CLOCK();
    const peer = request.socket.remoteAddress ?? "unknown";
    const old = upgrades.get(peer);
    const permits = old ? Math.min(48, old.permits + (at - old.at) / 200) : 48;
    if (permits < 1) {
      socket.end("HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n");
      return;
    }
    upgrades.set(peer, { permits: permits - 1, at });
    wss.handleUpgrade(request, socket, head, client => wss.emit("connection", client));
  });

  wss.on("connection", (socket: WebSocket) => {
    let channel: Channel | undefined;
    let authenticating = false;
    let allowance = 32;
    let burstAt = CLOCK();
    let lastRouteAt = 0;
    const authentication = new AbortController();
    const rejectAuth = (code: string) => {
      authentication.abort();
      close(socket, code);
    };
    const canFinishAuth = () => !draining && !authentication.signal.aborted && socket.readyState === WebSocket.OPEN;
    let authTimeout = setTimeout(() => rejectAuth("connection_timeout"), SOCKET_AUTH_FRAME_MS);
    authTimeout.unref();
    socket.on("error", () => { /* Any in-flight commit still resolves through the existing receipt. */ });
    socket.on("close", () => {
      clearTimeout(authTimeout);
      authentication.abort();
      if (channel && worlds.get(channel.lease.accountId) === channel) detach(channel, CLOCK());
    });
    socket.on("pong", payload => {
      if (channel) channel.lastHeardAt = CLOCK();
      if (metrics && channel && payload.length === 8) {
        const sentAt = payload.readDoubleBE();
        const elapsed = performance.now() - sentAt;
        if (sentAt === channel.lastPingAt && elapsed >= 0 && elapsed <= SOCKET_IDLE_MS) {
          channel.lastPingAt = undefined;
          metrics.duration("socketRoundTrip", elapsed);
        }
      }
    });

    socket.on("message", (raw, binary) => {
      if (socket.readyState !== WebSocket.OPEN || (channel && (channel.handoff || worlds.get(channel.lease.accountId) !== channel))) return;
      const now = CLOCK();
      allowance = Math.min(32, allowance + (now - burstAt) / 35);
      burstAt = now;
      if (allowance < 1) {
        if (channel) channel.issue = "rate_limited";
        else authentication.abort();
        close(socket, "rate_limited");
        return;
      }
      allowance--;
      const input = parse(raw, binary);
      if (!input) {
        if (channel) channel.issue = "invalid_action";
        else authentication.abort();
        close(socket, "invalid_action");
        return;
      }
      if (!channel) {
        if (authenticating || input.type !== "authenticate") { rejectAuth("login_required"); return; }
        if (input.version !== GAME_PROTOCOL_VERSION || input.mapVersion !== geometry.version) {
          rejectAuth("asset_version_mismatch");
          return;
        }
        authenticating = true;
        clearTimeout(authTimeout);
        authTimeout = setTimeout(() => rejectAuth("connection_timeout"), SOCKET_AUTH_PROCESS_MS);
        authTimeout.unref();
        void (async () => {
          const ticket = await redeemGameTicket(input.ticket);
          if (!canFinishAuth()) return;
          if (!ticket) { rejectAuth("login_required"); return; }
          const owner = worlds.get(ticket.accountId);
          const previous = owner?.lease.id === ticket.id && owner.lease.tabId === ticket.tabId ? owner : undefined;
          if (previous?.handoff) { rejectAuth("connection_replaced"); return; }
          if (previous) {
            previous.handoff = true;
            close(previous.socket, "connection_replaced");
            detach(previous, CLOCK());
          }
          try {
            await previous?.processing;
            await previous?.saving;
            if (!canFinishAuth()) return;
            const candidate = previous && previous === worlds.get(ticket.accountId) && canResume(previous, CLOCK()) ? previous : undefined;
            if (previous && !candidate) await flushWorld(previous);
            if (!canFinishAuth()) return;
            const { lease, saved, code, resumedRevision } = await claimWorld(ticket, authentication.signal,
              candidate && { writerId: candidate.lease.writerId, revision: candidate.revision });
            const existing = worlds.get(ticket.accountId);
            const resumed = resumedRevision !== undefined && candidate && candidate === existing ? candidate : undefined;
            if (resumed && resumedRevision !== undefined) resumed.revision = resumedRevision;
            if (!canFinishAuth()) return;
            if (!lease || (!saved && !resumed)) { rejectAuth(code ?? "game_unavailable"); return; }
            const revision = resumed ? resumed.revision : Number(saved!.revision);
            if (!resumed && existing && existing.revision >= revision) { rejectAuth("connection_replaced"); return; }
            const now = CLOCK();
            const world = resumed?.world ?? new GameWorld(saved!.state, saved!.equipment, geometry, undefined, {
              playerId: ticket.accountId, peerId: `peer:${lease.writerId}`, songshan, arena, songshanGeneration, war, phoenix, tonglieu, lookupPeer, connectedPeers,
              onBachLamHyKill: killer => announceToServer("bach-lam-hy-defeat", killer),
            }, saved!.character);
            if (!resumed) for (const drop of saved!.voucher_drops) world.showVoucherDrop(drop, now);
            if (resumed) {
              world.disconnect(resumed.detachedAt ?? now);
              world.reconnect(now);
              metrics?.count("connection.resume");
            } else if (existing) {
              close(existing.socket, lease.id === existing.lease.id ? "connection_replaced" : "session_replaced");
              detach(existing, now);
              void Promise.allSettled([existing.processing, existing.saving]).then(() => remove(existing));
            }
            if (resumed) steeringUpdates.delete(resumed);
            channel = { id: lease.writerId, lease, socket, world, character: resumed?.character ?? saved!.character, revision,
              pending: [], liveAudit: resumed?.liveAudit ?? [], lastSeq: 0, lastHeardAt: now, nextFrameAt: 0, lastSnapshotAt: 0,
              nextCheckpointAt: resumed ? now + CHECKPOINT_MS : 0, nextMovementCheckpointAt: resumed?.nextMovementCheckpointAt ?? 0,
              nextLeaseAt: resumed ? now + LEASE_REFRESH_MS : 0, savedMap: resumed?.savedMap ?? saved!.state.map,
              snapshotId: input.snapshotDelta === SNAPSHOT_DELTA_VERSION ? 0 : undefined,
              compactMobMotion: input.mobMotion === MOB_MOTION_VERSION,
              compactPetMotion: input.petMotion === PET_MOTION_VERSION,
              snapshotResync: input.snapshotResync === SNAPSHOT_RESYNC_VERSION, nextResyncAt: 0,
              realtimeUpdates: input.realtimeUpdates === REALTIME_UPDATES_VERSION, equipmentRevision: -1, wake: !resumed };
            worlds.set(ticket.accountId, channel);
            peerChannels.set(`peer:${lease.writerId}`, channel);
            clearTimeout(authTimeout);
            void processFrame(channel, now);
          } finally {
            if (previous) previous.handoff = undefined;
          }
        })().catch(() => { if (canFinishAuth()) rejectAuth("game_unavailable"); });
        return;
      }
      if (input.type === "authenticate") { close(socket, "invalid_action"); return; }
      channel.lastHeardAt = now;
      if (input.type === "heartbeat") return;
      if (input.type === "resync") {
        if (!channel.snapshotResync) { close(socket, "invalid_action"); return; }
        if (!channel.resyncPending) {
          channel.resyncPending = true;
          channel.nextFrameAt = Math.min(channel.nextFrameAt, Math.max(now, channel.nextResyncAt));
        }
        return;
      }
      if (input.seq <= channel.lastSeq || channel.pending.length >= 32) {
        channel.issue = input.seq <= channel.lastSeq ? "stale_sequence" : "rate_limited";
        close(socket, channel.issue);
        return;
      }
      channel.lastSeq = input.seq;
      if (input.type === "chat") { sendChat(channel, input.seq, input.chat, now); return; }
      if (input.action.type === "goTo" && now < lastRouteAt + PATH_REQUEST_INTERVAL_MS) {
        channel.issue = "path_rate_limited";
        send(socket, { type: "result", seq: input.seq, result: { ok: false, code: "path_rate_limited" } });
        return;
      }
      if (input.action.type === "goTo") lastRouteAt = now;
      const action = input.action;
      if (action.type === "goTo" || action.type === "cancel" ||
          (action.type === "move" && !action.renew && (action.direction.x !== 0 || action.direction.z !== 0))) {
        channel.routeSearch?.controller.abort();
      }
      channel.pending.push(input);
      commandReceivedAt?.set(input, performance.now());
      if (IMMEDIATE_ACTIONS.has(action.type)) queueInputFrame(channel);
    });
  });

  function remove(channel: Channel) {
    steeringUpdates.delete(channel);
    channel.routeSearch?.controller.abort();
    channel.world.releaseUncommittedPickups();
    channel.world.leaveDuel();
    channel.world.leaveWar();
    channel.world.leaveTongLieu(true);
    const peerId = `peer:${channel.lease.writerId}` as const;
    if (peerChannels.get(peerId) === channel) peerChannels.delete(peerId);
    if (worlds.get(channel.lease.accountId) === channel) worlds.delete(channel.lease.accountId);
  }

  function publishFrame(channel: Channel, now: number, full: boolean): WorldMotion | undefined {
    const resync = channel.resyncPending && now >= channel.nextResyncAt;
    const includeEquipment = resync || channel.equipmentRevision !== channel.world.equipment.revision;
    const previous = channel.fullView;
    const sameMap = previous?.map === channel.world.mapId();
    const visibleMobs = channel.world.visibleHuntMobs(sameMap ? channel.visibleMobIds : undefined);
    const required = full || includeEquipment || !previous || !sameMap;
    const changed = !required && channel.world.needsFullView(previous, visibleMobs);
    const mobsChanged = !required && !changed && now >= channel.lastSnapshotAt + MOB_SNAPSHOT_MS &&
      channel.world.needsMobView(previous, visibleMobs);
    if (required || changed || mobsChanged || now >= channel.lastSnapshotAt + FULL_SNAPSHOT_MS) {
      if (!canSend(channel.socket, !required && !changed)) return;
      const startedAt = metrics ? performance.now() : 0;
      const view = channel.world.view(channel.revision, includeEquipment, visibleMobs);
      const baseId = channel.snapshotId;
      const snapshotId = baseId === undefined ? undefined : baseId + 1;
      const message = !resync && baseId && snapshotId !== undefined && previous?.map === view.map
        ? makeWorldSnapshotDelta(previous, view, baseId, snapshotId) : { ...view, snapshotId };
      // Send earned XP once with the owner's snapshot. Keep it out of the resync and presence baselines.
      const petExperience = channel.world.drainPetExperience();
      const packet: ServerGameMessage = petExperience ? { ...message, petExperience } : message;
      const payload = JSON.stringify(packet);
      metrics?.duration("snapshotEncode", performance.now() - startedAt);
      sendEncoded(channel.socket, message.type, payload, true);
      channel.snapshotId = snapshotId;
      channel.fullView = view;
      channel.visibleMobIds = new Set(visibleMobs.map(mob => mob.id));
      if (channel.compactMobMotion && snapshotId !== undefined) channel.mobMotion = createMobMotion(view.mobs, view.serverTime);
      // The browser drops a player list that arrives before the snapshot of its map, so send it again.
      if (previous && !sameMap) channel.publishedPresence = undefined;
      channel.lastMotion = undefined;
      channel.lastSnapshotAt = now;
      channel.equipmentRevision = channel.world.equipment.revision;
      if (resync) {
        channel.resyncPending = undefined;
        channel.nextResyncAt = now + RESYNC_INTERVAL_MS;
        channel.publishedPresence = undefined;
        metrics?.count("snapshot.resync");
      }
    } else {
      return channel.world.motion(undefined, visibleMobs);
    }
  }

  function sendMotion(channel: Channel, motion: WorldMotion) {
    const { mobMotion, snapshotId, lastMotion } = channel;
    if (mobMotion && snapshotId !== undefined && motion.mobs) {
      const { mobs, ...frame } = motion;
      const selected = channel.fullView?.combat.selectedTarget;
      const moves = mobMotion.diff(mobs, motion.position, motion.serverTime, selected?.startsWith("mob:") ? selected.slice(4) : undefined);
      if (!moves.length && lastMotion && sameMotion(lastMotion, frame)) return;
      const message: WorldMotion = { ...frame, mobMotion: moves.length ? { snapshotId, moves } : undefined };
      if (send(channel.socket, message)) {
        mobMotion.record(moves, motion.serverTime);
        channel.lastMotion = frame;
      }
      return;
    }
    // Keep simulation and the player's own position at full precision.
    for (const tuple of motion.mobs ?? []) {
      tuple[1] = motionCoordinate(tuple[1]);
      tuple[2] = motionCoordinate(tuple[2]);
      tuple[3] = motionCoordinate(tuple[3]);
    }
    if ((!lastMotion || !sameMotion(lastMotion, motion)) && send(channel.socket, motion)) channel.lastMotion = motion;
  }

  function failFrame(channel: Channel, error: unknown, queuedActions: number) {
    metrics?.count("frameFailed");
    console.error("Lạc Dương transaction interrupted", error instanceof Error ? error.name : "UnknownError");
    void audit(luoyangDatabase(), { accountId: channel.lease.accountId, sessionId: channel.lease.id,
      type: "game_frame", outcome: "rejected", reason: "transaction_error", details: { queuedActions } }).catch(() => {});
    close(channel.socket, "game_unavailable");
    remove(channel);
  }

  function checkpointDueAt(channel: Channel) {
    return channel.world.hasNonMovementCheckpoint() ? channel.nextCheckpointAt
      : channel.world.commitRequired() ? channel.nextMovementCheckpointAt : Infinity;
  }

  function routineSaveDueAt(channel: Channel) {
    const due = Math.min(checkpointDueAt(channel), channel.liveAudit.length ? channel.nextCheckpointAt : Infinity, channel.nextLeaseAt);
    return Math.max(due, channel.nextSaveAttemptAt ?? 0);
  }


  function hasReadyCommands(channel: Channel) {
    const { pending, routeSearch } = channel;
    return pending.length > 0 && (!routeSearch || routeSearch.command !== pending[0] ||
      !!routeSearch.ready || routeSearch.controller.signal.aborted);
  }

  function startRoute(channel: Channel, search: RouteSearch, action: Extract<GameAction, { type: "goTo" }>) {
    search.ready = undefined;
    const started = metrics ? performance.now() : 0;
    const plan = channel.world.prepareRoute(action, search.controller.signal);
    if (!(plan instanceof Promise)) {
      search.ready = { plan };
      return;
    }
    const { map, position: from } = channel.world.peerPosition();
    const finish = (plan: PreparedRoute) => {
      if (channel.routeSearch !== search) return;
      search.ready = { plan };
      metrics?.duration("routeSearch", performance.now() - started);
      queueInputFrame(channel);
    };
    void plan.then(finish, () => finish({ map, from, path: [] }));
  }

  function saveDuringPlay(channel: Channel, now: number, refreshLease: boolean, writeState: boolean, routine = false) {
    // Capture before starting I/O. The simulation can move on while this writer commits the earlier frame.
    const startedAt = metrics ? performance.now() : 0;
    const delta = writeState && channel.world.mapId() === channel.savedMap ? channel.world.movementCheckpoint() : undefined;
    const movement = delta && { state: JSON.stringify(delta.state), combat: JSON.stringify(delta.combat) };
    const snapshot = writeState && !movement ? channel.world.checkpoint() : undefined;
    const checkpoint = snapshot && { ...snapshot, state: JSON.stringify(snapshot.state) };
    const liveAudit = channel.liveAudit;
    channel.liveAudit = [];
    if (checkpoint || movement) {
      channel.nextMovementCheckpointAt = now + MOVEMENT_CHECKPOINT_MS;
      if (movement) {
        metrics?.count("checkpoint.movement");
        metrics?.count("checkpoint.movementBytes", Buffer.byteLength(movement.state) + Buffer.byteLength(movement.combat));
      } else if (checkpoint) {
        metrics?.count("checkpoint.state");
        metrics?.count("checkpoint.stateBytes", Buffer.byteLength(checkpoint.state));
      }
    }
    if (checkpoint || movement || liveAudit.length) channel.nextCheckpointAt = now + CHECKPOINT_MS;
    if (refreshLease) channel.nextLeaseAt = now + LEASE_REFRESH_MS;
    if (routine) routineSaves++;
    channel.saving = runWorldFrame(channel.lease, channel.world, [], now, channel.revision,
      { connected: true, refreshLease, liveAudit, captured: { checkpoint, movement }, observeDatabase: metrics?.duration }).then(frame => {
      if (frame.revoked !== undefined) {
        close(channel.socket, frame.revoked);
        remove(channel);
      } else {
        channel.revision = frame.revision;
        for (const { kind, name } of frame.announcements) announceToServer(kind, name);
      }
    }).catch(error => failFrame(channel, error, 0)).finally(() => {
      if (routine) routineSaves--;
      if (metrics) {
        const elapsed = performance.now() - startedAt;
        metrics.duration("backgroundCheckpoint", elapsed);
        if (movement) metrics.duration("movementCheckpoint", elapsed);
        if (checkpoint) metrics.duration("stateCheckpoint", elapsed);
        if (refreshLease) metrics.duration(checkpoint || movement ? "leaseRefreshWithCheckpoint" : "leaseRefreshOnly", elapsed);
      }
      channel.saving = undefined;
    });
  }

  async function advanceChannel(channel: Channel, now: number, finalizing: boolean) {
    let active = channel.socket.readyState === WebSocket.OPEN && channel.lastHeardAt + SOCKET_IDLE_MS >= now;
    if (!active && channel.socket.readyState === WebSocket.OPEN) close(channel.socket, "connection_lost");
    if (active && channel.lease.expiresAt <= now) {
      close(channel.socket, "login_required");
      active = false;
    }
    if (!active) {
      if (channel.detachedAt === undefined) detach(channel, now);
      if (!finalizing && canResume(channel, now)) {
        channel.pending.length = 0;
        channel.routeSearch = undefined;
        channel.world.disconnect(channel.detachedAt ?? now);
        channel.world.advance(now);
        if (!channel.saving && (channel.world.hasPriorityCheckpoint() || channel.world.mapId() !== channel.savedMap)) {
          channel.savedMap = channel.world.mapId();
          saveDuringPlay(channel, now, false, true);
        }
        channel.nextFrameAt = Math.min(now + DISCONNECTED_FRAME_MS, channel.detachedAt! + RECONNECT_GRACE_MS);
        return;
      }
    }
    let commands: ActionEnvelope[] = [];
    let pickedRoute: RouteSearch | undefined;
    const issue = channel.issue;
    channel.issue = undefined;
    try {
      if (active && !channel.wake) {
        const startedAt = metrics ? performance.now() : 0;
        channel.world.advance(now);
        metrics?.duration("worldAdvance", performance.now() - startedAt);
      }
      const first = channel.pending[0];
      if (!active) {
        commands = channel.pending.splice(0);
      } else if (!channel.wake && !issue && first) {
        if (first.action.type === "goTo") {
          let search = channel.routeSearch;
          if (search?.command !== first) {
            search = channel.routeSearch = { command: first, controller: new AbortController() };
            startRoute(channel, search, first.action);
          } else if (search.ready?.plan && !search.retried && !search.controller.signal.aborted &&
              channel.world.routeNeedsReplan(search.ready.plan)) {
            search.retried = true;
            startRoute(channel, search, first.action);
          }
          if (search.ready || search.controller.signal.aborted) {
            pickedRoute = search;
            commands = channel.pending.splice(0, 1);
          }
        } else {
          // Keep the order across commit boundaries while giving a purely live prefix its own frame.
          const protectedFirst = needsReceipt(first.action);
          const end = channel.pending.findIndex(({ action }) => action.type === "goTo" || needsReceipt(action) !== protectedFirst);
          commands = channel.pending.splice(0, end < 0 ? channel.pending.length : end);
        }
      }
      const route = pickedRoute && { plan: pickedRoute.ready?.plan, signal: pickedRoute.controller.signal };
      const full = commands.some(({ action }) => !COMBAT_AND_MOVEMENT_ACTIONS.includes(action.type) &&
        !(action.type === "pet" && (action.intent.type === "inspect" || action.intent.type === "cast")));
      const needsSave = () => channel.world.mapId() !== channel.savedMap || channel.world.hasPriorityCheckpoint();
      const checkpoint = channel.wake || !active || !!issue || now >= channel.world.hoaDangCastDueAt() || needsSave() ||
        commands.some(({ action }) => needsReceipt(action));
      if (channel.saving && checkpoint) {
        await channel.saving;
        if (worlds.get(channel.lease.accountId) !== channel) return;
        active = active && channel.socket.readyState === WebSocket.OPEN;
      }
      const refreshLease = now >= channel.nextLeaseAt;
      // The lease is rechecked at each checkpoint. Only persistent actions need a round trip before replying.
      const live = !checkpoint && commands.length
        ? await applyLiveActions(channel.lease, channel.world, commands, now, route) : undefined;
      if (live?.events) channel.liveAudit.push(...live.events);
      const startedAt = metrics && checkpoint ? performance.now() : 0;
      const frame = checkpoint
        ? await runWorldFrame(channel.lease, channel.world, commands, now, channel.revision,
          { connected: active, wake: active && channel.wake, refreshLease, issue, liveAudit: channel.liveAudit,
            route, observeDatabase: metrics?.duration })
        : undefined;
      if (frame) {
        metrics?.duration("protectedFrame", performance.now() - startedAt);
        // A group entering together need not renew every writer lease on the same frame.
        const stagger = channel.wake ? randomInt(JOIN_CHECKPOINT_STAGGER_MS + 1) : 0;
        channel.wake = false;
        if (frame.revoked !== undefined) {
          close(channel.socket, frame.revoked);
          remove(channel);
          return;
        }
        if (refreshLease) channel.nextLeaseAt = now + LEASE_REFRESH_MS - stagger;
        channel.liveAudit = [];
        channel.revision = frame.revision;
        channel.nextCheckpointAt = now + CHECKPOINT_MS;
        channel.nextMovementCheckpointAt = now + MOVEMENT_CHECKPOINT_MS - stagger;
        channel.savedMap = channel.world.mapId();
        const appearance = channel.world.playerAppearance();
        if (appearance && !sameAppearance(channel.character, appearance)) {
          channel.character = { name: channel.character.name, ...appearance };
        }
      }
      let startingMovement = false;
      if (active) {
        const motion = publishFrame(channel, now, full);
        const results = live?.results ?? frame?.results ?? [];
        for (const [index, command] of commands.entries()) {
          const receivedAt = commandReceivedAt?.get(command);
          if (receivedAt !== undefined) metrics?.duration("commandResult", performance.now() - receivedAt);
          const result = results[index];
          const action = command.action;
          if (result.ok) {
            if (action.type === "goTo" && route?.plan?.hint) metrics?.count("route.hintAccepted");
            if (action.type === "move" && action.renew && channel.realtimeUpdates) {
              channel.moveAck = { seq: command.seq, dueAt: channel.moveAck?.dueAt ?? now + MOVE_ACK_BATCH_MS };
              continue;
            }
            startingMovement ||= !channel.presencePlayer?.peer.moving &&
              (action.type === "goTo" || (action.type === "move" && !!(action.direction.x || action.direction.z)));
            if (action.type === "move" && !action.renew) {
              const { x, z } = action.direction;
              const to = x || z ? Math.atan2(x, z) : undefined;
              const from = channel.steeringHeading;
              if (from === undefined || to === undefined ? from !== to : Math.cos(to - from) < PRIORITY_TURN_COSINE) {
                channel.steeringHeading = to;
                // A small window lets the next world step happen and coalesces adjacent key transitions.
                steeringUpdates.set(channel, now + (to === undefined ? 0 : FRAME_POLL_MS));
              }
            }
          }
          send(channel.socket, { type: "result", seq: command.seq, id: command.id, result });
        }
        // Application results precede replaceable movement. Changes to authoritative state are published above.
        if (motion) sendMotion(channel, motion);
      }
      if (frame) for (const { kind, name } of frame.announcements) announceToServer(kind, name);
      // Routine saves can follow the reply. Commands that need receipts already committed above.
      const nextAction = channel.pending[0]?.action;
      if (!frame && !channel.saving && now >= routineSaveDueAt(channel) && (!nextAction || !needsReceipt(nextAction))) {
        const lateLease = refreshLease && now >= channel.nextLeaseAt + LEASE_REFRESH_MS;
        // Keep the write queue short for joins and protected actions, even when many players are walking.
        if (routineSaves < MAX_ROUTINE_SAVES + Number(lateLease)) {
          channel.nextSaveAttemptAt = undefined;
          saveDuringPlay(channel, now, refreshLease, now >= checkpointDueAt(channel), true);
        } else {
          channel.nextSaveAttemptAt = now + ROUTINE_SAVE_RETRY_MS;
          metrics?.count("checkpoint.deferred");
        }
      }
      let nextFrameAt = now + (active ? IDLE_FRAME_MS : DISCONNECTED_FRAME_MS);
      if (active && (full || channel.world.needsFastFrame())) nextFrameAt = nextLiveFrameAt(channel.nextFrameAt, now);
      if (startingMovement) nextFrameAt = Math.min(nextFrameAt, now + FRAME_POLL_MS);
      if (active && channel.resyncPending) nextFrameAt = Math.min(nextFrameAt, channel.nextResyncAt);
      if (active) nextFrameAt = Math.min(nextFrameAt, channel.world.hoaDangCastDueAt());
      channel.nextFrameAt = channel.saving ? nextFrameAt : Math.min(nextFrameAt, routineSaveDueAt(channel));
      if (frame?.idle) remove(channel);
    } catch (error) {
      failFrame(channel, error, commands.length);
    } finally {
      if (pickedRoute && channel.routeSearch === pickedRoute) channel.routeSearch = undefined;
    }
  }

  function processFrame(channel: Channel, now: number, finalizing = false) {
    if (channel.handoff && !finalizing) return;
    channel.processing ??= advanceChannel(channel, now, finalizing).finally(() => {
      channel.processing = undefined;
      if (channel.pending.some(({ action }) => IMMEDIATE_ACTIONS.has(action.type))) queueInputFrame(channel);
    });
    return channel.processing;
  }

  function queueInputFrame(channel: Channel) {
    if (channel.processing || channel.inputFrameQueued || !hasReadyCommands(channel)) return;
    channel.inputFrameQueued = true;
    setImmediate(() => {
      channel.inputFrameQueued = false;
      if (worlds.get(channel.lease.accountId) === channel && hasReadyCommands(channel)) void processFrame(channel, CLOCK());
    });
  }

  async function flushWorld(channel: Channel) {
    await channel.processing;
    if (worlds.get(channel.lease.accountId) === channel) await processFrame(channel, CLOCK(), true);
  }

  function advanceSharedHunts(channels: Channel[], now: number) {
    const seconds = Math.min((now - sharedFrameAt) / 1000, 0.1);
    sharedFrameAt = now;
    const hunters = (map: "songshan" | "luoyang") => channels.flatMap(({ world }) => {
      const hunter = world.mapId() === map && world.huntPlayer();
      return hunter ? [hunter] : [];
    });
    songshan.updateShared(now, seconds, hunters("songshan"), geometry.maps.songshan, MOB_VIEW_EXIT_RANGE);
    arena?.updateShared(now, seconds, hunters("luoyang"), geometry.maps.luoyang, MOB_VIEW_EXIT_RANGE);
    for (const field of [war, phoenix]) {
      field.hunt.updateShared(now, seconds, [...field.fighters.values()].flatMap(({ world }) => world.huntPlayer() ?? []), geometry.maps[field.map],
        MOB_VIEW_EXIT_RANGE);
      field.update(now);
    }
    tonglieu.update(now, seconds);
  }

  /** The admin page and this server are separate processes that meet in the database. */
  async function syncBotControl() {
    const control = await readBotControl();
    crowd.configure(control.config);
    if (bossCalls !== undefined && control.bossCalls > bossCalls) war.summonBoss(CLOCK());
    bossCalls = control.bossCalls;
    const calls = control.config.tongLieuCalls ?? 0;
    if (tongLieuCalls !== undefined && calls > tongLieuCalls) tonglieu.openNow(CLOCK(), TONGLIEU_CALLED_SIGNUP_MS);
    tongLieuCalls = calls;
    const { phase, until, signups, teams } = tonglieu.view()!;
    await saveBotStatus({ bots: crowd.status(), players: worlds.size, war: war.view() ?? null, tonglieu: { phase, until, signups, teams } });
  }

  function publishSteering(now: number) {
    const due = new Map<string, PresencePlayer>();
    for (const [source, dueAt] of steeringUpdates) {
      if (now < dueAt) continue;
      steeringUpdates.delete(source);
      if (worlds.get(source.lease.accountId) !== source || source.socket.readyState !== WebSocket.OPEN) continue;
      const player = presencePlayer(source, now);
      due.set(player.peer.id, player);
    }
    if (!due.size) return;
    for (const viewer of worlds.values()) {
      const previous = viewer.publishedPresence;
      if (!viewer.realtimeUpdates || viewer.snapshotId === undefined || !previous) continue;
      const view = viewer.world.peerPosition();
      if (view.challenging || view.map !== previous.map) continue;
      const motion: WorldPresenceMotion = { type: "presence-motion", map: view.map, serverTime: now, players: [] };
      let published: PresencePlayer[] | undefined;
      const range = previous.players.length >= CROWDED_ROSTER_SIZE ? CROWDED_STEERING_RANGE : NEAR_PEER_RANGE;
      const selected = viewer.fullView?.combat.selectedTarget;
      for (const [id, player] of due) {
        const index = previous.playerSlots.get(id);
        if (index === undefined || player === previous.players[index] || player.map !== view.map ||
            (!nearPeer(view.position, player.peer, range) && selected !== `peer:${id}` && selected !== player.peer.pet?.id)) continue;
        const old = previous.players[index];
        if (samePeerDetails(old.peer, player.peer, false)) {
          appendPresenceMovement(motion, index, old.peer, player.peer, viewer);
        } else (motion.updates ??= []).push(player.peer);
        (published ??= previous.players.slice())[index] = player;
      }
      if (!published || !canSend(viewer.socket, false)) continue;
      sendEncoded(viewer.socket, motion.type, JSON.stringify(motion));
      previous.players = published;
    }
  }

  function publishPresence(channels: Channel[], now: number) {
    const viewers: (PresenceViewer & { channel: Channel })[] = [];
    const cells = new Map<string, PresenceViewer[]>();
    function index(viewer: PresenceViewer, column: number, row: number) {
      const key = `${viewer.map}:${viewer.instance ?? ""}:${column}:${row}`;
      const cell = cells.get(key);
      if (cell) cell.push(viewer);
      else cells.set(key, [viewer]);
    }
    function place(source: PresenceSource, order: number) {
      const { map, instance, position, challenging } = source.world.peerPosition();
      const column = Math.floor(position.x / WORLD_VIEW_EXIT_RANGE);
      const row = Math.floor(position.z / WORLD_VIEW_EXIT_RANGE);
      return { source, map, instance, position, challenging, order, column, row, petPosition: source.world.peerPetPosition() };
    }
    for (const channel of channels) {
      if (channel.socket.readyState !== WebSocket.OPEN && !canResume(channel, now)) continue;
      const viewer = { ...place(channel, viewers.length), channel };
      const { column, row, petPosition } = viewer;
      viewers.push(viewer);
      index(viewer, column, row);
      if (petPosition) {
        const petColumn = Math.floor(petPosition.x / WORLD_VIEW_EXIT_RANGE);
        const petRow = Math.floor(petPosition.z / WORLD_VIEW_EXIT_RANGE);
        if (column !== petColumn || row !== petRow) index(viewer, petColumn, petRow);
      }
    }

    if (viewers.length) for (const bot of crowd.all()) {
      const body = place(bot, channels.length + bot.order);
      index(body, body.column, body.row);
    }

    for (const viewer of viewers) {
      const { channel, map, instance, position, challenging, column, row } = viewer;
      if (channel.socket.readyState !== WebSocket.OPEN) continue;
      if (channel.socket.bufferedAmount > SOCKET_MAX_BUFFER_BYTES && !canSend(channel.socket, false)) continue;
      const previous = channel.publishedPresence?.map === map ? channel.publishedPresence : undefined;
      const nearby: PresenceViewer[] = [];
      if (!challenging) {
        for (let z = row - 1; z <= row + 1; z++) {
          for (let x = column - 1; x <= column + 1; x++) {
            const cell = cells.get(`${map}:${instance ?? ""}:${x}:${z}`);
            if (!cell) continue;
            for (const other of cell) {
              if (other === viewer) continue;
              // If both cells are visible, read the owner/pet pair once from the owner's cell.
              if ((other.column !== x || other.row !== z) &&
                  Math.abs(other.column - column) <= 1 && Math.abs(other.row - row) <= 1) continue;
              const range = previous?.playerSlots.has(other.source.id) ? WORLD_VIEW_EXIT_RANGE : WORLD_VIEW_RANGE;
              if (withinPresenceRange(position, other.position, range) ||
                  (other.petPosition && withinPresenceRange(position, other.petPosition, range))) nearby.push(other);
            }
          }
        }
      }
      nearby.sort((left, right) => left.order - right.order);
      const players: PresencePlayer[] = [];
      const events: NonNullable<WorldPresence["events"]> = [];
      for (const other of nearby) {
        const player = other.player ??= presencePlayer(other.source, now);
        const recent = other.events ??= other.source.world.recentPeerEvents(now);
        players.push(player);
        const id = player.peer.id;
        const sent = previous?.eventIds.get(id) ?? 0;
        if ((recent.at(-1)?.id ?? 0) > sent) events.push({ id, events: recent.filter(event => event.id > sent) });
      }
      if (!events.length && previous && previous.players.length === players.length &&
          players.every((player, index) => player === previous.players[index])) continue;

      const sameRoster = previous !== undefined && previous.players.length === players.length &&
        players.every(({ peer }, index) => peer.id === previous.players[index].peer.id);
      let publishedPlayers = players;
      if (channel.snapshotId !== undefined && sameRoster) {
        const motion: WorldPresenceMotion = { type: "presence-motion", map, serverTime: now, players: [],
          events: events.length ? events : undefined };
        let priority = !!events.length;
        const congested = channel.socket.bufferedAmount > SOCKET_REPLACEABLE_BUFFER_BYTES;
        const selected = channel.fullView?.combat.selectedTarget;
        const nearRange = players.length >= CROWDED_ROSTER_SIZE ? CROWDED_PEER_RANGE : NEAR_PEER_RANGE;
        publishedPlayers = previous.players;
        for (const [index, player] of players.entries()) {
          const old = previous.players[index];
          if (player === old) continue;
          if (!sameAppearance(old.peer.appearance, player.peer.appearance) ||
              !samePeerDetails(old.peer, player.peer, !channel.realtimeUpdates)) {
            (motion.updates ??= []).push(player.peer);
            priority = true;
          } else {
            const { id, heading, pet } = player.peer;
            if (channel.realtimeUpdates) {
              const near = nearPeer(viewer.position, player.peer, nearRange) || selected === `peer:${id}` || !!pet && selected === pet.id;
              const turning = near && player.peer.moving && Math.cos(heading - old.peer.heading) < PRIORITY_TURN_COSINE;
              const transition = old.peer.moving !== player.peer.moving || old.peer.pet?.moving !== pet?.moving || !!turning;
              if (!transition && (congested || (!near && !sendDistantMotion))) continue;
              priority ||= transition;
            }
            appendPresenceMovement(motion, index, old.peer, player.peer, channel);
          }
          if (publishedPlayers === previous.players) publishedPlayers = previous.players.slice();
          publishedPlayers[index] = player;
        }
        if (!motion.players.length && !motion.pets?.length && !motion.petMotion?.length && !priority) {
          if (congested) metrics?.count("sendSkipped.backpressure");
          continue;
        }
        if (!canSend(channel.socket, !priority)) continue;
        sendEncoded(channel.socket, motion.type, JSON.stringify(motion));
      } else {
        if (!canSend(channel.socket, sameRoster && !events.length)) continue;
        // Peer records are shared between viewers of this frame. Serialize each changed record only once.
        const encoded = players.map(player => player.encoded ??= JSON.stringify(player.peer)).join(",");
        const envelope = `{"type":"presence","map":${JSON.stringify(map)},"serverTime":${now},"selfId":${JSON.stringify(channel.lease.writerId)},"players":[${encoded}]`;
        const timeline = events.length ? `,"events":${JSON.stringify(events)}` : "";
        sendEncoded(channel.socket, "presence", `${envelope}${timeline}}`);
      }
      const playerSlots = sameRoster ? previous.playerSlots : new Map(players.map((player, index) => [player.peer.id, index]));
      const eventIds = sameRoster ? (events.length ? new Map(previous.eventIds) : previous.eventIds) : new Map<string, number>();
      if (!sameRoster) {
        for (const id of playerSlots.keys()) {
          const sent = previous?.eventIds.get(id);
          if (sent !== undefined) eventIds.set(id, sent);
        }
      }
      for (const event of events) {
        const latest = event.events.at(-1);
        if (latest) eventIds.set(event.id, latest.id);
      }
      channel.publishedPresence = { map, players: publishedPlayers, playerSlots, eventIds };
    }
  }

  const scheduler = setInterval(() => {
    const now = CLOCK();
    // Browsers answer WebSocket pings without relying on the game's JavaScript timers.
    const ping = now >= nextPingAt;
    if (ping) nextPingAt = now + SOCKET_PING_MS;
    const pingTime = metrics && ping ? performance.now() : undefined;
    const pingPayload = pingTime === undefined ? undefined : Buffer.alloc(8);
    if (pingPayload && pingTime !== undefined) pingPayload.writeDoubleBE(pingTime);
    const shared = now >= nextSharedFrameAt ? [...worlds.values()].filter(channel => !channel.wake) : undefined;
    if (shared) {
      metrics?.duration("sharedFrameLateness", now - nextSharedFrameAt);
      nextSharedFrameAt = nextLiveFrameAt(nextSharedFrameAt, now);
      sendDistantMotion = !sendDistantMotion;
      const startedAt = metrics ? performance.now() : 0;
      advanceSharedHunts(shared, now);
      const botsAt = metrics ? performance.now() : 0;
      crowd.advance(now);
      metrics?.duration("botAdvance", performance.now() - botsAt);
      metrics?.duration("sharedHunts", performance.now() - startedAt);
    }
    for (const channel of worlds.values()) {
      if (ping && channel.socket.readyState === WebSocket.OPEN) {
        channel.lastPingAt = pingTime;
        channel.socket.ping(pingPayload);
      }
      if (channel.moveAck && now >= channel.moveAck.dueAt) {
        send(channel.socket, { type: "move-ack", seq: channel.moveAck.seq });
        channel.moveAck = undefined;
      }
      if (channel.processing) continue;
      // An idle viewer can be pulled into the shared encounter by someone else's action.
      const encounterWoke = shared && channel.nextFrameAt > now + LIVE_FRAME_MS && channel.world.needsFastFrame();
      if (hasReadyCommands(channel) || channel.issue || now >= channel.nextFrameAt || encounterWoke) void processFrame(channel, now);
    }
    if (shared) {
      const startedAt = metrics ? performance.now() : 0;
      publishPresence(shared, now);
      metrics?.duration("presencePublish", performance.now() - startedAt);
    }
    if (steeringUpdates.size) publishSteering(now);
    if (withBots && !controlling && now >= nextControlAt) {
      controlling = true;
      nextControlAt = now + BOT_CONTROL_MS;
      void syncBotControl().catch(() => console.error("Lạc Dương bot settings unavailable")).finally(() => { controlling = false; });
    }
    if (now >= lastPrune + 120_000) {
      lastPrune = now;
      chat.prune(now);
      for (const [peer, state] of upgrades) if (now - state.at > 60_000) upgrades.delete(peer);
      if (worlds.size) void pruneOnlineHistory(luoyangDatabase()).catch(() => console.error("Lạc Dương maintenance deferred"));
    }
  }, FRAME_POLL_MS);
  scheduler.unref();
  const metricsTimer = metrics && setInterval(() => metrics.log(worlds.size), METRICS_LOG_MS).unref();
  server.once("close", () => {
    clearInterval(scheduler);
    if (metricsTimer) clearInterval(metricsTimer);
    metrics?.stop();
  });

  async function shutdown() {
    draining = true;
    clearInterval(scheduler);
    const channels = [...worlds.values()];
    for (const channel of channels) close(channel.socket, "game_unavailable");
    await Promise.allSettled(channels.map(flushWorld));
    for (const socket of wss.clients) socket.terminate();
    wss.close();
    return new Promise<void>(resolve => server.close(() => resolve()));
  }

  return { server, shutdown, crowd, war, phoenix, tonglieu };
}
