/**
 * The pixel effects where the stage isn't painted on a canvas: each actor's box gets two small canvases,
 * one behind it and one over it. They aren't in the box, which is still unseen when an arrival begins.
 * Runs only while there is something to show.
 */
import { Easing, Fade } from "../easing.mjs";
import { SECONDS } from "../tempo.mjs";
import { shrunk } from "../gl/media.mjs";
import { PixelCast } from "./cast.mjs";

const FRAME_MS = 1000 / 20;
const MAX_STEP = 0.1;
/** Room for the effects in heights of the box: to each side of its middle, above it, and below its feet. */
const BESIDE = 1.3;
const ABOVE = 0.9;
const BELOW = 0.12;
/** Most pixels of a canvas's longer side. */
const LONGEST = 1600;

/** The picture of a frame as a canvas: its colours are multiplied by their opacity, which ImageData doesn't know. */
const drawn = new WeakMap();
function canvasOf(picture) {
  let canvas = drawn.get(picture);
  if (canvas) return canvas;
  const { w, h, pixels } = picture;
  const plain = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    // light is brighter than its opacity allows here
    const a = Math.max(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]);
    if (!a) continue;
    for (let k = 0; k < 3; k++) plain[i + k] = (pixels[i + k] / a) * 255;
    plain[i + 3] = a;
  }
  canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d").putImageData(new ImageData(plain, w, h), 0, 0);
  drawn.set(picture, canvas);
  return canvas;
}

/**
 * The canvas for someone's effects: their surroundings as far as the stage reaches.
 * @param {{x: number, y: number, h: number}} feet  where they stand, and their height, in CSS pixels
 * @param {{w: number, h: number}} stage
 * @param {number} px  CSS pixels for one of the effect
 * @returns {{left: number, top: number, w: number, h: number, scale: number}|null}  `scale`: canvas pixels
 *   for each CSS pixel, so that one of the effect is a whole number of them; null when it is all off the stage
 */
export function canvasBox({ x, y, h }, stage, px) {
  const left = Math.max(0, Math.round(x - BESIDE * h));
  const top = Math.max(0, Math.round(y - (1 + ABOVE) * h));
  const box = { left, top, w: Math.min(stage.w, Math.round(x + BESIDE * h)) - left, h: Math.min(stage.h, Math.round(y + BELOW * h)) - top };
  if (box.w <= 0 || box.h <= 0) return null;
  const most = Math.min(1, LONGEST / Math.max(box.w, box.h));
  const scale = most === 1 ? 1 : (Math.floor(most * px) || most * px) / px;
  return { ...box, scale };
}

export class DomPixels {
  #root;
  #reduced;
  #easing = new Easing();
  #cast;
  #art = new Map();
  /** actorId -> { a, place, back, front, here: Fade } */
  #boxes = new Map();
  #shown = false;
  #timer = null;
  #last = null;
  #now = 0;

  /**
   * @param {object} options
   * @param {HTMLElement} options.root  the stage element
   * @param {() => boolean} options.reduced
   */
  constructor({ root, reduced }) {
    this.#root = root;
    this.#reduced = reduced;
    this.#cast = new PixelCast({ easing: this.#easing, pixelsOf: (...args) => this.#pixelsOf(...args) });
  }

  get playing() {
    return this.#cast.playing;
  }

