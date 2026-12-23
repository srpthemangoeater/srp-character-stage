/**
 * The pixel effects on everyone on one stage: which are on, how much there is of them now and which of
 * their frames is due. Keeps no clock: the painter says what time it is.
 */
import { MOST_STATUS, STATUS_FX, hexToRgb } from "../fx-catalog.mjs";
import { SECONDS, RATE } from "../tempo.mjs";
import { effectOf, painted, lengthOf, ACTIONS } from "./effects.mjs";
import { gridOf, clipKey } from "./grid.mjs";
import { clips } from "./clips.mjs";

/** How long a figure has to keep its size before its effects are made anew for it (s). */
const RESTED = 0.22;
/** One clip of a status into its next. */
const SWAP = 0.2;
/** Most statuses on the whole stage, and most effects that play once: on one figure and on all. */
const MOST_ON_STAGE = 12;
const MOST_SHOTS = 6;
const MOST_SHOTS_ON_STAGE = 12;
/** An action whose frames aren't there after this is left out (s). */
const PATIENCE = 2;
/** The part of a loop that is shown with reduced motion. */
const STILL_AT = 0.3;
const SEED = 4;
/** What a hit and a kind light do to the figure. */
const HIT_SECONDS = 0.3;
const HIT_SHAKE = 0.011;
const HIT_FLASH = 0.8;
const GLOW_SECONDS = 0.9;

/** Faint with little strength, clearly there with the usual one. */
const opacityOf = (strength) => strength ** 0.7;

/** Someone whose picture isn't there: a plain block. */
function standIn({ rows, floor }) {
  const width = Math.max(1, Math.round(rows / 3));
  return { rgba: new Uint8ClampedArray(width * floor * 4).fill(255), width, height: floor };
}

/**
 * One effect as the engine draws it on a figure.
 * @typedef {object} PixelLayer
 * @property {{back: object|null, front: object|null}} frame
 * @property {number} op
 * @property {number} rows   of the art, which gives the size of a pixel
 * @property {number} floor  rows from its top to the floor
 * @property {boolean} flip
 * @property {number} dx     pixels of the effect to the right
 */

export class PixelCast {
  #easing;
  #pixelsOf;
  #shelf;
  /** id -> { looks: Map of status -> look, shots: [] } */
  #figures = new Map();
  #stage = { w: 1, h: 1, bar: 0 };
  #scale = 1;

  /**
   * @param {object} options
   * @param {import("../easing.mjs").Easing} options.easing  the painter's; keys starting with "figure:<id>:" are used
   * @param {(src: string, rows: number, floor: number, mirror: boolean) => {rgba: Uint8ClampedArray, width: number, height: number}|null} options.pixelsOf
   *   the art in that many rows, down to the floor; null while it isn't there, false when it can't be read
   * @param {import("./clips.mjs").ClipShelf} [options.shelf]
   */
  constructor({ easing, pixelsOf, shelf = clips }) {
    this.#easing = easing;
    this.#pixelsOf = pixelsOf;
    this.#shelf = shelf;
  }

  /** The stage in CSS pixels, and canvas pixels for each. */
  size(w, h, scale) {
    Object.assign(this.#stage, { w, h });
    this.#scale = scale;
  }

  /** The part of the stage's height that a letterbox covers above. */
  set bar(share) {
    this.#stage.bar = share;
  }

  #of(id) {
    let figure = this.#figures.get(id);
    if (!figure) this.#figures.set(id, (figure = { looks: new Map(), shots: [] }));
    return figure;
  }

  drop(id) {
    this.#figures.delete(id);
  }

  clear() {
    this.#figures.clear();
  }

