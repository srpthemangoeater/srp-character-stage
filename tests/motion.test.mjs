/** Whether the stage moves: the computer's answer, and the person's own. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Motion } from "../scripts/motion.mjs";

const media = (matches) => ({ matches, tell: null, addEventListener(type, fn) { this.tell = fn; } });

test("usually as the computer asks", () => {
  assert.equal(new Motion(media(true)).matches, true);
  assert.equal(new Motion(media(false)).matches, false);
  assert.equal(new Motion(null).matches, false);
});

test("a choice wins over the computer, and an unknown one is none", () => {
  const motion = new Motion(media(true));
  motion.picked = "always";
  assert.deepEqual([motion.matches, motion.asked], [false, true]);
  motion.picked = "nonsense";
  assert.deepEqual([motion.picked, motion.matches], ["auto", true]);
  const moving = new Motion(media(false));
  moving.picked = "still";
  assert.equal(moving.matches, true);
});

test("both changes are told", () => {
  const m = media(false);
  const motion = new Motion(m);
  let told = 0;
  motion.addEventListener("change", () => told++);
  motion.picked = "still";
  m.tell();
  assert.equal(told, 2);
});
