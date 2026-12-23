/** Rain on a character, on the way to the shaders: what makes them wet, and the drops that hit them. */
import { SPLASHES, SPLASH_PARTS, DRIPS } from "./splash-shader.mjs";

/**
 * Rain on one character now. All but `slant`, `size` and `clock` are 0-1.
 * @typedef {object} Wetness
 * @property {number} look    how wet cloth and hair look
 * @property {number} run     how much water runs down and stands on them
 * @property {number} bend    how far that water bends the drawing
 * @property {number} hit     how many drops hit them
 * @property {number} show    how strongly these show
 * @property {number} drip    how many drops fall from their edges
 * @property {number} slant   how far the rain goes to the right for each step down
 * @property {number} size    of the drops; 1 is usual
 * @property {number} clock   seconds, as fast as the rain falls
 */

/** Less of anything than this isn't drawn. */
const NOTHING = 0.004;
/** Colour of water in the daylight, and how much of the character's own light it takes on. */
const WATER = [0.88, 0.95, 1];
const LIT = 0.3;
const NO_LIGHT = [0, 0, 0];

/** Whether someone needs the shader for wet characters. @param {Wetness} [wet] */
export const isWet = (wet) => !!wet && (wet.look > NOTHING || wet.run > NOTHING);

export function setWetness(gl, at, { wet, mirror }) {
  gl.uniform4f(at.uWet, wet.look, wet.run, wet.bend, wet.size);
  // light comes from the left of the stage, also for someone mirrored
  gl.uniform1f(at.uLit, mirror ? -1 : 1);
}

const smooth = (from, to, v) => {
  const x = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

/**
 * How much of someone there is for drops to fall on, 0-1: nothing of what isn't a body (a projection, a print,
 * a heat camera), and less and less of whoever dissolves or fades.
 */
export function dropsOn({ wet, op = 1, prog = 0 }, fx) {
  if (!wet) return 0;
  const body = 1 - Math.max(fx.holo || 0, fx.print || 0, fx.heat || 0);
  return body * op * (1 - smooth(0, 0.6, prog)) * (1 - 0.75 * (fx.fade || 0)) * (1 - 0.8 * (fx.blur || 0));
}

/**
 * Draw the drops that hit someone and fall off them. The program is in use and the outline bound to unit 1.
 * @param {object} figure
 * @param {import("./stage-gl.mjs").StageItem} figure.item
 * @param {number[]} figure.box    middle, feet, width and height of the art, as the figure was drawn
 * @param {number} figure.aspect   of the art
 * @param {number[]} figure.view   size of the stage in the same units
 * @param {number} figure.scale    canvas pixels per unit
 * @param {number} figure.there    see dropsOn()
 * @param {number} figure.share    part of the drops that is drawn at all, for slow machines
 */
export function drawDrops(gl, at, { item, box, aspect, view, scale, there, share }) {
  const { wet, mirror, seed = 0, dim = 1, rimL = NO_LIGHT, rimR = NO_LIGHT, backCol = NO_LIGHT, bk = 0 } = item;
  const falling = wet.show > NOTHING && wet.hit > NOTHING;
  if (there < NOTHING || (!falling && wet.drip < NOTHING)) return;
  gl.uniform1i(at.uSdf, 1);
  gl.uniform2f(at.uView, view[0], view[1]);
  gl.uniform4fv(at.uBox, box);
  gl.uniform1f(at.uAsp, aspect);
  gl.uniform1f(at.uFlip, mirror ? -1 : 1);
  gl.uniform1f(at.uT, wet.clock);
  gl.uniform1f(at.uSeed, seed);
  // in the drawing's own direction, so that everyone gets the rain from the same side
  gl.uniform4f(at.uRain, wet.hit, wet.show, mirror ? -wet.slant : wet.slant, wet.size);
  gl.uniform1f(at.uDrip, wet.drip);
  gl.uniform1f(at.uThere, there);
  gl.uniform1f(at.uPx, 1 / (box[3] * scale));
  const glow = WATER.map((v, i) => dim * (v * (1 - LIT * 0.5) + LIT * Math.min(1, rimL[i] + rimR[i] + backCol[i] * bk)));
  gl.uniform3fv(at.uGlow, glow);
  const drops = falling ? Math.round(SPLASHES * aspect * share) * SPLASH_PARTS : 0;
  gl.uniform1i(at.uDrops, drops);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops + Math.round(DRIPS * share));
}
