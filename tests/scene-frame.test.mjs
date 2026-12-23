import { test } from "node:test";
import assert from "node:assert/strict";
import { Easing } from "../scripts/easing.mjs";
import { SECONDS } from "../scripts/tempo.mjs";
import { SceneEasing } from "../scripts/scene-frame.mjs";
import { StageLight, dyed } from "../scripts/stage-light.mjs";
import { BackdropMix } from "../scripts/backdrop-mix.mjs";
import { FigureArt } from "../scripts/figure-art.mjs";
import { SceneValues } from "../scripts/gl/scene-values.mjs";
import { defaultStage, patchScene } from "../scripts/state.mjs";
import { SCENE_FX, AIR, WEATHER, PICTURE, FINISH } from "../scripts/fx-catalog.mjs";

const DT = 1 / 30;
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const sceneOf = (patch = {}) => patchScene(defaultStage(), patch).scene;
const VIEW = { dt: DT, aspect: 16 / 9, wetGlass: true, figures: [] };

/** A scene that runs: frames(n, scene, view) gives the last frame and calls `see` with each. */
function runner() {
  const easing = new Easing();
  const scene = new SceneEasing(easing);
  return {
    easing,
    scene,
    frames(n, state, view = {}, see = () => {}) {
      let frame;
      for (let i = 0; i < n; i++) see(frame = scene.step(state, { ...VIEW, ...view }));
      return frame;
    }
  };
}

// ---- scene effects ----
test("the first frame is there at once and complete enough for the engine", () => {
  const frame = runner().frames(1, sceneOf({ fx: { fog: 0.4, pvig: 0.7 }, opt: { fog: { p: [0.2, 0.9] } } }));
  assert.equal(frame.fd.fog, 1);
  assert.equal(frame.sfx.fog, 0.4);
  assert.deepEqual(Object.keys(frame.fd).sort(), [...SCENE_FX].sort());
  assert.deepEqual(Object.keys(frame.ps).sort(), [...PICTURE, ...WEATHER, ...FINISH].sort());
  assert.equal(frame.C.length, AIR.length);
  near(frame.ps.fog[1], 0.9);
  const values = new SceneValues();
  values.readAir(frame, 0);
  values.readWeather(frame, 0);
  values.readPicture(frame, 0);
  assert.ok([...values.pictureSet, ...values.weatherSet, ...values.airColor, ...values.pictureColor].every(Number.isFinite));
});

test("an effect is there within its time, gone within its time, and keeps its look until then", () => {
  const run = runner();
  run.frames(1, sceneOf());
  const on = sceneOf({ fx: { petals: 0.8 }, opt: { petals: { v: 1, sz: 2 } }, colors: { petals: "#ff0000" }, at: { petals: "front" } });
  let last = 0;
  run.frames(Math.ceil(SECONDS.effectIn / DT), on, {}, (f) => {
    assert.ok(f.fd.petals - last <= 0.2);
    last = f.fd.petals;
  });
  assert.equal(last, 1);
  const half = run.frames(4, sceneOf());
  near(half.fd.petals, 0.5, 0.1);
  assert.deepEqual([half.vr.petals, half.sz.petals, half.at.petals, half.sfx.petals], [1, 2, "front", 0.8]);
  assert.deepEqual(half.C[AIR.indexOf("petals")], [1, 0, 0]);
  assert.ok(run.scene.visible);
  assert.equal(run.frames(Math.ceil(SECONDS.effectOut / DT) - 4, sceneOf()).fd.petals, 0);
  assert.ok(!run.scene.visible);
});

test("a new style or place is taken only while the effect can't be seen", () => {
  for (const change of [{ opt: { motes: { v: 2 } } }, { at: { motes: "behind" } }]) {
    const run = runner();
    const fx = { motes: 0.7 };
    let last = run.frames(3, sceneOf({ fx }));
    let changed = 0;
    run.frames(80, sceneOf({ fx, ...change }), {}, (f) => {
      if (f.vr.motes !== last.vr.motes || f.at.motes !== last.at.motes) {
        assert.equal(last.fd.motes, 0);
        changed++;
      }
      assert.ok(Math.abs(f.fd.motes - last.fd.motes) < 0.3);
      last = f;
    });
    assert.equal(changed, 1);
    assert.equal(last.fd.motes, 1);
    assert.equal(run.frames(1, sceneOf({ fx, ...change })).fd.motes, 1);
  }
});

