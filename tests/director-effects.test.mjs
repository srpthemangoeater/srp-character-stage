import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { effectsContext, presetsContext, targetsContext, spotOf, isOn } from "../scripts/effects-model.mjs";
import { applyControl, switchOn, switchOff } from "../scripts/effects-edits.mjs";
import { SCENE_PRESETS, ACTOR_PRESETS, applyScenePreset, applyActorPreset, makeActorPreset, addPreset, presetOn } from "../scripts/presets.mjs";
import { PresetShelf } from "../scripts/director-presets.mjs";
import { ACTOR_FX, ACTOR_FX_GROUPS, SCENE_FX, ARRIVE_KINDS, LEAVE_KINDS, BACKDROP_FX, FINISH_TILES, WEATHER, PARTICLES } from "../scripts/fx-catalog.mjs";
import { defaultStage, bringOn, setBackdrop, setFx, setSceneFx, setSceneOpt, setSceneAt, patchScene, patchEntry, setTransition } from "../scripts/state.mjs";

const stage = () => {
  let s = bringOn(defaultStage(), { actorId: "a", name: "Ann", img: "a.webp" });
  s = bringOn(s, { actorId: "b", name: "Bo", img: "b.webp" });
  return setBackdrop(s, "bg.webp", null);
};
const scene = (state, tab, current) => effectsContext({ state, target: "scene", tab, current });
const actor = (state, more = {}) => effectsContext({ state, target: "a", ...more });
const controls = (panel) => panel && [
  ...[panel.main, panel.time, ...panel.beside, ...panel.more].filter(Boolean).map((r) => r.control),
  ...[panel.choice, ...panel.segs].filter(Boolean).map((s) => s.control),
  ...(panel.wet ? ["wet"] : []), ...(panel.soak ? ["soakCast"] : []), ...(panel.center ? ["center"] : []), ...(panel.auto ? [panel.auto.control] : []),
  ...panel.lights.map((l) => l.control), ...(panel.color ? ["color"] : [])
].sort();
const on = (options) => options.find((o) => o.active)?.value;

test("counts: on every target and every tab", () => {
  let s = setFx(setFx(stage(), "a", "electric", 0.8), "a", "breathe", 0.6);
  s = patchScene(setSceneFx(setSceneFx(s, "rain", 0.7), "motes", 0.5), { rim: true });
  assert.deepEqual(targetsContext(s, "a").map(({ id, active, count }) => [id, active, count]), [["scene", false, 4], ["a", true, 2], ["b", false, 0]]);
  assert.deepEqual(scene(s, "weather").tabs.map(({ id, active, count }) => [id, active, count]), [
    ["backdrop", false, 0], ["weather", true, 1], ["particles", false, 1], ["light", false, 2], ["finish", false, 0]]);
  s = setTransition(s, "a", "leave", { kind: "decay" });
  assert.deepEqual(actor(s).tabs.map(({ id, count }) => [id, count]), [["onStage", 2], ["status", 0], ["action", 0], ["arriving", 0], ["leaving", 1]]);
  assert.equal(actor(s).count, 2);
  assert.equal(actor(s).total, 6);
});

test("targets stand from left to right, with the names given for them", () => {
  const s = patchEntry(stage(), "b", { x: 0.05 });
  assert.deepEqual(targetsContext(s, "scene", (e) => `${e.name}!`).map((t) => t.name ?? t.label), ["SRPSTAGE.Scene", "Bo!", "Ann!"]);
});

