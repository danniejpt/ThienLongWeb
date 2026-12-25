import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { CLIENT_ASSET_ROOT } from "../app/(game)/(lac-duong)/game-maps";
import { mobMotionFrame, openGameConnection, type ClientPresence } from "../app/(game)/(lac-duong)/online-client";
import { createCombatState } from "../lib/lac-duong-combat/engine";
import { EMPTY_SHORTCUTS } from "../lib/lac-duong-combat/shortcuts";
import type { SongshanMob } from "../lib/lac-duong-combat/songshan";
import { LUOYANG_PATH } from "../lib/luoyang-character";
import { defaultLuoyangAppearance } from "../lib/luoyang-character";
import { PEER_EVENT_WINDOW_MS } from "../lib/luoyang-online/presence";
import { createMobMotion } from "../lib/luoyang-online/mob-motion";
import { GAME_PAGE_REVISION, GAME_PAGE_REVISION_HEADER, GAME_PROTOCOL_VERSION, MOB_MOTION_VERSION, REALTIME_UPDATES_VERSION,
  SNAPSHOT_DELTA_VERSION, SNAPSHOT_RESYNC_VERSION,
  type ClientGameMessage, type MobMotion, type ServerGameMessage, type WorldView } from "../lib/luoyang-online/protocol";
import { makeWorldSnapshotDelta } from "../lib/luoyang-online/snapshot-delta";

test("short socket drops reconnect directly and replay only actions with durable receipts", t => exerciseReconnect(t));
test("negotiated deltas use an independent baseline after motion and reconnect", t => exerciseReconnect(t, SNAPSHOT_DELTA_VERSION));
test("compact peer updates preserve sample time and batched acknowledgements only resolve movement renewals", t =>
  exerciseReconnect(t, SNAPSHOT_DELTA_VERSION, REALTIME_UPDATES_VERSION));
test("an unusable delta requests one full snapshot without opening another socket", t =>
  exerciseReconnect(t, SNAPSHOT_DELTA_VERSION, REALTIME_UPDATES_VERSION, SNAPSHOT_RESYNC_VERSION));
test("compact mob samples follow the snapshot order and retain their own timestamps", t =>
  exerciseReconnect(t, SNAPSHOT_DELTA_VERSION, REALTIME_UPDATES_VERSION, undefined, MOB_MOTION_VERSION));

function mob(id: string, phaseAt: number, x = 5): SongshanMob {
  const position = { x, z: 10 };
  const home = { ...position, heading: 0 };
  return { id, position, home, heading: 0, hp: 10, claimed: false, phase: "idle", phaseAt, spawn: {
    ...home, id, name: "Hổ", typeId: 1, modelId: 1, level: 1, maxHp: 10, experience: 0,
    elite: false, baseAi: 0, attack: 5, defense: 2, attackMs: 400, attackCooldownMs: 500,
  } };
}

test("compact movement skips unchanged mobs and limits distant poses while publishing phase changes immediately", () => {
  const at = 1_800_000_000_000;
  const cursor = createMobMotion([mob("near", at), mob("far", at, 55)], at);
  const view = { x: 5, z: 10 };
  const poses: MobMotion[] = [["near", 5.25, 10, 1, "idle", at], ["far", 55.4, 10, 0, "idle", at]];
  const near = cursor.diff(poses, view, at + 50);
  assert.deepEqual(near, [[0, 525, 1000, 100]]);
  assert.deepEqual(cursor.diff(poses, view, at + 50), near); // A skipped send leaves its movement pending.
  cursor.record(near, at + 50);
  assert.deepEqual(cursor.diff(poses, view, at + 60), []);
  const distant = [[1, 5540, 1000, 0]];
  assert.deepEqual(cursor.diff(poses, view, at + 60, "far"), distant);
  assert.deepEqual(cursor.diff(poses, view, at + 100), distant);
  poses[1] = ["far", 55.4, 10, 0, "attack", at + 70];
  assert.deepEqual(cursor.diff(poses, view, at + 70), [[1, 5540, 1000, 0, "attack", at + 70]]);
});

