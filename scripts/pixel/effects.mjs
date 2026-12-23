/**
 * How each pixel effect is played on a character: a file of pixelfx (https://github.com/patch-gg/pixelfx,
 * MIT) or one of ours, where it stands on the painted figure and how large its pixels are. Pure data and
 * a few readers, for the page and for the worker that draws the frames.
 *
 * Lengths are in pixels of the effect. The floor is where the figure stands, or the lower edge of the
 * stage when the feet are below it; what is above the floor is the body.
 *
 * An effect:
 *   file      under vendor/pixelfx/src/fx/, or
 *   own       a module in own/
 *   rig       what it plays on. "body": the outline of the art. "head": a head alone. "spot": nothing, only a place
 *   colors    of a body. "tint": only what the effect adds to it is drawn. "own": pixels of the art itself,
 *             for someone who falls apart. "grey": how bright the art is and no more, for what is drawn in colours of
 *             the effect. "none": it has none, and nothing that is made of them is drawn
 *   middle    "head": its middle is that of the head and not of the body
 *   fit       pixels from the head to the floor, which sets their size; `max`: largest size in CSS pixels
 *   place     (body) => [x, y] from the middle of the floor to where a spot is
 *   options   (body) => options of the effect
 *   room      [left, top, right, bottom] around the body, or around a spot
 *   above     what it needs above the head. Where the stage ends before that it goes lower, or `beside` the head
 *   without   options with the colours of something that is left out. `hidden`: the same for a colour on a tinted body
 *   hollow    nothing follows its outline
 *   abrupt    it ends without a fade, in the next part
 *   copies    seeds of more of the same at once
 *   sky       it comes from above: its upper end is faded where it isn't above the stage
 *   within    it looks for a place inside the stage, and so depends on where its edges are
 *   sided     it comes from one side: from the middle of the stage. `turned`: it looks where the figure looks
 *   from, until   the part of it that is played (s); of a loop, `until` is a single time through
 *   fps, light, strength   of its light and its tint
 */
import { STATUS_FX } from "../fx-catalog.mjs";
import { HEAD_TALL } from "./body.mjs";
import { placeWord } from "./word-place.mjs";

const HEAD = { rig: "head", room: [34, 40, 34, 8], fit: 100 };
const BODY = { rig: "body", colors: "tint", room: [40, 36, 40, 10], fit: 108 };
/** Tell an effect where the face ends, as a share of the body's height. */
const belowHead = ({ h, head }) => ({ below: Math.min(0.75, (head.y + head.w * HEAD_TALL) / h) });
const SPOT = { rig: "spot", fps: 30, fit: 108 };

export const STATUS = {
  burning: { ...BODY, own: "burning", colors: "none", options: belowHead, room: [30, 56, 30, 10] },
  frozen: { ...BODY, file: "status/frozen", strength: 0.9 },
  poisoned: { ...BODY, file: "status/poisoned", strength: 0.75, hidden: "veins" },
  bleeding: { ...BODY, own: "bleeding", colors: "none", options: belowHead },
  electrified: { ...BODY, file: "lightning/electrified", colors: "none", copies: [11] },
  cursed: { ...BODY, file: "status/cursed", middle: "head", room: [44, 44, 44, 10] },
  stunned: { ...HEAD, file: "status/stunned", above: 9 },
  sleep: { ...HEAD, file: "status/sleep", above: 26, beside: 1, room: [20, 44, 50, 8] },
  confused: { ...HEAD, file: "status/confused", above: 27, beside: 14 },
  charmed: { ...HEAD, file: "status/charmed", above: 19, beside: 12 },
  rage: { ...HEAD, file: "status/rage", above: 12, room: [48, 34, 48, 10] },
  haste: { ...BODY, own: "haste", colors: "grey", options: belowHead, turned: true, fps: 20, room: [72, 14, 30, 10] }
};

/** Of a body and the stage around it, see makeClip(). */
const levelWord = ({ headX, headTop, head, stage }) => placeWord("LEVEL UP!", { x: headX, y: headTop, w: head.w }, stage);

const chest = (share) => (body) => [0, -Math.round(body.h * share)];
const beside = (x, y) => (body) => [Math.round(body.h * x), -Math.round(body.h * y)];

