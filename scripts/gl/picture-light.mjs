/**
 * The backdrop as a small grid of light. For a character standing at x, each side is the bright,
 * colourful part of the picture on that side, nearer parts counting more; the darker side also gives
 * less light. Behind is read around the head and shoulders.
 */
import { loadMedia, releaseMedia } from "./media.mjs";

const COLUMNS = 48;
const ROWS = 27;
/** The lowest part of a picture is floor and gives no light. */
const LIT_ROWS = ROWS * 0.86;

/** How much a cell counts: u is how far it lies to the right of the character, y its height from the top. */
function nearness(u, y, side) {
  if (!side) return Math.exp(-(u * u) / 0.02 - ((y - 0.35) * (y - 0.35)) / 0.06);
  if (u * side <= 0.03) return 0;
  return Math.exp(-(Math.abs(u) - 0.03) / 0.3);
}

export class PictureLight {
  /** RGBA of the grid, or null while the picture isn't read (or can't be). */
  #pixels = null;

  /**
   * @param {string} src     a picture, or a video (its first frame is read)
   * @param {() => void} [done]  called once, when it has been read or has turned out to be unreadable
   */
  constructor(src, done) {
    this.#read(src).then(() => done?.());
  }

  async #read(src) {
    try {
      const element = await loadMedia(src);
      const canvas = document.createElement("canvas");
      canvas.width = COLUMNS;
      canvas.height = ROWS;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(element, 0, 0, COLUMNS, ROWS);
      this.#pixels = ctx.getImageData(0, 0, COLUMNS, ROWS).data;
      releaseMedia(element);
    } catch {
      this.#pixels = null;
    }
  }

  /** The picture's average colour as a grading colour, [r, g, b] 0.42-1.02, or null when unreadable. */
  mean() {
    const px = this.#pixels;
    if (!px) return null;
    const sum = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) {
      for (let k = 0; k < 3; k++) sum[k] += px[i + k];
    }
    const most = Math.max(...sum) || 1;
    return sum.map((v) => 0.42 + (0.6 * v) / most);
  }

  /**
   * The light that reaches a character.
   * @param {number} x     where they stand, 0-1 across the picture
   * @param {-1|0|1} side  from the left, from behind, from the right
   * @returns {{c: number[], e: number}|null} colour and energy, both 0-1; null when unreadable
   */
  read(x, side) {
    const px = this.#pixels;
    if (!px) return null;
    const sum = [0, 0, 0];
    let weight = 0;
    let energy = 0;
    let count = 0;
    for (let j = 0; j < LIT_ROWS; j++) {
      for (let i = 0; i < COLUMNS; i++) {
        const near = nearness((i + 0.5) / COLUMNS - x, (j + 0.5) / ROWS, side);
        if (near < 0.01) continue;
        const k = (j * COLUMNS + i) * 4;
        const r = px[k] / 255;
        const g = px[k + 1] / 255;
        const b = px[k + 2] / 255;
        const most = Math.max(r, g, b);
        const saturation = most ? (most - Math.min(r, g, b)) / most : 0;
        const w = near * most * most * (0.25 + saturation);
        sum[0] += r * w;
        sum[1] += g * w;
        sum[2] += b * w;
        weight += w;
        energy += near * most * most;
        count += near;
      }
    }
    if (!weight) return null;
    const peak = Math.max(...sum) || 1;
    const color = sum.map((v) => v / peak);
    const low = Math.min(...color);
    return {
      c: color.map((v) => Math.max(0.12, (v - low * 0.45) / (1 - low * 0.45))),
      e: Math.min(1, 0.45 + Math.sqrt(energy / count) * 1.15)
    };
  }
}
