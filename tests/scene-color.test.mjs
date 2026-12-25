import { test } from "node:test";
import assert from "node:assert/strict";
import { SceneColorSync } from "../scripts/scene-color.mjs";

const later = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function setup() {
  const jobs = {}, saved = [], env = { src: "a", stage: {} };
  const sync = new SceneColorSync({
    source: () => env.src, stage: () => env.stage, mayRun: () => true,
    sample: (src) => (jobs[src] = later()).promise,
    save: (src, color) => { saved.push([src, color]); env.stage = { sceneColor: src ? { src, color } : null }; }
  });
  return { jobs, saved, env, sync };
}
const settle = () => new Promise((r) => setImmediate(r));

test("a scene opened while another is being sampled is sampled next", async () => {
  const { jobs, saved, env, sync } = setup();
  sync.run();
  env.src = "b";
  sync.run();
  assert.equal(jobs.b, undefined);
  jobs.a.resolve("#aaa");
  await settle();
  assert.deepEqual(saved, []);
  jobs.b.resolve("#bbb");
  await settle();
  assert.deepEqual(saved, [["b", "#bbb"]]);
});

test("the same scene is sampled once", async () => {
  const { jobs, saved, sync } = setup();
  sync.run();
  jobs.a.resolve("#aaa");
  await settle();
  sync.run();
  assert.deepEqual([Object.keys(jobs), saved], [["a"], [["a", "#aaa"]]]);
});