/** What happens to someone: one or more parts, each with its own start (`at`, s), and what the figure does. */
export const ACTIONS = {
  hit: {
    parts: [{ ...SPOT, file: "impacts/hit-spark", fit: 54, max: 16, place: () => [-6, 0], options: (b) => ({ height: Math.round(b.h * 0.6), aim: 0.1 }), room: [70, 120, 100, 6], sided: true }],
    react: { kind: "hit", at: 0.03 }
  },
  crit: {
    parts: [{ ...SPOT, file: "impacts/crit-hit", fit: 104, options: (b) => ({ height: Math.round(b.h * 0.6), aim: 0.12 }), room: [110, 150, 140, 8], sided: true }],
    react: { kind: "hit", at: 0.03, force: 1.6 }
  },
  slash: {
    parts: [{ ...SPOT, file: "melee/sword-slash", fit: 84, place: beside(-0.3, 0.1), room: [70, 110, 100, 30], sided: true }],
    react: { kind: "hit", at: 0.06 }
  },
  claw: {
    parts: [{ ...SPOT, file: "melee/claw-swipe", fit: 72, place: beside(-0.36, 0.3), room: [60, 100, 100, 30], sided: true }],
    react: { kind: "hit", at: 0.06 }
  },
  explosion: {
    parts: [{ ...SPOT, file: "explosions/small-explosion", fps: 24, fit: 98, until: 2.6, room: [155, 200, 155, 40] }],
    react: { kind: "hit", at: 0.05, force: 1.6 }
  },
  fireball: {
    parts: [
      { ...SPOT, file: "fire/fireball", fit: 84, until: 0.46, abrupt: true, place: chest(0.6), options: () => ({ radius: 7 }), room: [130, 40, 30, 40], sided: true, travel: 1.1 },
      { ...SPOT, file: "impacts/crit-hit", at: 0.42, fit: 92, options: (b) => ({ height: Math.round(b.h * 0.6), aim: -0.3, palette: ["#4a1712", "#8a1f17", "#c9281f", "#f2561d", "#ff8a2a", "#ffc23d", "#fff3a6", "#ffffff"] }), room: [110, 150, 140, 8], sided: true }
    ],
    react: { kind: "hit", at: 0.44, force: 1.6 }
  },
  bolt: {
    parts: [{ ...SPOT, file: "lightning/lightning-strike", fps: 24, fit: 110, from: 0.62, until: 2.2, room: [125, 232, 125, 40], sky: true }],
    react: { kind: "hit", at: 0.2, force: 1.6 }
  },
  iceSpikes: {
    parts: [{ ...SPOT, file: "ice/ice-spikes", fps: 24, fit: 104, place: beside(-0.72, 0), options: (b) => ({ height: Math.round(b.h * 0.56), reach: Math.round(b.h * 1.45) }), room: [30, 130, 250, 20], sided: true }],
    react: { kind: "hit", at: 0.3 }
  },
  smite: {
    parts: [{ ...SPOT, file: "holy/smite", fps: 24, from: 0.2, fit: 78, room: [115, 152, 115, 30], sky: true }],
    react: { kind: "hit", at: 0.28 }
  },
  heal: {
    parts: [{ ...BODY, file: "holy/heal", fps: 24, fit: 54, max: 16, strength: 0.8, room: [30, 24, 30, 14] }],
    react: { kind: "glow", at: 0.7, color: "#ffd994" }
  },
  blessing: {
    parts: [{ ...BODY, file: "holy/blessing", fps: 20, fit: 78, max: 12, until: 2.6, copies: [23], light: 0.7, room: [34, 60, 34, 10], middle: "head", sky: true }],
    react: { kind: "glow", at: 0.4, color: "#ffe9b0", seconds: 1.6 }
  },
  levelUp: {
    parts: [
      // the light alone: its own word would stand on the chest or the face
      { ...BODY, file: "ui/level-up", colors: "none", hollow: true, options: () => ({ text: "" }), until: 1.1, fps: 24, fit: 150, room: [76, 40, 76, 24] },
      { ...SPOT, own: "level-word", at: 0.45, until: 2.5, fps: 24, fit: 190, within: true, options: (b) => { const { k, lines } = levelWord(b); return { k, lines }; }, place: (b) => { const { x, y } = levelWord(b); return [x, y]; }, room: [76, 54, 76, 44] }
    ],
    react: { kind: "glow", at: 0.5, color: "#ffde5e" }
  },
  heart: {
    parts: [{ ...HEAD, file: "status/charmed", fps: 20, fit: 88, max: 12, until: 2.2, above: 19, beside: 12 }],
    react: { kind: "glow", at: 0.1, color: "#ff8ab0" }
  }
};

