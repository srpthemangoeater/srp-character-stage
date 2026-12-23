/**
 * Bleeding: a few cuts, from which blood runs down over the clothes, gathers at the lower end and drips to
 * the floor. Made for figures much taller than the sprites of pixelfx, on which its own "Bleeding" is too
 * small to be read as one.
 */
import { fit, rand, Rng } from "../../vendor/pixelfx/src/core/index.js";
import { shape } from "../../vendor/pixelfx/src/fx/status/_lib.js";

const D = 2.4;
export const meta = {
  name: "Bleeding",
  size: [120, 160],
  origin: [60, 140],
  duration: D,
  loop: true,
  actor: 2,
  options: { palette: ["#350711", "#5e0c1b", "#931327", "#c71e33", "#f2384a", "#ff8a7a"], below: 0.3, seed: 5 }
};

const USUAL = 108;
const GRAVITY = 420;
/** Where the cuts are: [across the row of the body 0-1, from below the face (0) to the floor (1), length, leaning]. */
const CUTS = [[0.27, 0.1, 7, 1], [0.63, 0.21, 10, -1], [0.38, 0.47, 6, -1]];

const known = new WeakMap();
function cutsOf(a, { seed, below }) {
  if (known.has(a.mask)) return known.get(a.mask);
  const S = shape(a);
  const k = S.h / USUAL;
  const random = new Rng(seed);
  const cuts = CUTS.map(([across, down, length, lean], n) => {
    const y = Math.round(S.h * (below + (1 - below) * down));
    const [l, r] = S.rows[y];
    let x = Math.round(l + (r - l) * across);
    while (x < r && !S.on(x, y)) x++;
    const half = Math.max(2, Math.round((length * k) / 2));
    const gash = [];
    for (let i = -half; i <= half; i++) {
      const at = [x + i * lean, y + Math.round(i * 0.55)];
      if (S.on(...at)) gash.push([...at, 1 - Math.abs(i) / (half + 1)]);
    }
    // one or two streams, each finding its own way down
    const streams = [0.1, 0.8].slice(0, n === 1 ? 2 : 1).map((share, i) => {
      let sx = x + Math.round(share * half) * lean;
      let sy = y + Math.round(share * half * 0.55) + 1;
      const way = [];
      const reach = Math.round(random.range(7, 17) * k);
      while (way.length < reach && S.on(sx, sy)) {
        way.push([sx, sy]);
        sy++;
        const next = sx + (random.next() < 0.5 ? 1 : -1);
        if (random.next() < 0.22 && S.on(next, sy)) sx = next;
      }
      return { way, start: random.next(), wide: i === 0 };
    });
    return { gash, streams: streams.filter(({ way }) => way.length > 2) };
  });
  known.set(a.mask, cuts);
  return cuts;
}

/** One stream: always wet, with a bead that runs down it, hangs at its end and falls. */
function stream(p, C, a, { way, start, wide }, t) {
  const age = ((t / D + start) % 1) * D;
  const run = D * 0.5;
  const hang = D * 0.68;
  way.forEach(([x, y], i) => {
    const share = i / way.length;
    p.px(a.x + x, a.y + y, share > 0.75 ? C[2] : C[3]);
    if (wide && share < 0.55) p.px(a.x + x + 1, a.y + y, C[2]);
  });
  const [ex, ey] = way.at(-1);
  if (age < run) {
    const [x, y] = way[Math.floor((age / run) ** 1.4 * way.length)] ?? way.at(-1);
    p.px(a.x + x, a.y + y - 1, C[4]);
    p.px(a.x + x, a.y + y, C[5]);
    return;
  }
  const [x, y] = [a.x + ex, a.y + ey + 1];
  if (age < hang) {
    p.px(x, y, C[4]);
    if (age > (run + hang) / 2) p.px(x, y + 1, C[3]);
    return;
  }
  const f = age - hang;
  const down = y + 2 + 0.5 * GRAVITY * f * f;
  if (down < -1) {
    p.line(x, down - Math.min(4, GRAVITY * f * 0.02), x, down - 1, C[3]);
    p.px(x, down, C[4]);
    return;
  }
  // where it lands
  const since = f - Math.sqrt((2 * Math.max(1, -1 - y - 2)) / GRAVITY);
  for (let j = 0; j < 4 && since < 0.3; j++) {
    const side = (j % 2 ? 1 : -1) * (14 + 16 * rand(ex, j));
    const up = -(34 + 22 * rand(ex, j, 2)) * since + 0.5 * GRAVITY * since * since;
    if (up <= 0) p.px(x + side * since, -1 + up, C[j % 2 ? 3 : 4]);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 6);
  const a = o.actor;
  for (const { gash, streams } of cutsOf(a, o)) {
    for (const s of streams) stream(p, C, a, s, t);
    for (const [x, y, depth] of gash) {
      p.px(a.x + x, a.y + y - 1, C[3]);
      p.px(a.x + x, a.y + y, depth > 0.35 ? C[0] : C[1]);
      if (depth > 0.45) p.px(a.x + x, a.y + y + 1, C[4]);
    }
  }
}
