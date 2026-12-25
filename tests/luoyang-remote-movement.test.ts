import assert from "node:assert/strict";
import test from "node:test";
import { createMovementPlayback } from "../app/(game)/(lac-duong)/movement-playback";
import { PET_RUN_SPEED, PET_SPRINT_MULTIPLIER } from "../lib/lac-duong-pets/catalog";

const FRAME_MS = 1000 / 60;
const SERVER_FRAME_MS = 50;

test("pet sprint samples remain continuous across jitter and accept an authoritative relocation", () => {
  const maxSpeed = PET_RUN_SPEED * PET_SPRINT_MULTIPLIER;
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, maxSpeed });
  const running = { heading: Math.PI / 2, moving: true as const };
  const speed = maxSpeed / 1000;
  let received = -1;
  let drawn = 0;
  for (let now = 0; now < 1600; now += FRAME_MS) {
    // After regular live frames, the next group arrives together following a delayed update.
    const serverTime = now < 700 || now >= 850 ? Math.floor((now - 30) / SERVER_FRAME_MS) * SERVER_FRAME_MS : received;
    if (serverTime >= 0 && serverTime > received) {
      const snapped = playback.push({ x: serverTime * speed, z: 0 }, serverTime, now, false, true, running);
      assert.equal(snapped, received < 0);
      received = serverTime;
    }
    const next = playback.at(now)?.x ?? 0;
    if (now > 400) {
      assert.ok(next >= drawn - 0.001, "late packet moved a sprinting pet backwards");
      assert.ok(next - drawn <= FRAME_MS * speed * 1.25, "late packet skipped the pet forward");
    }
    drawn = next;
  }
  const nearOwner = { x: 42, z: 2 };
  assert.equal(playback.push(nearOwner, 1600, 1630, false, false, { heading: running.heading }), true);
  assert.deepEqual(playback.at(1630), nearOwner);
});

test("remote motion keeps progressing when an ordered stream delivers late updates in batches", () => {
  const playback = createMovementPlayback({ coasting: true });
  const walkSpeed = 0.004;
  let serverTime = 0;
  let arrival = 35;
  let latestDrawn = 0;
  for (let now = 0; now < 5000; now += FRAME_MS) {
    let received: number | undefined;
    while (arrival <= now) {
      received = serverTime;
      serverTime += SERVER_FRAME_MS;
      const spike = serverTime % 1000 === 500 ? 150 : 0;
      arrival = Math.max(arrival + 0.01, serverTime + 35 + spike);
    }
    if (received !== undefined) playback.push({ x: received * walkSpeed, z: 0 }, received, now);
    const drawn = playback.at(now)?.x ?? 0;
    if (now > 400) {
      assert.ok(drawn > latestDrawn, `walk stopped at ${now} ms`);
      assert.ok(drawn - latestDrawn < FRAME_MS * walkSpeed * 1.3, `walk jumped at ${now} ms`);
    }
    latestDrawn = drawn;
  }
});

test("remote extrapolation stays bounded and settles at the last confirmed position after packet loss", () => {
  const playback = createMovementPlayback({ coasting: true });
  let furthest = 0;
  let settling = false;
  for (let now = 0, sample = 0; now < 1200; now += FRAME_MS) {
    if (sample <= 100 && now >= sample) {
      playback.push({ x: sample * 0.004, z: 0 }, sample, now);
      sample += SERVER_FRAME_MS;
    }
    furthest = Math.max(furthest, playback.at(now)?.x ?? 0);
    settling ||= playback.isSettling();
  }
  assert.ok(furthest > 0.6 && furthest < 1.1);
  assert.ok(settling);
  assert.deepEqual(playback.at(1500), { x: 0.4, z: 0 });
  assert.deepEqual(playback.at(2000), { x: 0.4, z: 0 });
});

test("a late turn or stop corrects an extrapolated position gradually", () => {
  const playback = createMovementPlayback({ coasting: true });
  playback.push({ x: 0, z: 0 }, 0, 0);
  playback.at(0);
  playback.push({ x: 0.2, z: 0 }, 50, 50);
  playback.at(50);
  playback.push({ x: 0.4, z: 0 }, 100, 100);
  for (let now = 100; now < 240; now += 10) playback.at(now);
  const beforeStop = playback.at(240)!;
  assert.ok(beforeStop.x > 0.55);

  playback.push({ x: 0.4, z: 0.2 }, 150, 241, false, false);
  const atReceipt = playback.at(241)!;
  assert.ok(Math.hypot(atReceipt.x - beforeStop.x, atReceipt.z - beforeStop.z) < 0.01);
  const correcting = playback.at(256)!;
  assert.ok(correcting.x < beforeStop.x && correcting.x > 0.4);
  assert.ok(correcting.z > 0 && correcting.z < 0.2);
  assert.ok(playback.isSettling());
  assert.deepEqual(playback.at(900), { x: 0.4, z: 0.2 });
});

test("motion after quiet presence starts from the stationary position and relocation still takes effect immediately", () => {
  const playback = createMovementPlayback({ coasting: true });
  playback.push({ x: 1, z: 0 }, 0, 0);
  playback.at(1000);
  assert.equal(playback.push({ x: 1.2, z: 0 }, 1000, 1000), false);
  assert.deepEqual(playback.at(1000), { x: 1, z: 0 });
  const moving = playback.at(1090)!;
  assert.ok(moving.x > 1 && moving.x < 1.2);
  assert.equal(playback.push({ x: 4, z: 1 }, 1100, 1100, true), true);
  assert.deepEqual(playback.at(1100), { x: 4, z: 1 });
  assert.equal(playback.isSettling(), false);
});