test("tiles: everything the catalog has, in its order", () => {
  const keys = (context) => context.tiles.map((t) => t.key);
  assert.deepEqual(keys(actor(stage())), ACTOR_FX_GROUPS.flat());
  assert.deepEqual([...keys(actor(stage()))].sort(), [...ACTOR_FX].sort());
  assert.deepEqual(keys(actor(stage(), { phase: "arriving" })), ARRIVE_KINDS);
  assert.deepEqual(keys(actor(stage(), { phase: "leaving" })), LEAVE_KINDS);
  assert.deepEqual(keys(scene(stage(), "backdrop")), BACKDROP_FX);
  assert.deepEqual(keys(scene(stage(), "weather")), WEATHER);
  assert.deepEqual(keys(scene(stage(), "particles")), PARTICLES);
  assert.deepEqual(keys(scene(stage(), "light")), ["grade", "rim", "backlight"]);
});

test("a tile is current only while it is on, and only then there are settings", () => {
  assert.equal(actor(stage(), { current: "electric" }).panel, null);
  const { tiles, panel } = actor(setFx(stage(), "a", "electric", 0.8), { current: "electric" });
  assert.deepEqual(tiles.filter((t) => t.current).map((t) => t.key), ["electric"]);
  assert.equal(panel.main.value, 80);
  assert.deepEqual(controls(panel), ["color", "strength"]);
  assert.equal(on(panel.color.swatches), "#7fb4ff");
  // someone without effects, and an effect without a colour
  assert.equal(effectsContext({ state: stage(), target: "b" }).panel, null);
  assert.deepEqual(controls(actor(setFx(stage(), "a", "metal", 1), { current: "metal" }).panel), ["strength"]);
});

test("rain, dry and with wet glass", () => {
  const s = setSceneFx(stage(), "rain", 0.7);
  const dry = scene(s, "weather", "rain").panel;
  assert.deepEqual(controls(dry), ["setting.0", "setting.1", "soak", "soakCast", "strength", "wet", "where", "wind"]);
  assert.equal(dry.title, "SRPSTAGE.RainAmount");
  assert.equal(dry.wet.on, false);
  assert.equal(dry.beside.length, 0);
  const wet = scene(setSceneOpt(s, "rain", { g: true }), "weather", "rain").panel;
  assert.deepEqual(controls(wet), ["glass", "setting.0", "setting.1", "soakCast", "steam", "strength", "wet", "wind"]);
  assert.equal(on(wet.segs[0].options), "behind");
  assert.equal(wet.more.at(-1).value, 60);
});

test("rain wets the characters from the start, where it can reach them", () => {
  const s = setSceneFx(stage(), "rain", 0.7);
  const soakOf = (state) => scene(state, "weather", "rain").panel.soak;
  const slider = (state) => scene(state, "weather", "rain").panel.more.find((r) => r.control === "soak")?.value;
  assert.deepEqual([soakOf(s), slider(s)], [{ on: true, disabled: false }, 60]);
  const at = { target: "scene", key: "rain" };
  const off = applyControl(applyControl(s, at, "soak", 35), at, "soakCast", false);
  assert.deepEqual(off.scene.opt.rain, { dry: true, soak: 0.35 });
  assert.deepEqual([soakOf(off), slider(off)], [{ on: false, disabled: false }, undefined]);
  const again = applyControl(off, at, "soakCast", true);
  assert.deepEqual([again.scene.opt.rain, slider(again)], [{ soak: 0.35 }, 35]);
  // rain behind them, and a window between
  for (const dry of [setSceneAt(s, "rain", "behind"), setSceneOpt(s, "rain", { g: true })]) {
    assert.deepEqual([soakOf(dry), slider(dry)], [{ on: true, disabled: true }, undefined]);
  }
  assert.equal(soakOf(setSceneOpt(s, "rain", { g: true, gf: true })).disabled, false);
  assert.equal(scene(setSceneFx(stage(), "snow", 1), "weather", "snow").panel.soak, null);
});

