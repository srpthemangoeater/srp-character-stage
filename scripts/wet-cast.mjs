/** Rain on the characters: whether it reaches them, how wet they are now, and how they dry. Pure. */
import { DEFAULT_AT, SPEED_SETTING, WET, clockRate, settingOf } from "./fx-catalog.mjs";
import { SECONDS, RATE } from "./tempo.mjs";

/** How far rain goes sideways for each step down when the wind blows, as the rain is drawn. */
const SLANT = 0.24;
/** The clock starts here, so that drops are under way when they are first seen. */
const CLOCK_START = 40;
const NOTHING = 0.004;

/** @param {object} scene  as in the stage state  @param {boolean} picture  whether there is a backdrop */
export function rainReachesCast(scene, picture) {
  if (!(scene.fx.rain > 0)) return false;
  const { g: window, gf: outside } = scene.opt.rain ?? {};
  // glass is only drawn with a backdrop, and brings the rain to both sides
  if (window) return !picture || !!outside;
  return (scene.at.rain ?? DEFAULT_AT.rain) !== "behind";
}

export class WetCast {
  #easing;
  #clock = CLOCK_START;
  /** The rain's own settings; they stay as they were while everyone dries. */
  #opt = {};

  /** @param {import("./easing.mjs").Easing} easing  the painter's; keys starting with "wet:" are used */
  constructor(easing) {
    this.#easing = easing;
  }

  /**
   * Move on by one frame.
   * @param {object} scene  as in the stage state
   * @param {import("./gl/stage-gl.mjs").SceneFrame} frame  the same scene, eased
   * @param {object} view
   * @param {number} view.dt        seconds since the last frame
   * @param {boolean} view.picture  whether there is a backdrop
   * @param {boolean} [view.ready]  whether it can be drawn yet: until then it hasn't begun
   * @param {boolean} view.light    light quality: water doesn't bend what is under it
   * @param {boolean} view.still    reduced motion: wet, but no drops
   * @returns {import("./gl/figure-rain.mjs").Wetness|null} null when nobody is wet
   */
  step(scene, frame, { dt, picture, ready = true, light, still }) {
    const ease = this.#easing;
    const reached = ready && rainReachesCast(scene, picture);
    const dry = (ease.level("wet:soaked") ?? 0) === 0;
    const falling = ease.fade("wet:falling", reached, dt);
    const soaked = ease.fade("wet:soaked", reached, dt, SECONDS.soak, SECONDS.dry);
    if (reached || dry) this.#opt = scene.opt.rain ?? {};
    const follow = (key, to) => ease.glide(`wet:${key}`, to, dt, dry ? Infinity : RATE.slider);

    const setting = (i) => follow(`setting${i}`, settingOf("rain", i, { rain: this.#opt }));
    const speed = setting(SPEED_SETTING.rain);
    const size = setting(1);
    // drops that jump twice as fast would be a flicker
    this.#clock += dt * Math.sqrt(clockRate(speed));
    const amount = follow("amount", frame.sfx.rain);
    const strength = follow("strength", this.#opt.soak ?? WET) * ease.fade("wet:on", !this.#opt.dry, dt);
    const bend = follow("bend", light ? 0 : 1);
    if (soaked * strength < NOTHING) return null;

    const force = Math.min(1, (amount * (0.25 + strength)) / (0.25 + WET));
    const there = Math.min(1, strength * 4);
    return {
      look: soaked * strength * (0.6 + 0.4 * amount),
      run: soaked ** 2 * force * there,
      bend,
      hit: still ? 0 : force,
      show: still ? 0 : falling * there,
      drip: still ? 0 : soaked ** 2 * there * (0.2 + 0.8 * force),
      slant: frame.wv * SLANT,
      size: 2 ** ((size - 0.5) * 1.4),
      clock: this.#clock
    };
  }
}
