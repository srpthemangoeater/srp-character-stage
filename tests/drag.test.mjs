import { test } from "node:test";
import assert from "node:assert/strict";
import { dragPlace, DRAG_THRESHOLD } from "../scripts/drag.mjs";

test("dragging converts pixels to fractions", () => {
  assert.deepEqual(dragPlace({ x: 0.5, bottom: 0 }, 192, -108, { w: 1920, h: 1080 }), { x: 0.6, bottom: 0.1 });
});

test("the actor cannot leave the sides of the stage", () => {
  assert.equal(dragPlace({ x: 0.9, bottom: 0 }, 1000, 0, { w: 1000, h: 1000 }).x, 1);
  assert.equal(dragPlace({ x: 0.1, bottom: 0 }, -1000, 0, { w: 1000, h: 1000 }).x, 0);
});

test("dragging down pushes the feet below the stage", () => {
  assert.equal(dragPlace({ x: 0.5, bottom: 0 }, 0, 270, { w: 1920, h: 1080 }).bottom, -0.25);
});

test("a few pixels of jitter is still a click", () => {
  assert.equal(DRAG_THRESHOLD, 3);
});
