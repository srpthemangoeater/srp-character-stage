import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTOR_PRESETS, SCENE_PRESETS, presetOn, applyActorPreset, applyScenePreset,
  makeActorPreset, makeScenePreset, normalizePresets, addPreset, removePreset
} from "../scripts/presets.mjs";
import { defaultStage, normalize, bringOn, setBackdrop, patchEntry } from "../scripts/state.mjs";

const staged = () => bringOn(defaultStage(), { actorId: "a", name: "A", img: "a.webp" });

test("twelve of a character and fifteen of the scene, with unique ids and keys", () => {
  assert.equal(ACTOR_PRESETS.length, 12);
  assert.equal(SCENE_PRESETS.length, 15);
  for (const list of [ACTOR_PRESETS, SCENE_PRESETS]) {
    assert.equal(new Set(list.map((p) => p.id)).size, list.length);
    assert.equal(new Set(list.map((p) => p.key)).size, list.length);
  }
});

test("prototype values come over as fractions", () => {
  const rainy = SCENE_PRESETS.find((p) => p.key === "rainyNight").scene;
  assert.deepEqual(rainy.fx, { rain: 0.75, fog: 0.35, pcol: 1, pvig: 0.45 });
  assert.equal(rainy.bri, 0.62);
  assert.equal(rainy.sat, 0.75);
  assert.equal(rainy.con, 1.1);
  assert.equal(rainy.grade, "cold");
  assert.deepEqual(rainy.colors, { pcol: "#7fb4ff" });
  assert.equal(rainy.rim, true);
  assert.equal(rainy.backlight, true);
  assert.equal(rainy.wind, 1);
  const base = SCENE_PRESETS.find((p) => p.key === "spring").scene;
  assert.deepEqual([base.bri, base.sat, base.con, base.grade], [0.85, 1.05, 1.05, "match"]);
  assert.deepEqual(SCENE_PRESETS.find((p) => p.key === "autumn").scene.opt, { petals: { v: 1 } });
  assert.equal(ACTOR_PRESETS.find((p) => p.key === "casting").color, "#f2b45c");
});

test("every scene preset survives normalize unchanged", () => {
  for (const p of SCENE_PRESETS) {
    const out = normalize({ scene: p.scene }).scene;
    for (const k of Object.keys(p.scene)) assert.deepEqual(out[k], p.scene[k], `${p.key}.${k}`);
  }
});

test("pressing an actor preset turns it on, also after normalize", () => {
  for (const p of ACTOR_PRESETS) {
    let s = applyActorPreset(staged(), "a", p);
    assert.equal(presetOn(p, s.cast[0]), true, p.key);
    s = normalize(JSON.parse(JSON.stringify(s)));
    assert.equal(presetOn(p, s.cast[0]), true, p.key);
  }
  const s = applyActorPreset(staged(), "a", ACTOR_PRESETS[0]);
  assert.equal(presetOn(ACTOR_PRESETS[1], s.cast[0]), false);
});

test("an actor preset without a colour keeps the actor's colour", () => {
  const enraged = ACTOR_PRESETS.find((p) => p.key === "enraged");
  const s = applyActorPreset(patchEntry(staged(), "a", { color: "#ff6a5c" }), "a", enraged);
  assert.equal(s.cast[0].color, "#ff6a5c");
});

test("pressing a scene preset turns it on, leaves strengths, sides, light colours and backdrop", () => {
  let s = setBackdrop(staged(), "bg.webp", [1, 2, 3]);
  s = { ...s, scene: { ...s.scene, rimStrength: 0.2, rimSide: "left", rimLeft: "#112233", gradeStrength: 0.9 } };
  for (const p of SCENE_PRESETS) {
    const t = applyScenePreset(s, p);
    assert.equal(presetOn(p, t.scene), true, p.key);
    assert.equal(presetOn(p, normalize(JSON.parse(JSON.stringify(t))).scene), true, p.key);
    assert.deepEqual(t.backdrop, s.backdrop);
    assert.equal(t.scene.rimStrength, 0.2);
    assert.equal(t.scene.rimSide, "left");
    assert.equal(t.scene.rimLeft, "#112233");
    assert.equal(t.scene.gradeStrength, 0.9);
    assert.notEqual(t.scene.grade, "off");
  }
  assert.equal(presetOn(SCENE_PRESETS[0], s.scene), false);
});

test("my presets: make, normalize, add, remove", () => {
  const entry = applyActorPreset(staged(), "a", ACTOR_PRESETS[0]).cast[0];
  const mine = makeActorPreset("  Mine ", entry);
  assert.equal(mine.name, "Mine");
  assert.deepEqual(mine.fx, entry.fx);
  assert.equal(mine.color, entry.color);
  assert.equal(presetOn(mine, entry), true);
  const s2 = applyScenePreset(defaultStage(), SCENE_PRESETS[0]);
  const ms = makeScenePreset("Night", s2.scene);
  assert.equal(presetOn(ms, s2.scene), true);
  assert.deepEqual(Object.keys(ms.scene).sort(), Object.keys(s2.scene).sort());

  let all = normalizePresets(null);
  assert.deepEqual(all, { scene: [], actor: [] });
  all = addPreset(all, "actor", mine);
  all = addPreset(all, "scene", ms);
  const renamed = { ...makeActorPreset("mine".replace("m", "M"), { fx: { glitch: 1 }, color: "#000000" }) };
  all = addPreset(all, "actor", renamed);
  assert.equal(all.actor.length, 1, "same name replaces");
  assert.deepEqual(all.actor[0].fx, { glitch: 1 });
  assert.deepEqual(normalizePresets(JSON.parse(JSON.stringify(all))), all);
  all = removePreset(all, "actor", renamed.id);
  assert.equal(all.actor.length, 0);
  assert.equal(all.scene.length, 1);
});

