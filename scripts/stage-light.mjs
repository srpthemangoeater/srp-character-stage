/**
 * The light characters stand in: grading, rim light and backlight. Colours come from the backdrop (or
 * the scene's colour when there is none) or are picked by hand, and everything eases. Pure.
 */
import { hexToRgb, TINT } from "./fx-catalog.mjs";
import { RATE } from "./tempo.mjs";

/** Grading colours. "match" without anything to match is a pale green. */
const WARM = [1.08, 0.88, 0.68];
const COLD = [0.7, 0.86, 1.14];
const PALE = [0.62, 0.98, 0.86];
/** The light from any side of a backdrop that can't be read. */
const PALE_LIGHT = { c: [0.72, 0.95, 0.86], e: 0.8 };
const NONE = [0, 0, 0];
const SEPIA = [1.06, 0.94, 0.74];

/** Readings of the picture are shared between places closer than 1 / this. */
const PLACES = 400;

/** One colour lit up the way PictureLight.mean() does it. @param {number[]} rgb 0-255 */
function lifted(rgb) {
  const most = Math.max(...rgb) || 1;
  return rgb.map((v) => 0.42 + (0.6 * v) / most);
}

/** A colour read from the picture, changed the way the scene's effects change the picture. */
export function dyed(color, scene) {
  const { fx } = scene;
  const adjust = fx.pcol || 0;
  const tint = scene.colors.pcol && hexToRgb(scene.colors.pcol);
  // a film over everything takes in the characters as they are
  const film = scene.opt?.pfilm?.all ? 0 : fx.pfilm || 0;
  const grey = Math.max(fx.pbw || 0, film, fx.pprint || 0);
  const luma = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
  return color.map((value, i) => {
    let v = luma + (value - luma) * (1 + (scene.sat - 1) * adjust);
    if (tint) v += (tint[i] * (0.12 + 1.05 * luma) - v) * TINT * adjust;
    v += (luma * (film ? SEPIA[i] : 1) - v) * grey;
    return Math.max(0.05, v);
  });
}

export class StageLight {
  #easing;
  #scene;
  /** The picture the light is read from, or null. */
  #picture = null;
  #flat = null;
  #gradeTo = null;
  #rim = 0;
  #readings = new Map();

  /** The same for every character: grading, the strength of the backlight, how much of it is rays, and the blur of the rim light. */
  grade = [1, 1, 1, 0];
  backlight = 0;
  rays = 0;
  blur = 0.25;

  /** @param {import("./easing.mjs").Easing} easing  the painter's; keys starting with "light:" are used */
  constructor(easing) {
    this.#easing = easing;
  }

  /**
   * Move on by one frame.
   * @param {object} scene  as in the stage state
   * @param {{mean: Function, read: Function}|null} picture  the PictureLight of the backdrop
   * @param {number[]|null} flat  the scene's colour, 0-255, used without a picture
   */
  step(scene, picture, flat, dt) {
    if (picture !== this.#picture) this.#readings.clear();
    this.#picture = picture;
    this.#flat = flat ? lifted(flat) : null;
    this.#scene = scene;
    const ease = this.#easing;
    // a light that is out takes its new colour and strength at once
    const rate = (key, usual) => (ease.level(key) ? usual : Infinity);
    const share = (key, on) => ease.fade(key, on, dt);

    const graded = scene.grade !== "off";
    // switched off, the grading keeps its colour while it fades
    if (graded || !this.#gradeTo) this.#gradeTo = this.#gradeColor();
    const color = ease.glide("light:gradeColor", this.#gradeTo, dt, rate("light:grade", RATE.gradeColor));
    const strength = ease.glide("light:gradeStrength", scene.gradeStrength, dt, rate("light:grade", RATE.light));
    this.grade = [...color, strength * share("light:grade", graded)];

    this.#rim = ease.glide("light:rimStrength", scene.rimStrength, dt, rate("light:rim", RATE.light)) * 1.25 * share("light:rim", scene.rim);
    this.backlight = ease.glide("light:backStrength", scene.backlightStrength, dt, rate("light:back", RATE.light)) * share("light:back", scene.backlight);
    this.rays = share("light:rays", scene.backStyle === "rays");
    this.blur = ease.glide("light:blur", scene.rimBlur, dt, RATE.light);
  }

  #gradeColor() {
    if (this.#scene.grade === "warm") return WARM;
    if (this.#scene.grade === "cold") return COLD;
    if (!this.#picture) return this.#flat ?? PALE;
    const mean = this.#picture.mean();
    return mean ? dyed(mean, this.#scene) : PALE;
  }

  /** The light at x (0-1) from the left (-1), behind (0) or the right (1). */
  #read(x, side) {
    const scene = this.#scene;
    if (!this.#picture) return this.#flat ? { c: this.#flat, e: PALE_LIGHT.e } : PALE_LIGHT;
    const place = Math.round(x * PLACES);
    const key = place * 3 + side;
    if (!this.#readings.has(key)) this.#readings.set(key, this.#picture.read(place / PLACES, side));
    const { c, e } = this.#readings.get(key) ?? PALE_LIGHT;
    return { c: dyed(c, scene), e: e * (1 + (scene.bri - 1) * (scene.fx.pcol || 0)) };
  }

  /** The colours the scene itself gives at x, at their brightest: from the left, from behind and from the right. */
  colorsAt(x) {
    return [-1, 0, 1].map((side) => {
      const { c } = this.#read(x, side);
      const most = Math.max(...c) || 1;
      return c.map((v) => v / most);
    });
  }

  /**
   * The light on one character, eased.
   * @param {string} prefix  their keys in the easing memory
   * @param {number} x       where they stand, 0-1
   * @returns {{rimL: number[], rimR: number[], backCol: number[]}}
   */
  on(prefix, x, dt) {
    const scene = this.#scene;
    const picked = (hex) => ({ c: hexToRgb(hex), e: 1 });
    const left = scene.autoRim ? this.#read(x, -1) : picked(scene.rimLeft);
    const right = scene.autoRim ? this.#read(x, 1) : picked(scene.rimRight);
    const behind = scene.autoBack ? this.#read(x, 0) : picked(scene.backColor);
    const rim = (light, without) => (scene.rimSide === without ? NONE : light.c.map((v) => v * light.e * this.#rim));
    const follow = (name, to) => this.#easing.glide(prefix + name, to, dt, RATE.figureLight);
    return {
      rimL: follow("rimL", rim(left, "right")),
      rimR: follow("rimR", rim(right, "left")),
      backCol: follow("back", behind.c.map((v) => v * (0.6 + 0.4 * behind.e)))
    };
  }
}
