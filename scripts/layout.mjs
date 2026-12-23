/**
 * Placement math. Every value is a fraction of the screen: x of the width, size and bottom of the
 * height, so each client sees the same composition whatever its window shape.
 */

/** Share of the width auto placement uses, so the GM's Director doesn't cover anyone. */
export const USABLE_WIDTH = 0.8125;

/** Where the head sits in a framed shot: 2.2% below the top edge. */
export const HEAD_LINE = 0.978;

export const SIZE_RANGE = [0.44, 2.89];

export const FRAMES = { full: 0.933, half: 1.667, bust: 2.556 };

const round3 = (v) => Math.round(v * 1000) / 1000 || 0;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Auto x of the i-th of n actors. */
export function slotX(i, n) {
  return USABLE_WIDTH * (i + 1) / (n + 1);
}

/** Auto height of each actor when n are on stage. */
export function autoSize(n) {
  if (n <= 3) return 0.75;
  if (n === 4) return 0.68;
  if (n === 5) return 0.62;
  return 0.55;
}

/** A framing preset: the head stays on HEAD_LINE, a short figure stands on the floor. */
export function framed(size) {
  return { size: round3(size), bottom: size <= HEAD_LINE ? 0 : round3(HEAD_LINE - size) };
}

/** Change the size and keep the top edge where it is (growing pushes the feet off stage). */
export function resized(place, newSize) {
  const size = clamp(newSize, SIZE_RANGE[0], SIZE_RANGE[1]);
  return { size, bottom: round3(place.bottom + place.size - size) };
}

/** The placement of a cast entry, falling back to auto values for anything not set. */
export function placeOf(entry, i, n) {
  return {
    x: entry.x ?? slotX(i, n),
    size: entry.size ?? autoSize(n),
    bottom: entry.bottom ?? 0
  };
}
