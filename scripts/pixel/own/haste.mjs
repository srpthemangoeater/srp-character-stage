/**
 * Haste: pictures of the figure stay behind and fade, streaks of wind sweep past along its outline and fly
 * off, dust is kicked up at the feet. The figure faces right and so everything trails to the left. Made for
 * painted figures: the "Haste" of pixelfx cuts its pictures into rows, which reads as scan lines when they are large.
 */
import { clamp, cycle, fit, fract, hex, luma } from "../../vendor/pixelfx/src/core/index.js";
import { shape, travel } from "../../vendor/pixelfx/src/fx/status/_lib.js";

const D = 1.2;
export const meta = {
  name: "Haste",
  size: [170, 140],
  origin: [100, 126],
  duration: D,
  loop: true,
  actor: 2,
  options: {
    palette: ["#2f4bb8", "#4a7df0", "#5eb0ff", "#a3dcff", "#ccf6ff", "#ffffff"],
    dust: "#b9cbe6",
    /** What crosses the figure stays below the face: a share of the body's height. */
    below: 0.3,
    seed: 4
  }
};

/** Height of a body the lengths here are meant for. */
const USUAL = 108;
const GHOSTS = 3;
/** How far a picture falls behind. */
const BEHIND = 46;
/** Where streaks pass, as shares of the height, in an order that jumps up and down; `front`: across the figure. */
const HEIGHTS = [0.12, 0.66, 0.36, 0.88, 0.24, 0.52, 0.04, 0.77, 0.44, 0.94];
const FRONT = [0.2, 0.62];

const known = new WeakMap();
/** The figure in three tones, 0 dark to 2 light: [x, y, tone] of every pixel. */
function tonesOf(a) {
  let tones = known.get(a.mask);
  if (!tones) {
    tones = shape(a).body.map(([x, y]) => {
      const light = luma(a.pixels[y * a.w + x]);
      return [x, y, light < 0.34 ? 0 : light < 0.62 ? 1 : 2];
    });
    known.set(a.mask, tones);
  }
  return tones;
}

const behind = (u, k) => Math.round(BEHIND * k * (1 - (1 - u) ** 1.7));

/**
 * One picture that stays behind, older with `u` from 0 to 1. The figure and the pictures that are nearer to
 * it (`nearer`: how far each has fallen behind) cover it, so that every outline can be told.
 */
function ghost(p, C, a, u, k, nearer) {
  const S = shape(a);
  const dx = behind(u, k);
  const alpha = Math.min(1, u * 8) * (1 - u) ** 1.1;
  if (!dx || alpha < 0.03) return;
  for (const [x, y, tone] of tonesOf(a)) {
    if (S.on(x - dx, y) || nearer.some((other) => S.on(x - dx + other, y))) continue;
    // light catches the edge that is left behind
    const edge = !S.on(x - 1, y) || !S.on(x, y - 1);
    p.blend(a.x + x - dx, a.y + y, edge ? C[4] : C[tone + 1], alpha * (edge ? 1 : 0.66));
  }
}

/**
 * A streak from `from` to `to`, bent away from a straight line by `bend`: a slim spindle, thickest a third
 * behind its head. `s`: where its head is, 0-1 on the way there, and further while the tail follows.
 */
function streak(p, C, { from, to, y, bend, length, thick }, s, alpha) {
  const way = Math.abs(to - from);
  const head = s * (way + length);
  for (let d = 0; d < length; d++) {
    const at = head - d;
    if (at < 0 || at > way) continue;
    const u = d / length;
    const x = from + Math.sign(to - from) * at;
    const top = Math.round(y - bend * Math.sin((Math.PI * at) / way) ** 2);
    const wide = Math.max(1, Math.round(thick * Math.min(1, u * 3.4) * Math.min(1, (1 - u) * 1.6)));
    // it comes and goes softly, wherever it starts and ends
    const a = alpha * Math.min(1, (1 - u) * 1.8) * Math.min(1, at / 12, (way - at) / 12);
    for (let i = 0; i < wide; i++) p.blend(x, top + i - (wide >> 1), wide > 2 && i === wide - 1 ? C[3] : u < 0.3 ? C[5] : u < 0.7 ? C[4] : C[3], a);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 6);
  const a = o.actor;
  const S = shape(a);
  const k = S.h / USUAL;
  // the oldest is the furthest away
  const ages = Array.from({ length: GHOSTS }, (_, i) => fract(t / D + i / GHOSTS)).sort((x, y) => y - x);
  ages.forEach((u, i) => ghost(p, C, a, u, k, ages.slice(i + 1).map((other) => behind(other, k))));
  cycle(t, D, HEIGHTS.length, o.seed + 7, (r) => r.range(0.4, 0.55), (age, life, r, i) => {
    // some come from the front, more fly off its back
    const row = Math.round(clamp(HEIGHTS[i] + r.range(-0.03, 0.03)) * (S.h - 1));
    const [l, right] = S.rows[row][0] < 0 ? [0, a.w - 1] : S.rows[row];
    streak(p, C, {
      from: a.x + (i % 3 ? l + (right - l) * 0.4 : right + 24 * k), to: a.x + l - r.range(54, 66) * k, y: a.y + row,
      bend: r.range(3, 7) * k, length: r.range(44, 64) * k, thick: (i % 3 ? 2 : 3) * k
    }, age / life, 1);
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 6);
  const a = o.actor;
  const S = shape(a);
  const k = S.h / USUAL;
  cycle(t, D, FRONT.length, o.seed + 3, 0.42, (age, life, r, i) => {
    const row = Math.round(S.h * (o.below + (1 - o.below) * FRONT[i]));
    const [l, right] = S.rows[row];
    streak(p, C, { from: a.x + l + (right - l) * 0.55, to: a.x + l - 50 * k, y: a.y + row, bend: -2 * k, length: 34 * k, thick: 2 * k }, age / life, 0.85);
  });
  // dust from the heels: small puffs that roll away, and grit
  const dust = hex(o.dust);
  const [l, right] = S.rows[S.h - 1];
  const heel = (share) => a.x + l + (right - l) * share;
  cycle(t, D, 7, o.seed + 5, (r) => r.range(0.45, 0.7), (age, life, r, i) => {
    const u = age / life;
    const x = heel(i % 2 ? 0.05 : 0.5) - travel(r.range(60, 110) * k, 0, 4, age);
    const y = -1 - travel(r.range(10, 26) * k, 0, 4, age);
    const size = r.range(1.8, 3.4) * k * (0.6 + u);
    const alpha = Math.min(1, u * 8) * (1 - u) ** 1.1;
    p.disc(x, y, size, dust, alpha * 0.6);
    p.disc(x - size * 0.2, y - size * 0.3, size * 0.55, C[5], alpha * 0.55);
  });
  cycle(t, D, 8, o.seed + 6, (r) => r.range(0.25, 0.4), (age, life, r, i) => {
    const y = -1 - r.range(40, 75) * k * age + 170 * k * age * age;
    if (y < 0) p.blend(heel(i % 2 ? 0.1 : 0.55) - r.range(50, 100) * k * age, y, i % 3 ? C[4] : C[5], 1 - (age / life) ** 3);
  });
}
