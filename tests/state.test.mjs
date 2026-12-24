import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultStage, normalize, bringOn, takeOff, clearStage, setOpen, patchEntry, setAllNames,
  setFx, patchScene, setBackdrop, setFocus, toFront, toBack, resetPlace, rankOf, EFFECTS, censorName, setSceneColor, lookOf, changedLooks
} from "../scripts/state.mjs";

const a = { actorId: "a", name: "A", img: "a.webp" };

test("bringOn adds one entry and opens the stage", () => {
  const s = bringOn(defaultStage(), a);
  assert.equal(s.open, true);
  assert.equal(s.cast.length, 1);
  assert.equal(s.cast[0].showName, true);
});

test("bringOn is idempotent per actor", () => {
  assert.equal(bringOn(bringOn(defaultStage(), a), a).cast.length, 1);
});

test("takeOff clears a spotlight on that actor", () => {
  const s = takeOff(setFocus(bringOn(defaultStage(), a), "a"), "a");
  assert.equal(s.focus, null);
});

test("setFx null removes the effect", () => {
  const s = setFx(setFx(bringOn(defaultStage(), a), "a", "glitch", 0.6), "a", "glitch", null);
  assert.deepEqual(s.cast[0].fx, {});
});

test("toFront and toBack change draw order", () => {
  let s = bringOn(bringOn(defaultStage(), a), { ...a, actorId: "b" });
  s = toFront(s, "a");
  assert.ok(rankOf(s, "a") > rankOf(s, "b"));
  s = toBack(s, "a");
  assert.ok(rankOf(s, "a") < rankOf(s, "b"));
});

test("resetPlace returns to auto placement", () => {
  const s = resetPlace(patchEntry(bringOn(defaultStage(), a), "a", { x: 0.1, size: 2, bottom: -1 }), "a");
  assert.deepEqual([s.cast[0].x, s.cast[0].size, s.cast[0].bottom], [null, null, null]);
});

test("normalize fills missing keys and drops unknown cast fields", () => {
  const s = normalize({ cast: [{ actorId: "a", junk: 1 }] });
  assert.equal(s.scene.grade, "match");
  assert.equal("junk" in s.cast[0], false);
});

test("normalize survives garbage", () => {
  for (const raw of [null, undefined, "x", 3, { cast: "nope" }]) assert.deepEqual(normalize(raw).cast, []);
});

test("clearStage empties the cast and keeps the backdrop", () => {
  const s = clearStage(setBackdrop(bringOn(defaultStage(), a), "bg.webp", [1, 2, 3]));
  assert.deepEqual([s.cast.length, s.backdrop.src], [0, "bg.webp"]);
});

test("patchEntry on an unknown actor changes nothing", () => {
  const s = defaultStage();
  assert.deepEqual(patchEntry(s, "ghost", { x: 1 }), s);
});

test("setAllNames flips every plate", () => {
  const s = setAllNames(bringOn(bringOn(defaultStage(), a), { ...a, actorId: "b" }), false);
  assert.deepEqual(s.cast.map((c) => c.showName), [false, false]);
});

test("setOpen and patchScene do not mutate the input", () => {
  const s = defaultStage();
  const o = setOpen(s, true);
  const p = patchScene(s, { rim: true });
  assert.deepEqual([s.open, o.open, s.scene.rim, p.scene.rim], [false, true, false, true]);
});

test("corrupted is no longer an effect, and old saves drop it", () => {
  assert.equal(EFFECTS.includes("corrupted"), false);
  assert.equal(EFFECTS.length, 17);
  assert.deepEqual(normalize({ cast: [{ actorId: "a", fx: { corrupted: 1, blur: 0.5 } }] }).cast[0].fx, { blur: 0.5 });
});

test("Hide names also hides actors who come on later", () => {
  let s = setAllNames(bringOn(defaultStage(), a), false);
  s = bringOn(s, { ...a, actorId: "b" });
  assert.deepEqual(s.cast.map((c) => c.showName), [false, false]);
  s = bringOn(setAllNames(s, true), { ...a, actorId: "c" });
  assert.equal(s.cast.at(-1).showName, true);
});