test("embers from a point; other sources have none", () => {
  const s = setSceneFx(stage(), "embers", 0.7);
  const { panel, point } = scene(s, "particles", "embers");
  assert.deepEqual(controls(panel), ["color", "from", "size", "strength", "style", "where", "wind"]);
  assert.deepEqual(panel.beside.map((r) => [r.control, r.value, r.min, r.max]), [["size", 100, 40, 250]]);
  assert.deepEqual(panel.segs.find((x) => x.control === "from").options.map((o) => o.value), ["all", "left", "right", "point"]);
  assert.equal(point, null);
  assert.deepEqual(scene(setSceneOpt(s, "embers", { src: "point" }), "particles", "embers").point, { key: "embers", x: 0.42, y: 0.8 });
  assert.deepEqual(spotOf(setSceneOpt(s, "embers", { src: "point", x: 0.2, y: 0.3 }), "embers"), { key: "embers", x: 0.2, y: 0.3 });
  // a point left from another choice counts for nothing where it can't be picked
  assert.equal(spotOf(setSceneOpt(setSceneFx(s, "motes", 1), "motes", { src: "point" }), "motes"), null);
  assert.equal(spotOf(setSceneOpt(stage(), "embers", { src: "point" }), "embers"), null, "switched off");
});

test("spot effects start in the middle, at someone or at a point; galaxy only as a spiral", () => {
  const s = setSceneFx(setSceneFx(stage(), "burst", 0.7), "galaxy", 0.7);
  const burst = scene(s, "particles", "burst").panel;
  assert.deepEqual(burst.center.options.map((o) => o.value), ["middle", "a", "b", "point"]);
  assert.equal(on(burst.center.options), "middle");
  assert.equal(on(scene(setSceneOpt(s, "burst", { src: "gone" }), "particles", "burst").panel.center.options), "middle");
  assert.equal(scene(s, "particles", "galaxy").panel.center, null);
  assert.ok(scene(setSceneOpt(s, "galaxy", { v: 1 }), "particles", "galaxy").panel.center);
});

test("blur has a centre only as zoom or with a clear middle", () => {
  const s = setSceneFx(stage(), "pblur", 0.4);
  assert.deepEqual(controls(scene(s, "backdrop", "pblur").panel), ["setting.0", "strength", "style"]);
  assert.ok(controls(scene(setSceneOpt(s, "pblur", { v: 2 }), "backdrop", "pblur").panel).includes("from"));
  const clear = setSceneOpt(s, "pblur", { p: [0.3], src: "point" });
  assert.ok(controls(scene(clear, "backdrop", "pblur").panel).includes("from"));
  assert.ok(spotOf(clear, "pblur"));
  assert.equal(spotOf(setSceneOpt(clear, "pblur", { p: [0] }), "pblur"), null);
});

test("colour of the picture: brightness, saturation, contrast and a tint", () => {
  const { panel } = scene(setSceneFx(stage(), "pcol", 0.7), "backdrop", "pcol");
  assert.deepEqual(controls(panel), ["bri", "color", "con", "sat", "strength"]);
  assert.deepEqual(panel.more.map((r) => [r.value, r.min, r.max]), [[85, 30, 150], [105, 0, 180], [105, 50, 160]]);
  assert.equal(on(panel.color.swatches), null);
  assert.equal(panel.color.swatches[0].label, "SRPSTAGE.OwnColor.pcol");
});

test("light: rim with the scene's colour or its own per side, grading, backlight", () => {
  const s = patchScene(stage(), { rim: true, rimSide: "both", backlight: true });
  const auto = scene(s, "light", "rim").panel;
  assert.deepEqual(controls(auto), ["autoRim", "rimBlur", "rimSide", "strength"]);
  assert.deepEqual(auto.auto.sides.map((x) => x.side), [-1, 1]);
  const own = (patch) => scene(patchScene(s, { autoRim: false, ...patch }), "light", "rim").panel.lights.map((l) => l.control);
  assert.deepEqual(own({}), ["rimLeft", "rimRight"]);
  assert.deepEqual(own({ rimSide: "left" }), ["rimLeft"]);
  assert.deepEqual(controls(scene(s, "light", "grade").panel), ["grade", "strength"]);
  assert.deepEqual(controls(scene(s, "light", "backlight").panel), ["autoBack", "backStyle", "strength"]);
  assert.equal(applyControl(s, { target: "scene", key: "backlight" }, "backStyle", "rays").scene.backStyle, "rays");
  assert.equal(scene(patchScene(s, { grade: "off" }), "light", "grade").panel, null);
});

