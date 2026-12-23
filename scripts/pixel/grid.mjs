/** How the pixels of an effect lie on a figure: how large they are, and what of the art is above the floor. Pure. */
import { effectOf, pixelSize } from "./effects.mjs";

/** Fewest rows a figure is given. */
const FEWEST = 12;

/**
 * @typedef {object} Grid
 * @property {number} rows      of the whole art
 * @property {number} floor     rows from the top of the art to the floor
 * @property {number} headroom  rows from the top of the stage to the top of the art; negative above it
 * @property {number} left      pixels from the left edge of the stage to the middle of the art
 * @property {number} right     and from there to the right edge
 * @property {-1|1} side        towards the middle of the stage
 */

/**
 * @param {string} name  of the effect
 * @param {{x: number, size: number, bottom: number}} place  of the figure
 * @param {{w: number, h: number, bar?: number}} stage  in CSS pixels; `bar`: the part of its height a letterbox covers above
 * @param {number} scale   canvas pixels for each of them
 * @returns {Grid}
 */
export function gridOf(name, { x, size, bottom }, { w, h: height, bar = 0 }, scale) {
  const seen = Math.max(0.05, Math.min(1, (size + Math.min(0, bottom)) / size));
  const px = Math.max(1, Math.round(pixelSize(name, size * seen * height) * scale));
  const rows = Math.max(FEWEST, Math.round((size * height * scale) / px));
  return {
    rows,
    floor: Math.max(FEWEST, Math.round(rows * seen)),
    // only a word has to stay clear of the bars; everything else goes on behind them
    headroom: Math.floor(((1 - bottom - size - (effectOf(name).within ? bar : 0)) * height * scale) / px),
    left: Math.floor((x * w * scale) / px),
    right: Math.floor(((1 - x) * w * scale) / px),
    side: x > 0.5 ? -1 : 1
  };
}

/**
 * The same for someone in a tile of the Director.
 * @param {{x: number, y: number, h: number}} item  the figure: its feet and height in CSS pixels
 * @param {{x: number, y: number, w: number, h: number}} box   the tile
 * @returns {Grid}
 */
export function tileGrid(name, item, box, scale) {
  const seen = Math.min(1, (box.y + box.h - (item.y - item.h)) / item.h);
  const px = Math.max(1, Math.round(pixelSize(name, item.h * seen) * scale));
  const rows = Math.max(FEWEST, Math.round((item.h * scale) / px));
  return {
    rows,
    floor: Math.max(FEWEST, Math.round(rows * seen)),
    headroom: Math.floor(((item.y - item.h - box.y) * scale) / px),
    left: Math.floor(((item.x - box.x) * scale) / px),
    right: Math.floor(((box.x + box.w - item.x) * scale) / px),
    side: 1
  };
}

/** What tells one clip from another. Where nothing depends on the room above, one serves for all. */
export function clipKey(name, src, mirror, { rows, floor, headroom, left, right, side }) {
  const { above, beside, sky, within } = effectOf(name);
  return [name, src, mirror ? 1 : 0, rows, floor, above || sky || within ? Math.min(headroom, 200) : "", beside || within ? side : "", ...(within ? [Math.min(left, 400), Math.min(right, 400)] : [])].join("|");
}
