/**
 * What the tiles of the Director show: the chosen character, or the backdrop, with just that effect.
 * Gives the items and scene frames the drawing engine takes (see gl/stage-gl.mjs). Pure.
 */
import { AIR, DISSOLVES, isPixel, startOptions, hexToRgb } from "./fx-catalog.mjs";
import { clamp01 } from "./easing.mjs";

/** Colour a picture gets in the Color tile while no tint is picked. */
const VIOLET = "#c89bff";
/** Effects that spread around a character, who is drawn smaller for them. */
const ROOMY = new Set(["rings", "pillar", "fibers", "echo"]);
/** Echoes trail to one side. */
const ECHO_SHIFT = 14;
/** Strengths that show an effect best, where that isn't all of it. */
const SHOWN = { blur: 0.6, fade: 0.75, pblur: 0.6 };
/** How far a dissolve is with still pictures. */
const STILL_PROGRESS = 0.4;
const NO_GRADE = [1, 1, 1, 0];

/** Share of the tile's height the art is tall, and how much of the art is above the line at `at`. */
const CLOSE = { tall: 2.55, at: 0.33, above: 0.83 };
const WIDE = { tall: 1.7, at: 0.33, above: 0.76 };
const WHOLE = { tall: 1.05, at: 0.98, above: 0 };
const FRAMED = { tall: 1.5, at: 0.4, above: 0.8 };
const PRESET = { tall: 1.75, at: 0.3, above: 0.8 };

/** With a status, and with something that happens to them: the head with room above it, or everything. */
const AFFLICTED = { tall: 1.5, at: 0.36, above: 0.86 };
const STRUCK = { tall: 0.98, at: 1, above: 0 };

/** Someone in a tile; `box` is where the tile is: { x, y, w, h }. */
function figure(box, { tall, at, above }, who) {
  const h = box.h * tall;
  return { src: who.src, seed: who.seed, col: who.color, x: box.x + box.w / 2, y: box.y + box.h * at + h * above, h, backCol: who.light.backCol, grade: NO_GRADE, bk: 0 };
}

/** @param {{src: string, seed: number, color: number[], light: object}} who */
export function effectItem(box, who, name) {
  const item = figure(box, ROOMY.has(name) ? WIDE : CLOSE, who);
  return { ...item, x: item.x - (name === "echo" ? ECHO_SHIFT : 0), fx: { [name]: SHOWN[name] ?? 1 } };
}

/** @param {{rimL: number[], rimR: number[], blur: number, grade: number[]}} who.light */
export function lightItem(box, who, name) {
  const { light } = who;
  const shown = {
    rim: { rimL: light.rimL, rimR: light.rimR, rb: light.blur },
    grade: { grade: light.grade },
    backlight: { bk: 0.9 }
  };
  return { ...figure(box, WIDE, who), ...shown[name] };
}

/**
 * Someone coming and going, over and over, each kind a little later than the one before.
 * @param {{color: string|null, dir: number}} spec  as in a cast entry
 */
export function kindItem(box, who, kind, spec, { time, still, index }) {
  const item = figure(box, isPixel(kind) ? STRUCK : WHOLE, who);
  if (!DISSOLVES.includes(kind)) return item;
  const swing = Math.abs(((time * 0.42 + index * 0.21) % 2) - 1);
  return { ...item, exit: kind, prog: still ? STILL_PROGRESS : clamp01(swing * 1.5 - 0.35), xc: spec.color ? hexToRgb(spec.color) : null, dir: spec.dir };
}

/** Someone with a status. What is painted is seen from the pixel effect that comes with it. */
export const statusItem = (box, who) => figure(box, AFFLICTED, who);

/** Someone something happens to. */
export const actionItem = (box, who) => figure(box, STRUCK, who);

/** How long a tile rests before its effect is played again (s), and how fast someone shows up in it or goes. */
const REST = 0.7;
const SOFT = 0.25;

/**
 * An effect that is played over and over. With still pictures it is a moment from its middle.
 * @param {number} seconds  how long it takes
 * @returns {number} seconds since it began
 */
export function repeated(seconds, { time, still, index }) {
  if (still) return seconds * 0.35;
  const offset = index * 0.37;
  return (time + offset) % (seconds + REST);
}

/** How much there is of someone who arrives (`reveal` s after the beginning) or goes (`gone` s after it). */
export function thereAt(age, { reveal, gone }) {
  if (reveal !== undefined) return clamp01((age - reveal) / SOFT);
  return 1 - clamp01((age - gone) / 0.1);
}

export function actorPresetItem(box, who, preset) {
  return { ...figure(box, PRESET, who), fx: preset.fx, col: preset.color ? hexToRgb(preset.color) : who.color };
}

/** One effect of the scene, with the settings, style and colour it has there. */
export function sceneFrame(scene, name) {
  const colors = name === "pcol" && !scene.colors.pcol ? { ...scene.colors, pcol: VIOLET } : scene.colors;
  return { ...scene, colors, at: name === "orbit" ? {} : { [name]: "both" }, sfx: { [name]: SHOWN[name] ?? 1 }, zoom: 0.55 };
}

/** One effect of the finish; one that is off is shown as it would be when it is switched on. */
export function finishFrame(scene, name) {
  const opt = scene.fx[name] > 0 ? scene.opt : { ...scene.opt, [name]: { ...scene.opt[name], ...startOptions(name, scene.opt[name]) } };
  return { ...sceneFrame({ ...scene, opt }, name), at: {} };
}

/** Someone small in a tile of the finish, with the backdrop around them. */
export const finishItem = (box, who) => figure(box, FRAMED, who);

export const scenePresetFrame = (scene, preset) => {
  const look = { ...scene, ...preset.scene };
  return { ...look, sfx: look.fx, zoom: 0.7 };
};

/** Whether a scene frame has anything in front of the cast, which is drawn in a second go. */
export const hasAir = (frame) => AIR.some((name) => frame.sfx[name] > 0);
