/**
 * The frames of a pixel effect on one body. Every frame has two pictures, for behind and in front of the
 * figure, cut to what is in them. The body itself is in neither, unless the effect takes it apart.
 * Runs in the worker (see worker.mjs), in the page where there is none, and in tests.
 */
import * as core from "../vendor/pixelfx/src/core/index.js";
import { effectOf, fpsOf, lengthOf } from "./effects.mjs";
import { bodyOf, unmix, UNSEEN } from "./body.mjs";

const FINE_STEP = 1 / 30;
/** A single time through ends with a fade (s). */
const FADE = 0.3;
/** How far from its frame an effect starts to get fainter, so that nothing ends in a line; and at the upper end of what comes from above. */
const SOFT = 6;
const SOFT_SKY = 34;
/** How opaque light is that falls on nothing. */
const HAZE = 0.45;
const NO_EYES = [];

const moduleOf = ({ file, own }) => import(own ? `./own/${own}.mjs` : `../vendor/pixelfx/src/fx/${file}.js`);

/** Someone to play on; `pixels` are their colours. */
function actorOf(body, x, pixels, mask = { w: body.w, h: body.h, data: body.mask }) {
  return { mask, pixels, x, y: -body.h, w: body.w, h: body.h, k: 2, head: [0, -body.h], chest: [0, -Math.round(body.h * 0.66)], eyes: NO_EYES };
}
const DOT = { w: 1, h: 1, data: new Uint8Array(1) };

/** Where a head effect goes when the stage ends too close above the head: [x, y] to add. */
function kept(effect, head, headroom, side) {
  const lacking = (effect.above ?? 0) - headroom - head.y;
  if (lacking <= 0) return [0, 0];
  return [effect.beside ? side * Math.round(head.w * 0.5 + effect.beside) : 0, Math.ceil(lacking)];
}

/**
 * @typedef {object} ClipJob
 * @property {string} name    of the effect: see effectOf()
 * @property {Uint8ClampedArray} rgba  the art down to the floor, as wide as `width` and as tall as `height`, already mirrored
 * @property {number} width
 * @property {number} height
 * @property {number} headroom  from the upper edge of the stage to the top of the art; negative above it
 * @property {number} [left]   from the left edge of the stage to the middle of the art
 * @property {number} [right]  from there to its right edge
 * @property {-1|1} side    where there is more room beside the head
 * @property {number} seed
 * @property {boolean} [hard]  for that check: don't soften what comes near the border of the frame
 */

/** One picture of a frame: `x`, `y` from the middle of the art at the floor; the colours are multiplied by the opacity. */

