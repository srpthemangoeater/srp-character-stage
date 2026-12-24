/**
 * Pictures and videos for the stage canvas: loading them, finding the outline of their drawing, and
 * keeping them as textures. Works without a texture too, so a lost WebGL context loses nothing.
 */
import { MARGIN, SOFTNESS } from "./figure-shader.mjs";

export const VIDEO = /\.(webm|mp4|m4v|ogv)(\?|$)/i;

/** Enough of a video has loaded to show its current frame. */
const HAS_FRAME = 2;
/** Milliseconds between two tries to start a video that stands still. */
const PLAY_AGAIN = 1000;
const OUTLINE_HEIGHT = 256;
/** How long a file may take before it counts as one that can't be had (ms). It is still used if it comes later. */
const PATIENCE = 15000;

/** @returns {Promise<HTMLImageElement>} */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`can't load ${src}`));
    image.src = src;
  });
}

/** @returns {Promise<HTMLVideoElement>} ready with its first frame, not playing yet */
function loadVideo(src) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadeddata = () => resolve(video);
    video.onerror = () => reject(new Error(`can't load ${src}`));
    video.src = src;
  });
}

/** Load a picture or a video by its file name; rejects when it can't be read. */
export const loadMedia = (src) => (VIDEO.test(src) ? loadVideo(src) : loadImage(src));

function sizeOf(element) {
  const width = element.naturalWidth ?? element.videoWidth ?? element.width;
  const height = element.naturalHeight ?? element.videoHeight ?? element.height;
  return { width, height };
}

/**
 * A picture made smaller, or itself when it is small enough. On the graphics card a picture of 8192 x 8192
 * takes 358 MB, in every canvas that shows it.
 * @param {number} longest  most pixels of its longer side; a video stays as it is
 * @returns {Promise<HTMLImageElement|HTMLVideoElement|ImageBitmap>}
 */
async function atMost(element, longest = Infinity) {
  const { width, height } = sizeOf(element);
  const scale = longest / Math.max(width, height);
  if (element instanceof HTMLVideoElement || !(scale < 1)) return element;
  const small = (length) => Math.max(1, Math.round(length * scale));
  return createImageBitmap(element, { resizeWidth: small(width), resizeHeight: small(height), resizeQuality: "high", premultiplyAlpha: "premultiply" });
}

/** Let go of a file at once: stop a video, free a picture that was made smaller. */
export function releaseMedia(element) {
  if (element instanceof ImageBitmap) return element.close();
  if (!(element instanceof HTMLVideoElement)) return;
  element.onerror = null;
  element.pause();
  element.removeAttribute("src");
  element.load();
}

const FAR = 1e12;

/** Squared distance along one line of the grid to the nearest seed (Felzenszwalb and Huttenlocher). */
function distanceLine(grid, offset, step, count, work) {
  const { f, q, v, z } = work;
  for (let i = 0; i < count; i++) f[i] = grid[offset + i * step];
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let i = 1; i < count; i++) {
    let x;
    do {
      const r = v[k];
      x = (f[i] + i * i - f[r] - r * r) / (2 * i - 2 * r);
    } while (x <= z[k] && --k > -1);
    k++;
    v[k] = i;
    z[k] = x;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let i = 0; i < count; i++) {
    while (z[k + 1] < i) k++;
    q[i] = (i - v[k]) ** 2 + f[v[k]];
  }
  for (let i = 0; i < count; i++) grid[offset + i * step] = q[i];
}

/** How far a pixel of this opacity is from the outline, squared; half-covered pixels lie on it. */
function seed(opacity, inside) {
  const nothing = inside ? opacity <= 0 : opacity >= 1;
  const full = inside ? opacity >= 1 : opacity <= 0;
  if (nothing) return 0;
  if (full) return FAR;
  const over = inside ? opacity - 0.5 : 0.5 - opacity;
  return over > 0 ? over * over : 0;
}

/** Squared distance in pixels to the outline, from the inside or from the outside. */
function squaredDistances(rgba, w, h, inside) {
  const grid = new Float64Array(w * h);
  for (let i = 0; i < grid.length; i++) grid[i] = seed(rgba[i * 4 + 3] / 255, inside);
  const n = Math.max(w, h);
  const work = { f: new Float64Array(n), q: new Float64Array(n), v: new Int32Array(n), z: new Float64Array(n + 1) };
  for (let x = 0; x < w; x++) distanceLine(grid, x, w, h, work);
  for (let y = 0; y < h; y++) distanceLine(grid, y * w, 1, w, work);
  return grid;
}