test("namesShown survives normalize and defaults to on", () => {
  assert.equal(defaultStage().namesShown, true);
  assert.equal(normalize({ namesShown: false }).namesShown, false);
  assert.equal(normalize({}).namesShown, true);
});

test("censor modes", () => {
  assert.equal(censorName("Charlotte", "off"), "Charlotte");
  assert.equal(censorName("Charlotte", "question"), "???");
  assert.equal(censorName("Red Tinkerer", "blocks"), "■■■ ■■■■■■■■");
  assert.equal(censorName("Red Tinkerer", "initial"), "R■■ ■■■■■■■■");
  assert.equal(censorName("", "initial"), "");
});

test("an entry keeps its censor mode, unknown modes fall back to off", () => {
  assert.equal(normalize({ cast: [{ actorId: "a", censor: "blocks" }] }).cast[0].censor, "blocks");
  assert.equal(normalize({ cast: [{ actorId: "a", censor: "nope" }] }).cast[0].censor, "off");
});

test("effect values are clamped to 0-1", () => {
  const s = setFx(bringOn(defaultStage(), a), "a", "blur", 4);
  assert.equal(s.cast[0].fx.blur, 1);
});

test("setSceneColor records the image it sampled, color or not", () => {
  assert.deepEqual(setSceneColor(defaultStage(), "map.webp", null).sceneColor, { src: "map.webp", color: null });
  assert.deepEqual(normalize({ sceneColor: { src: "m", color: [1, 2, 3] } }).sceneColor, { src: "m", color: [1, 2, 3] });
  assert.deepEqual(defaultStage().sceneColor, { src: null, color: null });
});

test("an actor's remembered look comes back on stage", () => {
  const look = { size: 1.667, bottom: -0.689, mirror: true, fx: { glitch: 0.4, breathe: 0.6 } };
  const s = bringOn(setAllNames(defaultStage(), false), { ...a, ...look });
  const e = s.cast[0];
  assert.deepEqual([e.size, e.bottom, e.mirror, e.fx], [1.667, -0.689, true, { glitch: 0.4, breathe: 0.6 }]);
  assert.equal(e.showName, false);
  assert.equal(e.x, null);
});

test("lookOf keeps framing, mirror, colour, transitions, effects and statuses, not position or name", () => {
  const e = normalize({ cast: [{ actorId: "a", name: "A", x: 0.3, size: 1.2, bottom: -0.1, mirror: true, fx: { blur: 0.5 }, showName: false }] }).cast[0];
  assert.deepEqual(lookOf(e), {
    size: 1.2, bottom: -0.1, mirror: true, color: "#7fb4ff",
    arrive: { kind: "none", color: null, seconds: 0.9, dir: 1 }, leave: { kind: "none", color: null, seconds: 1, dir: 1 },
    fx: { blur: 0.5 }, status: {}
  });
});

test("changedLooks lists only actors whose look differs from what was saved", () => {
  const s = normalize({ cast: [{ actorId: "a", size: 1.2, bottom: 0 }, { actorId: "b", mirror: true }] });
  const saved = new Map([["a", JSON.stringify(lookOf(s.cast[0]))]]);
  assert.deepEqual(changedLooks(s.cast, saved).map(([id]) => id), ["b"]);
});

// ---- state v2 ----
import {
  setSceneFx, setSceneOpt, setSceneColorOf, setSceneAt, clearSceneFx, clearActorFx, clearAllFx, setTransition, canonicalLook
} from "../scripts/state.mjs";
import { ACTOR_FX } from "../scripts/fx-catalog.mjs";