  #pixelsOf(src, rows, floor, mirror) {
    const img = this.#art.get(src);
    if (!img) return null;
    const width = Math.max(1, Math.round((rows * (img.naturalWidth ?? img.videoWidth)) / (img.naturalHeight ?? img.videoHeight)));
    try {
      return { rgba: shrunk(img, width, rows, floor, mirror), width, height: floor };
    } catch {
      return false; // from a server that doesn't let us read it
    }
  }

  /**
   * Everyone who has their art in a box now, with their places; anyone else has no effects here.
   * @param {{a: object, place: object}[]} boxes  records of the view: { el, motion, entry, leaving }
   * @param {boolean} shown  whether the stage is seen
   */
  show(boxes, shown) {
    this.#shown = shown;
    const ids = new Set(boxes.map(({ a }) => a.entry.actorId));
    for (const id of this.#boxes.keys()) if (!ids.has(id)) this.#drop(id);
    for (const { a, place } of boxes) {
      const { actorId: id } = a.entry;
      const box = this.#boxes.get(id);
      if (box?.a === a) box.place = place;
      else {
        this.#drop(id);
        this.#boxes.set(id, { a, place, back: null, front: null, here: new Fade(a.el.classList.contains("scs-in") ? 1 : 0) });
      }
    }
    this.#next();
  }

  #drop(id) {
    const box = this.#boxes.get(id);
    if (!box) return;
    box.back?.remove();
    box.front?.remove();
    this.#boxes.delete(id);
    this.#cast.drop(id);
    this.#easing.drop(`figure:${id}:`);
  }

  #player(id) {
    const { a, place } = this.#boxes.get(id);
    const img = a.motion.querySelector(".scs-art:not(.scs-unseen)");
    const ready = img && (img.naturalWidth || img.videoWidth);
    const src = ready ? a.entry.img : null;
    if (src) this.#art.set(src, img);
    return { id, src, place, mirror: a.entry.mirror, status: a.entry.status ?? {} };
  }

  act(id, kind) {
    if (!this.#boxes.has(id) || !this.#shown || this.#reduced()) return;
    this.#cast.act(kind, this.#player(id), this.#now);
    this.#next();
  }

  /** The pixel effect of an arrival. */
  arrive(id, kind) {
    if (!this.#boxes.has(id) || this.#reduced()) return;
    this.#cast.play(`arrive.${kind}`, this.#player(id), this.#now);
    this.#next();
  }

  get #busy() {
    if (!this.#shown || !this.#boxes.size) return false;
    return this.#cast.busy || [...this.#boxes.values()].some(({ a }) => Object.keys(a.entry.status ?? {}).length);
  }

  #next() {
    if (this.#timer || !this.#busy) return;
    this.#timer = setTimeout(() => requestAnimationFrame((ms) => {
      this.#timer = null;
      if (this.#boxes.size) this.#paint(ms);
      this.#next();
    }), FRAME_MS - 1000 / 60);
  }

  #paint(ms) {
    const dt = Math.min(MAX_STEP, this.#last === null ? 0 : (ms - this.#last) / 1000);
    this.#last = ms;
    this.#now += dt;
    const height = this.#root.clientHeight;
    const stage = this.#root.getBoundingClientRect();
    this.#cast.size(this.#root.clientWidth, height, 1);
    this.#art.clear();
    const time = { now: this.#now, dt, light: false, still: this.#reduced(), others: this.#boxes.size };
    for (const [id, box] of this.#boxes) {
      const { a } = box;
      const at = a.el.getBoundingClientRect();
      const feet = { x: (at.left + at.right) / 2 - stage.left, y: at.bottom - stage.top, h: a.el.offsetHeight, z: a.el.style.zIndex };
      const there = box.here.step(!a.leaving && a.el.classList.contains("scs-in"), dt, SECONDS.soft, SECONDS.soft);
      const { layers } = this.#cast.step({ ...this.#player(id), here: !a.leaving, there }, time);
      this.#draw(box, "back", layers, feet);
      this.#draw(box, "front", layers, feet);
    }
  }

  #draw(box, side, layers, { x, y, h, z }) {
    const pictures = layers.filter((layer) => layer.frame[side]);
    const at = pictures.length ? canvasBox({ x, y, h }, { w: this.#root.clientWidth, h: this.#root.clientHeight }, h / pictures[0].rows) : null;
    if (!at) {
      box[side]?.remove();
      box[side] = null;
      return;
    }
    const canvas = (box[side] ??= this.#canvas(box.a.el, side));
    const { scale } = at;
    Object.assign(canvas, { width: Math.ceil(at.w * scale), height: Math.ceil(at.h * scale) }); // and it is empty again
    Object.assign(canvas.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${canvas.width / scale}px`, height: `${canvas.height / scale}px`, zIndex: z });
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = "source-over";
    for (const { frame, op, rows, floor, flip, dx } of pictures) {
      const picture = frame[side];
      const px = (h / rows) * scale;
      const left = flip ? -picture.x - picture.w : picture.x;
      ctx.globalAlpha = op;
      ctx.save();
      ctx.translate(Math.round((x - at.left) * scale + (left + dx) * px), Math.round((y - h - at.top) * scale + (floor + picture.y) * px));
      if (flip) {
        ctx.translate(picture.w * px, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(canvasOf(picture), 0, 0, picture.w * px, picture.h * px);
      ctx.restore();
    }
  }

  #canvas(el, side) {
    const canvas = document.createElement("canvas");
    canvas.className = "scs-pixels";
    canvas.setAttribute("aria-hidden", "true");
    // beside each other in the same place of the order: the later one is in front
    if (side === "back") el.before(canvas);
    else el.after(canvas);
    return canvas;
  }

  dispose() {
    this.show([], false);
    clearTimeout(this.#timer);
  }
}
