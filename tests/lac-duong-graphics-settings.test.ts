import assert from "node:assert/strict";
import test from "node:test";
import {
  createAdaptiveResolution, defaultDisplaySettings, restoreDisplaySettings, serializeDisplaySettings,
} from "../app/(game)/(lac-duong)/graphics-settings";

test("adaptive resolution defaults to on for low and balanced without overwriting saved choices", () => {
  assert.equal(restoreDisplaySettings(null, "low").adaptiveResolution, true);
  assert.equal(restoreDisplaySettings(null, "medium").adaptiveResolution, true);
  assert.equal(restoreDisplaySettings("high", "medium").adaptiveResolution, false);
  assert.equal(restoreDisplaySettings('{"version":1,"quality":"medium","adaptiveResolution":false}', "low").adaptiveResolution, true);
  const disabled = { ...defaultDisplaySettings("medium"), adaptiveResolution: false };
  const enabled = { ...defaultDisplaySettings("high"), adaptiveResolution: true };
  assert.deepEqual(restoreDisplaySettings(serializeDisplaySettings(disabled), "low"), disabled);
  assert.deepEqual(restoreDisplaySettings(serializeDisplaySettings(enabled), "medium"), enabled);
});

test("sustained frame load reduces the render buffer and steady fast frames restore it", () => {
  const resolution = createAdaptiveResolution();
  resolution.reset(0);
  let now = 0;
  while (now < 8_000) {
    now += 34;
    resolution.update(now, 34);
  }
  assert.equal(resolution.scale, 0.875);
  while (now < 24_000) {
    now += 16;
    resolution.update(now, 16);
  }
  assert.equal(resolution.scale, 1);
});
