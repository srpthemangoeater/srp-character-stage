import { test } from "node:test";
import assert from "node:assert/strict";
import { Easing } from "../scripts/easing.mjs";
import { SECONDS } from "../scripts/tempo.mjs";
import { SceneEasing } from "../scripts/scene-frame.mjs";
import { WetCast, rainReachesCast } from "../scripts/wet-cast.mjs";
import { dropsOn, isWet } from "../scripts/gl/figure-rain.mjs";
import { defaultStage, patchScene } from "../scripts/state.mjs";

const DT = 1 / 30;
const sceneOf = (patch = {}) => patchScene(defaultStage(), patch).scene;
const raining = (opt = {}, more = {}) => sceneOf({ fx: { rain: 0.6 }, opt: { rain: opt }, ...more });

function runner() {
  const easing = new Easing();
  const scenes = new SceneEasing(easing);
  const wet = new WetCast(easing);
  return (seconds, scene, view = {}, see = () => {}) => {
    let now;
    for (let i = 0; i < Math.max(1, Math.round(seconds / DT)); i++) {
      const frame = scenes.step(scene, { dt: DT, aspect: 16 / 9, wetGlass: true, figures: [] });
      now = wet.step(scene, frame, { dt: DT, picture: true, light: false, still: false, ...view });
      see(now);
    }
    return now;
  };
}

test("rain reaches the characters when it falls in front of them and no window is between", () => {
  assert.equal(rainReachesCast(sceneOf(), true), false);
  assert.equal(rainReachesCast(raining(), true), true, "a stage saved before there was a choice");
  assert.equal(rainReachesCast(raining({}, { at: { rain: "front" } }), true), true);
  assert.equal(rainReachesCast(raining({}, { at: { rain: "behind" } }), true), false);
  assert.equal(rainReachesCast(raining({ g: true }), true), false);
  assert.equal(rainReachesCast(raining({ g: true, gf: true }, { at: { rain: "behind" } }), true), true);
  assert.equal(rainReachesCast(raining({ g: true }), false), true, "without a backdrop there is no window");
});

test("dry characters cost nothing", () => {
  assert.equal(runner()(0.1, sceneOf()), null);
  assert.equal(runner()(0.1, raining({ dry: true })), null);
  assert.equal(runner()(0.1, raining({ soak: 0 })), null);
  assert.equal(runner()(0.1, raining({}, { at: { rain: "behind" } })), null);
});

test("drops come at once, wet cloth a little later, and it dries slowly", () => {
  const run = runner();
  run(0.1, sceneOf());
  const soon = run(SECONDS.effectIn, raining());
  const later = run(3, raining());
  assert.ok(Math.abs(soon.show - later.show) < 1e-6, `${soon.show} of ${later.show}`);
  assert.ok(soon.look < later.look * 0.8 && soon.look > 0);
  let last = later;
  const step = (now) => {
    if (!now) return;
    assert.ok(last.look - now.look < 0.05 && last.show - now.show < 0.2);
    last = now;
  };
  const after = run(1, sceneOf(), {}, step);
  assert.equal(after.show, 0);
  assert.ok(after.look > 0.1);
  assert.equal(run(SECONDS.dry, sceneOf(), {}, step), null);
});

test("while the shaders are still being built nobody is wet, and then they get wet softly", () => {
  const run = runner();
  assert.equal(run(1, raining(), { ready: false }), null);
  const first = run(DT * 2, raining());
  assert.ok(!first || (first.look < 0.1 && first.show < 0.4));
  assert.ok(run(2, raining()).look > 0.3);
});

test("switched off by the GM they are dry at once, not slowly", () => {
  const run = runner();
  run(3, raining());
  assert.equal(run(SECONDS.effectOut + 0.1, raining({ dry: true })), null);
});

test("amount, wind, speed and size follow the rain", () => {
  const at = (scene) => runner()(1, scene);
  const [little, much] = [at(sceneOf({ fx: { rain: 0.2 } })), at(sceneOf({ fx: { rain: 1 } }))];
  assert.ok(little.hit < much.hit && little.run < much.run && little.look < much.look);
  assert.ok(at(raining({}, { wind: 1 })).slant > 0 && at(raining({}, { wind: -1 })).slant < 0);
  assert.equal(at(raining({}, { wind: 0 })).slant, 0);
  assert.ok(at(raining({ p: [0.5, 1] })).size > at(raining({ p: [0.5, 0] })).size);
  assert.ok(at(raining({ p: [1, 0.5] })).clock > at(raining({ p: [0, 0.5] })).clock);
  assert.ok(at(raining({ soak: 1 })).look > at(raining({ soak: 0.3 })).look);
});

test("light quality bends nothing; still pictures have no drops", () => {
  assert.equal(runner()(0.1, raining(), { light: true }).bend, 0);
  const still = runner()(0.1, raining(), { still: true });
  assert.equal(still.show, 0);
  assert.ok(still.look > 0);
});

test("drops show on bodies only, and go with whoever goes", () => {
  const wet = runner()(1, raining());
  assert.ok(isWet(wet) && !isWet(null));
  assert.equal(dropsOn({}, {}), 0);
  assert.equal(dropsOn({ wet }, {}), 1);
  for (const key of ["holo", "print", "heat"]) assert.equal(dropsOn({ wet }, { [key]: 1 }), 0);
  assert.equal(dropsOn({ wet }, { metal: 1, silhouette: 1 }), 1);
  assert.ok(dropsOn({ wet, prog: 0.3 }, {}) < 1);
  assert.equal(dropsOn({ wet, prog: 0.9 }, {}), 0);
  assert.equal(dropsOn({ wet, op: 0 }, {}), 0);
});