test("arriving: dust has a direction, none and the pixel effects have no settings", () => {
  const kind = (value) => actor(setTransition(stage(), "a", "arrive", { kind: value }), { phase: "arriving" });
  assert.deepEqual(controls(kind("dust").panel), ["color", "dir", "seconds"]);
  assert.equal(on(kind("dust").panel.segs[0].options), 1);
  assert.deepEqual(controls(kind("fade").panel), ["color", "seconds"]);
  assert.equal(kind("decay").panel.color.swatches[0].label, "SRPSTAGE.OwnColor.decay");
  assert.equal(kind("none").panel, null);
  assert.equal(kind("portal").panel, null);
  assert.deepEqual(kind("portal").tiles.filter((t) => t.on).map((t) => t.key), ["portal"]);
});

test("status: on, chosen, with a strength; counted on its tab and on the target, no part of a preset", () => {
  const at = { target: "a", key: "burning", phase: "status" };
  let s = switchOn(stage(), "a", "burning", { phase: "status" });
  assert.equal(s.cast[0].status.burning, 0.8);
  assert.deepEqual(s.cast[0].fx, {});
  s = applyControl(s, at, "strength", 45);
  const context = actor(s, { phase: "status", current: "burning" });
  assert.deepEqual(context.tiles.filter((t) => t.on).map((t) => [t.key, t.current]), [["burning", true]]);
  assert.equal(context.panel.main.value, 45);
  assert.deepEqual(controls(context.panel), ["strength"]);
  assert.deepEqual(context.tabs.map((t) => t.count), [0, 1, 0, 0, 0]);
  assert.deepEqual([context.count, context.total], [1, 2]);
  assert.equal(isOn(s, at), true);
  assert.equal(isOn(s, { ...at, phase: "onStage" }), false);
  assert.equal(presetsContext({ state: s, target: "a", own: { scene: [], actor: [] } }).canSave, false);
  s = switchOff(s, "a", "burning", "status");
  assert.equal(isOn(s, at), false);
});

test("actions: something to press, never on", () => {
  const { tiles, panel, action, tabs } = actor(stage(), { phase: "action" });
  assert.equal(action, true);
  assert.equal(panel, null);
  assert.ok(tiles.length === 13 && tiles.every((t) => t.press && !t.on));
  assert.ok(tabs.find((t) => t.id === "action").active);
});

test("tiles say which effects are pixel art", () => {
  const pixel = (context) => context.tiles.filter((t) => t.pixel).map((t) => t.key);
  assert.deepEqual(pixel(actor(stage(), { phase: "arriving" })), ["poof", "arcane", "thunder", "portal", "summon", "respawn", "warp", "feathers"]);
  assert.deepEqual(pixel(actor(stage(), { phase: "leaving" })), ["poof", "blink", "warp", "soul"]);
  for (const phase of ["status", "action"]) assert.ok(actor(stage(), { phase }).tiles.every((t) => t.pixel));
  for (const context of [actor(stage()), ...["backdrop", "weather", "particles", "light", "finish"].map((t) => scene(stage(), t))]) {
    assert.deepEqual(pixel(context), []);
  }
});

test("without a backdrop picture effects and wet glass can only be switched off", () => {
  const s = setBackdrop(setSceneFx(setSceneFx(stage(), "pbw", 0.7), "rain", 0.7), null, null);
  const picture = scene(s, "backdrop");
  assert.deepEqual(picture.tiles.filter((t) => !t.disabled).map((t) => t.key), ["pbw"]);
  assert.ok(scene(s, "weather").tiles.every((t) => !t.disabled));
  assert.equal(scene(s, "weather", "rain").panel.wet.disabled, true);
  assert.equal(scene(setSceneOpt(s, "rain", { g: true }), "weather", "rain").panel.wet.disabled, false);
});