test("a speed changes the rate of the clock, never the clock", () => {
  const run = runner();
  let last = run.frames(2, sceneOf({ fx: { rain: 1 }, opt: { rain: { p: [0.5, 0.5] } } })).ps.rain[0];
  run.frames(60, sceneOf({ fx: { rain: 1 }, opt: { rain: { p: [1, 0.5] } } }), {}, (f) => {
    const step = f.ps.rain[0] - last;
    assert.ok(step >= DT - 1e-9 && step <= 4 * DT + 1e-9, String(step));
    last = f.ps.rain[0];
  });
});

test("wet glass needs rain, brings the rain to both sides, and is left out with light quality", () => {
  const wet = sceneOf({ fx: { rain: 0.6 }, opt: { rain: { g: true, fog: 0.2 } }, at: { rain: "behind" } });
  const run = runner();
  const frame = run.frames(1, wet);
  assert.deepEqual([frame.glass, frame.at.rain], [[1, 0], "both"]);
  near(frame.fog, 0.2);
  const less = run.frames(1, wet, { wetGlass: false });
  assert.ok(less.glass[0] < 1 && less.glass[0] > 0.8);
  assert.deepEqual(runner().frames(1, sceneOf({ fx: { rain: 0.6 }, opt: { rain: { g: true, gf: true } } })).glass, [0, 1]);
  assert.deepEqual(runner().frames(1, sceneOf({ opt: { rain: { g: true } } })).glass, [0, 0]);
});

test("particles come from a point, a character or the middle of the cast", () => {
  const figures = [{ id: "a", x: 0.4, y: 1, h: 0.8 }, { id: "b", x: 1.2, y: 1, h: 0.6 }];
  const from = (src, more) => runner().frames(1, sceneOf({ fx: { orbit: 1, motes: 1 }, opt: { orbit: { src, ...more }, motes: { src } } }), { figures });
  near(from("b").org.orbit[1], 0.7);
  near(from("middle").org.orbit[0], 0.8);
  near(from("point", { x: 0.25, y: 0.3 }).org.orbit[0], (0.25 * 16) / 9);
  assert.deepEqual(from("right").area.motes, [0.88, 0.4, 0]);
  assert.deepEqual(from("nobody").area.motes, [0.5, 1, 0]);
});

// ---- light ----
const picture = (c) => ({ mean: () => c, read: () => ({ c, e: 0.5 }) });
function lightOf(scene, source, flat = null) {
  const light = new StageLight(new Easing());
  light.step(scene, source, flat, DT);
  return light;
}

test("grading colours: warm, cold, the picture, the scene's colour, or a pale green", () => {
  const grade = (name, source, flat) => lightOf(sceneOf({ grade: name, gradeStrength: 0.4 }), source, flat).grade.map((v) => Math.round(v * 100) / 100);
  assert.deepEqual(grade("warm", null), [1.08, 0.88, 0.68, 0.4]);
  assert.deepEqual(grade("cold", null), [0.7, 0.86, 1.14, 0.4]);
  assert.deepEqual(grade("match", null), [0.62, 0.98, 0.86, 0.4]);
  assert.deepEqual(grade("match", picture([0.5, 0.6, 0.7])), [0.5, 0.6, 0.7, 0.4]);
  assert.deepEqual(grade("match", null, [100, 200, 0]), [0.72, 1.02, 0.42, 0.4]);
  assert.equal(grade("off", null)[3], 0);
});

test("a light that is switched off fades and keeps its colour meanwhile", () => {
  const easing = new Easing();
  const light = new StageLight(easing);
  light.step(sceneOf({ grade: "warm", gradeStrength: 1, backlight: true, backlightStrength: 1 }), null, null, DT);
  let last = [light.grade[3], light.backlight];
  for (let i = 0; i < 46; i++) {
    light.step(sceneOf({ grade: "off", gradeStrength: 1, backlight: false, backlightStrength: 1 }), null, null, DT);
    assert.ok(last[0] - light.grade[3] < 0.15 && last[1] - light.backlight < 0.15);
    near(light.grade[0], 1.08);
    last = [light.grade[3], light.backlight];
  }
  assert.deepEqual(last, [0, 0]);
});

