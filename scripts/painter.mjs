/**
 * Turns the stage state into frames: who is where, arriving, leaving and changing, eased so that
 * nothing pops. It keeps no clock and runs no loop: the caller calls frame() while `idle` is false.
 * One painter paints one canvas and shares nothing with other painters.
 */
import { StageGL } from "./gl/stage-gl.mjs";
import { VIDEO } from "./gl/media.mjs";
import { hexToRgb, hasFinish, isPixel } from "./fx-catalog.mjs";
import { placeOf } from "./layout.mjs";
import { rankOf } from "./state.mjs";
import { DIMMED } from "./effects.mjs";
import { withLeavers } from "./draw-order.mjs";
import { Easing, Fade, clamp01 } from "./easing.mjs";
import { SECONDS, RATE } from "./tempo.mjs";
import { Transitions } from "./transitions.mjs";
import { BackdropMix } from "./backdrop-mix.mjs";
import { FigureArt } from "./figure-art.mjs";
import { SceneEasing } from "./scene-frame.mjs";
import { StageFiles } from "./stage-files.mjs";
import { StageLight } from "./stage-light.mjs";
import { WetCast } from "./wet-cast.mjs";
import { PixelCast } from "./pixel/cast.mjs";
import { clips } from "./pixel/clips.mjs";

/** Seconds an arrival waits for its picture before it starts without it. */
const LOAD_WAIT = 1.5;
/** How long an exit waits for the first frame of its pixel effect. */
const EFFECT_WAIT = 0.6;
/** Longest step of the clocks, for slow machines. When the loop had stopped, the time since is one frame. */
const MAX_STEP = 0.1;
const GAP = 1;
const FRAME = 1 / 30;
/** The moment that is shown with reduced motion. */
const STILL_TIME = 2;
/** Share of the particles with light quality. */
const LIGHT_SHARE = 0.4;
/** Most pixels of the longer side of a picture: a face can be two and a half screens high. */
const LONGEST = 4096;
const LONGEST_LIGHT = 2048;
/** Strength of the backlight of someone who is healed. */
const GLOW = 0.5;
/** Glass this faint isn't drawn. */
const NO_GLASS = 0.004;

/** A number 0-6 that keeps two characters from moving alike; the same on every client. */
function seedOf(id) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return (hash % 600) / 100;
}

/** An entrance picked for this one time wins over the character's own. */
const arrivalOf = (entry) => ({ ...entry.arrive, kind: entry.enter ?? entry.arrive.kind });

/** What clears the face of a figure: [x, y, radius] in stage heights. */
const faceOf = (figure) => [figure.x, figure.y - figure.h * 0.8, figure.h * 0.15 * figure.there];

export class StagePainter {
  #gl;
  #reduced;
  #onDirty;
  #follow;
  #easing = new Easing();
  #transitions = new Transitions();
  #scene = new SceneEasing(this.#easing);
  #light = new StageLight(this.#easing);
  #backdrop = new BackdropMix();
  #rain = new WetCast(this.#easing);
  /** @type {PixelCast} */
  #pixels;
  /** The rain on everyone in this frame. */
  #wet = null;
  #files;
  /** actorId -> { id, entry, place, seed, art, leaving, waiting, since, fresh, soon }, leavers too */
  #figures = new Map();
  /** Their ids from back to front. */
  #order = [];
  #stage = null;
  #held = null;
  #cut = false;
  /** How far the stage is open. */
  #opening = new Fade(0);
  #idle = true;
  /** Whether the next frame is the first after a rest. */
  #resumed = false;
  #disposed = false;
  #size = { w: 1, h: 1, scale: 1 };
  #bar = 0;
  /** Time of the last frame as given, and seconds painted so far. */
  #last = null;
  #now = 0;