/** @param {ClipJob} job @returns {Promise<{count: number, fps: number, frame: (i: number) => object}|null>} frames are asked for in their order */
export async function makeClip(job) {
  const effect = effectOf(job.name);
  const body = bodyOf(job.rgba, job.width, job.height);
  if (!effect || !body) return null;
  const mod = await moduleOf(effect);
  const { head } = body;
  const middleOfArt = job.width / 2;
  const at = Math.round(body.x + (effect.rig === "head" || effect.middle === "head" ? head.x : body.w / 2));

  const { left: toLeft = Infinity, right: toRight = Infinity, side } = job;
  const stage = { left: middleOfArt - toLeft - at, right: middleOfArt + toRight - at, top: -(job.height + job.headroom), side };
  // from the middle of the floor, as `place`
  const size = { w: body.w, h: body.h, head, headTop: head.y - body.h, headX: body.x + head.x - at, stage };
  const options = { seed: job.seed, ...effect.options?.(size) };
  if (effect.light) options.light = effect.light;
  const [dx, dy] = effect.place?.(size) ?? [0, 0];
  const [sideways, down] = effect.rig === "head" ? kept(effect, head, job.headroom + body.y, job.side) : [0, 0];

  const left = body.x - at;
  const tinted = effect.rig === "body" && effect.colors === "tint";
  let actors;
  if (effect.rig === "body") {
    const pixels = { tint: body.shades, own: [body.own], grey: [body.shades[0]], none: [new Uint32Array(body.w * body.h)] }[effect.colors];
    actors = pixels.map((colors) => actorOf(body, left, colors, effect.hollow ? DOT : undefined));
  } else {
    const wide = effect.rig === "head" ? head.w : 1;
    const tall = effect.rig === "head" ? body.h - head.y : 1;
    actors = [{ ...actorOf({ ...body, w: wide, h: tall }, -(wide >> 1), new Uint32Array(1), DOT) }];
  }
  // what is to be left out is drawn in two colours: whatever differs goes
  const variants = effect.without
    ? ["#400000", "#000040"].map((dark) => ({ actor: actors[0], ...Object.fromEntries(effect.without.map((key) => [key, mod.meta.options[key].map((c, i) => (i % 2 ? dark : dark.replace("4", "6")))])) }))
    : actors.map((actor, i) => ({ actor, ...(effect.hidden && { [effect.hidden]: UNSEEN[i] }) }));
  const seeds = [options.seed, ...(effect.copies ?? [])];
  const play = (more) => seeds.map((seed) => core.createFx(mod, { ...options, ...more, seed }));
  const versions = variants.map(play);

  const outline = effect.rig === "body" ? [-left, body.h, body.w + left, 0] : effect.rig === "head" ? [head.w / 2, body.h - head.y, head.w / 2, 0] : [0, 0, 0, 0];
  const [l, t, r, b] = effect.room.map((v, i) => Math.ceil(v + outline[i]));
  const [w, h] = [l + r, t + b];
  const frames = versions.map(() => core.createFrame(w, h, -l, -t));

  const fps = fpsOf(job.name);
  const loop = mod.meta.loop && effect.until === undefined;
  const from = effect.from ?? 0;
  const seconds = loop ? mod.meta.duration : lengthOf({ from, until: effect.until ?? mod.meta.duration });
  const count = Math.round(seconds * fps);
  const all = versions.flat();
  const forward = (dt) => all.forEach((fx) => fx.update(dt));
  for (let passed = 0; passed < from - 1e-6; passed += FINE_STEP) forward(Math.min(FINE_STEP, from - passed));

  const strength = effect.strength ?? 1;
  const inBody = (x, y) => {
    const [bx, by] = [x - left, y + body.h];
    return bx >= 0 && by >= 0 && bx < body.w && by < body.h && body.mask[by * body.w + bx] ? by * body.w + bx : -1;
  };
  // the stage ends here: what comes from above goes on behind that
  const skyIsSeen = effect.sky && -t + dy + down > -(body.h + job.headroom + body.y);

  /** How much is left of a pixel near the border of the frame. */
  const softness = (x, y) => {
    if (job.hard) return 1;
    const near = Math.min(x, w - 1 - x, h - 1 - y) / SOFT;
    return Math.max(0, Math.min(1, near, y / (skyIsSeen ? SOFT_SKY : SOFT)));
  };

  function picture(layer, fade) {
    versions.forEach((copies, n) => {
      core.clearFrame(frames[n]);
      copies.forEach((fx) => fx.draw(frames[n], layer));
    });
    const { color, light } = frames[0];
    const other = versions.length > 1 ? frames[1].color : null;
    const out = new Uint8ClampedArray(w * h * 4);
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let i = 0; i < color.length; i++) {
      const c = color[i];
      const glow = light[i] & 0xffffff;
      if (!c && !glow) continue;
      const x = i % w;
      const y = (i - x) / w;
      let a = (c >>> 24) / 255;
      let [cr, cg, cb] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
      if (other && c !== other[i]) {
        const inside = tinted ? inBody(x - l, y - t) : -1;
        if (inside < 0) a = 0;
        else {
          const added = unmix(c, other[i], actors[0].pixels[inside]);
          a *= (1 - added.share) * strength;
          [cr, cg, cb] = [added.r, added.g, added.b];
        }
      }
      const [lr, lg, lb] = [glow & 255, (glow >>> 8) & 255, (glow >>> 16) & 255];
      const k = softness(x, y) * fade;
      const alpha = (a + (1 - a) * (Math.max(lr, lg, lb) / 255) * HAZE) * k * 255;
      if (alpha < 1) continue;
      const to = i * 4;
      out[to] = (cr * a + lr) * k;
      out[to + 1] = (cg * a + lg) * k;
      out[to + 2] = (cb * a + lb) * k;
      out[to + 3] = alpha;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    const [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1];
    const cut = new Uint8Array(cw * ch * 4);
    for (let y = 0; y < ch; y++) cut.set(out.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + cw) * 4), y * cw * 4);
    return { x: x0 - l + at - middleOfArt + dx + sideways, y: y0 - t + dy + down, w: cw, h: ch, pixels: cut };
  }

  let next = 0;
  return {
    count, fps, loop,
    /** Where the frames are, in the coordinates of their pictures: for the check that nothing is cut off. */
    box: { x: -l + at - middleOfArt + dx + sideways, y: -t + dy + down, w, h },
    frame(i) {
      for (; next < i; next++) forward(1 / fps);
      const fade = loop || effect.abrupt ? 1 : Math.min(1, (count - i) / (FADE * fps));
      return { back: picture("back", fade), front: picture("front", fade) };
    }
  };
}
