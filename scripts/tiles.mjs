/**
 * The pictures in the tiles of the Director: one canvas behind the grid, with a drawing engine of its
 * own. It is painted about 11 times a second while it is shown, and only the tiles in sight.
 *
 * A tile says what it shows with data-tile: "fx:", "status:", "action:", "light:", "finish:", "kind:", "scene:" or "preset:" and the
 * name of it. Where that can't be drawn the tile gets the class "scs-plain" and the plain picture.
 */
import { StageGL } from "./gl/stage-gl.mjs";
import { StageFiles } from "./stage-files.mjs";
import { StageLight } from "./stage-light.mjs";
import { Easing } from "./easing.mjs";
import { VIDEO } from "./gl/media.mjs";
import { placeOf } from "./layout.mjs";
import { hexToRgb, isPixel, SWATCHES } from "./fx-catalog.mjs";
import { TRANSITION_OF } from "./effects-model.mjs";
import * as pictures from "./tile-pictures.mjs";
import { ACTIONS, ARRIVALS, EXITS, effectOf, lengthOf } from "./pixel/effects.mjs";
import { tileGrid, clipKey } from "./pixel/grid.mjs";
import { clips } from "./pixel/clips.mjs";

const FRAME_MS = 1000 / 11;
/** The moment that is shown with reduced motion (s). */
const STILL_TIME = 2.3;
/** What a tile is filled with before anything is drawn on it: the colour behind its label. */
const GROUND = [11 / 255, 9 / 255, 10 / 255];
/** Canvas pixels per screen pixel, and the longest canvas (px). */
const SHARPNESS = 1.2;
const MAX_SCALE = 2;
const MAX_LENGTH = 4096;
/** Tiles this far out of sight (px) are drawn too, for when they are scrolled to. */
const AHEAD = 110;
const EDGE = 1;
/** Most pixels of a picture's longer side. */
const LONGEST = 1024;

export class Tiles {
  #look;
  #quality;
  #onPaint;
  #fallback;
  #canvas = null;
  #gl;
  #files;
  #light;
  #box = null;
  #showing = false;
  #timer = null;
  #frame = 0;
  #dirty = false;
  #now = 0;
  #stillness = matchMedia("(prefers-reduced-motion: reduce)");

  /**
   * @param {object} options
   * @param {() => {state: object, target: string, phase: string, presetOf: (id: string) => object|undefined}} options.look
   * @param {string} options.fallback       a picture for when nobody is on stage
   * @param {() => "full"|"light"} [options.quality]
   * @param {() => void} [options.onPaint]  called after each time; colorsAt() is up to date then
   */
  constructor({ look, fallback, quality = () => "full", onPaint = () => {} }) {
    this.#look = look;
    this.#fallback = fallback;
    this.#quality = quality;
    this.#onPaint = onPaint;
    this.#stillness.addEventListener("change", () => this.wake());
  }

