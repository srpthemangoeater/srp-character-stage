/**
 * The stage's drawing engine: backdrop, weather, particles, characters and wet glass on one WebGL2
 * canvas. It draws what it is told for the moment it is told; what should be shown when, and reduced
 * motion, are the painter's business.
 */
import { ACTOR_FX, WEATHER, PARTICLES, AIR } from "../fx-catalog.mjs";
import { AREA_VERTEX } from "./shader-kit.mjs";
import { Programs } from "./programs.mjs";
import { FIGURE_VERTEX, FIGURE_FRAGMENT, WET_FIGURE_FRAGMENT, EXIT_KINDS } from "./figure-shader.mjs";
import { PICTURE_FRAGMENT } from "./picture-shader.mjs";
import { POINTS_VERTEX, POINTS_FRAGMENT, PARTICLE_COUNT } from "./points-shader.mjs";
import { GLASS_FRAGMENT } from "./glass-shader.mjs";
import { SPLASH_VERTEX, SPLASH_FRAGMENT } from "./splash-shader.mjs";
import { isWet, setWetness, dropsOn, drawDrops } from "./figure-rain.mjs";
import { roomFor } from "./figure-room.mjs";
import { MediaShelf, makeTexture } from "./media.mjs";
import { SceneValues, placeOfAir, styleOf } from "./scene-values.mjs";
import { FxEase } from "./fx-ease.mjs";
import { Finish, FINISH_SOURCES } from "./finish.mjs";
import { PIXEL_VERTEX, PIXEL_FRAGMENT, PixelLayers } from "./pixel-layers.mjs";

/** @typedef {[number, number, number]} RGB  each 0-1; light and grading may go above 1 */

/**
 * One character to draw. Only `src`, `x`, `y` and `h` are needed. Lengths are in the units of the
 * W and H given to `draw`.
 * @typedef {object} StageItem
 * @property {string} src       art that has been loaded; a figure whose art isn't ready is left out
 * @property {number} x         middle of the art
 * @property {number} y         its feet (the bottom of the art), from the top of the stage
 * @property {number} h         height of the art
 * @property {boolean} [mirror] flip it; light, dust and other directions stay the stage's
 * @property {Object<string, number>} [fx]  strength 0-1 by ACTOR_FX slug
 * @property {string} [key]     whose it is: with a key, changes of `fx` between draws are eased here
 *   (a key not drawn for 2 s is forgotten and starts anew)
 * @property {boolean} [cut]    show `fx` as given at once and forget what was eased
 * @property {RGB} [col]        colour of the tinted effects
 * @property {number} [seed]    a small number that keeps two figures from moving alike (0)
 * @property {number} [dim]     brightness (1)
 * @property {number} [op]      opacity (1)
 * @property {string} [exit]    how it dissolves: an EXIT_KINDS slug; anything else is a plain fade
 * @property {number} [prog]    how far it is gone: 0 all there, 1 gone (0)
 * @property {RGB|null} [xc]    colour of the dissolve; null for the kind's own
 * @property {-1|0|1} [dir]     where dust blows: left, up, right (1)
 * @property {RGB} [rimL]       light from the left side of the stage, strength included (none)
 * @property {RGB} [rimR]       the same from the right
 * @property {number} [rb]      blur of that light, 0-1 (0.25)
 * @property {RGB} [backCol]    colour of the backlight
 * @property {number} [rays]    how much of its glow is beams instead of an even haze, 0-1 (0)
 * @property {number} [bk]      its strength, 0-1 (0)
 * @property {[number, number, number, number]} [grade]  grading colour and strength 0-1
 * @property {import("./figure-rain.mjs").Wetness|null} [wet]  the rain that falls on them (none)
 * @property {import("../pixel/cast.mjs").PixelLayer[]} [pixels]  pixel effects on them (none)
 * @property {"back"|"front"} [side]  only those behind them, or only those in front of them (both)
 * @property {[number, number]} [shaken]  moved by so much, in figure heights
 */