test("normalizePresets drops malformed ones", () => {
  const out = normalizePresets({
    actor: [null, 5, { id: "x", name: "  ", fx: {} }, { id: "", name: "n", fx: {} }, { id: "ok", name: " Ok ", fx: { glitch: 7, nope: 1 }, color: "red" }],
    scene: [{ id: "s", name: "S" }, { id: "s2", name: "S2", scene: { bri: 9, fx: { rain: 0.5 } } }],
    other: []
  });
  assert.equal(out.actor.length, 1);
  assert.deepEqual(out.actor[0], { id: "ok", name: "Ok", fx: { glitch: 1 }, color: null });
  assert.equal(out.scene.length, 1);
  assert.deepEqual(out.scene[0].scene, { bri: 1.5, fx: { rain: 0.5 } });
  assert.deepEqual(normalizePresets("junk"), { scene: [], actor: [] });
});

test("a saved scene preset keeps the whole scene look", () => {
  let s = applyScenePreset(setBackdrop(defaultStage(), "bg.webp", [1, 2, 3]), SCENE_PRESETS[0]);
  s = { ...s, scene: { ...s.scene, rimStrength: 0.2, rimSide: "left", rimLeft: "#112233", rimBlur: 0.6, gradeStrength: 0.9, autoRim: false, backColor: "#445566" } };
  const mine = makeScenePreset("Mine", s.scene);
  assert.deepEqual(Object.keys(mine.scene).sort(), Object.keys(s.scene).sort());
  const other = setBackdrop(applyScenePreset(defaultStage(), SCENE_PRESETS[3]), "other.webp", [9, 9, 9]);
  const t = applyScenePreset(other, mine);
  assert.deepEqual(t.scene, s.scene);
  assert.deepEqual(t.backdrop, other.backdrop);
  assert.equal(presetOn(mine, t.scene), true);
  assert.equal(presetOn(mine, normalize(JSON.parse(JSON.stringify(t))).scene), true);
  const all = normalizePresets(JSON.parse(JSON.stringify(addPreset({ scene: [], actor: [] }, "scene", mine))));
  assert.equal(presetOn(all.scene[0], t.scene), true);
  assert.deepEqual(all.scene[0].scene, mine.scene);
  assert.equal(presetOn(mine, { ...t.scene, rimStrength: 0.21 }), false);
});

test("a saved scene preset holds nothing of effects that are off, and nobody's id", () => {
  let s = applyScenePreset(defaultStage(), SCENE_PRESETS[0]).scene;
  s = {
    ...s,
    fx: { ...s.fx, burst: 0.7, embers: 0.5 },
    colors: { ...s.colors, snow: "#ffffff", burst: "#ff0000" },
    at: { rain: "front", galaxy: "both" },
    opt: { burst: { v: 1, src: "actorId000000001" }, orbit: { src: "actorId000000002" }, embers: { src: "point", x: 0.2, y: 0.3 }, rain: { src: "someone" } }
  };
  const reduced = {
    colors: { pcol: "#7fb4ff", burst: "#ff0000" }, at: { rain: "front" }, opt: { burst: { v: 1 }, embers: { src: "point", x: 0.2, y: 0.3 } }
  };
  const mine = makeScenePreset("Mine", s);
  for (const [k, v] of Object.entries(reduced)) assert.deepEqual(mine.scene[k], v, k);
  assert.doesNotMatch(JSON.stringify(mine), /actorId0|someone/);
  assert.equal(presetOn(mine, s), true, "right after saving");
  assert.equal(presetOn(mine, applyScenePreset({ ...defaultStage(), scene: s }, mine).scene), true);
  assert.equal(presetOn(mine, { ...s, opt: { ...s.opt, burst: { v: 2 } } }), false);
  // saved by an earlier version
  const old = normalizePresets({ scene: [{ id: "o", name: "Old", scene: s }] }).scene[0];
  assert.deepEqual(old.scene, mine.scene);
});

test("a saved preset missing fields keeps only the ones it has", () => {
  const out = normalizePresets({ scene: [{ id: "s", name: "S", scene: { rimStrength: 0.3, fx: { rain: 1 } } }] });
  assert.deepEqual(out.scene[0].scene, { rimStrength: 0.3, fx: { rain: 1 } });
  const t = applyScenePreset(defaultStage(), out.scene[0]);
  assert.equal(t.scene.rimStrength, 0.3);
  assert.equal(t.scene.bri, 0.85);
});
