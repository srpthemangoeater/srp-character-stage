import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../scripts/state.mjs";
import { actorVisuals, stageVisuals, lightOf, MASKABLE } from "../scripts/effects.mjs";
import { lightFilter } from "../scripts/light-filter.mjs";

const stage = (over = {}) => normalize({ cast: [{ actorId: "a", img: "a.webp", ...over }] });

test("no effects means no extra layers", () => {
  const s = stage();
  const v = actorVisuals(s.cast[0], s);
  assert.deepEqual([v.darkOpacity, v.glitch, v.shake, v.breathe], [0, 0, 0, 0]);
  assert.equal(v.opacity, 1);
});

test("fade strength 1 stays faintly visible", () => {
  const s = stage({ fx: { fade: 1 } });
  assert.equal(actorVisuals(s.cast[0], s).opacity, 0.15);
});

test("silhouette is its own dark layer; backlight darkens in the light filter", () => {
  const s = stage({ fx: { silhouette: 0.9 } });
  s.scene.backlight = true;
  const v = actorVisuals(s.cast[0], s);
  assert.equal(v.darkOpacity, 0.9);
  assert.equal(v.light.backlight.strength, 0.5);
});

test("backlight no longer puts an even glow round the whole actor", () => {
  const s = stage();
  s.scene.backlight = true;
  const v = actorVisuals(s.cast[0], s);
  assert.equal(v.darkOpacity, 0);
  assert.match(v.filter, /^drop-shadow\(0 1\.3vh/);
});

test("no rim and no backlight: no light filter", () => {
  const s = stage();
  assert.equal(lightOf(s.cast[0], s), null);
  assert.equal(actorVisuals(s.cast[0], s).light, null);
});

test("rim comes from the GM's side, slanted from above, and follows mirror", () => {
  const s = stage();
  s.scene.rim = true;
  s.scene.rimSide = "right";
  // light from the right: shift the alpha left (and a little down)
  assert.deepEqual(lightOf(s.cast[0], s).rim.dirs, [[-1, 0.6]]);
  s.cast[0].mirror = true;
  assert.deepEqual(lightOf(s.cast[0], s).rim.dirs, [[1, 0.6]]);
  s.scene.rimSide = "both";
  assert.equal(lightOf(s.cast[0], s).rim.dirs.length, 2);
});

test("video art keeps light (filter) but not mask-based layers", () => {
  const s = stage({ img: "a.webm", fx: { silhouette: 1 } });
  s.scene.rim = true;
  const v = actorVisuals(s.cast[0], s);
  assert.deepEqual([v.grade, v.darkOpacity], [false, 0]);
  assert.ok(v.light.rim);
});

test("light filter: rim only has no darkening or bloom; backlight adds both plus wrap light", () => {
  const rim = lightFilter("f1", { color: "hsl(32 90% 82%)", rim: { dirs: [[-1, 0.6]], strength: 0.7 }, backlight: null }, 0.55);
  assert.match(rim, /^<filter id="f1" /);
  assert.match(rim, /primitiveUnits="objectBoundingBox"/);
  assert.doesNotMatch(rim, /result="darker"|result="bloom"|result="wrap"/);
  assert.match(rim, /operator="arithmetic" k2="1" k3="1"/);
  const back = lightFilter("f2", { color: "#fff", rim: null, backlight: { strength: 0.6 } }, 0.55);
  assert.match(back, /result="darker"/);
  assert.match(back, /result="bloom"/);
  assert.match(back, /result="wrap"/);
});

test("light filter offsets scale with the art's shape and point away from the light", () => {
  const f = lightFilter("f", { color: "#fff", rim: { dirs: [[-1, 0.6]], strength: 1 }, backlight: null }, 0.5);
  // core: 0.6% of height across (÷ aspect 0.5 → 0.012), 0.36% down
  assert.match(f, /<feOffset in="SourceAlpha" dx="-0\.012" dy="0\.0036" result="rimc0o"\/>/);
});

test("light filter colour can be a CSS variable", () => {
  const f = lightFilter("f", { color: "var(--color-light-1)", rim: { dirs: [[1, 0.6]], strength: 1 }, backlight: null });
  assert.match(f, /style="flood-color:var\(--color-light-1\)"/);
});

test("a spotlight dims everyone else", () => {
  const s = normalize({ focus: "b", cast: [{ actorId: "a" }, { actorId: "b" }] });
  assert.match(actorVisuals(s.cast[0], s).filter, /brightness\(0\.42\)/);
  assert.doesNotMatch(actorVisuals(s.cast[1], s).filter, /brightness/);
});

test("breathing does not start in step across the cast", () => {
  const s = normalize({ cast: [{ actorId: "a", fx: { breathe: 0.6 } }, { actorId: "bcd", fx: { breathe: 0.6 } }] });
  assert.notEqual(actorVisuals(s.cast[0], s).breatheDelay, actorVisuals(s.cast[1], s).breatheDelay);
});

test("maskable art covers images, not video", () => {
  assert.deepEqual(["a.png", "a.WEBP?x=1", "a.jpg", "a.avif", "a.gif", "a.webm", "a.mp4"].map((f) => MASKABLE.test(f)),
    [true, true, true, true, true, false, false]);
});

test("the scene grade follows the backdrop color", () => {
  const s = normalize({ backdrop: { src: "bg.webp", color: [46, 69, 71] } });
  const v = stageVisuals(s);
  assert.match(v.gradeColor, /^hsl\(185 /);
  assert.equal(v.gradeOpacity, 0.38);
});

test("no backdrop color: no grade, rim falls back to Foundry's light", () => {
  const s = normalize({ scene: { rim: true } });
  const v = stageVisuals(s);
  assert.equal(v.gradeColor, null);
  assert.equal(v.rimColor, "var(--color-light-1)");
  assert.equal(actorVisuals({ ...s.cast[0], actorId: "x", img: "a.png", fx: {} }, s).grade, false);
});

test("without a backdrop the grade follows the scene image's color", () => {
  const s = normalize({ sceneColor: { src: "map.webp", color: [46, 69, 71] } });
  assert.match(stageVisuals(s).gradeColor, /^hsl\(185 /);
});

test("a backdrop's color wins over the scene's", () => {
  const s = normalize({ backdrop: { src: "bg.webp", color: [200, 40, 40] }, sceneColor: { src: "map.webp", color: [46, 69, 71] } });
  assert.match(stageVisuals(s).gradeColor, /^hsl\(0 /);
});

test("a backdrop that couldn't be sampled doesn't fall back to the scene", () => {
  const s = normalize({ backdrop: { src: "bg.webp", color: null }, sceneColor: { src: "map.webp", color: [46, 69, 71] } });
  assert.equal(stageVisuals(s).gradeColor, null);
});
