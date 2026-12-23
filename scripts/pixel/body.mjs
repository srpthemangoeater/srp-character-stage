/**
 * The body an effect plays on, made from the art: its outline in pixels of the effect, where its head is,
 * and colours that let us tell afterwards what the effect has added. Pure.
 */

/** Opacity from which a pixel belongs to the body. */
const SOLID = 128;
/** The parts of an outline thinner than this share of its height are no head: hair, horns, a raised sword. */
const THIN = 0.032;
/** How wide a head is, as a share of the height that is seen, and how far down from its top the widest part is, in widths. */
const HEAD_WIDE = [0.13, 0.6];
const HEAD_DOWN = 0.6;
/** A head with its chin, in widths. */
export const HEAD_TALL = 1.15;

const colorOf = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

/** What is left of an outline when everything thinner than 2 r is taken off it. */
function core(mask, w, h, r) {
  const across = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  const slide = (from, to, count, lines, step, next) => {
    for (let line = 0; line < lines; line++) {
      let run = 0;
      for (let i = 0; i < count; i++) {
        const at = line * next + i * step;
        run = from[at] ? run + 1 : 0;
        if (run > 2 * r) to[at - r * step] = 1;
      }
    }
  };
  slide(mask, across, w, h, 1, w);
  slide(across, out, h, w, w, 1);
  return out;
}

/** The top, middle and width of the head: of the uppermost part of the outline that isn't thin. */
function headOf(mask, w, h) {
  const r = Math.max(1, Math.round(h * THIN));
  const solid = core(mask, w, h, r);
  let top = solid.indexOf(1);
  if (top < 0) return { x: w / 2, y: 0, w: Math.round(h * HEAD_WIDE[0]) };
  top = Math.floor(top / w);
  let sum = 0;
  let count = 0;
  let widest = 0;
  for (let y = top; y < Math.min(h, top + Math.max(2, h * HEAD_WIDE[0] * HEAD_DOWN, widest * HEAD_DOWN)); y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      if (!solid[y * w + x]) continue;
      sum += x + 0.5;
      count++;
      row++;
    }
    widest = Math.max(widest, row + 2 * r);
  }
  const wide = Math.max(h * HEAD_WIDE[0], Math.min(h * HEAD_WIDE[1], widest));
  return { x: sum / count, y: Math.max(0, top - r), w: Math.round(wide) };
}

/**
 * @param {Uint8ClampedArray} rgba  the art down to the floor, in pixels of the effect
 * @returns {{w: number, h: number, x: number, y: number, mask: Uint8Array, own: Uint32Array, shades: Uint32Array[], head: {x: number, y: number, w: number}}|null}
 *   (x, y): its upper left corner in the art. `h` goes down to the floor. `own`: the colours of the art;
 *   `shades`: two greys as bright as it, one a little warm and one a little cold. null for empty art
 */
export function bodyOf(rgba, width, height) {
  let [left, top, right] = [width, height, -1];
  for (let i = 0; i < width * height; i++) {
    if (rgba[i * 4 + 3] < SOLID) continue;
    const x = i % width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, Math.floor(i / width));
  }
  if (right < 0) return null;
  const w = right - left + 1;
  const h = height - top;
  const mask = new Uint8Array(w * h);
  const own = new Uint32Array(w * h);
  const shades = [new Uint32Array(w * h), new Uint32Array(w * h)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const from = ((y + top) * width + x + left) * 4;
      if (rgba[from + 3] < SOLID) continue;
      const to = y * w + x;
      const [r, g, b] = [rgba[from], rgba[from + 1], rgba[from + 2]];
      mask[to] = 1;
      own[to] = colorOf(r, g, b);
      // equally bright, so that an effect treats both alike; and never red enough to count as skin
      const grey = Math.round(Math.max(40, Math.min(215, 0.299 * r + 0.587 * g + 0.114 * b)));
      shades[0][to] = colorOf(grey + WARM, grey, grey - COLD);
      shades[1][to] = colorOf(grey - WARM, grey, grey + COLD);
    }
  }
  return { w, h, x: left, y: top, mask, own, shades, head: headOf(mask, w, h) };
}
const WARM = 7;
const COLD = 18;

/** A colour for each of the two shades that is taken for the body itself, and so isn't seen. */
export const UNSEEN = [100 - COLD, 100 + COLD].map((blue) => `#646464`.slice(0, 5) + blue.toString(16).padStart(2, "0"));

/**
 * What was mixed into the body: `a` and `b` are the same pixel of an effect on each of the two shades.
 * @returns {{share: number, r: number, g: number, b: number}} how much of the body is left, and the colour that covers the rest
 */
export function unmix(a, b, shade) {
  const blue = (c) => (c >>> 16) & 255;
  const share = Math.max(0, Math.min(1, (blue(b) - blue(a)) / (2 * COLD)));
  const rest = 1 - share;
  const added = (shift) => (rest < 0.02 ? 0 : Math.max(0, Math.min(255, (((a >>> shift) & 255) - share * ((shade >>> shift) & 255)) / rest)));
  return { share, r: added(0), g: added(8), b: added(16) };
}