/** Blur a grid in place, by a Gaussian of this many pixels, along both directions. Around it there is nothing. */
function gaussian(grid, w, h, sigma) {
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + 2 * b, -weights[0]);
  const line = new Float32Array(Math.max(w, h) + 2 * reach);
  const along = (offset, step, count) => {
    for (let i = 0; i < count; i++) line[reach + i] = grid[offset + i * step];
    line.fill(0, reach + count);
    for (let i = 0; i < count; i++) {
      let v = line[reach + i] * weights[0];
      for (let k = 1; k <= reach; k++) v += (line[reach + i - k] + line[reach + i + k]) * weights[k];
      grid[offset + i * step] = v / sum;
    }
  };
  for (let y = 0; y < h; y++) along(y * w, 1, w);
  for (let x = 0; x < w; x++) along(x, w, h);
}

/** The figure's shape, blurred by each SOFTNESS: four values for every pixel of the outline. */
export function softShapes(rgba, w, h, unit) {
  const grid = new Float32Array(w * h);
  for (let i = 0; i < grid.length; i++) grid[i] = rgba[i * 4 + 3] / 255;
  const soft = new Float32Array(w * h * 4);
  let done = 0;
  SOFTNESS.forEach((sigma, level) => {
    // a blur on top of a blur: their squares add up
    gaussian(grid, w, h, Math.sqrt(sigma * sigma - done * done) * unit);
    done = sigma;
    for (let i = 0; i < grid.length; i++) soft[i * 4 + level] = grid[i];
  });
  return soft;
}

/**
 * Distance to the outline in figure heights (negative inside), over the whole quad a figure is drawn
 * on, so bolts and edges can follow any transparent picture.
 */
export function outlineOf(element, aspect) {
  const h = OUTLINE_HEIGHT;
  const unit = h / MARGIN.height;
  const w = Math.round((h * (aspect + 2 * MARGIN.side)) / MARGIN.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(element, MARGIN.side * unit, MARGIN.top * unit, aspect * unit, unit);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const outside = squaredDistances(rgba, w, h, false);
  const inside = squaredDistances(rgba, w, h, true);
  const distance = new Float32Array(w * h);
  for (let i = 0; i < distance.length; i++) {
    const d = (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / unit;
    distance[i] = Math.max(-1, Math.min(1, d));
  }
  return { w, h, distance, soft: softShapes(rgba, w, h, unit) };
}

/**
 * The upper part of a picture made very small, e.g. for effects that follow its outline.
 * @param {number} width   of the whole picture, in pixels
 * @param {number} height
 * @param {number} rows    how many of them from the top
 * @returns {Uint8ClampedArray} RGBA
 */
export function shrunk(element, width, height, rows, mirror) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(element, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, rows).data;
}

/** An empty texture without repeats, left bound to unit 0. */
export function makeTexture(gl, minFilter) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
  return texture;
}

/** One loaded file and its textures: the art, the distance to its outline, and its shape blurred. */
export class StageMedia {
  #element;
  #outline;
  // of a video: whether it shows a frame that isn't uploaded yet, and what tells us so
  #newFrame = false;
  #frameWatch = null;
  #shownTime = -1;
  #triedToPlay = 0;
  #skipped = 0;

  /** @param {HTMLImageElement|HTMLVideoElement|ImageBitmap} element  loaded; throws when its pixels can't be read */
  constructor(element) {
    const { width, height } = sizeOf(element);
    if (!width || !height) throw new Error("the picture has no size of its own");
    this.#element = element;
    this.longest = Math.max(width, height);
    this.aspect = width / height;
    this.#outline = outlineOf(element, this.aspect);
    this.art = null;
    this.sdf = null;
    this.soft = null;
    if (!this.isVideo) return;
    this.#play();
    if (element.requestVideoFrameCallback) this.#watchFrames();
  }

  get isVideo() {
    return this.#element instanceof HTMLVideoElement;
  }

