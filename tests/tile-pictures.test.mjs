import { test } from "node:test";
import assert from "node:assert/strict";
import { effectItem, lightItem, kindItem, actorPresetItem, sceneFrame, scenePresetFrame, hasAir } from "../scripts/tile-pictures.mjs";
import { ACTOR_FX, SCENE_FX, AIR, ARRIVE_KINDS, DISSOLVES } from "../scripts/fx-catalog.mjs";
import { SCENE_PRESETS, ACTOR_PRESETS } from "../scripts/presets.mjs";
import { defaultStage, setSceneOpt, setSceneColorOf } from "../scripts/state.mjs";

const box = { x: 100, y: 200, w: 80, h: 70 };
const light = { rimL: [1, 0, 0], rimR: [0, 0, 1], backCol: [0, 1, 0], blur: 0.4, grade: [1, 0.9, 0.7, 1] };
const who = { src: "a.webp", seed: 1, color: [0.5, 0.7, 1], light };
const { scene } = defaultStage();

test("an effect's tile shows just that effect, on the character in the middle of the tile", () => {
  for (const name of ACTOR_FX) {
    const item = effectItem(box, who, name);
    assert.deepEqual(Object.keys(item.fx), [name]);
    assert.ok(item.fx[name] > 0 && item.fx[name] <= 1);
    assert.equal(item.x, name === "echo" ? 126 : 140, name);
    assert.ok(item.y - item.h < box.y + box.h && item.y > box.y, `${name} is in the tile`);
    assert.deepEqual([item.src, item.col, item.bk, item.grade[3]], ["a.webp", who.color, 0, 0]);
  }
  assert.ok(effectItem(box, who, "rings").h < effectItem(box, who, "metal").h, "room for what goes round them");
});

test("a light's tile shows just that light", () => {
  const [grade, rim, back] = ["grade", "rim", "backlight"].map((name) => lightItem(box, who, name));
  assert.deepEqual([grade.grade, grade.rimL, grade.bk], [light.grade, undefined, 0]);
  assert.deepEqual([rim.rimL, rim.rimR, rim.rb, rim.grade[3]], [light.rimL, light.rimR, 0.4, 0]);
  assert.deepEqual([back.bk > 0, back.backCol, back.rimL], [true, light.backCol, undefined]);
});

test("arriving and leaving: comes and goes with its own settings; still pictures stand half-way", () => {
  const spec = { color: "#ff0000", dir: -1 };
  const at = (kind, time, index = 0) => kindItem(box, who, kind, spec, { time, still: false, index });
  for (const kind of ARRIVE_KINDS) {
    const item = at(kind, 0.7);
    assert.equal(item.exit, DISSOLVES.includes(kind) ? kind : undefined);
  }
  const run = Array.from({ length: 60 }, (_, i) => at("dust", i / 10).prog);
  assert.deepEqual([Math.min(...run), Math.max(...run)], [0, 1]);
  assert.notEqual(at("dust", 1, 0).prog, at("dust", 1, 1).prog);
  assert.deepEqual([at("dust", 1).xc, at("dust", 1).dir], [[1, 0, 0], -1]);
  assert.equal(kindItem(box, who, "dust", { color: null, dir: 1 }, { time: 9, still: true, index: 3 }).prog, 0.4);
  assert.equal(kindItem(box, who, "dust", { color: null, dir: 1 }, { time: 9, still: true, index: 3 }).xc, null);
});

test("presets of a character: their effects, and their colour or the character's", () => {
  const [casting, , enraged] = ACTOR_PRESETS.map((preset) => actorPresetItem(box, who, preset));
  assert.deepEqual(casting.fx, ACTOR_PRESETS[0].fx);
  assert.notDeepEqual(casting.col, who.color);
  assert.deepEqual(enraged.col, who.color);
});

test("a scene effect's tile shows just that effect with the settings it has", () => {
  const styled = setSceneOpt(setSceneColorOf(defaultStage(), "petals", "#ff0000"), "petals", { v: 2 }).scene;
  for (const name of SCENE_FX) {
    const frame = sceneFrame(styled, name);
    assert.deepEqual(Object.keys(frame.sfx), [name]);
    assert.ok(frame.zoom < 1);
    assert.equal(hasAir(frame), AIR.includes(name), name);
  }
  const petals = sceneFrame(styled, "petals");
  assert.deepEqual([petals.opt.petals.v, petals.colors.petals, petals.at.petals], [2, "#ff0000", "both"]);
  assert.ok(sceneFrame(scene, "pcol").colors.pcol, "a tint to show what it is for");
  assert.equal(sceneFrame(setSceneColorOf(defaultStage(), "pcol", "#00ff00").scene, "pcol").colors.pcol, "#00ff00");
  assert.deepEqual(scene.colors, {}, "the stage itself is left alone");
});

test("a scene preset's tile shows all it sets", () => {
  for (const preset of SCENE_PRESETS) {
    const frame = scenePresetFrame(scene, preset);
    assert.deepEqual(frame.sfx, preset.scene.fx);
    assert.equal(frame.bri, preset.scene.bri);
  }
});