  /** Light quality: fewer particles and no wet glass. */
  light = false;

  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas    used by this painter only
   * @param {() => boolean} [options.reduced]     whether to show still frames and instant changes
   * @param {() => void} [options.onDirty]        there is something to paint: start calling frame() again.
   *   Also called when a file has turned out unreadable and when `ok` changes
   * @param {number} [options.follow]  how fast characters move to a new place, per second
   * @param {number} [options.longest]  most pixels of a picture's longer side, for a small canvas
   */
  constructor({ canvas, reduced = () => false, onDirty = () => {}, follow = RATE.movePlayer, longest = LONGEST }) {
    this.#reduced = reduced;
    this.#onDirty = onDirty;
    this.#follow = follow;
    this.#gl = new StageGL(canvas);
    this.#gl.onChange = () => this.#wake();
    this.#pixels = new PixelCast({ easing: this.#easing, pixelsOf: (src, rows, floor, mirror) => this.#gl.shrunk(src, rows, floor, mirror) });
    this.#files = new StageFiles(this.#gl, () => this.#wake(), (backdrop) => Math.min(longest, this.light && !backdrop ? LONGEST_LIGHT : LONGEST));
  }

  // ---- what the caller can ask ----
  /** Whether it can paint. False without WebGL2, while the context is lost and after dispose(). */
  get ok() {
    return this.#gl.ok;
  }

  /** Whether the canvas will stay as it is until onDirty is called, so the loop can stop. */
  get idle() {
    return this.#idle;
  }

  /** Opacity the canvas should have now, 0-1. */
  get visibility() {
    return this.#opening.level;
  }

  /** Height of the letterbox bars now, as a fraction of the stage. */
  get bar() {
    return this.#bar;
  }

  /** Width / height of a picture, or null while it isn't known. */
  aspectOf(src) {
    return this.#files.aspectOf(src);
  }

  /** Whether this file can't be painted. Whoever has it as their art isn't on the canvas. */
  unreadable(src) {
    return !!src && this.#files.failed(src);
  }

  /** Whether nothing of this character is to be seen: not on stage, or still to appear. */
  hidden(actorId) {
    const figure = this.#figures.get(actorId);
    if (!figure || figure.waiting) return true;
    const { opacity, progress } = this.#transitions.at(actorId, this.#now);
    return opacity === 0 || progress === 1;
  }

  /** The pixel effects that are seen now: [{ id: of the character, name: as "status.burning" }]. */
  get playing() {
    return this.#pixels.playing;
  }

  // ---- what the caller can change ----
  /** Get ready for the first opening, beside everything else. @returns {boolean} whether that takes longer */
  warmUp() {
    return this.#gl.warmUp(!!this.#stage && hasFinish(this.#stage.scene));
  }

  /** Size of the stage in CSS pixels, and canvas pixels for each. */
  size(w, h, scale) {
    this.#size = { w, h, scale };
    this.#pixels.size(w, h, scale);
    this.#wake();
  }