/** A saved 1.4.0 stage, copied from defaultStage() of commit f42efca with two cast members. */
const v14 = () => ({
  version: 1, rev: 7, by: "gm", open: true, focus: "b", namesShown: false,
  backdrop: { src: "bg.webp", color: [10, 20, 30] },
  sceneColor: { src: "scene.webp", color: [40, 50, 60] },
  scene: { grade: "warm", gradeStrength: 0.8, backlight: true, backlightStrength: 0.3, rim: true, rimStrength: 0.4, rimSide: "both" },
  cast: [
    { actorId: "a", name: "A", img: "a.webp", showName: true, censor: "off", x: 0.3, size: 1.2, bottom: -0.1, mirror: true, z: 2, fx: { glitch: 0.6, bw: 1 }, enter: "poof" },
    { actorId: "b", name: "B", img: null, showName: false, censor: "blocks", x: null, size: null, bottom: null, mirror: false, z: 0, fx: { shake: 0.2 }, enter: null }
  ]
});

test("version is 2 and defaults carry the new scene fields", () => {
  const d = defaultStage();
  assert.equal(d.version, 2);
  assert.deepEqual(d.scene, {
    grade: "match", gradeStrength: 0.5, backlight: false, backlightStrength: 0.5, backStyle: "soft", rim: false, rimStrength: 0.7, rimSide: "right",
    rimBlur: 0.25, autoRim: true, autoBack: true, rimLeft: "#f2b45c", rimRight: "#7fb4ff", backColor: "#7fb4ff",
    fx: {}, colors: {}, at: {}, opt: {}, wind: 1, bri: 0.85, sat: 1.05, con: 1.05
  });
  assert.equal(EFFECTS, ACTOR_FX);
});

test("a 1.4.0 value loads with every old value kept and the new ones filled", () => {
  const old = v14();
  const s = normalize(old);
  assert.equal(s.version, 2);
  for (const k of Object.keys(old.scene)) assert.equal(s.scene[k], old.scene[k], k);
  assert.equal(s.scene.rimBlur, 0.25);
  assert.equal(s.scene.backStyle, "soft");
  assert.equal(s.scene.wind, 1);
  assert.deepEqual(s.backdrop, old.backdrop);
  assert.deepEqual(s.sceneColor, old.sceneColor);
  assert.equal(s.focus, "b");
  assert.equal(s.cast.length, 2);
  for (const [i, e] of s.cast.entries()) {
    for (const k of Object.keys(old.cast[i])) assert.deepEqual(e[k], old.cast[i][k], k);
    assert.equal(e.color, "#7fb4ff");
    assert.deepEqual(e.arrive, { kind: "none", color: null, seconds: 0.9, dir: 1 });
    assert.deepEqual(e.leave, { kind: "none", color: null, seconds: 1, dir: 1 });
  }
});

test("garbage in each new field is dropped without throwing", () => {
  const junk = [null, "5", "x", [], { a: 1 }, NaN];
  for (const j of junk) {
    const raw = v14();
    Object.assign(raw.scene, { backStyle: j, rimBlur: j, autoRim: j, autoBack: j, rimLeft: j, rimRight: j, backColor: j, fx: j, colors: j, at: j, opt: j, wind: j, bri: j, sat: j, con: j });
    Object.assign(raw.cast[0], { color: j, arrive: j, leave: j });
    const s = normalize(raw);
    assert.deepEqual(s.scene, { ...normalize(v14()).scene }, String(j));
    assert.deepEqual(s.cast[0].arrive, { kind: "none", color: null, seconds: 0.9, dir: 1 });
    assert.equal(s.cast[0].color, "#7fb4ff");
  }
  const raw = v14();
  raw.scene.fx = { rain: 5, nope: 1, pcol: "x", ppix: -2 };
  raw.scene.colors = { rain: "#ABCDEF", fog: "blue", nope: "#000000" };
  raw.scene.at = { rain: "front", fog: "middle", nope: "both" };
  raw.scene.wind = 7;
  raw.scene.bri = 9; raw.scene.sat = -1; raw.scene.con = 0;
  const s = normalize(raw).scene;
  assert.deepEqual(s.fx, { rain: 1, ppix: 0 });
  assert.deepEqual(s.colors, { rain: "#abcdef" });
  assert.deepEqual(s.at, { rain: "front" });
  assert.equal(s.wind, 1);
  assert.deepEqual([s.bri, s.sat, s.con], [1.5, 0, 0.5]);
});

