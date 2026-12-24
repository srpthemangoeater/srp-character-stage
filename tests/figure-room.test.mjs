import { test } from "node:test";
import assert from "node:assert/strict";
import { roomFor } from "../scripts/gl/figure-room.mjs";

const ASPECT = 0.7;
const room = (fx, pass, item = {}, above = 0.4) => roomFor(item, fx, pass, ASPECT, above);

test("a plain figure takes no more than its art, and nothing behind the cast", () => {
  assert.deepEqual(room({}, 1), [0, 0, 0, 0]);
  assert.equal(room({}, 0), null);
  assert.equal(room({ metal: 1, bw: 1 }, 0), null);
  assert.equal(room({}, 0, { rimL: [1, 1, 1], rb: 0.25 }), null, "a sharp rim light stays inside the art");
});

test("only what is switched on takes room, where it needs it", () => {
  const [left, top, right] = room({ echo: 0.5 }, 0);
  assert.ok(right > left && top < 0.1);
  assert.deepEqual(room({ echo: 0 , electric: 1 }, 1), room({ electric: 1 }, 1));
});

test("the beams of the backlight reach further than its haze", () => {
  const [soft, rays] = [0, 0.01].map((share) => room({}, 0, { bk: 1, rays: share }));
  assert.ok(rays.every((v, i) => v > soft[i]));
});

test("light from above goes on to the top of the stage", () => {
  assert.equal(room({ pillar: 1 }, 0, {}, 2.5)[1], 2.5);
  assert.equal(room({ pillar: 1 }, 0, {}, -0.3)[1], 0);
});

test("what moves the drawing moves its light along", () => {
  const still = room({ electric: 1 }, 1);
  const moved = room({ electric: 1, glitch: 1 }, 1);
  assert.ok(moved[0] > still[0] && moved[1] === still[1]);
});

test("dust gets its room where the wind blows, for a mirrored figure on its other side", () => {
  const dust = { exit: "dust", prog: 0.5, dir: 1 };
  const [left, , right] = room({}, 1, dust);
  assert.ok(right > left);
  const [l, , r] = room({}, 1, { ...dust, mirror: true });
  assert.deepEqual([l, r], [right, left]);
  assert.deepEqual(room({}, 1, { ...dust, prog: 0 }), [0, 0, 0, 0]);
});
