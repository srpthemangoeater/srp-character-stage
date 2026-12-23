/**
 * The scene's effects from one frame to the next: takes the `scene` of the stage state and gives the
 * eased SceneFrame the engine draws (see gl/stage-gl.mjs). Pure.
 */
import {
  SCENE_FX, PICTURE, WEATHER, PARTICLES, AIR, FINISH, COVERING, OVER_MAP, LEAK_COLOR, SPEED_SETTING, DEFAULT_AT, AREAS,
  settingOf, pointOf, clockRate, barOf, airColor, hexToRgb, TINT, STEAM
} from "./fx-catalog.mjs";
import { SECONDS, RATE } from "./tempo.mjs";

/** Clocks start here, so that a slow effect is under way when it is first seen. */
const CLOCK_START = 40;
const WHITE = [1, 1, 1];
/** Centre of a picture effect that doesn't come from a point. */
const CENTRE = [0.5, 0.5, 0];
/** The middle of the cast when there is none, as a fraction of the width. */
const NOBODY_X = 0.42;

const IS_PICTURE = new Set(PICTURE);
const IS_PARTICLE = new Set(PARTICLES);
const HAS_SETTINGS = new Set([...PICTURE, ...WEATHER, ...FINISH]);
const IS_FINISH = new Set(FINISH);
const COVERS = new Set(COVERING);
const rainOf = (scene) => scene.opt.rain ?? {};

export class SceneEasing {
  #easing;
  /** key -> { opt, color, at } as in the state. While an effect fades out it keeps what it had. */
  #looks = {};
  /** key -> { v, at, all, swapping, inS }: the style and place it is drawn in; they change while it can't be seen */
  #drawn = {};
  #strengths = {};
  /** Last colour of each picture effect, for while it goes back to its own. */
  #colors = {};
  /** How much of that colour each has. */
  #tinted = {};
  #clocks = {};
  #windRun = 0;
  #visible = false;

  /** @param {import("./easing.mjs").Easing} easing  the painter's; keys starting with "scene:" are used */
  constructor(easing) {
    this.#easing = easing;
  }

  /** Whether anything is there that is seen without a backdrop and a cast, or still fading out. */
  get visible() {
    return this.#visible;
  }

  /**
   * @param {object} scene  as in the stage state
   * @param {object} view
   * @param {number} view.dt         seconds since the last frame
   * @param {number} view.aspect     width / height of the stage
   * @param {boolean} view.wetGlass  false: no wet glass, whatever the scene says
   * @param {boolean} [view.light]   light quality: no soft focus either
   * @param {{id: string, x: number, y: number, h: number}[]} view.figures  the cast, in stage heights
   * @returns {import("./gl/stage-gl.mjs").SceneFrame & {glass: [number, number], fog: number}}  glass:
   *   how much of it there is behind and in front of the cast
   */
  step(scene, view) {
    const { dt } = view;
    const ease = this.#easing;
    const wet = view.wetGlass && !!scene.fx.rain && !!rainOf(scene).g;
    const frame = { sfx: {}, fd: {}, vr: {}, at: {}, sz: {}, ps: {}, pc: {}, po: {}, org: {}, area: {}, all: {}, C: [] };
    for (const key of SCENE_FX) this.#effect(key, scene, view, wet, frame);

    const wind = ease.glide("scene:wind", scene.wind, dt, RATE.wind);
    this.#windRun += wind * dt;
    this.#visible = AIR.some((key) => frame.fd[key] > 0) || [...OVER_MAP].some((key) => frame.fd[key] > 0 && frame.all[key] !== false);
    const [r, g, b, tinted] = frame.pc.pcol;
    const front = !!rainOf(scene).gf;
    return Object.assign(frame, {
      wv: wind,
      wt: this.#windRun,
      bri: ease.glide("scene:bri", scene.bri, dt, RATE.slider),
      sat: ease.glide("scene:sat", scene.sat, dt, RATE.slider),
      con: ease.glide("scene:con", scene.con, dt, RATE.slider),
      tint: [r, g, b],
      ta: tinted * TINT,
      glass: [ease.fade("scene:glassBehind", wet && !front, dt), ease.fade("scene:glassFront", wet && front, dt)],
      fog: ease.glide("scene:steam", this.#looks.rain.opt.fog ?? STEAM, dt, RATE.steam)
    });
  }

  #effect(key, scene, view, wet, frame) {
    const { dt } = view;
    const ease = this.#easing;
    const name = `scene:${key}`;
    const wanted = key === "soft" && view.light ? 0 : scene.fx[key] || 0;
    const seen = !ease.cut && ease.level(name) > 0;
    if (wanted || !seen) {
      const at = wet && key === "rain" ? "both" : scene.at[key] ?? DEFAULT_AT[key];
      this.#looks[key] = { opt: scene.opt[key] ?? {}, color: scene.colors[key] ?? null, at };
    }
    const look = this.#looks[key];
    const style = look.opt.v || 0;
    const all = COVERS.has(key) && !!look.opt.all;
    if (!seen) {
      const inS = this.#drawn[key]?.swapping ? SECONDS.styleIn : SECONDS.effectIn;
      this.#drawn[key] = { v: style, at: look.at, all, inS };
    }
    const drawn = this.#drawn[key];
    // the bars of another format move there instead
    if (key === "bars") drawn.v = style;
    drawn.swapping = wanted > 0 && (drawn.v !== style || drawn.at !== look.at || drawn.all !== all);

    // nobody sees what an effect does before it appears
    const glide = (what, to, rate) => ease.glide(`${name}:${what}`, to, dt, seen ? rate : Infinity);
    if (wanted) this.#strengths[key] = glide("strength", wanted, RATE.slider);
    frame.sfx[key] = this.#strengths[key] ?? 0;
    const outS = drawn.swapping ? SECONDS.styleOut : SECONDS.effectOut;
    frame.fd[key] = ease.fade(name, wanted > 0 && !drawn.swapping, dt, drawn.inS, outS);
    frame.vr[key] = drawn.v;
    if (HAS_SETTINGS.has(key)) frame.ps[key] = this.#settings(key, look.opt, glide, dt);
    if (COVERS.has(key)) frame.all[key] = drawn.all;
    if (IS_PICTURE.has(key)) this.#picture(key, look, glide, frame);
    else if (IS_FINISH.has(key)) this.#finish(key, look, glide, view, frame);
    else {
      frame.at[key] = drawn.at;
      const colors = look.color ? { [key]: look.color } : {};
      frame.C.push(glide("color", airColor(key, { opt: { [key]: { v: drawn.v } }, colors }), RATE.color));
    }
    if (IS_PARTICLE.has(key)) this.#source(key, look.opt, glide, view, frame);
  }

