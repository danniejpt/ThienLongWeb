import assert from "node:assert/strict";
import test from "node:test";
import { advancePredictedWalk, fitSteeringStep, heldWalkingAxes, steeringSend } from "../app/(game)/(lac-duong)/movement-playback";
import { MOVE_INPUT_REFRESH_MS } from "../lib/luoyang-online/protocol";

test("a new opposing key changes direction immediately and retains the other axis", () => {
  const keys = new Set(["KeyW", "KeyD"]);
  assert.deepEqual(heldWalkingAxes(keys), { x: 1, z: -1 });
  keys.add("ArrowDown");
  keys.add("KeyA");
  assert.deepEqual(heldWalkingAxes(keys), { x: -1, z: 1 });
  keys.add("KeyW"); // A repeat of the older held key must not win.
  assert.deepEqual(heldWalkingAxes(keys), { x: -1, z: 1 });
  keys.delete("KeyA");
  keys.delete("ArrowDown");
  assert.deepEqual(heldWalkingAxes(keys), { x: 1, z: -1 });
});

test("orbiting while walking sends at most one direction per 50 ms at common refresh rates", () => {
  for (const framesPerSecond of [30, 60, 120]) {
    let lastSentAt = -Infinity;
    let previous = { x: 0, z: 0 };
    let sends = 0;
    for (let frame = 0; frame <= framesPerSecond * 2; frame++) {
      const now = frame * (1000 / framesPerSecond);
      const angle = now * 0.24 * 0.006;
      const direction = { x: Math.sin(angle), z: -Math.cos(angle) };
      const send = steeringSend(direction, previous, now - lastSentAt, frame === 0);
      if (!send) continue;
      assert.equal(send, "update");
      assert.ok(now - lastSentAt >= 50);
      previous = direction;
      lastSentAt = now;
      sends++;
    }
    assert.ok(sends >= 30 && sends <= 41, `Sent ${sends} movement directions at ${framesPerSecond} Hz`);
  }
});

test("movement start, keyboard changes and stop bypass the orbit gate and a held direction renews on time", () => {
  const idle = { x: 0, z: 0 };
  const forward = { x: 0, z: -1 };
  const left = { x: -1, z: 0 };
  assert.equal(steeringSend(forward, idle, 1, false), "update");
  assert.equal(steeringSend(left, forward, 1, true), "update");
  assert.equal(steeringSend(idle, left, 1, false), "update");
  assert.equal(steeringSend(idle, idle, MOVE_INPUT_REFRESH_MS, true), undefined);
  assert.equal(steeringSend(forward, forward, MOVE_INPUT_REFRESH_MS - 1, false), undefined);
  assert.equal(steeringSend(forward, forward, MOVE_INPUT_REFRESH_MS, false), "renew");
  assert.equal(steeringSend(forward, forward, MOVE_INPUT_REFRESH_MS, false, true), "update");
});

test("a turn at the prediction edge progresses along the new axis within the limit", () => {
  const confirmed = { x: 0, z: 0 };
  const radius = 4 * 0.3;
  const position = { x: radius, z: 0 };
  const step = fitSteeringStep(position, 0, 0.064, confirmed, radius, 0.016);
  assert.ok(step.z > 0.063);
  assert.ok(Math.hypot(position.x + step.x, step.z) <= radius + Number.EPSILON);
  assert.equal(fitSteeringStep(position, 0.064, 0, confirmed, radius, 0.016).x, 0);
});

test("a stale movement sample converges while still applying a turn", () => {
  const confirmed = { x: 0, z: 0 };
  const radius = 1.2;
  const position = { x: 1.4, z: 0 };
  for (let i = 0; i < 8; i++) {
    const previousError = Math.hypot(position.x, position.z);
    const step = fitSteeringStep(position, 0, 0.064, confirmed, radius, 0.016);
    assert.ok(step.z > 0.035);
    position.x += step.x;
    position.z += step.z;
    assert.ok(Math.hypot(position.x, position.z) < previousError);
  }
  const reverse = fitSteeringStep({ x: 1.21, z: 0 }, -0.064, 0, confirmed, radius, 0.016);
  assert.equal(reverse.x, -0.064);
});

test("a late motion sample slows a click-to-walk route gradually and keeps its prediction bounded", () => {
  const position = { x: 0, z: 0 };
  const confirmed = { x: 0, z: 0 };
  const path = [{ x: 8, z: 0 }];
  const speed = 4;
  const frame = 0.016;
  const advance = () => advancePredictedWalk(position, path, speed, frame, confirmed, () => true);
  for (let i = 0; i < 30; i++) {
    const before = position.x;
    assert.ok(advance());
    assert.ok(position.x > before);
  }
  assert.ok(position.x < speed * frame * 30);

  for (let i = 0; i < 60; i++) assert.ok(advance());
  assert.ok(Math.abs(position.x - 2.4) < 0.000001);
  assert.deepEqual(path, [{ x: 8, z: 0 }]);

  confirmed.x = 2;
  const before = position.x;
  assert.ok(advance());
  assert.ok(Math.abs(position.x - before - speed * frame) < 0.000001);

  confirmed.x = 4.6;
  const trailing = position.x;
  assert.ok(advance());
  assert.ok(Math.abs(position.x - trailing - speed * frame) < 0.000001);
});