/**
 * How the scene looks at one moment. `opt`, `colors`, `at`, `wind`, `bri`, `sat` and `con` are as in
 * the stage state (catalog slugs and fractions, no percentages), so `{...scene, sfx: scene.fx}` can be
 * drawn. The short names are for a painter that eases: each one given wins over what it stands for.
 * Points are [x, y] in stage heights unless said otherwise; keys are slugs from the catalog.
 * @typedef {object} SceneFrame
 * @property {Object<string, number>} sfx  strength 0-1 by SCENE_FX slug
 * @property {Object<string, number>} [fd] how far each has faded in, 0-1; when given it names every effect
 * @property {Object<string, "behind"|"both"|"front">} [at]  where an air effect is drawn (DEFAULT_AT)
 * @property {Object<string, {v?: number, p?: number[]}>} [opt]  `p`: settings 0-1, used without `ps`.
 *   `v`: index of the style, used where `vr` has none; without `C` it also picks the style's own colour.
 *   Nothing else of `opt` is read: size and source come in as `sz`, `org`, `area` and `po`
 * @property {Object<string, string>} [colors]  "#rrggbb"; `pcol` is the tint
 * @property {number} bri                  brightness, saturation and contrast; 1 is unchanged
 * @property {number} sat
 * @property {number} con
 * @property {number} [wind]               -1 left, 0 still, 1 right (0)
 * @property {number} [wv]                 the eased wind, instead of `wind`
 * @property {number} [wt]                 how far the wind has carried things: `wv` summed over seconds
 * @property {Object<string, [number, number, number]>} [ps]  three settings 0-1 of every picture and
 *   weather effect; where SPEED_SETTING names one, that slot holds the effect's own clock in seconds
 * @property {Object<string, [number, number, number, number]>} [pc]  colour of every picture effect and how much of it
 * @property {Object<string, [number, number, number]>} [po]  centre of every picture effect, 0-1 of the
 *   picture, and 1 when it comes from that point
 * @property {Object<string, number>} [vr] index of the style, by effect, instead of `opt[key].v` (0)
 * @property {Object<string, number>} [sz] size of a particle effect (1)
 * @property {RGB[]} [C]                   colours of the air effects in AIR order, instead of `colors`
 * @property {Object<string, boolean>} [all]  by COVERING slug: whether it covers everything, instead of `opt[key].all`
 * @property {RGB} [leak]                  colour of the light leak, instead of `colors.leak`
 * @property {number} [bar]                height of a letterbox bar, 0-1 of the area, instead of what its style asks for
 * @property {RGB} [tint]                  the tint, instead of `colors.pcol`
 * @property {number} [ta]                 how much of it, 0-1
 * @property {Object<string, [number, number]>} [org]  the point a particle effect comes from
 * @property {Object<string, [number, number, number]>} [area]  an AREAS value for a particle effect
 * @property {number[][]} [faces]          up to six [x, y, radius] that particles in front leave clear
 * @property {number} [fa]                 opacity of the whole layer, for crossfades (1)
 * @property {boolean} [bare]              leave the particles out
 * @property {boolean} [onlyParticles]     leave everything else out: the picture, its effects and the weather
 * @property {number} [zoom]               below 1 on small previews: larger and fewer particles; `org`,
 *   `area` and `sz` are ignored
 */

/** The shaders, in the order a scene needs them. */
const SOURCES = {
  figure: [FIGURE_VERTEX, FIGURE_FRAGMENT],
  picture: [AREA_VERTEX, PICTURE_FRAGMENT],
  points: [POINTS_VERTEX, POINTS_FRAGMENT],
  glass: [AREA_VERTEX, GLASS_FRAGMENT],
  ...FINISH_SOURCES,
  wetFigure: [FIGURE_VERTEX, WET_FIGURE_FRAGMENT],
  splash: [SPLASH_VERTEX, SPLASH_FRAGMENT],
  pixels: [PIXEL_VERTEX, PIXEL_FRAGMENT]
};
/** Those of them that only some stages need: the others open without waiting for them. */
const LATER = new Set([...Object.keys(FINISH_SOURCES), "wetFigure", "splash", "pixels"]);
const QUAD = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
const MAX_FACES = 6;
/** Seconds after which particles, and drops on glass, have spread out. */
const PARTICLES_START = 40;
const GLASS_START = 60;

