/**
 * How much room around its art a character needs, so that no light ends in a straight edge and no more
 * is painted than has to be. Every reach here is where the shader's own falloff has come to nothing; the
 * two belong together (see figure-effects.mjs, figure-warps.mjs and figure-light.mjs). Pure.
 *
 * Lengths are in figure heights. Sides are those of the art before it is mirrored.
 */

/** [left, top, right, bottom] around the art. */
const around = (side, top = side, bottom = top) => [side, top, side, bottom];
const sum = (a, b) => a.map((v, i) => v + b[i]);
const most = (a, b) => a.map((v, i) => Math.max(v, b[i]));
const NONE = around(0);

/** How far an effect can move the drawing, or smear it. */
const SHIFT = {
  glitch: around(0.16, 0), breathe: around(0.012), heat: around(0.004, 0), holo: around(0.026, 0),
  ripple: around(0.085), blur: around(0.035)
};
/** How far light reaches that follows the outline, by the pass it is drawn in. */
const FOLLOWS = [
  { echo: [0.02, 0.02, 0.34, 0.02] },
  { electric: around(0.13), heat: around(0.2) }
];
/** Light with a place of its own: half its width, from the middle of the art, and its room above and below. */
const PLACED = [
  { holo: [0.62, 0, 0.33], rings: [0.86, 0.5, 0.22], pillar: [0.62, 0, 0.33], fibers: [0.84, 0.2, 0.05] },
  { pillar: [0.62, 0, 0.33], fibers: [0.84, 0.2, 0.05] }
];
/** Light from above: it goes on to the top of the stage. */
const FROM_ABOVE = [["pillar", "holo"], ["pillar"]];
/** The glow of the backlight, and of a blurred rim light, which only bleeds past the outline above this blur. */
const BACKLIGHT = around(0.42, 0.3, 0.04);
const BACKLIGHT_RAYS = around(0.6);
const RIM_BLEED = around(0.25, 0.25, 0.04);
const BLEED = 0.25;

/** How far a dissolve carries the drawing; `dir` is where the wind blows: -1 left, 0 up, 1 right. */
function carried(kind, dir) {
  if (kind === "decay") return around(0.1);
  if (kind === "shred") return [0.02, 0, 0.02, 1.27];
  if (kind === "glitch") return around(0.36, 0);
  if (kind !== "dust") return NONE;
  const [against, along] = [0.14, 0.78];
  return [dir < 0 ? along : against, dir ? 0.68 : 0.92, dir > 0 ? along : against, 0.1];
}

/**
 * @param {import("./stage-gl.mjs").StageItem} item
 * @param {Object<string, number>} fx  strength 0-1 by effect, as it is drawn now
 * @param {0|1} pass      0: what lies behind every character, 1: the characters
 * @param {number} aspect width / height of the art
 * @param {number} above  from the top of the art to the top of the stage
 * @returns {number[]|null} [left, top, right, bottom], or null when there is nothing to draw
 */
export function roomFor(item, fx, pass, aspect, above) {
  const on = (key) => fx[key] > 0;
  let reach = pass ? NONE : null;
  const add = (room) => { reach = most(reach ?? NONE, room); };
  for (const [key, room] of Object.entries(FOLLOWS[pass])) if (on(key)) add(room);
  if (!pass && item.bk > 0) add(item.rays > 0 ? BACKLIGHT_RAYS : BACKLIGHT);
  if (!pass && item.rb > BLEED && (item.rimL || item.rimR)) add(RIM_BLEED);

  let shift = item.prog > 0 ? carried(item.exit, (item.dir ?? 1) * (item.mirror ? -1 : 1)) : NONE;
  for (const [key, room] of Object.entries(SHIFT)) if (on(key)) shift = sum(shift, room);
  if (reach) reach = sum(reach, shift);

  for (const [key, [half, top, bottom]] of Object.entries(PLACED[pass])) if (on(key)) add(around(Math.max(0, half - aspect / 2), top, bottom));
  if (FROM_ABOVE[pass].some(on)) add([0, Math.max(0, above), 0, 0]);
  return reach;
}