async function exerciseReconnect(t: TestContext, snapshotDelta?: typeof SNAPSHOT_DELTA_VERSION,
  realtimeUpdates?: typeof REALTIME_UPDATES_VERSION, snapshotResync?: typeof SNAPSHOT_RESYNC_VERSION, mobMotion?: typeof MOB_MOTION_VERSION) {
  const controller = new AbortController();
  const sockets: Socket[] = [];
  const requests: string[] = [];
  const timeouts = new Map<number, { run: () => void; delay: number }>();
  let nextTimer = 0;

  class Socket {
    static readonly OPEN = 1;
    readyState = 0;
    onopen?: () => void;
    onclose?: (event: { code: number; reason: string }) => void;
    onmessage?: (event: { data: string }) => void;
    readonly sent: ClientGameMessage[] = [];

    constructor() {
      sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState !== 0) return;
        this.readyState = Socket.OPEN;
        this.onopen?.();
      });
    }

    send(data: string) { this.sent.push(JSON.parse(data)); }
    receive(message: ServerGameMessage) { this.onmessage?.({ data: JSON.stringify(message) }); }
    close(code = 1006, reason = "") {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.({ code, reason });
    }
  }

  const version = "a".repeat(64);
  const url = "ws://127.0.0.1:3226/play";
  const health = "http://127.0.0.1:3226/healthz";
  const ticket = "x".repeat(43);
  const network = { onLine: true };
  const browser = new EventTarget();
  const globals = {
    WebSocket: Socket,
    location: { protocol: "http:" },
    navigator: network,
    window: Object.assign(browser, {
      setTimeout(run: () => void, delay: number) {
        const id = ++nextTimer;
        timeouts.set(id, { run, delay });
        return id;
      },
      clearTimeout(id: number) { timeouts.delete(id); },
      setInterval() { return 0; },
      clearInterval() {},
    }),
    async fetch(input: string | URL, options?: RequestInit) {
      const request = String(input);
      requests.push(request);
      if (request === CLIENT_ASSET_ROOT + "online-world.json") return Response.json({ version });
      if (request === health) return Response.json({ ready: true, snapshotDelta, realtimeUpdates, snapshotResync, mobMotion });
      assert.equal(request, LUOYANG_PATH + "game/connect");
      assert.equal(new Headers(options?.headers).get(GAME_PAGE_REVISION_HEADER), GAME_PAGE_REVISION);
      return Response.json({ ticket });
    },
  };
  const originalGlobals = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  t.after(() => {
    controller.abort();
    for (const [name, original] of originalGlobals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  const interrupted: [string, boolean][] = [];
  const revisions: number[] = [];
  const petExperience: number[] = [];
  let latest: WorldView | undefined;
  let nearby: ClientPresence | undefined;
  const connection = openGameConnection({ url, signal: controller.signal,
    snapshot(view) { revisions.push(view.revision); latest = view; }, presence(view) { nearby = view; }, chat() {}, onAnnouncement() {},
    onPetExperience(amounts) { petExperience.push(...amounts); },
    interrupted(code, retrying) { interrupted.push([code, retrying]); },
  });
  const combat = createCombatState();
  const firstView: WorldView = {
    type: "snapshot", revision: 1, serverTime: 1_800_000_000_000, map: "luoyang", position: combat.position,
    ...(snapshotDelta && { snapshotId: 1 }),
    heading: 0, challenging: false, combat, shortcuts: {},
    boss: { phase: "waiting", guards: "posted", retainersActive: false, actions: {} }, mobs: [], bags: [],
  };
  const auth = { type: "authenticate", version: GAME_PROTOCOL_VERSION, mapVersion: version, ticket, ...(snapshotDelta && { snapshotDelta }),
    ...(realtimeUpdates && { realtimeUpdates }), ...(snapshotResync && { snapshotResync }), ...(mobMotion && { mobMotion }) };
  await nextTurn();
  assert.equal(sockets.length, 1);
  const [first] = sockets;
  assert.deepEqual(first.sent, [auth]);
  first.receive(firstView);
  assert.equal((await connection.first).revision, 1);

  const move = connection.send({ type: "move", direction: { x: 1, z: 0 } });
  const save = connection.send({ type: "setShortcuts", schoolId: null, slots: [...EMPTY_SHORTCUTS] });
  const original = first.sent[2];
  assert.equal(original.type, "action");
  assert.ok(original.id);
  first.close();
  assert.deepEqual(await move, { ok: false, code: "connection_lost" });
  assert.deepEqual(interrupted, [["connection_lost", true]]);

  function runBackoff() {
    assert.equal(timeouts.size, 1);
    const [id, task] = [...timeouts][0];
    timeouts.delete(id);
    task.run();
    return task.delay;
  }

  const initialDelay = runBackoff();
  await nextTurn();
  assert.equal(sockets.length, 2);
  const second = sockets[1];
  assert.deepEqual(second.sent, [auth]);
  second.receive({ ...firstView, revision: 2, serverTime: firstView.serverTime + 1 });
  assert.deepEqual(revisions, [1, 2]);
  assert.deepEqual(second.sent, [auth, { ...original, seq: 1 }]);
  second.receive({ type: "result", seq: 1, id: original.id, result: { ok: true } });
  assert.deepEqual(await save, { ok: true });

  const stationary = mob("stationary", firstView.serverTime);
  const moving = mob("moving", firstView.serverTime);
  const baseline = { ...firstView, revision: 3, serverTime: firstView.serverTime + 2, mobs: [stationary, moving],
    ...(snapshotDelta && { snapshotId: 2 }) };
  second.receive(baseline);
  const full = latest;
  assert.ok(full);
  const motion = { type: "motion", map: firstView.map, position: firstView.position, heading: 0 } as const;
  second.receive({ ...motion, serverTime: firstView.serverTime + 3, ...(mobMotion
    ? { mobMotion: { snapshotId: 2, moves: [[1, 600, 1000, 100], [99, 700, 1000, 100]] } }
    : { mobs: [[moving.id, 6, 10, 1], ["outside", 7, 10, 1]] }) });
  assert.equal(latest?.combat, full.combat);
  assert.equal(latest?.mobs[0], full.mobs[0]);
  assert.deepEqual(latest?.mobs.map(entry => [entry.id, entry.position.x]), [[stationary.id, 5], [moving.id, 6]]);
  assert.equal(mobMotionFrame(latest!.mobs[0])?.serverTime, firstView.serverTime + 2);
  assert.equal(mobMotionFrame(latest!.mobs[1])?.serverTime, firstView.serverTime + 3);

  const updated = { ...firstView, revision: 4, serverTime: firstView.serverTime + 4, mobs: [{ ...moving, hp: 7 }],
    ...(snapshotDelta && { snapshotId: 3 }) };
  const update = snapshotDelta ? makeWorldSnapshotDelta(baseline, updated, 2, 3) : updated;
  second.receive({ ...update, petExperience: [100, 7] });
  assert.deepEqual(petExperience, [100, 7]);
  assert.equal(Object.hasOwn(latest!, "petExperience"), false);
  assert.equal(latest?.mobs[0].position.x, 5);
  assert.equal(latest?.mobs[0].hp, 7);
  if (snapshotDelta) assert.ok(Math.abs((latest?.mobs[0].phaseAt ?? 0) - full.mobs[1].phaseAt) <= 4);
  if (mobMotion) {
    second.receive({ ...motion, serverTime: firstView.serverTime + 5, mobMotion: { snapshotId: 2, moves: [[0, 999, 1000, 0]] } });
    assert.deepEqual(latest?.mobs.map(entry => [entry.id, entry.position.x]), [[moving.id, 5]]);
    second.receive({ ...motion, serverTime: firstView.serverTime + 6, mobMotion: { snapshotId: 3, moves: [[0, 700, 1000, 100]] } });
    assert.equal(mobMotionFrame(latest!.mobs[0])?.serverTime, firstView.serverTime + 6);
  } else {
    second.receive({ ...motion, serverTime: firstView.serverTime + 5, mobs: [[stationary.id, 6, 10, 1], [moving.id, 7, 10, 1]] });
  }
  assert.deepEqual(latest?.mobs.map(entry => [entry.id, entry.position.x]), [[moving.id, 7]]);
  assert.deepEqual(petExperience, [100, 7]);

  if (snapshotDelta) {
    const serverTime = firstView.serverTime + 10;
    const peer = { id: "peer", name: "Vân Kiếm", appearance: defaultLuoyangAppearance("male"), position: { x: 14, z: 16 }, heading: 0,
      challenging: false };
    second.receive({ type: "presence", map: "luoyang", serverTime,
      players: [{ ...peer, jump: { startedAt: serverTime, moving: true } }, { ...peer, id: "idle", recoveryUntil: serverTime + 1_000 }],
      events: [{ id: "peer", events: [{ id: 1, at: serverTime, kind: "cast", skillId: 424 }] }],
    });
    const original = nearby;
    assert.ok(original?.players[0].events?.length);
    second.receive({ type: "presence-motion", map: "luoyang", serverTime: serverTime + 30,
      players: realtimeUpdates ? [[0, 15, 17, 1, 1]] : [["peer", 15, 17, 1]] });
    assert.deepEqual(nearby?.players[0].position, { x: 15, z: 17 });
    if (realtimeUpdates) assert.equal(nearby?.players[0].moving, true);
    assert.equal(nearby?.players[0].motionFrame.serverTime, serverTime + 30);
    assert.equal(nearby?.players[1].motionFrame.serverTime, serverTime);
    assert.equal(nearby?.players[0].jump, original.players[0].jump);
    assert.equal(nearby?.players[0].events, original.players[0].events);
    second.receive({ type: "presence-motion", map: "songshan", serverTime: serverTime + 40, players: [["peer", 15, 18, 2]] });
    assert.deepEqual(nearby?.players[0].position, { x: 15, z: 17 });
    const castAt = serverTime + 60;
    const offset = original.players[0].jump!.startedAt - serverTime;
    second.receive({ type: "presence-motion", map: "luoyang", serverTime: castAt, players: [],
      updates: [{ ...peer, position: { x: 15, z: 18 }, mounted: true,
        cast: { id: 2, skillId: 424, phase: "charge", startedAt: castAt, endsAt: castAt + 500, target: "player" } }],
      events: [{ id: "peer", events: [{ id: 2, at: castAt, kind: "impact", skillId: 424 }] }],
    });
    const changed = nearby?.players[0];
    assert.equal(changed?.mounted, true);
    assert.equal(changed?.jump, undefined);
    assert.equal(changed?.cast?.startedAt, castAt + offset);
    assert.deepEqual(changed?.events?.map(event => [event.id, event.at]), [[1, serverTime + offset], [2, castAt + offset]]);
    assert.equal(nearby?.players[1], original.players[1]);
    second.receive({ type: "presence-motion", map: "luoyang", serverTime: serverTime + PEER_EVENT_WINDOW_MS + 1, players: [["peer", 15, 19, 2]] });
    assert.deepEqual(nearby?.players[0].events?.map(event => event.id), [2]);
    assert.equal(nearby?.players[0].cast, changed?.cast);
    second.receive({ type: "presence-motion", map: "luoyang", serverTime: castAt + PEER_EVENT_WINDOW_MS + 1,
      players: realtimeUpdates ? [[0, 15, 20, 2, 0]] : [["peer", 15, 20, 2]] });
    assert.equal(nearby?.players[0].events, undefined);
    assert.equal(nearby?.players[0].moving, undefined);
    assert.equal(original.players[0].events?.length, 1);
  }

  if (realtimeUpdates) {
    const renew = { type: "move", direction: { x: 1, z: 0 }, renew: true } as const;
    const firstRenewal = connection.send(renew);
    const stop = connection.send({ type: "move", direction: { x: 0, z: 0 } });
    const lastRenewal = connection.send(renew);
    const [stopCommand, renewalCommand] = second.sent.slice(-2);
    assert.equal(stopCommand.type, "action");
    assert.equal(renewalCommand.type, "action");
    second.receive({ type: "move-ack", seq: renewalCommand.seq });
    assert.deepEqual(await Promise.all([firstRenewal, lastRenewal]), [{ ok: true }, { ok: true }]);
    let stopped = false;
    void stop.then(() => { stopped = true; });
    await nextTurn();
    assert.equal(stopped, false);
    second.receive({ type: "result", seq: stopCommand.seq, result: { ok: true } });
    assert.deepEqual(await stop, { ok: true });
  }

  if (snapshotResync) {
    const previous = latest;
    const peers = nearby;
    assert.ok(previous && peers);
    const serverTime = peers.serverTime + 100;
    const restored = { ...firstView, serverTime, snapshotId: 10, revision: 5 };
    const badDelta = makeWorldSnapshotDelta(baseline, restored, 9, 10);
    second.receive(badDelta);
    second.receive(badDelta);
    second.receive({ ...motion, serverTime: serverTime + 1, position: { x: 42, z: 42 } });
    second.receive({ type: "presence", map: "luoyang", serverTime: serverTime + 2, players: [] });
    assert.equal(second.sent.filter(message => message.type === "resync").length, 1);
    assert.equal(latest, previous);
    assert.equal(nearby, peers);
    second.receive(restored);
    assert.equal(latest?.snapshotId, 10);
    second.receive({ type: "presence-motion", map: "luoyang", serverTime: serverTime + 3, players: [[0, 50, 50, 0]] });
    assert.equal(nearby, peers);
    second.receive({ type: "presence", map: "luoyang", serverTime: serverTime + 4, players: [] });
    assert.equal(nearby?.stream, peers.stream + 1);
    const following = { ...restored, serverTime: serverTime + 5, snapshotId: 11, revision: 6 };
    second.receive(makeWorldSnapshotDelta(restored, following, 10, 11));
    assert.equal(latest?.snapshotId, 11);
    assert.equal(sockets.length, 2);
    assert.deepEqual(interrupted, [["connection_lost", true]]);
  }

  network.onLine = false;
  if (snapshotResync) browser.dispatchEvent(new Event("offline"));
  else second.close(1013, "connection_slow");
  await nextTurn();
  assert.deepEqual(interrupted, [["connection_lost", true], [snapshotResync ? "connection_lost" : "connection_slow", true]]);
  assert.equal(runBackoff(), initialDelay);
  await nextTurn();
  assert.equal(sockets.length, 2);
  network.onLine = true;
  browser.dispatchEvent(new Event("online"));
  await nextTurn();
  assert.equal(sockets.length, 3);
  assert.deepEqual(requests, [CLIENT_ASSET_ROOT + "online-world.json", health,
    LUOYANG_PATH + "game/connect", LUOYANG_PATH + "game/connect", LUOYANG_PATH + "game/connect"]);

  if (snapshotDelta) {
    assert.deepEqual(sockets[2].sent, [auth]);
    sockets[2].receive({ type: "closed", code: "invalid_action" });
    await nextTurn();
    let attempts = 4;
    assert.equal(sockets.length, attempts);
    const legacy = { type: "authenticate", version: GAME_PROTOCOL_VERSION, mapVersion: version, ticket };
    if (mobMotion) {
      assert.deepEqual(sockets.at(-1)!.sent, [{ ...legacy, snapshotDelta, realtimeUpdates }]);
      sockets.at(-1)!.receive({ type: "closed", code: "invalid_action" });
      await nextTurn();
      assert.equal(sockets.length, ++attempts);
    }
    if (snapshotResync) {
      assert.deepEqual(sockets.at(-1)!.sent, [{ ...legacy, snapshotDelta, realtimeUpdates }]);
      sockets.at(-1)!.receive({ type: "closed", code: "invalid_action" });
      await nextTurn();
      assert.equal(sockets.length, ++attempts);
    }
    if (realtimeUpdates) {
      assert.deepEqual(sockets.at(-1)!.sent, [{ ...legacy, snapshotDelta }]);
      sockets.at(-1)!.receive({ type: "closed", code: "invalid_action" });
      await nextTurn();
      assert.equal(sockets.length, ++attempts);
    }
    assert.deepEqual(sockets.at(-1)!.sent, [legacy]);
  }
  sockets.at(-1)!.close(1008, "session_replaced");
  await nextTurn();
  assert.deepEqual(interrupted.at(-1), ["session_replaced", false]);
  assert.equal(timeouts.size, 0);
}
