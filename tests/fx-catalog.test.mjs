import { test } from "node:test";
import assert from "node:assert/strict";
import * as catalog from "../scripts/fx-catalog.mjs";
import {
  ACTOR_FX, ACTOR_FX_GROUPS, TINTED, PICTURE, WEATHER, PARTICLES, AIR, FINISH, SCENE_FX, SETTINGS, SPEED_SETTING,
  STYLES, SOURCE, CENTERED, AREAS, WINDY, DEFAULT_AT, START_STRENGTH, SWATCHES,
  settingOf, clockRate, airColor, hexToRgb, rgbToHex, ARRIVE_KINDS, LEAVE_KINDS
} from "../scripts/fx-catalog.mjs";

test("the lists are exactly the prototype's", () => {
  assert.deepEqual(ACTOR_FX, ["electric", "metal", "heat", "print", "holo", "ripple", "echo", "rings", "pillar", "fibers", "glitch", "blur", "fade", "bw", "silhouette", "shake", "breathe"]);
  assert.equal(PICTURE.length, 15);
  assert.deepEqual(WEATHER, ["rain", "snow", "fog", "rays"]);
  assert.deepEqual(PARTICLES, ["motes", "embers", "petals", "galaxy", "pixels", "shards", "fall", "burst", "orbit"]);
  assert.deepEqual(AIR, ["rain", "snow", "fog", "embers", "motes", "rays", "petals", "galaxy", "pixels", "shards", "fall", "burst", "orbit"]);
  assert.deepEqual(SCENE_FX, [...PICTURE, ...AIR, ...FINISH]);
  assert.equal(ACTOR_FX_GROUPS.flat().length, 17);
  assert.deepEqual([...TINTED].sort(), ["electric", "fibers", "pillar", "rings"]);
  assert.equal(SWATCHES.length, 5);
  assert.deepEqual(ARRIVE_KINDS, ["none", "fade", "glitch", "decay", "dust", "shred", "poof", "arcane", "thunder", "portal", "summon", "respawn", "warp", "feathers"]);
  assert.deepEqual(LEAVE_KINDS, ["none", "fade", "glitch", "decay", "dust", "shred", "poof", "blink", "warp", "soul"]);
});

test("settings read their defaults as fractions", () => {
  assert.equal(settingOf("ppix", 1, {}), 1);
  assert.equal(settingOf("ppix", 0, {}), 0.4);
  assert.equal(settingOf("ppix", 0, { ppix: { p: [0.7] } }), 0.7);
  assert.equal(settingOf("ppix", 1, { ppix: { p: [0.7] } }), 1);
  assert.equal(settingOf("motes", 0, {}), 0);
  assert.deepEqual(SETTINGS.pwater.map((x) => x.default), [0.5, 0.5, 0.5]);
  assert.equal(SETTINGS.pblur[0].key, "clearMiddle");
  assert.deepEqual(SPEED_SETTING, { rain: 0, snow: 0, fog: 0, rays: 1, pwater: 1, pdrift: 0, pripple: 1 });
});

test("clock rate doubles per quarter turn", () => {
  assert.equal(clockRate(0.5), 1);
  assert.equal(clockRate(1), 4);
  assert.equal(clockRate(0), 0.25);
});

test("styles, sources and areas", () => {
  assert.equal(Object.keys(STYLES).length, 17);
  assert.equal(STYLES.pixels.length, 4);
  assert.equal(SOURCE.burst, "spot");
  assert.equal(SOURCE.embers, "both");
  assert.deepEqual(CENTERED, ["pblur", "pvig", "pripple"]);
  assert.deepEqual(Object.keys(AREAS), ["all", "left", "right", "point"]);
  assert.ok(WINDY.has("rain") && !WINDY.has("motes"));
  assert.equal(DEFAULT_AT.galaxy, "behind");
  assert.equal(DEFAULT_AT.rain, "both");
  assert.equal(START_STRENGTH.pcrt, 0.85);
});

test("air colour: picked, then style variant, then default", () => {
  assert.deepEqual(airColor("fog", { colors: {}, opt: {} }), hexToRgb("#c9d6dc"));
  assert.deepEqual(airColor("petals", { colors: {}, opt: { petals: { v: 1 } } }), hexToRgb("#d98a3c"));
  assert.deepEqual(airColor("petals", { colors: {}, opt: { petals: { v: 0 } } }), hexToRgb("#f3a6bd"));
  assert.deepEqual(airColor("petals", { colors: { petals: "#000000" }, opt: { petals: { v: 1 } } }), [0, 0, 0]);
  assert.deepEqual(airColor("nothing", {}), [1, 1, 1]);
});

test("hex and rgb convert both ways", () => {
  assert.deepEqual(hexToRgb("#ff0000"), [1, 0, 0]);
  assert.equal(rgbToHex([1, 0.5, 0]), "#ff8000");
  assert.equal(rgbToHex(hexToRgb("#7fb4ff")), "#7fb4ff");
});

test("pixel effects: the arrivals that pixelfx plays, and nothing else", () => {
  const all = [...catalog.ACTOR_FX, ...catalog.SCENE_FX, ...catalog.LIGHTS, ...catalog.ARRIVE_KINDS];
  assert.deepEqual(all.filter(catalog.isPixel), ["poof", "arcane", "thunder", "portal", "summon", "respawn", "warp", "feathers"]);
});