  /** A speed changes how fast the effect's own clock runs, never where it is. */
  #settings(key, opt, glide, dt) {
    return [0, 1, 2].map((i) => {
      const value = glide(`setting${i}`, settingOf(key, i, { [key]: opt }), RATE.slider);
      if (SPEED_SETTING[key] !== i) return value;
      this.#clocks[key] = (this.#clocks[key] ?? CLOCK_START) + dt * clockRate(value);
      return this.#clocks[key];
    });
  }

  #picture(key, { opt, color }, glide, frame) {
    if (color) this.#colors[key] = hexToRgb(color);
    // where there is no colour yet it is picked at once, or it would come in by way of white
    const colored = this.#tinted[key] > 0.02;
    this.#tinted[key] = glide("tinted", color ? 1 : 0, RATE.color);
    frame.pc[key] = [...glide("color", this.#colors[key] ?? WHITE, colored ? RATE.color : Infinity), this.#tinted[key]];
    frame.po[key] = glide("centre", opt.src === "point" ? [...pointOf(key, opt), 1] : CENTRE, RATE.source);
  }

  /** The colour of the light leak, and the height of the bars, which slide in and out. */
  #finish(key, { color }, glide, { aspect }, frame) {
    if (key === "leak") frame.leak = glide("color", hexToRgb(color ?? LEAK_COLOR), RATE.color);
    if (key === "bars") frame.bar = glide("height", barOf(frame.vr.bars, aspect), RATE.area) * frame.fd.bars;
  }

  /** Where the particles of an effect come from: a side, a point, a character or the middle of the cast. */
  #source(key, opt, glide, { aspect, figures }, frame) {
    const [x, y] = pointOf(key, opt);
    const who = figures.find((figure) => figure.id === opt.src);
    const middle = figures.length ? figures.reduce((sum, figure) => sum + figure.x, 0) / figures.length : NOBODY_X * aspect;
    let from = [middle, key === "burst" ? 0.56 : 0.5];
    if (opt.src === "point") from = [x * aspect, y];
    else if (who) from = [who.x, who.y - who.h * 0.5];
    frame.org[key] = glide("from", from, RATE.source);
    frame.area[key] = glide("area", AREAS[opt.src] ?? AREAS.all, RATE.area);
    frame.sz[key] = glide("size", opt.sz ?? 1, RATE.slider);
  }
}