/** Ways to arrive: `reveal`: seconds after the start when the figure fades in. */
export const ARRIVALS = {
  poof: { ...SPOT, file: "spawn/poof", until: 1.5, reveal: 0.16, fit: 70, room: [80, 100, 80, 24] },
  arcane: { ...SPOT, file: "arcane/mana-burst", until: 1.6, reveal: 0.22, fit: 105, room: [150, 170, 150, 60] },
  thunder: { ...SPOT, file: "lightning/thunderclap", until: 1.6, reveal: 0.12, fit: 105, room: [170, 190, 170, 70] },
  portal: { ...SPOT, file: "spawn/spawn-portal", from: 0.6, until: 3.1, reveal: 0.7, fit: 120, fps: 24, room: [90, 140, 90, 40] },
  summon: { ...SPOT, file: "spawn/summon-rise", from: 0.35, until: 2.28, reveal: 0.95, fit: 88, fps: 24, without: ["body", "horn"], room: [100, 130, 100, 26] },
  respawn: { ...BODY, colors: "own", file: "spawn/respawn-beam", until: 2.3, reveal: 1.1, fit: 100, fps: 24, sky: true, options: (b) => ({ width: Math.max(15, Math.round(b.w * 0.26)) }), room: [50, 80, 50, 12] },
  warp: { ...BODY, colors: "own", file: "scifi/warp-in", from: 0.1, until: 2.5, reveal: 1.5, fit: 100, fps: 24, sky: true, room: [50, 80, 50, 12] },
  feathers: { ...SPOT, file: "holy/feather-burst", until: 2.4, reveal: 0.14, fit: 92, fps: 24, place: chest(0.5), room: [110, 110, 110, 110] }
};

/** Ways to go: `gone`: seconds after the start when the figure goes. */
export const EXITS = {
  poof: { ...SPOT, file: "spawn/poof", until: 1.5, gone: 0.08, fit: 52, max: 16, place: chest(0.12), room: [80, 100, 80, 40] },
  blink: { ...BODY, colors: "own", file: "arcane/blink-out", until: 1.4, gone: 0.33, fit: 100, room: [60, 50, 60, 16] },
  warp: { ...BODY, colors: "own", file: "scifi/warp-out", until: 2.2, gone: 0.43, fit: 100, sky: true, room: [50, 80, 50, 14] },
  soul: { ...BODY, colors: "own", file: "spawn/soul-rise", until: 3, gone: 0.42, fit: 100, fps: 24, room: [40, 70, 40, 14] }
};

/** Seconds until someone shows inside the pixel effect of their arrival; 0 for one without. */
export const revealOf = (kind) => ARRIVALS[kind]?.reveal ?? 0;

const TABLES = { status: STATUS, arrive: ARRIVALS, leave: EXITS };

/** The effect behind a name like "status.burning", "arrive.warp" or "action.hit.0" (its first part). */
export function effectOf(name) {
  const [table, key, part] = name.split(".");
  return table === "action" ? ACTIONS[key]?.parts[part] : TABLES[table]?.[key];
}

/** Every effect by its name, e.g. for the check that none is cut off. */
export const EFFECT_NAMES = [
  ...Object.entries(TABLES).flatMap(([table, effects]) => Object.keys(effects).map((key) => `${table}.${key}`)),
  ...Object.entries(ACTIONS).flatMap(([key, { parts }]) => parts.map((_, i) => `action.${key}.${i}`))
];

/** The files of pixelfx that are played: for tools/vendor-pixelfx.mjs. */
export const FILES = [...new Set(EFFECT_NAMES.map((name) => effectOf(name).file).filter(Boolean))];

export const fpsOf = (name) => effectOf(name).fps ?? (name.startsWith("status.") ? 15 : 30);
/** Seconds one is played; null for a loop. */
export const lengthOf = ({ from = 0, until }) => (until === undefined ? null : until - from);

const SMALLEST = 2;
const LARGEST = 12;
/** The four arrivals of 1.5.0 keep the pixels they had. */
const OLD = { poof: [3, 9], arcane: [3, 9], thunder: [3, 9], portal: [3, 9] };

/**
 * The size of an effect's pixels in CSS pixels: whole ones, never tiny or huge.
 * @param {number} height  what is seen of the figure, from the top of the art to the floor, in CSS pixels
 */
export function pixelSize(name, height) {
  const { fit, max = LARGEST } = effectOf(name);
  const [least, most] = (name.startsWith("arrive.") && OLD[name.slice(7)]) || [SMALLEST, max];
  return Math.max(least, Math.min(most, Math.round(height / fit)));
}

/** The strongest few of what is on, in the order of the catalog. @returns {string[]} */
export function painted(status, most) {
  const on = STATUS_FX.filter((key) => status[key] > 0);
  return on.length <= most ? on : on.sort((a, b) => status[b] - status[a]).slice(0, most).sort((a, b) => STATUS_FX.indexOf(a) - STATUS_FX.indexOf(b));
}
