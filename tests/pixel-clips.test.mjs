import { test } from "node:test";
import assert from "node:assert/strict";
import { ClipShelf } from "../scripts/pixel/clips.mjs";
import { PixelCast } from "../scripts/pixel/cast.mjs";
import { Easing } from "../scripts/easing.mjs";
import { canvasBox } from "../scripts/pixel/dom-pixels.mjs";


/** A worker that gives a clip its frames when told to. */
class Slow {
  jobs = [];
  dropped = [];
  postMessage({ id, job, drop }) {
    if (drop) this.dropped.push(id);
    else this.jobs.push({ id, job });
  }
  send(id, megabytes) {
    const pixels = { length: megabytes * 1024 * 1024 };
    this.onmessage({ data: { id, count: 1, fps: 15, loop: true, frame: { back: null, front: { pixels } } } });
  }
}

test("a full shelf lets go of what wasn't used for longest, never of what was just asked for", (t) => {
  let now = 10000;
  t.mock.method(performance, "now", () => now);
  const worker = new Slow();
  const shelf = new ClipShelf(() => worker);
  const first = shelf.get("first", () => ({}));
  worker.send(1, 40);
  now += 100;
  shelf.get("second", () => ({}));
  worker.send(2, 40);
  now += 5000;
  const third = shelf.get("third", () => ({}));
  assert.deepEqual(worker.dropped, [], "the one that is still to be drawn stays");
  assert.equal(shelf.bytes, 40 * 1024 * 1024);
  worker.send(3, 1);
  assert.equal(third.frames.length, 1);
  assert.notEqual(shelf.get("first", () => ({})), first, "the oldest had gone");
  assert.equal(worker.jobs.length, 4);
});

test("what can't be played is over at once", () => {
  const clip = new ClipShelf(() => new Slow()).get("nothing", () => false);
  assert.ok(clip.ready && clip.failed && clip.complete);
});

test("a clip whose art isn't there yet is asked for again, and nothing of it is kept", () => {
  const worker = new Slow();
  const shelf = new ClipShelf(() => worker);
  const early = shelf.get("burning", () => null);
  assert.ok(!early.ready && !early.failed && !early.complete);
  assert.equal(early.at(0), null);
  const late = shelf.get("burning", () => ({}));
  worker.send(1, 1);
  assert.ok(late.ready && !late.failed);
});

test("a status and an action that were asked for before the art was there come with it", () => {
  const worker = new Slow();
  let art = null;
  const cast = new PixelCast({ easing: new Easing(), pixelsOf: () => art, shelf: new ClipShelf(() => worker) });
  cast.size(1920, 1080, 1);
  const who = { id: "a", src: "a.webp", place: { x: 0.5, size: 0.75, bottom: 0 }, mirror: false, status: { burning: 1 }, here: true, there: 1 };
  let now = 0;
  const step = () => cast.step(who, { now: (now += 0.03), dt: 0.03, light: false, still: false, others: 1 }).layers.length;
  cast.act("heal", who, now);
  step();
  assert.equal(worker.jobs.length, 0);
  art = { rgba: new Uint8ClampedArray(4), width: 1, height: 1 };
  step();
  assert.deepEqual(worker.jobs.map(({ job }) => job.name).sort(), ["action.heal.0", "status.burning"]);
  for (const { id } of worker.jobs) worker.send(id, 1);
  step();
  step();
  assert.deepEqual(cast.playing.map(({ name }) => name).sort(), ["action.heal.0", "status.burning"]);
});

test("frames that come in are let go of as well when there are too many, and once more after the stage has closed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 10000;
  t.mock.method(performance, "now", () => now);
  const worker = new Slow();
  const shelf = new ClipShelf(() => worker);
  for (const key of ["one", "two"]) shelf.get(key, () => ({}));
  worker.send(1, 40);
  now += 5000;
  worker.send(2, 40);
  assert.equal(shelf.bytes, 40 * 1024 * 1024, "the older one has gone");
  shelf.get("three", () => ({}));
  worker.send(3, 10);
  shelf.rest();
  assert.equal(shelf.bytes, 10 * 1024 * 1024, "still in use a moment ago");
  now += 2100;
  t.mock.timers.tick(2100);
  assert.equal(shelf.bytes, 0);
});

test("a worker that falls silent is replaced", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const worker = Object.assign(new Slow(), { terminate() { this.gone = true; } });
  const shelf = new ClipShelf(() => worker);
  const pass = (ms) => { now += ms; t.mock.timers.tick(ms); };
  shelf.get("first", () => ({}));
  pass(6000);
  worker.send(1, 1);
  pass(20000);
  assert.ok(!worker.gone, "it had nothing to do");
  shelf.get("second", () => ({}));
  pass(6000);
  assert.ok(!worker.gone);
  pass(6000);
  assert.ok(worker.gone);
});

/** An outline without anything solid, on which the vendored "Poisoned" throws. */
const thin = () => {
  const rgba = new Uint8ClampedArray(40 * 60 * 4);
  for (let y = 0; y < 60; y++) rgba[(y * 40 + (y % 38)) * 4 + 3] = 255;
  return { rgba, width: 40, height: 60, headroom: 9, side: 1, seed: 4 };
};
const solid = () => ({ ...thin(), rgba: new Uint8ClampedArray(40 * 60 * 4).fill(255) });
const settled = async (truth) => {
  for (let i = 0; i < 400 && !truth(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(truth());
};

test("an effect that throws while it is drawn stops only itself, on the page", async (t) => {
  t.mock.method(console, "warn", () => {});
  const shelf = new ClipShelf(() => { throw new Error("no workers here"); });
  const bad = shelf.get("bad", () => ({ name: "status.poisoned", ...thin() }));
  await settled(() => bad.failed);
  assert.equal(bad.at(0), null);
  const good = shelf.get("good", () => ({ name: "status.haste", ...solid() }));
  await settled(() => good.complete);
  assert.ok(!good.failed);
});

test("and in the worker", async () => {
  const said = [];
  globalThis.postMessage = (data) => said.push(data);
  globalThis.onmessage = null;
  await import("../scripts/pixel/worker.mjs");
  await globalThis.onmessage({ data: { id: 1, job: { name: "status.poisoned", ...thin() } } });
  await settled(() => said.some(({ id, error }) => id === 1 && error));
  await globalThis.onmessage({ data: { id: 2, job: { name: "status.haste", ...solid() } } });
  await settled(() => said.filter(({ id }) => id === 2).length === 24);
  delete globalThis.postMessage;
  delete globalThis.onmessage;
});

test("without WebGL the canvas of a close-up is no larger than the stage, nor than there is use for", () => {
  const stage = { w: 3840, h: 2160 };
  const near = canvasBox({ x: 1900, y: 4400, h: 5600 }, stage, 20);
  assert.ok(near.left >= 0 && near.top >= 0 && near.left + near.w <= stage.w && near.top + near.h <= stage.h);
  assert.ok(near.w * near.scale <= 1600 && near.h * near.scale <= 1600);
  assert.equal((20 * near.scale) % 1, 0, "a pixel of the effect stays whole");
  const small = canvasBox({ x: 700, y: 760, h: 300 }, { w: 1366, h: 768 }, 3);
  assert.deepEqual([small.scale, small.w], [1, 780]);
  assert.equal(canvasBox({ x: -9000, y: 760, h: 300 }, { w: 1366, h: 768 }, 3), null);
});