test("opt keeps only valid parts", () => {
  const raw = v14();
  raw.scene.opt = {
    petals: { v: 1, sz: 9, src: "left", x: 2, y: -1, p: [0.5, 2], g: true, gf: "no", fog: 0.5, extra: 1 },
    pixels: { v: 9, src: "", p: [0.5, "x"], sz: 0.1 },
    motes: { src: "actor42", sz: 1 },
    fall: { v: 1.5 },
    nope: { v: 1 },
    rain: { dry: "yes", soak: 7 },
    snow: "junk"
  };
  const o = normalize(raw).scene.opt;
  assert.deepEqual(o.petals, { v: 1, sz: 2.5, src: "left", x: 1, y: 0, g: true, fog: 0.5 });
  assert.deepEqual(o.pixels, { sz: 0.4 });
  assert.deepEqual(o.rain, { soak: 1 });
  assert.equal(o.snow, undefined);
  assert.deepEqual(o.motes, { src: "actor42", sz: 1 });
  assert.equal(o.fall, undefined);
  assert.equal(o.nope, undefined);
});

test("normalize is idempotent", () => {
  const raw = v14();
  raw.scene.opt = { petals: { v: 1, sz: 9, p: [0.5] } };
  raw.scene.fx = { rain: 0.3 };
  raw.cast[0].arrive = { kind: "portal", color: "#ABCDEF", seconds: 99, dir: -1 };
  raw.cast[0].leave = { kind: "portal", seconds: 0 };
  const once = normalize(raw);
  assert.deepEqual(normalize(once), once);
  assert.equal(once.cast[0].arrive.seconds, 4);
  assert.equal(once.cast[0].arrive.color, "#abcdef");
  assert.equal(once.cast[0].leave.kind, "none", "portal is not a leave kind");
  assert.equal(once.cast[0].leave.seconds, 0.3);
});

test("enter accepts any arrive kind or null", () => {
  assert.equal(normalize({ cast: [{ actorId: "a", enter: "shred" }] }).cast[0].enter, "shred");
  assert.equal(normalize({ cast: [{ actorId: "a", enter: "nope" }] }).cast[0].enter, null);
});

test("scene effect reducers", () => {
  let s = defaultStage();
  s = setSceneFx(s, "rain", 0.7);
  assert.deepEqual(s.scene.fx, { rain: 0.7 });
  assert.equal(setSceneFx(s, "nope", 1), s);
  s = setSceneFx(s, "rain", 2);
  assert.equal(s.scene.fx.rain, 1);
  s = setSceneFx(s, "rain", null);
  assert.deepEqual(s.scene.fx, {});
  s = setSceneOpt(s, "petals", { v: 1, sz: 1.5 });
  s = setSceneOpt(s, "petals", { src: "right" });
  assert.deepEqual(s.scene.opt.petals, { v: 1, sz: 1.5, src: "right" });
  s = setSceneOpt(s, "petals", { v: null, sz: 77 });
  assert.deepEqual(s.scene.opt.petals, { sz: 2.5, src: "right" });
  assert.equal(setSceneOpt(s, "nope", { v: 1 }), s);
  s = setSceneColorOf(s, "fog", "#112233");
  assert.deepEqual(s.scene.colors, { fog: "#112233" });
  s = setSceneColorOf(s, "fog", null);
  assert.deepEqual(s.scene.colors, {});
  assert.equal(setSceneColorOf(s, "fog", "red"), s);
  s = setSceneAt(s, "galaxy", "front");
  assert.deepEqual(s.scene.at, { galaxy: "front" });
  assert.equal(setSceneAt(s, "galaxy", "middle"), s);
  assert.equal(setSceneAt(s, "pcol", "front"), s);
});

