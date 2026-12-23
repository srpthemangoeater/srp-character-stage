import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTOR_FX, AIR, PICTURE, PARTICLES, DISSOLVES, SCENE_FX } from "../scripts/fx-catalog.mjs";
import { SceneValues } from "../scripts/gl/scene-values.mjs";
import { FxEase } from "../scripts/gl/fx-ease.mjs";
import { EXIT_KINDS } from "../scripts/gl/figure-shader.mjs";
import { PARTICLE_COUNT } from "../scripts/gl/points-shader.mjs";

const frame = (more = {}) => ({ sfx: {}, bri: 1, sat: 1, con: 1, ...more });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);
const air = (key) => AIR.indexOf(key);
const picture = (key) => PICTURE.indexOf(key);

test("the shaders know every kind the catalog has", () => {
  assert.deepEqual([...EXIT_KINDS].sort(), [...DISSOLVES].sort());
  assert.deepEqual(Object.keys(PARTICLE_COUNT), PARTICLES);
});

test("an air effect is drawn only in the passes it belongs to", () => {
  const values = new SceneValues();
  const v = frame({ sfx: { rain: 0.5, snow: 0.5, fog: 0.5, galaxy: 0.5 }, at: { snow: "behind", fog: "front" } });
  values.readAir(v, 0);
  assert.deepEqual(["rain", "snow", "fog", "galaxy"].map((k) => values.airOn[air(k)]), [0.5, 0.5, 0, 0.5]);
  values.readAir(v, 1);
  assert.deepEqual(["rain", "snow", "fog", "galaxy"].map((k) => values.airOn[air(k)]), [0.5, 0, 0.5, 0]);
});

test("a faded effect: air is off, a picture effect keeps strength times fade", () => {
  const values = new SceneValues();
  const fd = Object.fromEntries(SCENE_FX.map((k) => [k, 0.5]));
  const v = frame({ sfx: { rain: 1, pbw: 0.5 }, fd: { ...fd, rain: 0.003 } });
  values.readAir(v, 0);
  values.readPicture(v, 0);
  assert.equal(values.airOn[air("rain")], 0);
  assert.equal(values.pictureOn[picture("pbw")], 0.25);
});

test("settings come from opt, a speed as its clock; eased ones win", () => {
  const values = new SceneValues();
  const at = picture("pwater") * 4;
  const v = frame({ opt: { pwater: { p: [0.25, 0.75] } }, vr: { pwater: 0 } });
  values.readPicture(v, 3);
  assert.deepEqual([...values.pictureSet.slice(at, at + 4)], [0.25, 6, 0.5, 0]);
  const ps = Object.fromEntries(PICTURE.map((k) => [k, [1, 2, 3]]));
  values.readPicture({ ...v, ps }, 3);
  assert.deepEqual([...values.pictureSet.slice(at, at + 4)], [1, 2, 3, 0]);
});

test("a picked tint colours the picture, an eased one wins", () => {
  const values = new SceneValues();
  values.readPicture(frame({ colors: { pcol: "#ff0000" } }), 0);
  assert.deepEqual([values.tint, values.tintAmount], [[1, 0, 0], 0.55]);
  values.readPicture(frame({ colors: { pcol: "#ff0000" }, tint: [0, 1, 0], ta: 0.1 }), 0);
  assert.deepEqual([values.tint, values.tintAmount], [[0, 1, 0], 0.1]);
  values.readPicture(frame(), 0);
  assert.equal(values.tintAmount, 0);
});

test("effects are eased by key: at once the first time, then softly in and out", () => {
  const ease = new FxEase();
  assert.equal(ease.at("a", { heat: 0.8 }, 1).heat, 0.8);
  let out = ease.at("a", { bw: 1 }, 1.03);
  assert.ok(out.heat < 0.8 && out.heat > 0.65 && out.bw > 0 && out.bw < 0.2);
  for (let t = 1.1; t < 4; t += 0.05) out = ease.at("a", { bw: 1 }, t);
  near(out.bw, 1);
  assert.equal(out.heat, 0);
  assert.equal(ease.at("b", { metal: 1 }, 4).metal, 1);
  ease.drop("a");
  assert.equal(ease.at("a", { heat: 1 }, 5).heat, 1);
});

test("a clock that jumps a little, forwards or backwards, never overshoots", () => {
  const ease = new FxEase();
  ease.at("a", {}, 100);
  assert.ok(ease.at("a", { heat: 1 }, 101.9).heat < 0.5);
  const after = ease.at("a", { heat: 1 }, 101).heat;
  assert.ok(after >= 0 && after < 0.5);
  for (const key of ACTOR_FX) assert.ok(ease.at("a", { heat: 1 }, 101.05)[key] <= 1);
});

test("a key that hasn't been drawn for two seconds is forgotten", () => {
  const ease = new FxEase();
  ease.at("a", { heat: 1 }, 1);
  ease.at("gone", { heat: 1 }, 1);
  for (let t = 1.5; t < 6; t += 0.5) ease.at("a", { heat: 1 }, t);
  assert.equal(ease.size, 1);
  const back = ease.at("gone", { bw: 0.7 }, 6);
  assert.deepEqual([back.heat, back.bw], [0, 0.7]);
  // also when it is the only one, so that nothing else has swept it away
  const again = ease.at("gone", { metal: 1 }, 8.5);
  assert.deepEqual([again.bw, again.metal], [0, 1]);
});

test("the style comes from vr, else from opt", () => {
  const values = new SceneValues();
  const style = (more) => {
    values.readPicture(frame(more), 0);
    return values.pictureSet[picture("ppix") * 4 + 3];
  };
  assert.equal(style({}), 0);
  assert.equal(style({ opt: { ppix: { v: 2 } } }), 2);
  assert.equal(style({ opt: { ppix: { v: 2 } }, vr: { pglass: 1 } }), 2);
  assert.equal(style({ opt: { ppix: { v: 2 } }, vr: { ppix: 0 } }), 0);
});