test("rim light: sides, picked colours, and the scene's colour on both sides alike", () => {
  const scene = (more) => sceneOf({ rim: true, rimStrength: 0.8, rimSide: "both", ...more });
  const flat = lightOf(scene(), null, [255, 0, 0]).on("figure:a:", 0.2, DT);
  assert.deepEqual(flat.rimL, flat.rimR);
  near(flat.rimL[0], 1.02 * 0.8);
  assert.deepEqual(lightOf(scene({ rimSide: "left" }), null).on("figure:a:", 0.2, DT).rimR, [0, 0, 0]);
  const picked = lightOf(scene({ autoRim: false, rimLeft: "#ff0000", rimRight: "#0000ff" }), null).on("figure:a:", 0.2, DT);
  assert.deepEqual([picked.rimL, picked.rimR], [[1, 0, 0], [0, 0, 1]]);
  assert.deepEqual(lightOf(scene({ rim: false }), null).on("figure:a:", 0.2, DT).rimL, [0, 0, 0]);
});

test("light read from the picture follows black and white and the tint", () => {
  const grey = dyed([1, 0.5, 0.2], sceneOf({ fx: { pbw: 1 } }));
  near(grey[0], grey[1]);
  const blue = dyed([1, 1, 1], sceneOf({ fx: { pcol: 1 }, colors: { pcol: "#0000ff" }, sat: 1 }));
  assert.ok(blue[2] > 1 && blue[0] < 0.5);
});

// ---- backdrops and art ----
/** The mix worked out from the layers the way the engine paints them. */
function painted(mix) {
  const seen = new Map();
  for (const { src, opacity } of mix.layers()) {
    if (src !== null) for (const [key, v] of seen) seen.set(key, v * (1 - opacity));
    seen.set(src, opacity);
  }
  return seen;
}

test("backdrops change without a jump, also when one change interrupts another", () => {
  const mix = new BackdropMix();
  const names = [null, "a", "b", "c"];
  let last = painted(mix);
  const plan = { 5: "a", 30: "b", 45: null, 60: "c", 70: "a" };
  for (let i = 0; i < 160; i++) {
    if (i in plan) mix.set(plan[i]);
    mix.step(DT, false);
    const now = painted(mix);
    near(mix.layers().reduce((sum, layer) => sum + layer.share, 0), 1);
    for (const name of names) assert.ok(Math.abs((now.get(name) ?? 0) - (last.get(name) ?? 0)) < 0.09, `${name} at ${i}`);
    last = now;
  }
  assert.deepEqual(mix.layers(), [{ src: "a", share: 1, opacity: 1 }]);
  assert.equal(mix.picture, 1);
  mix.set(null);
  mix.step(DT, true);
  assert.deepEqual([mix.layers(), mix.picture], [[{ src: null, share: 1, opacity: 1 }], 0]);
});

test("a change of backdrop in a frame without time", () => {
  for (const to of [null, "b"]) {
    const mix = new BackdropMix();
    mix.set("a");
    mix.step(DT, true);
    mix.set(to);
    mix.step(0, false);
    assert.deepEqual(mix.layers(), [{ src: "a", share: 1, opacity: 1 }]);
    mix.step(DT, false);
    assert.ok(mix.layers().every((layer) => layer.opacity > 0 && layer.opacity <= 1) && mix.layers().length === 2);
  }
});

test("new art: the old one stays until the new one is ready and has covered it", () => {
  const art = new FigureArt();
  art.step("old", true, DT, true);
  for (let i = 0; i < 20; i++) art.step("new", false, DT, false);
  assert.deepEqual(art.layers(), [{ src: "old", opacity: 1 }]);
  for (let i = 0; i < 30; i++) {
    art.step("new", true, DT, false);
    const covered = 1 - art.layers().reduce((left, layer) => left * (1 - layer.opacity), 1);
    near(covered, 1);
  }
  assert.deepEqual(art.layers(), [{ src: "new", opacity: 1 }]);
});

test("art that comes late, or can't be read, fades", () => {
  const art = new FigureArt();
  art.step("a", true, DT, false);
  let last = 0;
  for (let i = 0; i < 25; i++) {
    const { opacity } = art.layers()[0];
    assert.ok(opacity >= last && opacity - last < 0.16);
    last = opacity;
    art.step("a", true, DT, false);
  }
  assert.equal(last, 1);
  art.step(null, true, DT, false);
  art.step(null, true, DT, false);
  assert.ok(art.layers()[0].opacity > 0.8);
  for (let i = 0; i < 25; i++) art.step(null, true, DT, false);
  assert.deepEqual(art.layers(), []);
});
