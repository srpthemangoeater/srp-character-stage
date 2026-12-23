import { test } from "node:test";
import assert from "node:assert/strict";
import { slotX, autoSize, framed, FRAMES, resized, placeOf } from "../scripts/layout.mjs";

test("slots spread across the usable 81.25%", () => {
  assert.equal(slotX(0, 1), 0.40625);
  assert.deepEqual([0, 1, 2].map((i) => slotX(i, 3)), [0.203125, 0.40625, 0.609375]);
});

test("auto size steps down with the cast", () => {
  assert.deepEqual([3, 4, 5, 6, 11].map(autoSize), [0.75, 0.68, 0.62, 0.55, 0.55]);
});

test("half framing keeps the head 2.2% from the top", () => {
  assert.deepEqual(framed(FRAMES.half), { size: 1.667, bottom: -0.689 });
});

test("full framing stands on the floor", () => {
  assert.deepEqual(framed(FRAMES.full), { size: 0.933, bottom: 0 });
});

test("resizing keeps the top edge", () => {
  const r = resized({ size: 0.933, bottom: 0 }, 1.5);
  assert.ok(Math.abs(1 - r.bottom - r.size - (1 - 0 - 0.933)) < 1e-9);
});

test("resizing clamps to the slider range", () => {
  assert.equal(resized({ size: 1, bottom: 0 }, 9).size, 2.89);
});

test("placement is fractional, so it does not depend on screen size", () => {
  const p = placeOf({ x: 0.5, size: 1, bottom: -0.1 }, 0, 1);
  assert.deepEqual(p, { x: 0.5, size: 1, bottom: -0.1 });
});

test("unplaced actors fall back to auto slot and size", () => {
  assert.deepEqual(placeOf({ x: null, size: null, bottom: null }, 1, 3), { x: 0.40625, size: 0.75, bottom: 0 });
});
