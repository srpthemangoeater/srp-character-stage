import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { bodyOf, unmix } from "../scripts/pixel/body.mjs";
import { makeClip } from "../scripts/pixel/clip.mjs";
import { STATUS, ACTIONS, ARRIVALS, EXITS, EFFECT_NAMES, FILES, effectOf, pixelSize, painted } from "../scripts/pixel/effects.mjs";
import { STATUS_FX, ACTION_KINDS, ARRIVE_KINDS, LEAVE_KINDS, isPixel } from "../scripts/fx-catalog.mjs";

const [W, H] = [60, 108];
/** Someone with a round head, a body, and a thin sword that is held up beside it. */
function art(colorAt = () => [120, 110, 100]) {
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const head = Math.hypot(x - 30, y - 22) < 10;
      const torso = y > 30 && Math.abs(x - 30) < 6 + (y - 30) * 0.12;
      const sword = x >= 50 && x < 53 && y > 2 && y < 80;
      const arm = y > 50 && y < 56 && x > 30 && x < 52;
      if (head || torso || sword || arm) rgba.set([...colorAt(x, y), 255], (y * W + x) * 4);
    }
  }
  return rgba;
}
const job = (name, more = {}) => ({ name, rgba: art(), width: W, height: H, headroom: 60, side: 1, seed: 4, ...more });
const alphaAt = (picture, x, y) => {
  if (!picture) return 0;
  const [px, py] = [x - picture.x, y - picture.y];
  return px >= 0 && py >= 0 && px < picture.w && py < picture.h ? picture.pixels[(py * picture.w + px) * 4 + 3] : 0;
};

test("the head is under the thin things that are held above it", () => {
  const body = bodyOf(art(), W, H);
  assert.ok(Math.abs(body.x + body.head.x - 30) < 1.5, `x ${body.x + body.head.x}`);
  assert.ok(Math.abs(body.y + body.head.y - 12) <= 3, `y ${body.y + body.head.y}`);
  assert.ok(body.head.w >= 14 && body.head.w <= 24, `w ${body.head.w}`);
  assert.equal(bodyOf(new Uint8ClampedArray(W * H * 4), W, H), null);
});

test("a colour mixed into the body is found again, and how much of it", () => {
  const body = bodyOf(art(), W, H);
  const at = body.mask.indexOf(1);
  const [a, b] = body.shades.map((s) => s[at]);
  const mixed = (c) => [0, 8, 16].reduce((out, shift, i) => out | (Math.round(((c >>> shift) & 255) * 0.6 + [20, 200, 90][i] * 0.4) << shift), 255 << 24) >>> 0;
  const found = unmix(mixed(a), mixed(b), a);
  assert.ok(Math.abs(found.share - 0.6) < 0.03, `${found.share}`);
  for (const [key, value] of [["r", 20], ["g", 200], ["b", 90]]) assert.ok(Math.abs(found[key] - value) < 14, `${key} ${found[key]}`);
});

test("every pixel effect of the catalog can be played, and its file is there", () => {
  assert.deepEqual(Object.keys(STATUS).sort(), [...STATUS_FX].sort());
  assert.deepEqual(Object.keys(ACTIONS), ACTION_KINDS);
  assert.deepEqual(Object.keys(ARRIVALS), ARRIVE_KINDS.filter(isPixel));
  assert.deepEqual(Object.keys(EXITS), LEAVE_KINDS.filter(isPixel));
  for (const file of FILES) assert.ok(existsSync(new URL(`../scripts/vendor/pixelfx/src/fx/${file}.js`, import.meta.url)), file);
  for (const name of EFFECT_NAMES) assert.ok(effectOf(name), name);
});

test("whole pixels, never tiny or huge", () => {
  for (const name of EFFECT_NAMES) {
    for (const height of [60, 700, 3000]) {
      const px = pixelSize(name, height);
      assert.ok(Number.isInteger(px) && px >= 2 && px <= 16, `${name} ${height}: ${px}`);
    }
  }
  assert.equal(pixelSize("arrive.poof", 3000), 9);
  assert.equal(pixelSize("arrive.poof", 60), 3);
});

test("the strongest are painted, in the order of the catalog", () => {
  assert.deepEqual(painted({ haste: 0.9, burning: 0.2, sleep: 0.5, rage: 0.6 }, 3), ["sleep", "rage", "haste"]);
  assert.deepEqual(painted({ sleep: 0.5, burning: 0 }, 3), ["sleep"]);
  assert.deepEqual(painted({ sleep: 0.5, rage: 0.6 }, 1), ["rage"]);
});

test("every effect has frames", async () => {
  for (const name of EFFECT_NAMES) {
    const clip = await makeClip(job(name));
    let seen = 0;
    for (let i = 0; i < clip.count; i++) {
      const { back, front } = clip.frame(i);
      for (const picture of [back, front]) {
        if (!picture) continue;
        seen++;
        assert.equal(picture.pixels.length, picture.w * picture.h * 4);
      }
    }
    assert.ok(seen > clip.count * 0.5, `${name}: ${seen} pictures in ${clip.count} frames`);
  }
});

