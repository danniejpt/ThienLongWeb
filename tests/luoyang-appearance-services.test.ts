import assert from "node:assert/strict";
import test from "node:test";
import native from "../app/(game)/(lac-duong)/appearance-service-layouts.generated.json";
import { APPEARANCE_SERVICE_NPCS, changeHairDyeBrightness, formatHairDye, hairDyeBrightness, hairDyeChannels,
  isAppearanceServiceHairColor, isAppearanceServiceStyle } from "../lib/luoyang-appearance-services";

test("hair dye accepts native channels and checks client HSL brightness before charging", () => {
  assert.deepEqual(hairDyeChannels("natural"), [38, 38, 40]);
  assert.equal(formatHairDye([200, 50, 0]), "#c83200");
  assert.equal(hairDyeBrightness([200, 50, 0]), 94);
  assert.equal(hairDyeBrightness([134, 134, 134]), 126);
  assert.equal(hairDyeBrightness([135, 135, 135]), 127);
  assert.equal(isAppearanceServiceHairColor("#868686"), true);
  assert.equal(isAppearanceServiceHairColor("#878787"), false);
  assert.equal(isAppearanceServiceHairColor("#c90000"), false);
  assert.equal(isAppearanceServiceHairColor("natural"), false);
  assert.deepEqual(changeHairDyeBrightness([200, 50, 0], 0), [0, 0, 0]);
  const lightened = changeHairDyeBrightness([200, 50, 0], 126);
  assert.ok(lightened[0] > lightened[1] && lightened[1] > lightened[2]);
  assert.ok(lightened.every(value => value <= 200));
});

test("the salon selects original in-game styles for the current gender", () => {
  assert.equal(isAppearanceServiceStyle("female", "face", 2), true);
  assert.equal(isAppearanceServiceStyle("female", "face", 7), false);
  assert.equal(isAppearanceServiceStyle("male", "face", 2), false);
  assert.equal(isAppearanceServiceStyle("male", "face", 100), true);
  assert.equal(isAppearanceServiceStyle("female", "hairstyle", 0), true);
  assert.equal(isAppearanceServiceStyle("male", "hairstyle", 0), false);
  assert.equal(isAppearanceServiceStyle("male", "hairstyle", 5), true);
  assert.equal(isAppearanceServiceStyle("male", "hairstyle", "5"), false);
});

test("the salon uses both Camera_Head records from the native actor and model tables", () => {
  assert.deepEqual(native.headCamera.presets, {
    female: { id: 2, height: 1.6, distance: 1.3 },
    male: { id: 4, height: 1.8, distance: 1.6 },
  });
  assert.equal(native.headCamera.fov, 20);
});

test("NPC instructions retain Vietnamese client text with the requested gold-only fee", () => {
  for (const npc of Object.values(APPEARANCE_SERVICE_NPCS)) {
    assert.match(npc.guide, /5 vàng/);
    assert.doesNotMatch(npc.guide, /#|thuốc nhuộm tóc|định nhan châu|phát hình đồ/i);
    assert.doesNotMatch(npc.greeting, /thuốc nhuộm tóc|định nhan châu|phát hình đồ/i);
  }
});