test("a confirmed peer stop ends coasting and plays the heading on the movement timeline", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 75 });
  const forward = { heading: Math.PI / 2, moving: true as const };
  const turn = { heading: 0, moving: true as const };
  const stop = { heading: 0 };
  playback.push({ x: 0, z: 0 }, 0, 35, false, true, forward);
  for (let now = 35; now < 175; now += 5) {
    if (now === 85) playback.push({ x: 0.2, z: 0 }, 50, now, false, true, forward);
    if (now === 135) playback.push({ x: 0.2, z: 0.2 }, 100, now, false, true, turn);
    playback.at(now);
  }
  assert.ok(playback.pose()!.heading > 0 && playback.pose()!.heading < Math.PI / 2);
  for (let now = 175; now < 1_000; now += 5) {
    if (now === 185) playback.push({ x: 0.2, z: 0.4 }, 150, now, false, false, stop);
    assert.ok(playback.at(now)!.z <= 0.4001);
  }
  assert.deepEqual(playback.at(1_000), { x: 0.2, z: 0.4 });
  assert.equal(playback.pose()!.moving, false);
  assert.equal(playback.pose()!.heading, 0);
});

test("a late heading update redirects a running peer before another position sample", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 65 });
  const forward = { heading: Math.PI / 2, moving: true as const };
  for (let now = 35; now <= 330; now += 5) {
    if (now <= 185 && (now - 35) % 50 === 0) {
      playback.push({ x: (now - 35) * 0.004, z: 0 }, now - 35, now, false, true, forward);
    }
    playback.at(now);
  }
  let previous = playback.at(330)!;
  playback.push({ x: 0.8, z: 0 }, 200, 335, false, true, { heading: 0, moving: true });
  for (let now = 335; now <= 355; now += 5) {
    const drawn = playback.at(now)!;
    assert.ok(drawn.z > previous.z && drawn.x <= previous.x);
    assert.ok(Math.hypot(drawn.x - previous.x, drawn.z - previous.z) <= 0.0376);
    previous = drawn;
  }
  assert.ok(previous.z > 0.08);
});

test("a confirmed stop reaches the last point smoothly ahead of the steady playback delay", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 65 });
  const moving = { heading: Math.PI / 2, moving: true as const };
  for (let now = 10; now < 160; now += 5) {
    if ((now - 10) % 50 === 0) playback.push({ x: (now - 10) * 0.004, z: 0 }, now - 10, now, false, true, moving);
    playback.at(now);
  }
  let previous = playback.at(155)!;
  const end = { x: 0.58, z: 0 };
  playback.push(end, 150, 160, false, false, { heading: moving.heading });
  for (let now = 160; now <= 205; now += 5) {
    const drawn = playback.at(now)!;
    assert.ok(drawn.x >= previous.x && drawn.x <= end.x && drawn.x - previous.x <= 0.038);
    previous = drawn;
  }
  assert.deepEqual(previous, end);
  assert.equal(playback.pose()!.moving, false);
});

test("a peer keeps moving while the steady playback clock catches up after a turn", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 65 });
  let previous = 0;
  for (let now = 10; now <= 720; now += 5) {
    const stamp = now - 10;
    if (stamp % 50 === 0) {
      playback.push({ x: Math.min(stamp, 300) * 0.004, z: Math.max(0, stamp - 300) * 0.004 },
        stamp, now, false, true, { heading: stamp < 300 ? Math.PI / 2 : 0, moving: true });
    }
    const { z } = playback.at(now)!;
    if (now >= 390) assert.ok(z > previous, `peer stopped at ${now} ms after turning`);
    previous = z;
  }
});

test("a short interval between confirmed points cannot create a sudden rendered step", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 65 });
  const forward = { heading: Math.PI / 2, moving: true as const };
  const turned = { heading: 0, moving: true as const };
  const samples = [
    { at: 0, x: 0, z: 0, pose: forward },
    { at: 50, x: 0.2, z: 0, pose: forward },
    { at: 100, x: 0.4, z: 0, pose: forward },
    { at: 116, x: 0.4, z: 0.16, pose: turned },
    { at: 150, x: 0.4, z: 0.25, pose: turned },
    { at: 200, x: 0.4, z: 0.45, pose: turned },
  ];
  let previous = { x: 0, z: 0 };
  for (let now = 10; now <= 240; now += 2) {
    const sample = samples.find(sample => sample.at === now - 10);
    if (sample) playback.push({ x: sample.x, z: sample.z }, sample.at, now, false, true, sample.pose);
    const drawn = playback.at(now)!;
    assert.ok(Math.hypot(drawn.x - previous.x, drawn.z - previous.z) <= 0.0151);
    previous = drawn;
  }
  assert.ok(previous.z > 0.3);
});

test("the peer step limit follows a sustained faster pace", () => {
  const playback = createMovementPlayback<{ heading: number; moving?: true }>({ coasting: true, initialDelay: 65 });
  const moving = { heading: Math.PI / 2, moving: true as const };
  const speed = 0.009;
  let atOneSecond = 0;
  for (let now = 10; now < 1200; now += 5) {
    if ((now - 10) % 50 === 0) playback.push({ x: (now - 10) * speed, z: 0 }, now - 10, now, false, true, moving);
    const drawn = playback.at(now)!;
    if (now === 1000) atOneSecond = drawn.x;
  }
  assert.ok(Math.abs(playback.at(1200)!.x - atOneSecond - 200 * speed) < 0.002);
});
