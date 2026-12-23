/**
 * On fire: flames stand along the whole outline and lick up behind it, embers fly off, thin smoke drifts
 * away. Made for figures much taller than the sprites of pixelfx, whose "Burning" has four small flames; the
 * tongues, embers and smoke are its own (vendor/pixelfx/src/fx/status/_lib.js, MIT).
 */
import { cycle, fit, hex, mix, Rng } from "../../vendor/pixelfx/src/core/index.js";
import { shape, tnoise, travel, tongue, smoke, ember } from "../../vendor/pixelfx/src/fx/status/_lib.js";

const D = 1.6;
export const meta = {
  name: "Burning",
  size: [120, 180],
  origin: [60, 160],
  duration: D,
  loop: true,
  actor: 2,
  options: {
    palette: ["#4a1712", "#8a1f17", "#c9281f", "#f2561d", "#ff8a2a", "#ffc23d", "#ffe26b", "#fff3a6", "#ffffff"],
    smoke: "#5b5566",
    /** Flames in front stay below the face: a share of the body's height. */
    below: 0.3,
    seed: 3
  }
};

/** Height of a body the lengths here are meant for. */
const USUAL = 108;
/** Space between two flames, behind and in front. */
const APART = [6.5, 11];
const WIND = -8;

/** Places on the outline, no two closer than `apart`; the same ones each time. */
function spread(places, apart, random) {
  const mixed = places.map((place) => [random.next(), place]).sort((a, b) => a[0] - b[0]);
  const kept = [];
  for (const [, place] of mixed) {
    if (kept.every((other) => Math.hypot(other[0] - place[0], other[1] - place[1]) >= apart)) kept.push(place);
  }
  return kept;
}

const known = new WeakMap();
function flamesOf(a, { seed, below }) {
  if (known.has(a.mask)) return known.get(a.mask);
  const S = shape(a);
  const k = S.h / USUAL;
  const random = new Rng(seed * 13 + 5);
  const edge = [...S.up.map(([x, y]) => [x, y]), ...S.side.map(([x, y]) => [x, y])];
  const flame = ([x, y], tall) => ({ x: a.x + x + 0.5, y: a.y + y + 2, h: tall * k * random.range(0.6, 1.15), w: random.range(2.3, 3.7) * Math.max(0.8, k), n: Math.floor(random.next() * 900) });
  const flames = {
    back: spread(edge, APART[0] * k, random).map((place) => flame(place, 17)),
    front: spread(edge.filter(([, y]) => y > S.h * below), APART[1] * k, random).map((place) => flame(place, 9))
  };
  known.set(a.mask, flames);
  return flames;
}

const rampOf = (o) => fit(o.palette, 9).reverse();

function burn(p, flames, ramp, t, glow) {
  for (const f of flames) {
    const h = f.h * (0.8 + 0.35 * tnoise(t, D, 4, f.n));
    tongue(p, f.x, f.y, h, f.w, (WIND * h) / 60 + tnoise(t, D, 3, f.n + 9) * 1.4, ramp, t, D, f.n);
    p.glow(f.x, f.y - h * 0.4, h * 0.9 + 4, ramp[4], glow);
  }
}

export function drawBack(p, t, o) {
  const ramp = rampOf(o);
  const { back } = flamesOf(o.actor, o);
  const grey = mix(hex(o.smoke), ramp[6], 0.2);
  cycle(t, D, 14, o.seed + 4, (r) => r.range(1, 1.5), (age, life, r, i) => {
    const f = back[(i * 7) % back.length];
    smoke(p, f.x + travel(WIND, WIND * 0.5, 0.8, age) + Math.sin(age * 4 + i) * 1.5, f.y - f.h - travel(22, 6, 1, age), r.range(1.6, 3), age / life, grey, 0.8);
  });
  burn(p, back, ramp, t, 0.2);
}

export function draw(p, t, o) {
  const ramp = rampOf(o);
  const { back, front } = flamesOf(o.actor, o);
  burn(p, front, ramp, t, 0.16);
  cycle(t, D, 34, o.seed + 6, (r) => r.range(0.6, 1.2), (age, life, r, i) => {
    const f = back[(i * 5) % back.length];
    const x = f.x + r.range(-2, 2) + travel(WIND + r.range(-12, 10), WIND * 0.6, 1.2, age) + Math.sin(age * 8 + i) * 1.4 * age;
    ember(p, x, f.y - f.h * 0.6 + travel(-r.range(26, 60), -18, 1.4, age), age / life, [ramp[1], ramp[3], ramp[5]], age + i);
  });
}