test("whether the effect a control was drawn for is still there", () => {
  let s = switchOn(switchOn(stage(), "a", "metal"), "scene", "rain");
  s = setTransition(s, "a", "arrive", { kind: "dust" });
  assert.equal(isOn(s, { target: "a", key: "metal", phase: "onStage" }), true);
  assert.equal(isOn(s, { target: "b", key: "metal", phase: "onStage" }), false);
  assert.equal(isOn(s, { target: "gone", key: "rain", phase: "onStage" }), false);
  assert.equal(isOn(s, { target: "scene", key: "rain", phase: "onStage" }), true);
  assert.equal(isOn(s, { target: "scene", key: "snow", phase: "onStage" }), false);
  assert.equal(isOn(s, { target: "scene", key: "grade", phase: "arriving" }), true);
  assert.equal(isOn(s, { target: "a", key: "dust", phase: "arriving" }), true);
  assert.equal(isOn(s, { target: "a", key: "decay", phase: "arriving" }), false);
  assert.equal(isOn(s, { target: "gone", key: "dust", phase: "arriving" }), false);
});

test("edits: percentages become fractions, defaults leave nothing behind", () => {
  const s = switchOn(stage(), "scene", "rain");
  assert.equal(s.scene.fx.rain, 0.7);
  assert.equal(switchOn(stage(), "scene", "pcrt").scene.fx.pcrt, 0.85);
  assert.equal(switchOn(stage(), "a", "heat").cast[0].fx.heat, 0.8);
  assert.equal(switchOn(patchScene(stage(), { grade: "off" }), "scene", "grade", { grade: "cold" }).scene.grade, "cold");
  assert.equal(switchOff(switchOn(stage(), "scene", "rim"), "scene", "rim").scene.rim, false);
  const at = { target: "scene", key: "rain" };
  assert.equal(applyControl(s, at, "strength", 40).scene.fx.rain, 0.4);
  assert.deepEqual(applyControl(s, at, "setting.1", 90).scene.opt.rain.p, [0.5, 0.9]);
  assert.deepEqual(applyControl(applyControl(s, at, "wet", true), at, "wet", false).scene.opt, {});
  const embers = { target: "scene", key: "embers" };
  assert.deepEqual(applyControl(applyControl(s, embers, "from", "left"), embers, "from", "all").scene.opt, {});
  assert.deepEqual(applyControl(applyControl(s, embers, "style", "2"), embers, "style", "0").scene.opt, {});
  assert.equal(applyControl(s, at, "wind", "-1").scene.wind, -1);
  assert.equal(applyControl(s, { target: "scene", key: "backlight" }, "strength", 90).scene.backlightStrength, 0.9);
  assert.equal(applyControl(s, { target: "scene", key: "pcol" }, "bri", 62).scene.bri, 0.62);
  assert.equal(applyControl(s, { target: "scene", key: "fog" }, "color", "#FF0000").scene.colors.fog, "#ff0000");
  assert.equal(applyControl(s, { target: "a", key: "electric" }, "color", "#ff0000").cast[0].color, "#ff0000");
  assert.deepEqual(applyControl(s, { target: "a", key: "dust", phase: "leaving" }, "dir", "-1").cast[0].leave.dir, -1);
  assert.equal(applyControl(s, { target: "a", key: "dust", phase: "arriving" }, "seconds", 2.4).cast[0].arrive.seconds, 2.4);
});

