/**
 * Where a word goes that belongs to someone's head: over it where there is room, else as high as the stage
 * allows, over the hair or beside it, and smaller where nothing else is left. Never over the edge of the
 * stage, and not across the face. Pure. Lengths are in pixels of the effect.
 */
import { textWidth } from "../vendor/pixelfx/src/core/index.js";
import { HEAD_TALL } from "./body.mjs";

/** A letter's height, and the space between two lines, in pixels of the font. */
const TALL = 7;
const BETWEEN = 2;
/** What outline and shadow add on each side. */
const RIM = 2;
/** Kept free towards the edge of the stage, and towards the head. */
const MARGIN = 3;
const GAP = 4;
/** The face: from the brows to the chin, and as wide as this; a share of the head's width. */
const BROWS = 0.45;
const FACE_WIDE = 0.8;

/** The size of a word in lines, with its rim. */
export function wordSize(lines, k) {
  return {
    w: Math.max(...lines.map((line) => textWidth(line, "big"))) * k + 2 * RIM,
    h: (lines.length * TALL + (lines.length - 1) * BETWEEN) * k + 2 * RIM
  };
}

/** The part of a head that stays clear: { left, top, right, bottom }. */
export function faceOf({ x, y, w }) {
  return { left: x - (w * FACE_WIDE) / 2, top: y + w * BROWS, right: x + (w * FACE_WIDE) / 2, bottom: y + w * HEAD_TALL };
}

/**
 * @param {string} text
 * @param {{x: number, y: number, w: number}} head  the middle of its top, and its width
 * @param {{left: number, top: number, right: number, side: -1|1}} stage  its edges; `side`: where there is more room
 * @returns {{x: number, y: number, k: number, lines: string[]}} the middle of the word, and its size
 */
export function placeWord(text, head, { left, top, right, side }) {
  const face = faceOf(head);
  const shapes = [[text], text.split(" ")];
  const [low, high] = [left + MARGIN, right - MARGIN];
  const clear = (x, y, { w, h }) => x + w <= face.left || x >= face.right || y + h <= face.top || y >= face.bottom;
  const found = (lines, k, x, y, { w, h }) => ({ x: Math.round(x + w / 2), y: Math.round(y + h / 2), k, lines });
  const over = (lines, k) => {
    const size = wordSize(lines, k);
    if (size.w > high - low) return null;
    const x = Math.max(low, Math.min(high - size.w, head.x - size.w / 2));
    const y = Math.max(top + MARGIN, head.y - GAP - size.h);
    return clear(x, y, size) ? found(lines, k, x, y, size) : null;
  };
  const beside = (lines, k) => {
    const size = wordSize(lines, k);
    for (const s of [side, -side]) {
      const x = s > 0 ? head.x + head.w / 2 + GAP : head.x - head.w / 2 - GAP - size.w;
      if (x >= low && x + size.w <= high) return found(lines, k, x, Math.max(top + MARGIN, head.y), size);
    }
    return null;
  };
  for (const k of [2, 1]) {
    for (const way of [over, beside]) {
      for (const lines of shapes) {
        const place = way(lines, k);
        if (place) return place;
      }
    }
  }
  // a head that fills everything: small, in the corner
  const size = wordSize(shapes[1], 1);
  return found(shapes[1], 1, side > 0 ? Math.max(low, high - size.w) : low, top + MARGIN, size);
}
