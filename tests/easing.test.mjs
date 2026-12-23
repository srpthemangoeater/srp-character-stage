import { test } from "node:test";
import assert from "node:assert/strict";
import { Easing } from "../scripts/easing.mjs";
import { SECONDS } from "../scripts/tempo.mjs";

const DT = 1 / 30;
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test("a fade answers at once, takes its time and never pops", () => {
  for (const [on, seconds] of [[true, SECONDS.effectIn], [false, SECONDS.effectOut]]) {
    const e = new Easing();
    const start = e.fade("a", !on, DT);
    let last = start;
    const levels = [];
    for (let i = 0; i < 20; i++) {
      const level = e.fade("a", on, DT);
      assert.equal(e.level("a"), level);
      assert.ok(Math.abs(level - last) <= 0.25);
      levels.push(Math.abs(level - start));
      last = level;
    }
    assert.ok(levels[2] >= 0.33, `${levels[2]} after 100 ms`);
    assert.equal(levels.findIndex((v) => v === 1), Math.ceil(seconds / DT - 1e-6) - 1);
  }
  assert.equal(new Easing().fade("on at first sight", true, DT), 1);
});

test("a fade turned round half-way goes on from where it is", () => {
  const e = new Easing();
  let last = e.fade("a", false, DT);
  for (let i = 0; i < 60; i++) {
    const on = i < 4 || (i > 7 && i < 9) || i > 20;
    const level = e.fade("a", on, DT);
    assert.ok(Math.abs(level - last) <= 0.25 && (on ? level >= last : level <= last), `frame ${i}`);
    last = level;
  }
  assert.equal(last, 1);
});

test("a change of its time half-way moves nothing", () => {
  const e = new Easing();
  e.fade("a", true, DT);
  const before = e.fade("a", false, 0.1, 1, 1);
  assert.equal(e.fade("a", false, 0, 1, 0.1), before);
});

test("glide follows numbers and lists without overshooting", () => {
  const e = new Easing();
  assert.equal(e.glide("n", 2, DT), 2);
  assert.deepEqual(e.glide("c", [0, 1, 0], DT), [0, 1, 0]);
  let last = 2;
  for (let i = 0; i < 90; i++) {
    const v = e.glide("n", 5, DT, 3);
    assert.ok(v > last && v < 5 && v - last <= 3 * (1 - Math.exp(-DT * 3)) + 1e-9);
    last = v;
  }
  near(e.glide("c", [1, 0, 0], DT, 3)[0], 1 - Math.exp(-DT * 3));
});

test("an endless rate follows at once, even in a frame without time", () => {
  const e = new Easing();
  e.glide("n", 1, DT);
  assert.equal(e.glide("n", 4, 0, Infinity), 4);
});

test("cut is instant", () => {
  const e = new Easing();
  e.fade("a", false, DT);
  e.glide("n", 1, DT);
  e.cut = true;
  assert.equal(e.fade("a", true, DT), 1);
  assert.equal(e.glide("n", 9, DT), 9);
  e.cut = false;
  assert.equal(e.glide("n", 9, DT), 9);
});

test("drop forgets by prefix", () => {
  const e = new Easing();
  e.glide("fig:a:x", 1, DT);
  e.glide("fig:ab:x", 1, DT);
  e.fade("fig:a:f", false, DT);
  e.drop("fig:a:");
  assert.ok(!e.has("fig:a:x") && !e.has("fig:a:f") && e.has("fig:ab:x"));
  assert.equal(e.glide("fig:a:x", 7, DT), 7);
});
