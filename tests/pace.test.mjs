import { test } from "node:test";
import assert from "node:assert/strict";
import { Pace } from "../scripts/pace.mjs";

const run = (gaps, pace = new Pace()) => gaps.map((ms) => pace.add(ms)).filter((usual) => usual !== null);
const times = (n, ms) => Array(n).fill(ms);

test("after five seconds it tells the usual time between two frames, and starts again", () => {
  assert.deepEqual(run(times(49, 100)), []);
  assert.deepEqual(run(times(100, 100)), [100, 100]);
  assert.deepEqual(run(times(4, 1500)), [1500]);
});

test("hiccups don't count", () => {
  assert.ok(run(Array(60).fill([...times(9, 34), 300]).flat()).every((usual) => usual === 34));
});

test("a pause starts the count again", () => {
  assert.deepEqual(run([...times(40, 100), 4000, ...times(40, 100)]), []);
  const pace = new Pace();
  assert.deepEqual(run(times(40, 100), pace), []);
  pace.rest();
  assert.deepEqual(run(times(40, 100), pace), []);
});