  /** A refused or interrupted start leaves it on the frame it shows, until the next try. */
  #play() {
    this.#triedToPlay = performance.now();
    this.#element.play().catch(() => {});
  }

  #watchFrames() {
    this.#frameWatch = this.#element.requestVideoFrameCallback(() => {
      this.#newFrame = true;
      this.#watchFrames();
    });
  }

  /** Whether the video shows something else than its texture. */
  get #movedOn() {
    if (this.#element.readyState < HAS_FRAME) return false;
    if (this.#frameWatch !== null) return this.#newFrame;
    return this.#element.currentTime !== this.#shownTime; // a running clock: more often than there are frames
  }

  /** Its upper part in very few pixels: see shrunk(). */
  shrunk(height, rows, mirror) {
    const width = Math.max(1, Math.round(this.aspect * height));
    return { rgba: shrunk(this.#element, width, height, rows, mirror), width, height: rows };
  }

  /** Make the textures, unless they are there. */
  upload(gl) {
    if (this.art) return;
    this.art = makeTexture(gl, gl.LINEAR_MIPMAP_LINEAR);
    this.#uploadArt(gl);
    this.sdf = makeTexture(gl, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const { w, h, distance, soft } = this.#outline;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, distance);
    this.soft = makeTexture(gl, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, soft);
  }

  #uploadArt(gl) {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.#element);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (!this.isVideo) return;
    this.#newFrame = false;
    this.#shownTime = this.#element.currentTime;
  }

  /**
   * Put the art on texture unit 0; a video that has moved on is uploaded first.
   * @param {boolean} sparing  upload only every second frame of it
   */
  bindArt(gl, sparing = false) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.art);
    if (!this.isVideo) return;
    if (this.#element.paused && performance.now() - this.#triedToPlay >= PLAY_AGAIN) this.#play();
    if (!this.#movedOn) return;
    if (sparing && this.#skipped++ % 2 === 0) this.#newFrame = false;
    else this.#uploadArt(gl);
  }

  /** Put the outline on texture unit 1, and the blurred shape on unit 2. */
  bindOutline(gl) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sdf);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.soft);
  }

  /** The textures went with the context; upload() makes new ones. */
  forgetTextures() {
    this.art = null;
    this.sdf = null;
    this.soft = null;
  }

  release(gl) {
    gl?.deleteTexture(this.art);
    gl?.deleteTexture(this.sdf);
    gl?.deleteTexture(this.soft);
    this.forgetTextures();
    if (this.#frameWatch !== null) this.#element.cancelVideoFrameCallback(this.#frameWatch);
    this.#frameWatch = null;
    releaseMedia(this.#element);
  }
}

/** Every file one canvas has loaded, by its address. */
export class MediaShelf {
  #gl;
  #disposed = false;
  /** src -> { promise, media, failed } */
  #files = new Map();

  /** @param {WebGL2RenderingContext|null} gl  without one, files still load and tell their aspect */
  constructor(gl) {
    this.#gl = gl;
  }

  /**
   * A video starts playing, and is decoded until it is pruned, drawn or not.
   * @param {number} [longest]  most pixels of a picture's longer side; the first one asked for counts
   * @param {(aspect: number) => void} [late]  the file has come after all, after it had counted as failed
   * @returns {Promise<{ok: boolean, aspect: number|null}>} never rejects
   */
  load(src, longest, late) {
    let file = this.#files.get(src);
    if (!file) {
      file = { promise: null, media: null, failed: false };
      this.#files.set(src, file);
      const waited = new Promise((resolve) => {
        file.timer = setTimeout(() => {
          file.failed = true;
          resolve({ ok: false, aspect: null });
        }, PATIENCE);
      });
      const fetched = this.#fetch(src, file, longest);
      fetched.then(({ ok, aspect }) => {
        clearTimeout(file.timer);
        if (ok && file.failed) {
          file.failed = false;
          late?.(aspect);
        }
      });
      file.promise = Promise.race([fetched, waited]);
    }
    return file.promise;
  }

  async #fetch(src, file, longest) {
    let element = null;
    try {
      element = await atMost(await loadMedia(src), longest);
      if (this.#disposed || this.#files.get(src) !== file) throw new Error("nobody needs it any more");
      const media = new StageMedia(element);
      this.#upload(media);
      file.media = media;
      return { ok: true, aspect: media.aspect };
    } catch {
      file.failed = true;
      if (element) releaseMedia(element);
      return { ok: false, aspect: null };
    }
  }

  /** Without a working context the file is kept as it is, and restore() uploads it. */
  #upload(media) {
    // asked directly: the context is gone for a while before its event says so
    if (!this.#gl || this.#gl.isContextLost()) return;
    const limit = this.#gl.getParameter(this.#gl.MAX_TEXTURE_SIZE);
    if (media.longest > limit) throw new Error(`larger than ${limit} pixels`);
    media.upload(this.#gl);
  }

  ready(src) {
    return !!this.#files.get(src)?.media;
  }

  failed(src) {
    return !!this.#files.get(src)?.failed;
  }

  /** The file if it can be drawn now. @returns {StageMedia|null} */
  get(src) {
    const media = this.#files.get(src)?.media;
    return media?.art ? media : null;
  }

  /** Free every file that isn't in `keep`, except those still loading. The only way to stop a video. */
  prune(keep) {
    for (const [src, file] of this.#files) {
      if (keep.has(src) || (!file.media && !file.failed)) continue;
      file.media?.release(this.#gl);
      this.#files.delete(src);
    }
    // the memory is given back with the next drawing, and after the stage has closed there is none
    this.#gl?.flush();
  }

  /** The context is gone, and the textures with it. */
  lose() {
    for (const { media } of this.#files.values()) media?.forgetTextures();
  }

  /** The context is back: upload everything that has no textures. */
  restore() {
    for (const file of this.#files.values()) {
      if (!file.media) continue;
      try {
        this.#upload(file.media);
      } catch {
        file.media.release(this.#gl);
        file.media = null;
        file.failed = true;
      }
    }
  }

  dispose() {
    this.#disposed = true;
    for (const { media, timer } of this.#files.values()) {
      clearTimeout(timer);
      media?.release(this.#gl);
    }
    this.#files.clear();
  }
}
