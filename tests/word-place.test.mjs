import { test } from "node:test";
import assert from "node:assert/strict";
import { placeWord, wordSize, faceOf } from "../scripts/pixel/word-place.mjs";
import { gridOf } from "../scripts/pixel/grid.mjs";
import { makeClip } from "../scripts/pixel/clip.mjs";
import { effectOf } from "../scripts/pixel/effects.mjs";
import { bodyOf } from "../scripts/pixel/body.mjs";
import { framed, FRAMES } from "../scripts/layout.mjs";

const WORD = "LEVEL UP!";
const NAME = "action.levelUp.1";
const OPEN = { left: -400, right: 400, top: -300, side: 1 };
const boxOf = ({ x, y, k, lines }) => {
  const { w, h } = wordSize(lines, k);
  return { left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 };
};
const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test("the word stands over a head with room above it, large and in one line", () => {
  const head = { x: 5, y: -150, w: 40 };
  const place = placeWord(WORD, head, OPEN);
  assert.deepEqual([place.k, place.lines, place.x], [2, [WORD], 5]);
  assert.ok(boxOf(place).bottom <= head.y);
});

test("where the stage ends it goes over the hair, then beside the head, and never over the edge or the face", () => {
  for (const y of [-330, -315, -300, -290, -200]) {
    for (const w of [16, 40, 90, 140]) {
      for (const x of [-390, -300, 0, 250, 395]) {
        const head = { x, y, w };
        const box = boxOf(placeWord(WORD, head, { ...OPEN, side: x > 0 ? -1 : 1 }));
        const where = JSON.stringify({ head, box });
        assert.ok(box.left >= OPEN.left && box.right <= OPEN.right && box.top >= OPEN.top, `off the stage ${where}`);
        assert.ok(!meet(box, faceOf(head)), `over the face ${where}`);
      }
    }
  }
});

test("on a narrow stage it is smaller, but whole", () => {
  const box = boxOf(placeWord(WORD, { x: 0, y: -60, w: 14 }, { left: -21, right: 21, top: -66, side: 1 }));
  assert.ok(box.left >= -21 && box.right <= 21 && box.top >= -66);
});

/** Someone with a round head on a body, in as many rows as asked for; `lean`: the head is that much to one side. */
function figure(rows, floor, lean) {
  const width = Math.round(rows * 0.5);
  const rgba = new Uint8ClampedArray(width * floor * 4);
  for (let y = 0; y < floor; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / rows - 0.25, y / rows];
      if (Math.hypot(u - lean, v - 0.11) < 0.09 || (v > 0.18 && Math.abs(u) < 0.1 + v * 0.1)) rgba.set([120, 110, 100, 255], (y * width + x) * 4);
    }
  }
  return { rgba, width, height: floor };
}

test("LEVEL UP! is whole on the stage and off the face in every framing, raised, mirrored and at the edges", async () => {
  const places = [...Object.values(FRAMES).map(framed), { size: 0.75, bottom: 0 }, { size: 0.44, bottom: 0.1 }, { size: 0.75, bottom: 0.25 }, { size: 0.9, bottom: 0.2 }, { size: 1.7, bottom: -0.55 }];
  for (const stage of [{ w: 1920, h: 1080 }, { w: 1366, h: 768 }, { w: 800, h: 900 }, { w: 1920, h: 1080, bar: 0.12 }]) {
    for (const place of places) {
      for (const x of [0.06, 0.3, 0.5, 0.94]) {
        for (const lean of [0.03, -0.03]) {
          const grid = gridOf(NAME, { ...place, x }, stage, 1);
          const art = figure(grid.rows, grid.floor, lean);
          const clip = await makeClip({ name: NAME, ...art, ...grid, seed: 4 });
          const body = bodyOf(art.rgba, art.width, art.height);
          const face = faceOf({ ...body.head, x: body.x + body.head.x - art.width / 2, y: body.y + body.head.y - grid.floor });
          const where = JSON.stringify({ stage, place, x, lean });
          // when all letters stand, and nothing else is as dark as their rim
          let picture;
          for (let i = 0; i <= 36; i++) picture = clip.frame(i).front;
          let rim = 0;
          for (let i = 0; i < picture.w * picture.h; i++) {
            const [r, g, b, a] = picture.pixels.subarray(i * 4, i * 4 + 4);
            if (a < 255 || r > 100 || b > 90) continue;
            rim++;
            const [px, py] = [picture.x + (i % picture.w), picture.y + Math.floor(i / picture.w)];
            assert.ok(px >= -grid.left && px < grid.right && py >= -grid.floor - grid.headroom, `off the stage: ${where}`);
            assert.ok(px + 1 <= face.left || px >= face.right || py + 1 <= face.top || py >= face.bottom, `on the face: ${where}`);
          }
          assert.ok(rim > 60, `${rim} dark pixels: ${where}`);
        }
      }
    }
  }
});

test("its letters are never mirrored", () => {
  const { sided, turned } = effectOf(NAME);
  assert.ok(!sided && !turned);
});