const BLACK = [0, 0, 0];
const PALE_GREEN = [0.72, 0.95, 0.86];
const ELECTRIC_BLUE = [0.55, 0.75, 1];
const NO_GRADE = [1, 1, 1, 0];
/** Most that shaking lifts a figure, in figure heights. */
const SHAKEN = 0.003;
const EVERYWHERE = [0.5, 1, 0];
const PARTICLE_AIR = PARTICLES.map((key) => AIR.indexOf(key));
const WEATHER_AIR = WEATHER.map((key) => AIR.indexOf(key));

export class StageGL {
  #canvas;
  #gl;
  #lost = false;
  #disposed = false;
  /** @type {Programs|null} */
  #programs = null;
  #inUse = null;
  #quad = null;
  #blank = null;
  #copy = null;
  /** @type {Finish|null} */
  #finish = null;
  /** @type {PixelLayers|null} */
  #pixels = null;
  #shelf;
  #ease = new FxEase();
  #values = new SceneValues();
  // filled again for every figure, so that drawing leaves nothing to clean up
  #actorFx = new Float32Array(ACTOR_FX.length);
  #faces = new Float32Array(MAX_FACES * 3);

  /** Share of the particles that are drawn: 1, or less on slow machines. */
  particleShare = 1;
  /** Light quality: only every second frame of a video is uploaded, and the finish is coarser. */
  sparing = false;
  /** @type {((ok: boolean) => void)|null} called when drawing stops being possible, and when it works again */
  onChange = null;

  /** @param {HTMLCanvasElement} canvas  not used by anything else, and of no use after dispose() */
  constructor(canvas) {
    this.#canvas = canvas;
    this.#gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    this.#shelf = new MediaShelf(this.#gl);
    if (!this.#gl) return;
    canvas.addEventListener("webglcontextlost", this.#onLost);
    canvas.addEventListener("webglcontextrestored", this.#onRestored);
    this.#setUp();
  }

  /** Whether it can draw. False without WebGL2, while the context is lost, and after dispose(). */
  get ok() {
    return !this.#disposed && !this.#lost && !!this.#programs && !this.#programs.failed("figure");
  }

  /** The context, for callers that limit drawing to a tile with the scissor test. */
  get gl() {
    return this.#gl;
  }

  // ---- context ----
  #setUp() {
    const gl = this.#gl;
    this.#inUse = null;
    this.#copy = null;
    this.#lost = gl.isContextLost();
    if (this.#lost) return;
    this.#programs = new Programs(gl, SOURCES, LATER);
    this.#finish = new Finish(gl, (name) => this.#use(name), this.#values);
    this.#pixels = new PixelLayers(gl);
    this.#quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#quad);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // stands in for the picture where there is none
    this.#blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  }

  /**
   * Have the shaders built that aren't yet: see Programs#warmUp.
   * @param {boolean} finish  whether the stage has a finish
   * @returns {boolean} whether that takes longer
   */
  warmUp(finish = false) {
    return this.ok && this.#programs.warmUp(finish ? Object.keys(FINISH_SOURCES) : []);
  }

  #onLost = (event) => {
    event.preventDefault(); // or the browser never gives it back
    this.#lost = true;
    this.#programs?.dispose();
    this.#programs = null;
    this.#finish = null;
    this.#pixels = null;
    this.#shelf.lose();
    this.onChange?.(false);
  };

  #onRestored = () => {
    this.#setUp();
    if (!this.ok) return;
    this.#shelf.restore();
    this.onChange?.(true);
  };

  /** Make a program current, building it the first time. @returns its uniform locations, or null */
  #use(name) {
    const built = this.#programs.get(name);
    if (!built) return null;
    if (this.#inUse !== built.program) {
      this.#gl.useProgram(built.program);
      this.#inUse = built.program;
    }
    return built.at;
  }

  /**
   * Whether rain can be drawn on characters now without stopping everything. Never where the browser can't
   * build its programs beside everything else: that would take seconds, so characters stay dry there.
   */
  get rainReady() {
    return !!this.#programs?.beside && this.#programs.ready("wetFigure") && this.#programs.ready("splash");
  }

  /** The same for one that only some stages need: null as well while it is still being built. */
  #useLater(name) {
    return this.#programs.ready(name) ? this.#use(name) : null;
  }