test("presets: of the target, own ones first; what is on can't be saved again", () => {
  const own = { scene: [], actor: [makeActorPreset("Mine", { fx: { heat: 0.5 }, color: "#ff0000" })] };
  const of = (state, target) => presetsContext({ state, target, own });
  assert.deepEqual(of(stage(), "scene").tiles.map((t) => t.id), SCENE_PRESETS.map((p) => p.id));
  assert.equal(of(stage(), "a").tiles[0].name, "Mine");
  assert.equal(of(stage(), "a").tiles.length, 13);
  assert.equal(of(stage(), "a").canSave, false);
  const casting = of(applyActorPreset(stage(), "a", ACTOR_PRESETS[0]), "a");
  assert.equal(casting.active.id, "actor-casting");
  assert.deepEqual([casting.canSave, casting.canDelete], [false, false]);
  const mine = of(applyActorPreset(stage(), "a", own.actor[0]), "a");
  assert.deepEqual([mine.canSave, mine.canDelete], [false, true]);
  assert.equal(of(setFx(stage(), "a", "metal", 0.3), "a").canSave, true);
  assert.ok(presetOn(SCENE_PRESETS[4], applyScenePreset(stage(), SCENE_PRESETS[4]).scene));
});

test("saved presets: changes made at once follow each other, on what the setting holds then; a failure stops nothing", async () => {
  let setting = null;
  let failing = false;
  const errors = [];
  const shelf = new PresetShelf({
    read: () => setting,
    write: async (value) => {
      await new Promise((r) => setTimeout(r, 5));
      if (failing) throw new Error("no");
      setting = value;
    },
    onError: (e) => errors.push(e.message)
  });
  const add = (name) => shelf.change((all) => addPreset(all, "actor", makeActorPreset(name, { fx: {}, color: null })));
  add("One");
  await add("Two");
  // another GM saves in between
  setting = addPreset(setting, "actor", makeActorPreset("Theirs", { fx: {}, color: null }));
  assert.equal(await add("Three"), true);
  failing = true;
  assert.equal(await add("Lost"), false);
  failing = false;
  await add("Four");
  assert.deepEqual(shelf.all.actor.map((p) => p.name), ["One", "Two", "Theirs", "Three", "Four"]);
  assert.deepEqual(errors, ["no"]);
});

test("every label is in the language file", () => {
  const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
  const has = (key) => typeof key.split(".").reduce((o, k) => o?.[k], lang) === "string";
  const missing = new Set();
  const look = (value) => {
    if (Array.isArray(value)) return value.forEach(look);
    if (value && typeof value === "object") return Object.values(value).forEach(look);
    if (typeof value === "string" && value.startsWith("SRPSTAGE.") && !has(value)) missing.add(value);
  };
  let s = stage();
  for (const key of SCENE_FX) s = setSceneFx(s, key, 0.5);
  for (const key of ACTOR_FX) s = setFx(s, "a", key, 0.5);
  s = patchScene(s, { rim: true, backlight: true, rimSide: "both" });
  const variants = [s, patchScene(s, { autoRim: false, autoBack: false }), setSceneOpt(setSceneOpt(s, "rain", { g: true }), "galaxy", { v: 1 })];
  for (const state of variants) {
    for (const [tab, keys] of [["backdrop", BACKDROP_FX], ["finish", FINISH_TILES], ["weather", WEATHER], ["particles", PARTICLES], ["light", ["grade", "rim", "backlight"]]]) {
      for (const key of keys) look(scene(state, tab, key));
    }
    for (const key of ACTOR_FX) look(actor(state, { current: key }));
  }
  for (const [phase, which, kinds] of [["arriving", "arrive", ARRIVE_KINDS], ["leaving", "leave", LEAVE_KINDS]]) {
    for (const kind of kinds) look(actor(setTransition(s, "a", which, { kind }), { phase }));
  }
  for (const target of ["scene", "a"]) look(presetsContext({ state: s, target, own: { scene: [], actor: [] } }));
  assert.deepEqual([...missing], []);
});