test("clear reducers", () => {
  let s = setBackdrop(bringOn(bringOn(defaultStage(), a), { ...a, actorId: "b" }), "bg.webp", [1, 2, 3]);
  s = setSceneFx(s, "rain", 0.5);
  s = patchScene(s, { rim: true, backlight: true, grade: "warm" });
  s = setFx(setFx(s, "a", "glitch", 1), "b", "bw", 1);
  const scene = clearSceneFx(s);
  assert.deepEqual(scene.scene.fx, {});
  assert.equal(scene.scene.grade, "off");
  assert.equal(scene.scene.rim, false);
  assert.equal(scene.scene.backlight, false);
  assert.deepEqual(scene.backdrop, s.backdrop);
  assert.deepEqual(scene.cast[0].fx, { glitch: 1 });
  const one = clearActorFx(s, "a");
  assert.deepEqual(one.cast[0].fx, {});
  assert.deepEqual(one.cast[1].fx, { bw: 1 });
  assert.equal(clearActorFx(s, "zz"), s);
  const all = clearAllFx(s);
  assert.deepEqual(all.cast.map((c) => c.fx), [{}, {}]);
  assert.equal(all.scene.grade, "off");
  assert.deepEqual(all.backdrop, s.backdrop);
});

test("setTransition patches one side and validates", () => {
  let s = bringOn(defaultStage(), a);
  s = setTransition(s, "a", "arrive", { kind: "dust", seconds: 2, dir: -1, color: "#ff0000" });
  assert.deepEqual(s.cast[0].arrive, { kind: "dust", color: "#ff0000", seconds: 2, dir: -1 });
  assert.equal(s.cast[0].leave.kind, "none");
  s = setTransition(s, "a", "leave", { kind: "portal" });
  assert.equal(s.cast[0].leave.kind, "none");
  s = setTransition(s, "a", "arrive", { color: null, seconds: 50 });
  assert.deepEqual(s.cast[0].arrive, { kind: "dust", color: null, seconds: 4, dir: -1 });
  s = setTransition(s, "a", "arrive", { kind: "nope", seconds: "x", dir: 7 });
  assert.deepEqual(s.cast[0].arrive, { kind: "dust", color: null, seconds: 4, dir: -1 }, "invalid parts keep the previous value");
  s = setTransition(s, "a", "leave", { kind: "fade", seconds: 2 });
  s = setTransition(s, "a", "leave", { kind: "portal", seconds: NaN });
  assert.deepEqual([s.cast[0].leave.kind, s.cast[0].leave.seconds], ["fade", 2]);
  assert.equal(setTransition(s, "zz", "arrive", { kind: "fade" }), s);
  assert.equal(setTransition(s, "a", "sideways", { kind: "fade" }), s);
});

test("look carries colour and transitions; a 1.4.0 look equals one with defaults", () => {
  const e = normalize({ cast: [{ actorId: "a", size: 1.2, fx: { glitch: 0.5 } }] }).cast[0];
  const look = lookOf(e);
  assert.deepEqual(Object.keys(look).sort(), ["arrive", "bottom", "color", "fx", "leave", "mirror", "size", "status"]);
  assert.equal(look.color, "#7fb4ff");
  assert.equal(JSON.stringify(canonicalLook({ size: 1.2, fx: { glitch: 0.5 } })), JSON.stringify(look));
  assert.equal(JSON.stringify(canonicalLook({ size: 1.2, bottom: null, mirror: false, fx: { glitch: 0.5 } })), JSON.stringify(look));
  assert.deepEqual(canonicalLook("junk"), canonicalLook({}));
});

test("bringOn brings a remembered colour and transitions", () => {
  const s = bringOn(defaultStage(), { ...a, color: "#ff0000", arrive: { kind: "decay" }, leave: { kind: "fade", dir: 0 } });
  assert.equal(s.cast[0].color, "#ff0000");
  assert.equal(s.cast[0].arrive.kind, "decay");
  assert.deepEqual(s.cast[0].leave, { kind: "fade", color: null, seconds: 1, dir: 0 });
});

test("opt.p is capped at the effect's number of settings", () => {
  const raw = v14();
  raw.scene.opt = { ppix: { p: [0.1, 0.2, 0.3, 0.4] }, motes: { p: [0.5], sz: 1 } };
  const o = normalize(raw).scene.opt;
  assert.deepEqual(o.ppix.p, [0.1, 0.2]);
  assert.deepEqual(o.motes, { sz: 1 });
});