  // ---- files ----
  /**
   * Load a picture or video and keep it until prune() or dispose(). Never rejects. A video plays, and
   * costs decoding, from here on whether it is drawn or not: prune it when the stage closes.
   * @param {string} src
   * @param {number} [longest]  a larger picture is made smaller: most pixels of its longer side
   * @param {(aspect: number) => void} [late]  it has come after all, after it had counted as failed
   * @returns {Promise<{ok: boolean, aspect: number|null}>} aspect is width / height
   */
  load(src, longest, late) {
    return this.#shelf.load(src, longest, late);
  }

  ready(src) {
    return this.#shelf.ready(src);
  }

  failed(src) {
    return this.#shelf.failed(src);
  }

  /**
   * A loaded picture in very few pixels.
   * @param {number} height  of the whole picture
   * @param {number} rows    how many of them from the top
   * @returns {{rgba: Uint8ClampedArray, width: number, height: number}|null}
   */
  shrunk(src, height, rows, mirror) {
    return this.#shelf.get(src)?.shrunk(height, rows, mirror) ?? null;
  }

  /**
   * Free every file that isn't in `keep`, and stop its video. Files still loading stay; failed ones may
   * be tried again.
   * @param {Set<string>} keep
   */
  prune(keep) {
    this.#shelf.prune(keep);
  }

  // ---- drawing ----
  /**
   * Draw one frame: clear, then the layer behind the cast, the cast, the layer in front of it.
   * @param {number} W      size of the stage in the units of the items
   * @param {number} H
   * @param {number} scale  canvas pixels per unit
   * @param {number} time   seconds
   * @param {StageItem[]} items  back to front
   * @param {(pass: 0|1, w: number, h: number) => void} [layers]  draws the scene with scene() and
   *   glass(): called with pass 0 before the cast and pass 1 after it, and the canvas size in pixels
   */
  draw(W, H, scale, time, items, layers) {
    if (!this.ok) return;
    const gl = this.#gl;
    const w = Math.round(W * scale);
    const h = Math.round(H * scale);
    if (this.#canvas.width !== w || this.#canvas.height !== h) {
      this.#canvas.width = w;
      this.#canvas.height = h;
    }
    this.#finish.rest(time);
    this.#pixels.rest();
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    layers?.(0, w, h);
    gl.viewport(0, 0, w, h);
    if (!this.#use("figure")) return void this.onChange?.(false);
    // what lies behind any figure goes down before the first of them
    for (let pass = 0; pass < 2; pass++) {
      for (const item of items) this.#figure(item, time, pass, [W, H], scale);
    }
    layers?.(1, w, h);
  }

  /** The strengths to draw a figure with: eased when it has a key. */
  #strengths(item, time) {
    const wanted = item.fx ?? {};
    if (!item.key) return wanted;
    if (!item.cut) return this.#ease.at(item.key, wanted, time);
    this.#ease.drop(item.key);
    return wanted;
  }