  /** What is seen now, for whoever wants to know: [{ id, name }]. */
  get playing() {
    return [...this.#figures].flatMap(([id, { looks, shots }]) => [
      ...[...looks].filter(([, look]) => look.now && look.level > 0).map(([key]) => ({ id, name: `status.${key}` })),
      ...shots.filter((shot) => shot.begun !== null).map(({ name }) => ({ id, name }))
    ]);
  }

  /** Whether anything is there, or still to come or go. */
  get busy() {
    return [...this.#figures.values()].some(({ looks, shots }) => looks.size || shots.length);
  }

  /** @param {{id: string, src: string, place: object, mirror: boolean}} who */
  #clip(name, who) {
    const grid = gridOf(name, who.place, this.#stage, this.#scale);
    const mirror = who.mirror && !effectOf(name).turned;
    const key = clipKey(name, who.src, mirror, grid);
    const make = () => {
      const art = who.src ? this.#pixelsOf(who.src, grid.rows, grid.floor, mirror) : standIn(grid);
      return art && { name, ...art, headroom: grid.headroom, left: grid.left, right: grid.right, side: grid.side, seed: SEED };
    };
    return { key, grid, get: () => this.#shelf.get(key, make) };
  }

  /** Have the frames of an effect drawn before it is played. @returns {boolean} whether it can begin */
  prepare(name, who) {
    return !this.#playable(name, who) || this.#clip(name, who).get().ready;
  }

  /** Without a picture only what needs no outline can be played. */
  #playable(name, who) {
    return !!who.src || effectOf(name).rig === "spot";
  }

  /**
   * Play an effect once.
   * @param {number|null} begun  when it began, for one that belongs to an arrival or exit; null: as soon as it can
   * @param {number} [at]        seconds after that
   */
  play(name, who, now, { begun = now, at = 0, react = null } = {}) {
    if (!this.#playable(name, who)) return;
    const { grid, get } = this.#clip(name, who);
    const { shots } = this.#of(who.id);
    shots.push({ name, get, clip: get(), grid, asked: now, begun, at, react, flip: !!effectOf(name).sided && who.place.x <= 0.5 });
    while (shots.length > MOST_SHOTS) shots.shift();
    const all = [...this.#figures.values()].flatMap((figure) => figure.shots.map((shot) => [figure, shot]));
    if (all.length <= MOST_SHOTS_ON_STAGE) return;
    const [figure, oldest] = all.reduce((a, b) => (b[1].asked < a[1].asked ? b : a));
    figure.shots.splice(figure.shots.indexOf(oldest), 1);
  }

  /** Something happens to someone: every part of it. */
  act(kind, who, now) {
    const action = ACTIONS[kind];
    action?.parts.forEach(({ at = 0 }, i) => this.play(`action.${kind}.${i}`, who, now, { begun: null, at, react: i ? null : action.react }));
  }

  /**
   * What to draw on a figure now.
   * @param {{id: string, src: string|null, place: object, mirror: boolean, status: Object<string, number>, here: boolean, there: number}} who
   *   `here`: whether they stay; `there`: how much of them there is, 0-1
   * @param {object} time
   * @param {number} time.now     seconds
   * @param {number} time.dt      seconds since the last frame
   * @param {boolean} time.light  light quality: one status
   * @param {boolean} time.still  reduced motion: one frame of each status, no actions
   * @param {number} time.others  how many are on stage
   * @returns {{layers: PixelLayer[], react: object|null}}
   */
  step(who, { now, dt, light, still, others }) {
    const figure = this.#of(who.id);
    if (still) figure.shots.length = 0;
    const most = light ? 1 : Math.max(1, Math.min(MOST_STATUS, Math.floor(MOST_ON_STAGE / others)));
    const on = who.src && who.here ? painted(who.status, most) : [];
    const layers = STATUS_FX.filter((key) => on.includes(key) || figure.looks.has(key))
      .flatMap((key) => this.#status(figure, key, who, on.includes(key), { now, dt, still }));
    this.#start(figure, now);
    return { layers: [...layers, ...figure.shots.map((shot) => this.#shot(shot, who, now)).filter(Boolean)], react: this.#react(figure, now) };
  }

  // ---- what goes on and on ----
  #status(figure, key, who, on, { now, dt, still }) {
    const name = `status.${key}`;
    let look = figure.looks.get(key);
    const memory = `figure:${who.id}:${name}`;
    if (!look) {
      figure.looks.set(key, (look = { now: null, next: null, old: null, wanted: null, since: now, level: 0, start: now }));
      this.#easing.fade(memory, false, 0); // its frames may be there already: it still comes from nothing
    }
    if (on) this.#follow(look, name, who, now);
    // with frames that aren't there yet it hasn't begun
    look.level = this.#easing.fade(memory, on && !!look.now, dt, SECONDS.effectIn, SECONDS.effectOut);
    const strength = this.#easing.glide(`${memory}:strength`, on ? who.status[key] : look.strength ?? 0, dt, RATE.slider);
    look.strength = strength;
    if (!on && look.level === 0) {
      figure.looks.delete(key);
      this.#easing.drop(memory);
      return [];
    }
    const flip = !!effectOf(name).turned && who.mirror;
    const layerOf = ({ clip, grid }, op) => {
      clip.usedAt = performance.now();
      const frame = clip.at(still ? (clip.count / clip.fps) * STILL_AT : now - look.start);
      return frame && { frame, op: op * who.there * look.level * opacityOf(strength), rows: grid.rows, floor: grid.floor, flip, dx: 0 };
    };
    const out = [];
    if (look.old) {
      const gone = (now - look.old.since) / SWAP;
      if (gone >= 1 || still) look.old = null;
      else out.push(layerOf(look.old, 1 - gone));
    }
    if (look.now) out.push(layerOf(look.now, look.old ? (now - look.old.since) / SWAP : 1));
    return out.filter(Boolean);
  }

  /** Keep the clip in line with the figure: a new one is only made once the figure has its size, and shown once it is there. */
  #follow(look, name, who, now) {
    const { key, grid, get } = this.#clip(name, who);
    if (look.wanted !== key) Object.assign(look, { wanted: key, since: now });
    if (look.now?.key === key) {
      look.next = null;
      return;
    }
    if (look.next?.key !== key && (!look.now || now - look.since >= RESTED)) {
      const clip = get();
      look.next = clip.waiting ? null : { key, grid, clip };
    }
    if (look.next?.key !== key || !look.next.clip.frames.length) return;
    if (look.now) look.old = { ...look.now, since: now };
    look.now = look.next;
    look.next = null;
  }

  // ---- what happens once ----
  /** Parts of one action begin together, when all of them can; what is over or never came is forgotten. */
  #start(figure, now) {
    for (const shot of figure.shots) {
      if (shot.clip.waiting) shot.clip = shot.get();
      if (shot.begun !== null) continue;
      shot.clip.usedAt = performance.now(); // somebody waits for it
      const parts = figure.shots.filter((other) => other.begun === null && other.asked === shot.asked && other.name.startsWith(shot.name.slice(0, -1)));
      if (parts.every(({ clip }) => clip.ready)) for (const part of parts) part.begun = now;
    }
    const over = ({ clip, begun, asked, at }) => {
      if (clip.failed) return true;
      if (begun === null) return now - asked > PATIENCE;
      return clip.count ? now - begun - at >= clip.count / clip.fps : now - begun > PATIENCE;
    };
    figure.shots = figure.shots.filter((shot) => !over(shot));
  }

  #shot({ name, clip, grid, begun, at, flip }, who, now) {
    if (begun === null) return null;
    clip.usedAt = performance.now();
    const age = now - begun - at;
    const frame = clip.at(age);
    if (!frame) return null;
    const { travel = 0 } = effectOf(name);
    const way = travel ? travel * grid.floor * (1 - age / lengthOf(effectOf(name))) : 0;
    // an arrival or exit is there without them
    return { frame, op: name.startsWith("action.") ? who.there : 1, rows: grid.rows, floor: grid.floor, flip, dx: way * (flip ? 1 : -1) };
  }

  /** What the figure itself does now: { dim, dx, dy, glow, color }, lengths in figure heights; or null. */
  #react({ shots }, now) {
    const out = { dim: 1, dx: 0, dy: 0, glow: 0, color: null };
    let any = false;
    for (const { react, begun } of shots) {
      if (!react || begun === null) continue;
      const age = now - begun - react.at;
      const left = 1 - age / (react.seconds ?? (react.kind === "hit" ? HIT_SECONDS : GLOW_SECONDS));
      if (age < 0 || left <= 0) continue;
      any = true;
      if (react.kind === "hit") {
        const force = react.force ?? 1;
        out.dim += HIT_FLASH * left ** 3;
        out.dx += Math.sin(age * 72) * HIT_SHAKE * force * left ** 1.5;
        out.dy += Math.sin(age * 57 + 1) * HIT_SHAKE * 0.35 * force * left ** 1.5;
        continue;
      }
      const glow = Math.sin(Math.PI * (1 - left)) ** 0.8;
      out.dim += 0.18 * glow;
      if (glow > out.glow) Object.assign(out, { glow, color: hexToRgb(react.color) });
    }
    return any ? out : null;
  }
}