  /**
   * Show this state. The first one, and every one with `animate` false, is there at once.
   * @param {object} stage  a normalized stage state
   * @param {object} [options]
   * @param {boolean} [options.animate]
   * @param {string|null} [options.held]  the character being dragged: follows closely
   */
  setStage(stage, { animate = true, held = null } = {}) {
    if (this.#disposed) return;
    const instant = !this.#stage || !animate;
    if (instant) this.#cut = true;
    const moving = !instant && !this.#reduced();
    this.#stage = stage;
    this.#held = held;
    const count = stage.cast.length;
    stage.cast.forEach((entry, i) => {
      const figure = this.#figures.get(entry.actorId) ?? this.#enter(entry, moving && stage.open);
      if (figure.leaving) this.#return(figure, entry, moving);
      Object.assign(figure, { entry, place: placeOf(entry, i, count) });
    });
    const ids = new Set(stage.cast.map((entry) => entry.actorId));
    for (const figure of this.#figures.values()) {
      if (!ids.has(figure.id) && !figure.leaving) this.#leave(figure, moving && this.visibility > 0);
    }
    this.#order = withLeavers(this.#ranked(), this.#order.filter((id) => this.#figures.has(id)));
    this.#wake();
  }

  /** Who is in the state, back to front; the one in the spotlight is in front of all. */
  #ranked() {
    const { cast, focus } = this.#stage;
    const rank = new Map(cast.map(({ actorId: id }) => [id, id === focus ? Infinity : rankOf(this.#stage, id)]));
    return [...rank.keys()].sort((a, b) => rank.get(a) - rank.get(b));
  }

  /**
   * Show how a character on stage would arrive or leave, without changing anything.
   * @param {"arrive"|"leave"} phase
   * @param {{kind: string, color: string|null, seconds: number, dir: number}} spec
   */
  preview(actorId, phase, spec) {
    const figure = this.#figures.get(actorId);
    if (!figure || figure.leaving || figure.waiting || this.#reduced()) return;
    this.#whenReady(figure, `${phase}.${spec.kind}`, () => this.#transitions.preview(actorId, phase, spec, this.#now));
    this.#wake();
  }

  /** Let something happen to a character on stage, once. @param {string} kind  an ACTION_KINDS slug */
  act(actorId, kind) {
    const figure = this.#figures.get(actorId);
    if (!figure || figure.leaving || figure.waiting || this.#reduced() || this.#closed) return;
    this.#pixels.act(kind, this.#player(figure), this.#now);
    this.#wake();
  }

  /** Free everything. The canvas can't be used again. */
  dispose() {
    this.#disposed = true;
    this.#idle = true;
    this.#files.dispose();
    this.#figures.clear();
    this.#transitions.settle();
    this.#pixels.clear();
    this.#gl.dispose();
  }

  #wake() {
    if (this.#disposed) return;
    if (this.#idle) this.#resumed = true;
    this.#idle = false;
    this.#onDirty();
  }

  // ---- the cast ----
  #enter(entry, arriving) {
    const id = entry.actorId;
    const figure = { id, seed: seedOf(id), art: new FigureArt(), leaving: false, waiting: arriving, since: this.#now, fresh: true };
    this.#figures.set(id, figure);
    return figure;
  }

  /** Whom the pixel effects are played on. */
  #player({ id, entry, place, art }) {
    return { id, src: art.files[0] ?? null, place, mirror: entry.mirror, status: entry.status };
  }

  /** Start on something as soon as its pixel effect can be seen; at once when it has none. */
  #whenReady(figure, name, start) {
    figure.soon = null;
    if (!isPixel(name.split(".")[1]) || this.#pixels.prepare(name, this.#player(figure))) return start();
    figure.soon = { name, start, since: this.#now };
  }

  #startSoon(figure) {
    const { name, start, since } = figure.soon;
    if (this.#now - since < EFFECT_WAIT && !this.#pixels.prepare(name, this.#player(figure))) return;
    figure.soon = null;
    start();
  }

  /** Someone on their way out is back on stage. */
  #return(figure, entry, moving) {
    const notGoneYet = !!figure.soon;
    figure.leaving = false;
    figure.soon = null;
    if (notGoneYet) return;
    if (moving) this.#transitions.arrive(figure.id, arrivalOf(entry), this.#now);
    else this.#transitions.drop(figure.id);
  }

  #leave(figure, moving) {
    if (!moving || figure.waiting) return this.#remove(figure);
    figure.leaving = true;
    const { id, entry } = figure;
    this.#whenReady(figure, `leave.${entry.leave.kind}`, () => this.#transitions.leave(id, entry, entry.leave, this.#now));
  }

  #remove({ id }) {
    this.#figures.delete(id);
    this.#transitions.drop(id);
    this.#pixels.drop(id);
    this.#easing.drop(`figure:${id}:`);
  }

  /** Files, arrivals that can start, exits that are over. @param {boolean} cut everything at once */
  #moveCast(dt, cut) {
    for (const figure of this.#figures.values()) {
      if (figure.soon && cut) figure.soon = null;
      if (figure.soon) this.#startSoon(figure);
      if (figure.leaving && !figure.soon && !this.#transitions.leaving(figure.id, this.#now)) {
        this.#remove(figure);
        continue;
      }
      // someone leaving keeps the picture they had
      const [src, ready] = figure.leaving ? [null, false] : this.#wanted(figure.entry.img);
      for (const file of figure.art.files) this.#files.use(file, this.#now);
      const starting = figure.waiting && (cut || (ready && this.#effectReady(figure, src)) || this.#now - figure.since >= LOAD_WAIT);
      figure.art.step(src, ready, dt, cut || starting);
      if (!starting) continue;
      figure.waiting = false;
      if (!cut) this.#transitions.arrive(figure.id, arrivalOf(figure.entry), this.#now);
    }
    for (const { id, name, at } of this.#transitions.cues(this.#now)) this.#pixels.play(name, this.#player(this.#figures.get(id)), this.#now, { begun: at });
  }

  /** Whether the pixel effect of someone's arrival can begin. */
  #effectReady(figure, src) {
    const { kind } = arrivalOf(figure.entry);
    return !isPixel(kind) || this.#pixels.prepare(`arrive.${kind}`, { ...this.#player(figure), src });
  }

  /** What to show for a file, and whether that can be done now. Unreadable files count as none. */
  #wanted(src, asLight = false) {
    // videos cost work even unseen: they are loaded when the stage opens
    if (!src || (VIDEO.test(src) && this.#closed)) return [null, true];
    this.#files.use(src, this.#now, asLight);
    return this.#files.failed(src) ? [null, true] : [src, this.#files.ready(src)];
  }

  get #closed() {
    return !this.#stage.open && this.visibility === 0;
  }

  /** Where everyone is now, back to front, in stage heights. */
  #standing(dt) {
    const aspect = this.#size.w / this.#size.h;
    const drawn = this.#order.map((id) => this.#figures.get(id)).filter((figure) => figure && !figure.waiting);
    return drawn.map((figure) => {
      const { id, place } = figure;
      const rate = id === this.#held ? RATE.moveHeld : this.#follow;
      const glide = (what, to, speed = rate) => this.#easing.glide(`figure:${id}:${what}`, to, dt, speed);
      const move = this.#transitions.at(id, this.#now);
      const across = glide("x", place.x);
      return {
        id, figure, move, across, glide,
        x: across * aspect,
        y: 1 - glide("bottom", place.bottom),
        h: glide("size", place.size),
        there: move.opacity * (1 - move.progress)
      };
    });
  }

  /** The engine's items for one character: two while their picture changes. */
  #items({ id, figure, move, across, glide, x, y, h, there }, dt, others) {
    const { entry } = figure;
    const time = { now: this.#now, dt, light: this.light, still: this.#reduced(), others };
    const { layers: pixels, react } = this.#pixels.step({ ...this.#player(figure), here: !figure.leaving, there }, time);
    const { focus } = this.#stage;
    const { h: height } = this.#size;
    const item = {
      key: id,
      x: x * height, y: y * height, h: h * height,
      mirror: entry.mirror,
      fx: entry.fx,
      cut: this.#easing.cut || figure.fresh,
      seed: figure.seed,
      col: glide("color", hexToRgb(entry.color), RATE.color),
      dim: glide("dim", focus && focus !== id ? DIMMED : 1, RATE.dim),
      exit: move.kind,
      prog: move.progress,
      xc: move.color ? hexToRgb(move.color) : null,
      dir: move.dir,
      ...this.#light.on(`figure:${id}:`, across, dt),
      grade: this.#light.grade,
      bk: this.#light.backlight,
      rays: this.#light.rays,
      rb: this.#light.blur,
      wet: this.#wet,
      pixels
    };
    if (react) this.#shakeUp(item, react);
    const layers = figure.art.layers();
    if (layers.length) figure.fresh = false;
    // of two pictures the lower one has the effects behind them, the upper one those in front
    const sides = layers.length > 1 ? ["back", "front"] : [];
    return layers.map(({ src, opacity }, i) => ({ ...item, src, op: move.opacity * opacity, side: sides[i] }));
  }

  /** What an action does to the figure itself: a flash and a shake, or soft light from behind. */
  #shakeUp(item, { dim, dx, dy, glow, color }) {
    item.dim *= dim;
    item.shaken = [dx, dy];
    if (glow * GLOW > item.bk) Object.assign(item, { bk: glow * GLOW, backCol: color });
  }

  // ---- painting ----
  /** Paint one frame. @param {number} nowMs  any clock that doesn't run backwards, e.g. a frame's timestamp */
  frame(nowMs) {
    if (this.#disposed || !this.#stage) return;
    const dt = this.#tick(nowMs);
    const still = this.#reduced();
    const stage = this.#stage;
    const cut = still || this.#cut || this.visibility === 0;
    this.#easing.cut = cut;
    if (still || this.#cut || this.#closed) this.#transitions.settle();
    this.#moveCast(dt, still || this.#cut || this.#closed);

    const [src, ready] = this.#wanted(stage.backdrop.src, true);
    if (ready) this.#backdrop.set(src);
    this.#backdrop.step(dt, cut);
    for (const file of this.#backdrop.files) this.#files.use(file, this.#now);

    this.#open(dt, still || this.#cut);
    this.#cut = false;
    this.#paint(still ? 0 : dt, still ? STILL_TIME : this.#now);
    const done = this.#files.prune(this.#now, this.#closed);
    if (this.#closed) this.#rest();
    this.#idle = this.#closed || (done && this.visibility === 1 && this.#empty(src));
  }

  /** Nothing is seen: free what is only needed while there is. */
  #rest() {
    this.#gl.rest();
    this.#pixels.clear();
    clips.rest();
  }

  /** @returns {number} seconds since the last frame */
  #tick(nowMs) {
    const passed = this.#last === null ? 0 : Math.max(0, (nowMs - this.#last) / 1000);
    const dt = Math.min(passed, this.#resumed || passed > GAP ? FRAME : MAX_STEP);
    this.#resumed = false;
    this.#last = nowMs;
    this.#now += dt;
    return dt;
  }

  #open(dt, cut) {
    const { open } = this.#stage;
    if (cut) this.#opening.set(open ? 1 : 0);
    this.#opening.step(open, dt, SECONDS.opening, SECONDS.opening);
  }

  #empty(backdrop) {
    return !backdrop && !this.#backdrop.files.length && !this.#figures.size && !this.#scene.visible;
  }

  #paint(dt, time) {
    const { w, h, scale } = this.#size;
    const { scene, sceneColor } = this.#stage;
    const cast = this.#standing(dt);
    const frame = this.#scene.step(scene, { dt, aspect: w / h, figures: cast, wetGlass: !this.light, light: this.light });
    this.#pixels.bar = this.#bar = frame.sfx.bars > 0 ? frame.bar : 0;
    const target = this.#backdrop.target;
    this.#wet = this.#rain.step(scene, frame, { dt, picture: !!target, ready: this.#gl.rainReady, light: this.light, still: this.#reduced() });
    this.#light.step(scene, target && this.#files.lightOf(target), sceneColor.color, dt);
    this.#gl.sparing = this.light;
    this.#gl.particleShare = this.#easing.glide("particles", this.light ? LIGHT_SHARE : 1, dt, RATE.particles);
    const items = cast.flatMap((figure) => this.#items(figure, dt, cast.length));
    const faces = cast.filter((figure) => figure.there > 0).slice(-6).map(faceOf);
    this.#gl.draw(w, h, scale, time, items, (pass, width, height) => this.#layer(pass, [0, 0, width, height], time, frame, faces));
  }

  /** Everything behind the cast (pass 0) or in front of it (pass 1). */
  #layer(pass, box, time, frame, faces) {
    // glass is opaque: without a picture it would hide the map under the stage
    const glass = frame.glass.map((on) => on * clamp01(this.#backdrop.picture));
    const layers = this.#backdrop.layers();
    if (pass) {
      // the rain is on the other side of a window behind the cast
      const fd = { ...frame.fd, rain: frame.fd.rain * (1 - glass[0]) };
      this.#gl.scene(box, time, layers.at(-1).src, { ...frame, fd, faces }, 1);
    } else if (layers.length === 1) this.#gl.scene(box, time, layers[0].src, frame, 0);
    else this.#mix(box, time, frame, layers);
    if (glass[pass] > NO_GLASS) this.#gl.glass(box[2], box[3], time, glass[pass], frame.fog, frame.sfx.rain, pass ? faces : null);
    if (pass) this.#gl.finish(box, time, frame);
  }

  /** One backdrop changing into another: the pictures first, then the particles over all of them. */
  #mix(box, time, frame, layers) {
    for (const { src, opacity } of layers) this.#gl.scene(box, time, src, { ...frame, fa: opacity, bare: true }, 0);
    const none = Object.fromEntries(Object.keys(frame.fd).map((key) => [key, 0]));
    layers.forEach(({ src, share }, i) => {
      // shards show the picture through their glass, so each picture has its own
      const shards = frame.fd.shards * share;
      const last = i === layers.length - 1;
      if (last || shards > 0) this.#gl.scene(box, time, src, { ...frame, onlyParticles: true, fd: { ...(last ? frame.fd : none), shards } }, 0);
    });
  }
}