  /** The program for one figure: what lies behind someone, and whoever is dry, needs nothing of the water. */
  #figureProgram(item, time, pass, view) {
    const gl = this.#gl;
    const wet = pass === 1 && isWet(item.wet) && this.#useLater("wetFigure");
    const at = wet || this.#use("figure");
    gl.uniform2f(at.uView, view[0], view[1]);
    gl.uniform1i(at.uArt, 0);
    gl.uniform1i(at.uSdf, 1);
    gl.uniform1i(at.uSoft, 2);
    gl.uniform1f(at.uT, time);
    gl.uniform1i(at.uPass, pass);
    if (wet) setWetness(gl, at, item);
    return at;
  }

  /** @param {StageItem} item */
  #figure(item, time, pass, view, scale) {
    const gl = this.#gl;
    const media = this.#shelf.get(item.src);
    if (!media) return;
    const fx = this.#strengths(item, time);
    const room = roomFor(item, fx, pass, media.aspect, item.y / item.h - 1 + SHAKEN);
    if (!room) return;
    const [x, y] = this.#standing(item, fx, time);
    if (pass) this.#pixelsOf(item, "back", x, y, view, scale);
    const at = this.#figureProgram(item, time, pass, view);
    media.bindArt(gl, this.sparing);
    media.bindOutline(gl);

    for (let i = 0; i < ACTOR_FX.length; i++) this.#actorFx[i] = fx[ACTOR_FX[i]] || 0;
    gl.uniform1fv(at.f, this.#actorFx);
    gl.uniform3fv(at.uCol, item.col ?? ELECTRIC_BLUE);
    gl.uniform1f(at.uSeed, item.seed || 0);
    gl.uniform1f(at.uDim, item.dim ?? 1);
    gl.uniform1f(at.uOp, item.op ?? 1);

    const { h } = item;
    gl.uniform4f(at.uBox, x, y, h * media.aspect, h);
    gl.uniform4fv(at.uRoom, room);
    gl.uniform1f(at.uAsp, media.aspect);
    gl.uniform1f(at.uFlip, item.mirror ? -1 : 1);

    gl.uniform1f(at.uProg, item.prog || 0);
    gl.uniform1i(at.uExit, Math.max(0, EXIT_KINDS.indexOf(item.exit)));
    const own = item.xc ?? BLACK;
    gl.uniform4f(at.uXC, own[0], own[1], own[2], item.xc ? 1 : 0);
    gl.uniform1f(at.uDir, (item.dir ?? 1) * (item.mirror ? -1 : 1));
    this.#figureLight(at, item);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const there = pass ? dropsOn(item, fx) : 0;
    const drops = there > 0 && this.#useLater("splash");
    if (drops) drawDrops(gl, drops, { item, box: [x, y, h * media.aspect, h], aspect: media.aspect, view, scale, there, share: this.particleShare });
    if (pass) this.#pixelsOf(item, "front", x, y, view, scale);
  }

  /** Where someone stands who may be shaking. @returns {[number, number]} */
  #standing({ x, y, h, shaken = [0, 0] }, fx, time) {
    // it comes in waves
    const wave = Math.max(0, Math.sin(time * 1.9 + Math.sin(time * 0.8) * 2));
    const shake = (fx.shake || 0) * (0.35 + 0.65 * wave ** 2) * h;
    return [
      x + (Math.sin(time * 58) + Math.sin(time * 41 + 2) * 0.7) * shake * 0.0042 + shaken[0] * h,
      y + Math.sin(time * 49 + 1) * shake * 0.0026 + shaken[1] * h
    ];
  }

  /** The pixel effects behind someone, or in front of them. */
  #pixelsOf(item, side, x, y, view, scale) {
    if (!item.pixels?.length || (item.side && item.side !== side)) return;
    const at = this.#useLater("pixels");
    if (!at) return;
    this.#pixels.draw(at, side, item.pixels, { x: x * scale, y: y * scale, h: item.h * scale, dim: Math.min(1, item.dim ?? 1), view: [view[0] * scale, view[1] * scale] });
  }

  /** @param {StageItem} item */
  #figureLight(at, item) {
    const gl = this.#gl;
    const left = item.rimL ?? BLACK;
    const right = item.rimR ?? BLACK;
    const lit = left[0] + left[1] + left[2] + right[0] + right[1] + right[2] > 0.01;
    const edge = (i) => (lit ? Math.min(1, (left[i] + right[i]) * 0.75) : PALE_GREEN[i]);
    gl.uniform4fv(at.uGr, item.grade ?? NO_GRADE);
    gl.uniform3f(at.uRim, edge(0), edge(1), edge(2));
    // the drawing is flipped after it is lit, so a mirrored figure takes its light from the other side
    gl.uniform3fv(at.uRL, item.mirror ? right : left);
    gl.uniform3fv(at.uRR, item.mirror ? left : right);
    gl.uniform1f(at.uRB, item.rb ?? 0.25);
    gl.uniform3fv(at.uBC, item.backCol ?? PALE_GREEN);
    gl.uniform1f(at.uBk, item.bk || 0);
    gl.uniform1f(at.uRays, item.rays || 0);
  }

  /**
   * Draw the backdrop with everything behind the cast (pass 0), or the air in front of them (pass 1).
   * @param {number[]} box  [left, bottom, width, height] on the canvas in pixels
   * @param {number} time   seconds
   * @param {string|null} src  the backdrop; null draws only the air, over whatever is there. Nothing at
   *   all is drawn while a backdrop isn't ready
   * @param {SceneFrame} v
   * @param {0|1} pass
   */
  scene(box, time, src, v, pass) {
    if (!this.ok) return;
    const media = src === null ? null : this.#shelf.get(src);
    if (src !== null && !media) return;
    const { airOn } = this.#values;
    this.#values.readAir(v, pass);
    const air = pass ? WEATHER_AIR.some((i) => airOn[i] > 0) : airOn.some((strength) => strength > 0);
    if (!v.onlyParticles && (air || (media && !pass))) this.#layer(box, time, media, v, pass);
    if (v.bare) return;
    PARTICLES.forEach((key, kind) => {
      if (airOn[PARTICLE_AIR[kind]] > 0.01) this.#points(box, time, media, v, pass, key, kind);
    });
  }

  /** What the picture and the particles need alike. */
  #common(at, box, time, media, v, pass) {
    const gl = this.#gl;
    const wind = v.wv ?? v.wind ?? 0;
    gl.viewport(box[0], box[1], box[2], box[3]);
    if (media) media.bindArt(gl, this.sparing);
    else {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.#blank);
    }
    gl.uniform1i(at.uImg, 0);
    gl.uniform1i(at.uPic, media ? 1 : 0);
    gl.uniform1f(at.uIA, media?.aspect ?? 1);
    gl.uniform1f(at.uA, box[2] / box[3]);
    gl.uniform1i(at.uPass, pass);
    gl.uniform1f(at.uW, wind);
    gl.uniform1f(at.uWt, v.wt ?? wind * time);
  }

  /** The picture with its effects, and the air that needs no particles. */
  #layer(box, time, media, v, pass) {
    const gl = this.#gl;
    const at = this.#use("picture");
    if (!at) return;
    this.#common(at, box, time, media, v, pass);
    gl.uniform1f(at.uT, time);
    gl.uniform1f(at.uZ, v.zoom || 1);
    gl.uniform1f(at.uFa, v.fa ?? 1);

    const values = this.#values;
    values.readPicture(v, time);
    gl.uniform1fv(at.p, values.pictureOn);
    gl.uniform1fv(at.pf, values.pictureFade);
    gl.uniform4fv(at.ps, values.pictureSet);
    gl.uniform4fv(at.pc, values.pictureColor);
    gl.uniform3fv(at.po, values.pictureFrom);
    gl.uniform3f(at.uCA, v.bri, v.sat, v.con);
    gl.uniform3fv(at.uTint, values.tint);
    gl.uniform1f(at.uTa, values.tintAmount);

    values.readWeather(v, time);
    gl.uniform1fv(at.a, values.airOn);
    gl.uniform1fv(at.b, values.airFade);
    gl.uniform3fv(at.k, values.airColor);
    gl.uniform4fv(at.ws, values.weatherSet);
    const burst = v.zoom ? null : v.org?.burst;
    gl.uniform2f(at.uMb, burst ? burst[0] : (box[2] / box[3]) * 0.42, burst ? burst[1] : 0.56);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** One kind of particle. */
  #points(box, time, media, v, pass, key, kind) {
    const gl = this.#gl;
    const at = this.#use("points");
    if (!at) return;
    const aspect = box[2] / box[3];
    const small = v.zoom && v.zoom < 1;
    const air = PARTICLE_AIR[kind];
    const { airOn, airFade, airColor } = this.#values;
    const strength = airOn[air];
    this.#common(at, box, time, media, v, pass);
    gl.uniform1i(at.uK, kind);
    gl.uniform1i(at.uV, styleOf(v, key));
    gl.uniform1i(at.uSplit, placeOfAir(v, key) === "both" ? 1 : 0);
    gl.uniform1f(at.uT, time + PARTICLES_START);
    gl.uniform1f(at.uS, (0.55 + 0.45 * strength) * airFade[air]);
    gl.uniform3f(at.uC, airColor[air * 3], airColor[air * 3 + 1], airColor[air * 3 + 2]);

    const from = v.zoom ? null : v.org?.[key];
    gl.uniform2f(at.uO, from ? from[0] : aspect * (v.zoom ? 0.5 : 0.42), from ? from[1] : 0.5);
    const [middle, spread, point] = (!v.zoom && v.area?.[key]) || EVERYWHERE;
    // a strip as wide as the stage starts a little outside it
    gl.uniform2f(at.uX, middle * aspect, spread * aspect + (spread > 0.99 ? 0.3 : 0));
    gl.uniform1f(at.uPt, point);
    gl.uniform1f(at.uSz, (!v.zoom && v.sz?.[key]) || 1);
    gl.uniform1f(at.uBig, small ? 2.7 : 1);
    gl.uniform3fv(at.uF, this.#readFaces(v.faces));

    const count = PARTICLE_COUNT[key] * (0.18 + 0.82 * strength) * (small ? 0.2 : 1) * this.particleShare;
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(count));
  }

  #readFaces(faces) {
    this.#faces.fill(0);
    const count = Math.min(MAX_FACES, faces?.length ?? 0);
    for (let i = 0; i < count; i++) this.#faces.set(faces[i], i * 3);
    return this.#faces;
  }

  /**
   * Put a wet window over what has been drawn so far.
   * @param {number} w       canvas size in pixels
   * @param {number} h
   * @param {number} time    seconds
   * @param {number} on      how much of it is there, 0-1
   * @param {number} fog     steam, 0-1
   * @param {number} amount  how hard it rains, 0-1
   * @param {number[][]|null} faces  [x, y, radius] in stage heights that stay clear; null when the
   *   glass is behind the cast
   */
  glass(w, h, time, on, fog, amount, faces) {
    if (!this.ok) return;
    const gl = this.#gl;
    const at = this.#use("glass");
    if (!at) return;
    gl.viewport(0, 0, w, h);
    this.#copyCanvas(w, h);
    gl.uniform1i(at.uImg, 0);
    gl.uniform1f(at.uA, w / h);
    gl.uniform1f(at.uT, time + GLASS_START);
    gl.uniform1f(at.uG, on);
    gl.uniform1f(at.uFog, fog);
    gl.uniform1f(at.uAmt, amount);
    gl.uniform1f(at.uPx, 1 / h);
    gl.uniform1i(at.uFr, faces ? 1 : 0);
    gl.uniform3fv(at.uF, this.#readFaces(faces));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * Lay the finish over what has been drawn so far; nothing is done when none of it is on.
   * @param {number[]} box  [left, bottom, width, height] on the canvas in pixels
   * @param {number} time   seconds
   * @param {SceneFrame} v
   */
  finish(box, time, v) {
    if (this.ok && this.#programs.ready("finish") && this.#values.readFinish(v, time, box[2] / box[3])) this.#finish.draw(box, time, v.zoom || 1, this.sparing);
  }

  /** Nothing will be drawn for now: free what is only needed while drawing. */
  rest() {
    this.#finish?.free();
    this.#pixels?.free();
  }

  /** Copy the canvas to a texture on unit 0, with mipmaps. */
  #copyCanvas(w, h) {
    const gl = this.#gl;
    this.#copy ??= makeTexture(gl, gl.LINEAR_MIPMAP_LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#copy);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, w, h, 0);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Free everything, the context too: a page can only have a few of them. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.onChange = null;
    this.#ease.clear();
    this.#shelf.dispose();
    const gl = this.#gl;
    if (!gl) return;
    this.#canvas.removeEventListener("webglcontextlost", this.#onLost);
    this.#canvas.removeEventListener("webglcontextrestored", this.#onRestored);
    this.#programs?.dispose();
    this.#finish?.free();
    this.#pixels?.free();
    gl.deleteTexture(this.#blank);
    gl.deleteTexture(this.#copy);
    gl.deleteBuffer(this.#quad);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