  /** In basic quality the tiles are plain pictures, and there is no canvas. */
  get #basic() {
    return this.#quality() === "basic";
  }

  /** Paint the tiles in this box from now on. The canvas moves along when the box was made anew. */
  show(box) {
    if (this.#basic) {
      this.dispose();
      this.#box = box;
      return this.wake();
    }
    if (!this.#canvas) this.#make();
    if (this.#box !== box || !this.#canvas.isConnected) {
      this.#box = box;
      box.prepend(this.#canvas);
      box.parentElement.addEventListener("scroll", () => this.wake(), { passive: true });
    }
    this.#showing = true;
    this.#paint(performance.now()); // before the new box is seen without it
    this.#next();
  }

  /** Stop painting. The canvas keeps its context until dispose(). */
  stop() {
    if (!this.#canvas) this.#box = null;
    if (!this.#showing) return;
    this.#showing = false;
    this.#rest();
    this.#files.prune(this.#now, true); // a video costs work even unseen
  }

  /** Something may look different: with still pictures nothing is painted without being told. */
  wake() {
    if (!this.#canvas && this.#box) {
      const { state, target } = this.#look();
      return this.#markPlain(this.#entry(state, target)?.img ?? this.#fallback, state.backdrop.src);
    }
    if (!this.#showing) return;
    this.#dirty = true;
    this.#next();
  }

  /** Give the context back: a page can only have a few. show() makes a new one. */
  dispose() {
    if (!this.#canvas) return;
    this.#showing = false;
    this.#rest();
    this.#files.dispose();
    this.#gl.dispose();
    this.#canvas.remove();
    this.#canvas = null;
    this.#box = null;
  }

  /** The colours the scene gives someone standing at x: from the left, from behind and from the right. */
  colorsAt(x) {
    return this.#light.colorsAt(x);
  }

  #make() {
    this.#canvas = document.createElement("canvas");
    this.#canvas.className = "scs-tiles-canvas";
    this.#canvas.setAttribute("aria-hidden", "true");
    this.#gl = new StageGL(this.#canvas);
    this.#gl.onChange = () => this.wake();
    this.#files = new StageFiles(this.#gl, () => (this.#showing ? this.wake() : this.#files.prune(this.#now, true)), () => LONGEST);
    const easing = new Easing();
    easing.cut = true; // tiles show how it is, not how it changes
    this.#light = new StageLight(easing);
  }

  // ---- the loop ----
  #rest() {
    clearTimeout(this.#timer);
    cancelAnimationFrame(this.#frame);
    this.#timer = null;
    this.#frame = 0;
  }

  /** Animation frames stop while the browser tab is hidden, and with them everything here. */
  #next() {
    if (!this.#showing || this.#timer || this.#frame) return;
    if (this.#stillness.matches && !this.#dirty) return;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#frame = requestAnimationFrame((now) => {
        this.#frame = 0;
        this.#paint(now);
        this.#next();
      });
    }, FRAME_MS - 1000 / 60);
  }

  #paint(nowMs) {
    this.#dirty = false;
    this.#now = nowMs / 1000;
    const still = this.#stillness.matches;
    const look = this.#look();
    const scene = this.#backdrop(look);
    const who = this.#who(look);
    if (this.#gl.ok) this.#draw({ ...look, scene, who, still, time: still ? STILL_TIME : this.#now });
    this.#markPlain(who.src, look.state.backdrop.src);
    this.#files.prune(this.#now, false);
    this.#onPaint();
  }

  // ---- what they show ----
  /** Read the light of the scene, with every light on. @returns {object} the scene of the stage */
  #backdrop({ state, target }) {
    const { scene, backdrop, sceneColor } = state;
    // characters are shown without it
    const src = target === "scene" ? backdrop.src : null;
    if (src) this.#files.use(src, this.#now, true);
    const all = { ...scene, grade: scene.grade === "off" ? "match" : scene.grade, gradeStrength: 1, rim: true, backlight: true };
    this.#light.step(all, src && this.#files.lightOf(src), sceneColor.color, 0);
    return scene;
  }

  /** The chosen character; for the scene the first one on stage. */
  #entry({ cast }, target) {
    return cast.find((e) => e.actorId === target) ?? cast[0];
  }

  #who({ state, target }) {
    const { cast } = state;
    const entry = this.#entry(state, target);
    const index = cast.indexOf(entry);
    const src = entry?.img ?? this.#fallback;
    this.#files.use(src, this.#now);
    const light = this.#light.on("tile:", entry ? placeOf(entry, index, cast.length).x : 0.5, 0);
    return { src, entry, seed: 1, color: hexToRgb(entry?.color ?? SWATCHES[0]), light: { ...light, blur: this.#light.blur, grade: this.#light.grade } };
  }

  /** Pictures that can't be drawn are shown by the tiles themselves. */
  #markPlain(art, backdrop) {
    const failed = (src) => !this.#canvas || !this.#gl.ok || (!!src && this.#files.failed(src));
    const { target } = this.#look();
    for (const tile of this.#box.querySelectorAll("[data-tile]")) {
      const [kind] = tile.dataset.tile.split(":");
      const ofScene = kind === "scene" || kind === "finish" || (kind === "preset" && target === "scene");
      const src = ofScene ? backdrop : art;
      const plain = failed(src);
      if (plain === tile.classList.contains("scs-plain")) continue;
      tile.classList.toggle("scs-plain", plain);
      tile.style.backgroundImage = plain && src && !VIDEO.test(src) ? `url(${JSON.stringify(new URL(src, document.baseURI).href)})` : "";
    }
  }

  #draw(look) {
    const box = this.#box;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    if (!w || !h) return;
    const sharp = this.#quality() === "light" ? 1 : Math.min(MAX_SCALE, (window.devicePixelRatio || 1) * SHARPNESS);
    const scale = Math.min(sharp, MAX_LENGTH / h);
    const { gl } = this.#gl;
    Object.assign(this.#canvas.style, { width: `${w}px`, height: `${h}px` });
    gl.disable(gl.SCISSOR_TEST);
    this.#gl.draw(w, h, scale, look.time, []);
    gl.enable(gl.SCISSOR_TEST);
    const scroller = box.parentElement;
    const top = scroller.scrollTop - box.offsetTop - AHEAD;
    const bottom = top + scroller.clientHeight + 2 * AHEAD;
    box.querySelectorAll("[data-tile]").forEach((tile, index) => {
      const at = { x: tile.offsetLeft, y: tile.offsetTop, w: tile.offsetWidth, h: tile.offsetHeight };
      if (at.y + at.h < top || at.y > bottom) return;
      const px = (v) => Math.round(v * scale);
      gl.scissor(px(at.x + EDGE), px(h - at.y - at.h + EDGE), px(at.w - 2 * EDGE), px(at.h - 2 * EDGE));
      const pixels = [px(at.x), px(h - at.y - at.h), px(at.w), px(at.h)];
      this.#tile(tile.dataset.tile, at, pixels, { ...look, index, size: [w, h, scale] });
    });
  }

  /** @param {number[]} pixels  where the tile is on the canvas: [left, bottom, width, height] */
  #tile(name, at, pixels, look) {
    const { who, scene, target, phase } = look;
    const [kind, ...rest] = name.split(":");
    const id = rest.join(":");
    if (kind === "scene") return this.#sceneTile(pixels, pictures.sceneFrame(scene, id), look);
    if (kind === "fx") return this.#figureTile(pictures.effectItem(at, who, id), look);
    if (kind === "status") return this.#pixelTile(at, pictures.statusItem(at, who), [{ name: `status.${id}` }], look);
    if (kind === "action") return this.#pixelTile(at, pictures.actionItem(at, who), ACTIONS[id].parts.map((part, i) => ({ name: `action.${id}.${i}`, start: part.at })), look);
    if (kind === "light") return this.#figureTile(pictures.lightItem(at, who, id), look);
    if (kind === "finish") return this.#finishTile(at, pixels, pictures.finishFrame(scene, id), look);
    if (kind === "kind" && who.entry && isPixel(id)) {
      const phaseOf = TRANSITION_OF[phase];
      // the other tab was opened just now, and these tiles are about to go
      if (!effectOf(`${phaseOf}.${id}`)) return;
      return this.#pixelTile(at, pictures.kindItem(at, who, id, who.entry[phaseOf], look), [{ name: `${phaseOf}.${id}` }], look, (phaseOf === "arrive" ? ARRIVALS : EXITS)[id]);
    }
    if (kind === "kind") return who.entry && this.#figureTile(pictures.kindItem(at, who, id, who.entry[TRANSITION_OF[phase]], look), look);
    const preset = look.presetOf(id);
    if (!preset) return;
    if (target === "scene") this.#sceneTile(pixels, pictures.scenePresetFrame(scene, preset), look);
    else this.#figureTile(pictures.actorPresetItem(at, who, preset), look);
  }

  #ground() {
    const { gl } = this.#gl;
    gl.clearColor(...GROUND, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  #figureTile(item, { time, size }) {
    this.#gl.draw(...size, time, [item], (pass) => { if (!pass) this.#ground(); });
  }

  /**
   * Someone with a pixel effect, over and over.
   * @param {{name: string, start?: number}[]} parts  effects, and when each begins
   * @param {{reveal?: number, gone?: number}} [comesOrGoes]
   */
  #pixelTile(box, item, parts, look, comesOrGoes = null) {
    const { who, size: [, , scale] } = look;
    const played = parts.map(({ name, start = 0 }) => {
      const grid = tileGrid(name, item, box, scale);
      const clip = clips.get(clipKey(name, who.src, false, grid), () => {
        const art = this.#gl.shrunk(who.src, grid.rows, grid.floor, false);
        return art && { name, ...art, headroom: grid.headroom, left: grid.left, right: grid.right, side: grid.side, seed: 4 };
      });
      // still pictures aren't painted again by themselves: keep looking until it is there
      if (!clip.complete && !this.#files.failed(who.src)) this.#dirty = true;
      return { name, start, clip, grid };
    });
    const seconds = Math.max(...played.map(({ clip, start }) => start + (clip.count ? clip.count / clip.fps : 1)));
    const loop = played[0].clip.loop;
    const age = loop ? look.time + look.index * 0.37 : pictures.repeated(seconds, look);
    const pixels = played.map(({ name, clip, start, grid }) => {
      const { travel = 0 } = effectOf(name);
      const way = travel ? travel * grid.floor * (1 - (age - start) / lengthOf(effectOf(name))) : 0;
      return { frame: clip.at(age - start), op: 1, rows: grid.rows, floor: grid.floor, flip: false, dx: -way };
    }).filter(({ frame }) => frame);
    this.#figureTile({ ...item, op: comesOrGoes ? pictures.thereAt(age, comesOrGoes) : 1, pixels }, look);
  }

  #sceneTile(pixels, frame, { time, state: { backdrop: { src } } }) {
    this.#ground();
    // a backdrop that can't be drawn is shown by the tile itself, over this
    if (src && !this.#files.ready(src)) return;
    this.#gl.scene(pixels, time, src, frame, 0);
    if (pictures.hasAir(frame)) this.#gl.scene(pixels, time, src, frame, 1);
    this.#gl.finish(pixels, time, frame);
  }

  /** The finish lies over everything, so there has to be something: the backdrop with someone before it. */
  #finishTile(at, pixels, frame, { who, time, size, state: { backdrop: { src } } }) {
    this.#gl.draw(...size, time, who.src ? [pictures.finishItem(at, who)] : [], (pass) => {
      if (pass) return this.#gl.finish(pixels, time, frame);
      this.#ground();
      if (src && this.#files.ready(src)) this.#gl.scene(pixels, time, src, frame, 0);
    });
  }
}
