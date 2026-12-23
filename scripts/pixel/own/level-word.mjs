/**
 * LEVEL UP!, apart from its pillar of light, so that it can stand where it can be read (see word-place.mjs).
 * The letters drop in one by one, a shine runs over them, they pop away. Letters, rays and sparkles are those
 * of the "Level up" of pixelfx (vendor/pixelfx/src/fx/ui, MIT).
 */
import { clamp, ease, fit, rand, scale, seg, sparkle, TAU, WHITE } from "../../vendor/pixelfx/src/core/index.js";
import { spell, drawWord } from "../../vendor/pixelfx/src/fx/ui/_lib.js";

const LETTER = 0.045;
const FALL = 0.11;
const DROP = 20;
const LANDED = 0.46;
const SHINE = 0.62;
const EXIT = 1.95;
export const meta = {
  name: "Level up: the word",
  size: [180, 110],
  origin: [90, 55],
  duration: 2.6,
  loop: false,
  options: { palette: ["#2a1405", "#5c3008", "#9a5a0e", "#d48e18", "#f5b92c", "#ffde5e", "#fff4bc", "#ffffff"], lines: ["LEVEL UP!"], k: 2, seed: 5 }
};

/** Every letter with the middle of its foot, and the half size of the word. */
function lettersOf({ lines, k }) {
  const rows = lines.map((line) => spell(line));
  const tall = (rows.length * 7 + (rows.length - 1) * 2) * k;
  const letters = rows.flatMap((row, n) => row.letters.filter(({ g }) => g).map(({ g, x, w }) => ({
    g, w, x: (x + w / 2) * k - Math.floor((row.w * k) / 2), foot: -Math.floor(tall / 2) + (n * 9 + 7) * k
  })));
  return { letters: letters.map((letter, i) => ({ ...letter, born: i * LETTER, pop: EXIT + i * 0.035 })), w: (Math.max(...rows.map((row) => row.w)) * k) / 2, h: tall / 2 };
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const { w, h } = lettersOf(o);
  const out = ease.outExpo(seg(t, LANDED, LANDED + 0.2)) * (1 - ease.inQuad(seg(t, EXIT - 0.15, EXIT + 0.1)));
  if (out < 0.03) return;
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * TAU + 0.08;
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    if (Math.abs(y) < 0.4) continue;
    // from an ellipse around the word, so that none crosses it
    const near = 1 / Math.hypot(x / (w + 6), y / (h + 5)) + 2 * out;
    const length = (i % 2 ? 4 + 3 * rand(i, 8) : 8 + 5 * rand(i, 9)) * out * (o.k / 2 + 0.2);
    const flicker = 0.75 + 0.25 * Math.sin(t * 7 + i * 2.1);
    if (length >= 1) p.line(x * near, y * near, x * (near + length), y * (near + length), (u) => (u < 0.3 ? C[7] : u < 0.6 ? C[6] : C[5]), (u) => flicker * (u < 0.55 ? 1.3 : (1.3 * (1 - u)) / 0.45));
  }
}

/** How a letter stands `age` seconds after it was let go: how far above its place, and pressed flat how much. */
function fall(age) {
  if (age < FALL) return { up: DROP * (1 - (age / FALL) ** 2), flat: age > FALL * 0.4 ? -0.4 : 0 };
  const after = (age - FALL) / 0.13;
  return after < 1 ? { up: 3 * 4 * after * (1 - after), flat: Math.max(0, 1 - after * 2) } : { up: 0, flat: 0 };
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  const { k } = o;
  const { letters, w, h } = lettersOf(o);
  const together = t > LANDED ? Math.max(0, 1 - (t - LANDED) / 0.12) : 0;
  const items = [];
  for (const { g, w: wide, x, foot, born, pop } of letters) {
    const age = t - born;
    const going = (t - pop) / 0.07;
    if (age < 0 || going >= 1) continue;
    const { up, flat } = fall(age);
    let [sx, sy] = [k * (1 + 0.22 * flat), k * (1 - 0.22 * flat)];
    if (going > 0) sx = sy = k * (1 + 0.3 * going);
    const flash = going > 0 ? 1 : Math.max(together, age < FALL ? 0 : 1 - (age - FALL) / 0.12);
    items.push({ g, x: x - (wide * sx) / 2, y: foot - up * (k / 2) - 7 * sy, sx, sy, a: clamp(age / 0.05), flash });
  }
  const over = seg(t, SHINE, SHINE + 0.34);
  const shine = over > 0 && over < 1 ? -w - 14 + (2 * w + 30) * ease.inOutSine(over) : null;
  drawWord(p, items, { fill: [C[3], C[4], C[5], C[6]], edge: WHITE, under: C[2], outline: C[0], shadow: scale(C[0], 0.5), shine, shineY: -h, glint: C[6] });
  const hold = seg(t, LANDED - 0.1, LANDED + 0.1) * (1 - seg(t, EXIT, EXIT + 0.35));
  if (hold > 0) p.glow(0, 0, w + 4, C[5], 0.16 * hold + 0.2 * together);
  // where a letter was
  for (const { x, foot, pop } of letters) {
    const u = (t - pop - 0.07) / 0.18;
    if (u > 0 && u < 1) sparkle(p, x, foot - 3.5 * k, 3 * k * (1 - u) ** 2, C[6], C[5], 0.5);
  }
  // and around the word, one after another
  for (let i = 0; i < 8; i++) {
    const u = (t - SHINE - i * 0.15) / 0.42;
    if (u <= 0 || u >= 1) continue;
    const side = i % 2 ? 1 : -1;
    sparkle(p, side * w * (0.35 + 0.7 * rand(i, o.seed)), (rand(i, 3) < 0.5 ? -1 : 1) * (h + 3 + 4 * rand(i, 4)), (1.5 + 1.5 * rand(i, 6)) * k * Math.sin(u * Math.PI), C[7], C[5], 0.5);
  }
}
