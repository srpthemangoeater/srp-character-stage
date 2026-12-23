/** Values that follow what is asked for instead of jumping to it. Each user has its own memory. Pure. */
import { SECONDS, RATE } from "./tempo.mjs";

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** Fast at first, then softly to the end. @param {number} f  0-1 */
export const easeOut = (f) => (f >= 1 ? 1 : Math.sin((f * Math.PI) / 2));

/** How much there is of something that is switched on and off. A change half-way starts from what is there. */
export class Fade {
  #level;
  #from;
  #to;
  #progress = 1;

  /** @param {number} level  0-1 */
  constructor(level) {
    this.set(level);
  }

  get level() {
    return this.#level;
  }

  /** Be there at once. */
  set(level) {
    this.#level = level;
    this.#from = level;
    this.#to = level;
    this.#progress = 1;
  }

  /**
   * @param {boolean} on
   * @param {number} dt    seconds since the last step
   * @param {number} inS   seconds it takes to appear
   * @param {number} outS  and to go
   * @returns {number} 0-1
   */
  step(on, dt, inS, outS) {
    const to = on ? 1 : 0;
    if (to !== this.#to) {
      this.#from = this.#level;
      this.#to = to;
      this.#progress = 0;
    }
    this.#progress = clamp01(this.#progress + dt / (on ? inS : outS));
    this.#level = this.#progress === 1 ? to : this.#from + (to - this.#from) * easeOut(this.#progress);
    return this.#level;
  }
}

export class Easing {
  /** key -> Fade */
  #fades = new Map();
  /** key -> number or list of numbers */
  #values = new Map();

  /** While true everything is where it should be at once. */
  cut = false;

  /** How much there is of something, as Fade#step gives it. At first sight it is all there or not. */
  fade(key, on, dt, inS = SECONDS.effectIn, outS = SECONDS.effectOut) {
    let fade = this.#fades.get(key);
    if (!fade) this.#fades.set(key, (fade = new Fade(on ? 1 : 0)));
    if (this.cut) fade.set(on ? 1 : 0);
    return fade.step(on, dt, inS, outS);
  }

  /** Where a fade is; undefined when it hasn't been seen. */
  level(key) {
    return this.#fades.get(key)?.level;
  }

  /**
   * A number or list that follows `to`; at first sight it is `to`.
   * @param {number} rate  how fast, per second; Infinity follows at once
   */
  glide(key, to, dt, rate = RATE.slider) {
    const from = this.#values.get(key);
    const share = this.cut || from === undefined || rate === Infinity ? 1 : 1 - Math.exp(-dt * rate);
    const step = (a, b) => (share === 1 ? b : a + (b - a) * share);
    const value = Array.isArray(to) ? to.map((v, i) => step(from?.[i], v)) : step(from, to);
    this.#values.set(key, value);
    return value;
  }

  has(key) {
    return this.#fades.has(key) || this.#values.has(key);
  }

  /** Forget every key that starts with `prefix`. */
  drop(prefix) {
    for (const memory of [this.#fades, this.#values]) {
      for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
    }
  }
}