/** The longest unbroken run of clearly visible pixels along the border of a frame that lies above the floor. */
function cutOff(picture, box, sky) {
  if (!picture) return 0;
  const last = { x: box.x + box.w - 1, y: box.y + box.h - 1 };
  const run = (points) => points.reduce(([now, most], [x, y]) => {
    const next = alphaAt(picture, x, y) > 90 ? now + 1 : 0;
    return [next, Math.max(most, next)];
  }, [0, 0])[1];
  const rows = Array.from({ length: box.h }, (_, i) => box.y + i);
  const columns = Array.from({ length: box.w }, (_, i) => box.x + i);
  return Math.max(run(rows.map((y) => [box.x, y])), run(rows.map((y) => [last.x, y])), sky ? 0 : run(columns.map((x) => [x, box.y])), run(columns.map((x) => [x, last.y])));
}

test("nothing is cut off at the border of its frame, but what comes from the sky, which fades out", async () => {
  const cut = [];
  for (const name of EFFECT_NAMES) {
    const clip = await makeClip(job(name, { hard: true }));
    let most = 0;
    for (let i = 0; i < clip.count; i++) {
      const { back, front } = clip.frame(i);
      most = Math.max(most, cutOff(back, clip.box, effectOf(name).sky), cutOff(front, clip.box, effectOf(name).sky));
    }
    if (most > 6) cut.push(`${name}: ${most} pixels in a row`);
  }
  assert.deepEqual(cut, []);
});

test("the body itself is never in a status or an action", async () => {
  // a body in loud colours: nothing of them may come out
  const loud = art((x, y) => ((x + y) % 2 ? [255, 0, 255] : [0, 255, 0]));
  for (const name of [...STATUS_FX.map((key) => `status.${key}`), "action.heal.0", "action.blessing.0", "action.levelUp.0"]) {
    const clip = await makeClip(job(name, { rgba: loud }));
    const quiet = await makeClip(job(name, { rgba: art((x, y) => ((x + y) % 2 ? [105, 105, 105] : [150, 150, 150])) }));
    for (let i = 0; i < clip.count; i += 3) {
      const [a, b] = [clip.frame(i), quiet.frame(i)];
      assert.deepEqual(a, b, `${name} frame ${i} depends on the hue of the art`);
    }
  }
});

test("a frozen body lets the art through", async () => {
  const clip = await makeClip(job("status.frozen"));
  const { front } = clip.frame(0);
  const alphas = [];
  for (let y = -60; y < -10; y += 5) alphas.push(alphaAt(front, 0, y));
  const usual = alphas.sort((a, b) => a - b)[5];
  assert.ok(usual > 40 && usual < 160, `${usual} of 255`);
});

test("what stands over a head moves beside it where the stage ends, and what circles it goes lower", async () => {
  const top = ({ frame }) => frame(0).front;
  const [free, tight] = [await makeClip(job("status.charmed")), await makeClip(job("status.charmed", { headroom: 0 }))];
  const [a, b] = [top(free), top(tight)];
  assert.ok(b.y > a.y && b.x > a.x, "beside");
  const left = top(await makeClip(job("status.charmed", { headroom: 0, side: -1 })));
  assert.ok(left.x < a.x);
  const ring = [top(await makeClip(job("status.stunned"))), top(await makeClip(job("status.stunned", { headroom: -8 })))];
  assert.ok(ring[1].y > ring[0].y && Math.abs(ring[1].x - ring[0].x) <= 1, "lower");
});

test("haste trails behind the figure, keeps off its face, and comes round without a jump", async () => {
  const clip = await makeClip(job("status.haste"));
  const body = bodyOf(art(), W, H);
  const chin = body.y + body.head.y + body.head.w * 1.1 - H;
  const frames = Array.from({ length: clip.count }, (_, i) => clip.frame(i));
  const behind = (side) => frames.reduce((sum, { back }) => {
    for (let y = -H; y < 0; y++) for (let x = 1; x < 60; x++) sum += alphaAt(back, side * (W / 2 + x), y);
    return sum;
  }, 0);
  assert.ok(behind(-1) > behind(1) * 4, "more to the left than to the right");
  for (const { front } of frames) assert.ok(!front || front.y > chin - 4, `${front?.y}, chin ${chin}`);
  const step = (a, b) => {
    let sum = 0;
    for (let y = -H; y < 0; y++) for (let x = -100; x < 60; x++) sum += Math.abs(alphaAt(a.back, x, y) - alphaAt(b.back, x, y));
    return sum;
  };
  const steps = frames.map((frame, i) => step(frame, frames[(i + 1) % frames.length]));
  const most = Math.max(...steps.slice(0, -1));
  assert.ok(steps.at(-1) <= most * 1.05, `${steps.at(-1)} at the seam, ${most} elsewhere`);
});
