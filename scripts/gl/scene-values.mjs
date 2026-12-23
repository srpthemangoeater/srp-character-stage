/**
 * A scene frame (see SceneFrame in stage-gl.mjs) turned into the number lists the shaders take. Pure.
 * The lists are filled again for every layer, so drawing leaves nothing to clean up.
 */
import { PICTURE, WEATHER, AIR, FINISH, COVERING, LEAK_COLOR, SPEED_SETTING, DEFAULT_AT, barOf, settingOf, clockRate, airColor, hexToRgb, TINT } from "../fx-catalog.mjs";

/** An effect that has faded below this is off. */
const FADED = 0.004;
const WHITE = [1, 1, 1];
const NO_COLOR = [1, 1, 1, 0];
const MIDDLE = [0.5, 0.5, 0];

/** Where an air effect is drawn: "behind", "both" or "front". */
export const placeOfAir = (v, key) => v.at?.[key] || DEFAULT_AT[key];

/** Index of the style an effect is drawn in. */
export const styleOf = (v, key) => v.vr?.[key] ?? v.opt?.[key]?.v ?? 0;

/** Whether a picture effect covers everything, and not the backdrop alone. */
const coversAll = (v, key) => COVERING.includes(key) && !!(v.all ? v.all[key] : v.opt?.[key]?.all);

const fadeOf = (v, key) => (v.fd ? v.fd[key] : 1);

/** A setting as the shaders want it: for a speed that is how far the effect's own clock has run. */
function settingAt(v, key, n, time) {
  if (v.ps) return v.ps[key][n];
  const value = settingOf(key, n, v.opt);
  return SPEED_SETTING[key] === n ? time * clockRate(value) : value;
}

/** Three settings and the style of each effect. */
function readSettings(keys, v, time, into) {
  keys.forEach((key, i) => {
    for (let n = 0; n < 3; n++) into[i * 4 + n] = settingAt(v, key, n, time);
    into[i * 4 + 3] = styleOf(v, key);
  });
}

export class SceneValues {
  /** By AIR: strength (0 where it isn't drawn in this pass), fade, colour. */
  airOn = new Float32Array(AIR.length);
  airFade = new Float32Array(AIR.length);
  airColor = new Float32Array(AIR.length * 3);
  /** By WEATHER: three settings and the style. */
  weatherSet = new Float32Array(WEATHER.length * 4);
  /** By PICTURE: strength with the fade in it, fade, settings and style, colour and its amount, centre. */
  pictureOn = new Float32Array(PICTURE.length);
  pictureFade = new Float32Array(PICTURE.length);
  pictureSet = new Float32Array(PICTURE.length * 4);
  pictureColor = new Float32Array(PICTURE.length * 4);
  pictureFrom = new Float32Array(PICTURE.length * 3);
  /** By FINISH: strength with the fade in it, settings and style. */
  finishOn = new Float32Array(FINISH.length);
  finishSet = new Float32Array(FINISH.length * 4);
  leak = WHITE;
  /** Height of a letterbox bar as a fraction of the area. */
  bar = 0;
  tint = WHITE;
  tintAmount = 0;

  readAir(v, pass) {
    const elsewhere = pass ? "behind" : "front";
    AIR.forEach((key, i) => {
      const fade = fadeOf(v, key);
      this.airFade[i] = fade;
      this.airOn[i] = placeOfAir(v, key) === elsewhere || fade < FADED ? 0 : v.sfx[key] || 0;
      this.airColor.set(v.C ? v.C[i] : airColor(key, v), i * 3);
    });
  }

  readWeather(v, time) {
    readSettings(WEATHER, v, time, this.weatherSet);
  }

  /** @param {boolean} [all]  those that cover everything, instead of those on the backdrop alone */
  readPicture(v, time, all = false) {
    PICTURE.forEach((key, i) => {
      const fade = fadeOf(v, key);
      this.pictureFade[i] = fade;
      this.pictureOn[i] = coversAll(v, key) === all ? (v.sfx[key] || 0) * fade : 0;
      const color = v.colors?.[key];
      this.pictureColor.set(v.pc ? v.pc[key] : color ? [...hexToRgb(color), 1] : NO_COLOR, i * 4);
      this.pictureFrom.set(v.po ? v.po[key] : MIDDLE, i * 3);
    });
    readSettings(PICTURE, v, time, this.pictureSet);
    const tint = v.colors?.pcol;
    this.tint = v.tint ?? (tint ? hexToRgb(tint) : WHITE);
    this.tintAmount = v.ta ?? (tint ? TINT : 0);
  }

  /**
   * Everything the finish needs, the picture effects that cover everything with it.
   * @param {number} aspect  width / height of the area
   * @returns {boolean} whether there is anything to do
   */
  readFinish(v, time, aspect) {
    this.readPicture(v, time, true);
    FINISH.forEach((key, i) => {
      const fade = fadeOf(v, key);
      // the bars slide in as they are
      this.finishOn[i] = fade < FADED ? 0 : (v.sfx[key] || 0) * (key === "bars" ? 1 : fade);
    });
    readSettings(FINISH, v, time, this.finishSet);
    this.leak = v.leak ?? hexToRgb(v.colors?.leak ?? LEAK_COLOR);
    this.bar = v.bar ?? barOf(styleOf(v, "bars"), aspect);
    return [this.finishOn, this.pictureOn].some((list) => list.some((strength) => strength > 0));
  }
}
