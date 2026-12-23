/** The Finish group: how it is stored, what it does with values of 1.5.0, and what the window shows of it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FINISH, FINISH_TILES, BACKDROP_FX, COVERING, PICTURE, SCENE_FX, barOf, hasFinish } from "../scripts/fx-catalog.mjs";
import { SCENE_TABS, effectsContext, effectsOn } from "../scripts/effects-model.mjs";
import { applyControl, switchOn, switchOff } from "../scripts/effects-edits.mjs";
import { defaultStage, normalize, setBackdrop, setSceneFx, setSceneOpt, clearSceneFx, patchScene } from "../scripts/state.mjs";
import { SCENE_PRESETS, applyScenePreset, presetOn, makeScenePreset, normalizePresets } from "../scripts/presets.mjs";
import { SceneEasing } from "../scripts/scene-frame.mjs";
import { SceneValues } from "../scripts/gl/scene-values.mjs";
import { Easing } from "../scripts/easing.mjs";
import { dyed } from "../scripts/stage-light.mjs";
import { finishFrame } from "../scripts/tile-pictures.mjs";

const stage = () => setBackdrop(defaultStage(), "bg.webp", null);
const again = (s) => normalize(JSON.parse(JSON.stringify(s)));
const panelOf = (s, current) => effectsContext({ state: s, target: "scene", tab: "finish", current }).panel;
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const DT = 1 / 30;
const view = { dt: DT, aspect: 16 / 9, wetGlass: true, figures: [] };
const run = () => {
  const scene = new SceneEasing(new Easing());
  return (state, n = 1, more = {}, see = () => {}) => {
    let frame;
    for (let i = 0; i < n; i++) see(frame = scene.step(state.scene, { ...view, ...more }));
    return frame;
  };
};

test("every effect of the scene has one tab, and the finish has its ten", () => {
  assert.deepEqual(Object.keys(SCENE_TABS), ["backdrop", "weather", "particles", "light", "finish"]);
  assert.deepEqual(SCENE_TABS.finish, ["bloom", "pvig", "grain", "fringe", "soft", "leak", "bars", "pfilm", "pcrt", "pglitch"]);
  assert.deepEqual(SCENE_TABS.finish, FINISH_TILES);
  assert.deepEqual(SCENE_TABS.backdrop, BACKDROP_FX);
  assert.equal(BACKDROP_FX.length, 11);
  assert.deepEqual([...BACKDROP_FX, ...COVERING].sort(), [...PICTURE].sort());
  const tabs = Object.values(SCENE_TABS).flat();
  assert.equal(new Set(tabs).size, tabs.length);
  for (const key of SCENE_FX) assert.ok(tabs.includes(key), key);
});

test("a stage of 1.5.0 is read as it was: these four on the backdrop alone", () => {
  const old = { version: 2, open: true, backdrop: { src: "bg.webp" }, scene: { fx: { pvig: 0.6, pfilm: 0.7, pcrt: 0.8, pglitch: 0.5 }, opt: { pvig: { p: [0.4, 0.6], src: "point", x: 0.2, y: 0.3 } } } };
  const s = normalize(old);
  assert.deepEqual(s.scene.fx, old.scene.fx);
  assert.deepEqual(s.scene.opt, old.scene.opt);
  const frame = run()(s);
  assert.deepEqual(frame.all, { pvig: false, pfilm: false, pglitch: false, pcrt: false });
  const values = new SceneValues();
  values.readPicture(frame, 0);
  for (const key of COVERING) near(values.pictureOn[PICTURE.indexOf(key)], s.scene.fx[key]);
  assert.equal(values.readFinish(frame, 0, 16 / 9), false, "nothing for the finish to do");
  for (const key of COVERING) {
    const on = panelOf(s, key).segs.find((x) => x.control === "covers").options.find((o) => o.active);
    assert.equal(on.value, "backdrop", key);
  }
});

test("switched on anew they cover everything; back to the backdrop leaves nothing behind", () => {
  for (const key of COVERING) {
    let s = again(switchOn(stage(), "scene", key));
    assert.equal(s.scene.opt[key].all, true, key);
    const frame = run()(s);
    const values = new SceneValues();
    values.readPicture(frame, 0);
    assert.equal(values.pictureOn[PICTURE.indexOf(key)], 0, `${key} isn't painted twice`);
    assert.equal(values.readFinish(frame, 0, 16 / 9), true);
    near(values.pictureOn[PICTURE.indexOf(key)], s.scene.fx[key]);
    s = applyControl(s, { target: "scene", key }, "covers", "backdrop");
    assert.deepEqual(s.scene.opt, {}, key);
    assert.equal(applyControl(s, { target: "scene", key }, "covers", "all").scene.opt[key].all, true);
  }
  assert.deepEqual(switchOn(stage(), "scene", "pblur").scene.opt, {});
  // settings from before stay
  const set = setSceneOpt(stage(), "pvig", { p: [0.1, 0.2] });
  assert.deepEqual(switchOn(set, "scene", "pvig").scene.opt.pvig, { p: [0.1, 0.2], all: true });
});

test("garbage is dropped", () => {
  const s = normalize({ scene: {
    fx: { bloom: 7, grain: "x", soft: NaN, leak: null, bars: -1, vignette: 1 },
    colors: { leak: "red", bloom: "#FFFFFF" },
    opt: { pvig: { all: "yes" }, pcol: { all: true }, bloom: { p: [2, -1, 5], all: true }, bars: { v: 9 }, leak: { v: 1.5 }, pcrt: { all: 1 }, pfilm: { all: true } }
  } }).scene;
  assert.deepEqual(s.fx, { bloom: 1, bars: 0 });
  assert.deepEqual(s.colors, { bloom: "#ffffff" });
  assert.deepEqual(s.opt, { bloom: { p: [1, 0] }, pfilm: { all: true } });
});

test("the letterbox starts wide, slides in, and is as high as its format asks for", () => {
  near(barOf(1, 16 / 9), (1 - 16 / 9 / 2.35) / 2);
  assert.equal(barOf(0, 2.4), 0, "a stage wider than the format has none");
  const s = switchOn(stage(), "scene", "bars");
  assert.deepEqual([s.scene.fx.bars, s.scene.opt.bars], [1, { v: 1 }]);
  const frames = run();
  frames(stage());
  let last = 0;
  const grown = [];
  frames(s, 15, {}, (f) => {
    grown.push(f.bar - last);
    last = f.bar;
  });
  near(last, barOf(1, 16 / 9), 1e-4);
  assert.ok(Math.max(...grown) < last * 0.25);
  // another format: the bars move there, they don't go and come back
  const seen = [];
  frames(setSceneOpt(s, "bars", { v: 2 }), 40, {}, (f) => seen.push(f.bar));
  assert.ok(seen.every((v, i) => v >= (seen[i - 1] ?? last) - 1e-9));
  near(seen.at(-1), barOf(2, 16 / 9), 1e-3);
});

test("from the backdrop to everything: out in the one, in again in the other", () => {
  const frames = run();
  const before = setSceneFx(stage(), "pfilm", 0.8);
  frames(before);
  let least = 1;
  const where = new Set();
  let last = null;
  frames(setSceneOpt(before, "pfilm", { all: true }), 30, {}, (f) => {
    where.add(f.all.pfilm);
    if (last !== null && last !== f.all.pfilm) assert.ok(f.fd.pfilm < 0.3, "changes while it can't be seen");
    last = f.all.pfilm;
    least = Math.min(least, f.fd.pfilm);
  });
  assert.deepEqual([...where], [false, true]);
  assert.ok(least < 0.15);
  near(frames(setSceneOpt(before, "pfilm", { all: true })).fd.pfilm, 1);
});

test("light quality has no soft focus; the stage doesn't rest while a finish lies over the map", () => {
  const frames = run();
  const s = setSceneFx(defaultStage(), "soft", 0.7);
  assert.equal(frames(s).fd.soft, 1);
  assert.equal(frames(s, 30, { light: true }).fd.soft, 0);
  const visible = (key, opt) => {
    const scene = new SceneEasing(new Easing());
    scene.step(setSceneOpt(setSceneFx(defaultStage(), key, 1), key, opt ?? {}).scene, view);
    return scene.visible;
  };
  for (const key of ["grain", "leak", "bars"]) assert.equal(visible(key), true, key);
  for (const key of ["bloom", "fringe", "soft", "pvig"]) assert.equal(visible(key), false, `${key} alone shows nothing`);
  assert.equal(visible("pvig", { all: true }), true);
});

test("the light of the backdrop is grey under an old film only when the film lies on the backdrop alone", () => {
  const film = setSceneFx(stage(), "pfilm", 1);
  const red = [0.9, 0.2, 0.1];
  assert.notDeepEqual(dyed(red, film.scene), dyed(red, stage().scene));
  assert.deepEqual(dyed(red, setSceneOpt(film, "pfilm", { all: true }).scene), dyed(red, stage().scene));
});

test("the window: settings, counts, and everything can be used without a backdrop", () => {
  const on = (key) => switchOn(stage(), "scene", key);
  const controls = (key) => {
    const panel = panelOf(on(key), key);
    return [...panel.beside, ...panel.more, ...panel.segs].map((x) => x.control);
  };
  assert.deepEqual(controls("bloom"), ["setting.0", "setting.1"]);
  assert.deepEqual(controls("grain"), ["setting.0"]);
  assert.deepEqual(controls("fringe"), []);
  assert.deepEqual(controls("soft"), []);
  assert.deepEqual(controls("leak"), ["style"]);
  assert.deepEqual(controls("bars"), ["style"]);
  assert.deepEqual(controls("pvig"), ["setting.0", "setting.1", "covers", "from"]);
  assert.equal(panelOf(on("leak"), "leak").segs[0].label, "SRPSTAGE.SideOf");
  assert.ok(panelOf(on("leak"), "leak").color && !panelOf(on("bloom"), "bloom").color);
  let s = setBackdrop(stage(), null, null);
  const context = effectsContext({ state: s, target: "scene", tab: "finish" });
  assert.ok(context.tiles.every((t) => !t.disabled));
  for (const key of FINISH_TILES) s = switchOn(s, "scene", key);
  assert.equal(effectsContext({ state: s, target: "scene", tab: "finish" }).tabs.find((t) => t.id === "finish").count, 10);
  assert.deepEqual(effectsOn(patchScene(s, { grade: "off" }), "scene"), FINISH_TILES);
  assert.deepEqual(clearSceneFx(s).scene.fx, {});
  assert.deepEqual(switchOff(s, "scene", "bars").scene.fx.bars, undefined);
});

test("own presets hold the finish; those of 1.5.0 stay on the backdrop", () => {
  const look = switchOn(switchOn(setSceneFx(stage(), "leak", 0.4), "scene", "pcrt"), "scene", "bars");
  const mine = makeScenePreset("Mine", look.scene);
  assert.deepEqual(mine.scene.opt, { pcrt: { all: true }, bars: { v: 1 } });
  const read = normalizePresets(JSON.parse(JSON.stringify({ scene: [mine], actor: [] }))).scene[0];
  assert.equal(presetOn(read, applyScenePreset(stage(), read).scene), true);
  // a film over everything, then a look of 1.5.0: its film is on the backdrop
  const flashback = SCENE_PRESETS.find((p) => p.key === "flashback");
  const s = applyScenePreset(switchOn(stage(), "scene", "pfilm"), flashback);
  assert.equal(s.scene.opt.pfilm, undefined);
  for (const key of ["cinematic", "oldPhoto", "neonNight"]) {
    const { scene } = SCENE_PRESETS.find((p) => p.key === key);
    assert.ok(FINISH_TILES.some((name) => scene.fx[name] > 0), key);
  }
});

test("a tile shows its effect at full strength and where it would be: over everything until it is on", () => {
  for (const key of FINISH_TILES) {
    const off = finishFrame(stage().scene, key);
    assert.deepEqual(off.sfx, { [key]: 1 });
    assert.equal(!!off.opt[key]?.all, COVERING.includes(key), key);
  }
  assert.equal(finishFrame(setSceneFx(stage(), "pcrt", 1).scene, "pcrt").opt.pcrt?.all, undefined);
  assert.equal(finishFrame(switchOn(stage(), "scene", "pcrt").scene, "pcrt").opt.pcrt.all, true);
  assert.equal(finishFrame(stage().scene, "bars").opt.bars.v, 1);
  assert.equal(FINISH.length, 6);
});

test("a stage has a finish when something of it is on, or a picture effect covers everything", () => {
  const has = (s) => hasFinish(s.scene);
  assert.equal(has(setSceneFx(stage(), "pvig", 1)), false);
  assert.equal(has(setSceneOpt(stage(), "pvig", { all: true })), false);
  assert.equal(has(switchOn(stage(), "scene", "pvig")), true);
  assert.equal(has(setSceneFx(stage(), "grain", 0.2)), true);
});
