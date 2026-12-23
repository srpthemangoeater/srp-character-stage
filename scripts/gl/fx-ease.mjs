/** Actor effects that come and go softly: strengths follow what is asked for instead of jumping to it. Pure. */
import { ACTOR_FX } from "../fx-catalog.mjs";
import { Fade } from "../easing.mjs";
import { SECONDS, RATE } from "../tempo.mjs";

/** Longest step of the clock that counts, so a pause doesn't skip the fade. */
const MAX_STEP = 0.1;
/** Below this much of its fade an effect takes a new strength at once: nobody sees it yet. */
const UNSEEN = 0.1;

/** Seconds after which a key that isn't drawn is forgotten: whoever comes back starts anew. */
const FORGET = 2;

export class FxEase {
  /** key -> { time, strength, fade, out }, each of the last three by effect */
  #memory = new Map();
  #sweptAt = 0;

  /** How many keys are remembered. */
  get size() {
    return this.#memory.size;
  }

  /**
   * The strengths to draw now. A key that is new, or forgotten, gets what it asks for at once.
   * @param {string} key   whose effects these are
   * @param {Object<string, number>} wanted  strength by effect; missing or 0 is off
   * @param {number} time  seconds
   * @returns {Object<string, number>} reused between calls: read it, don't keep it
   */
  at(key, wanted, time) {
    this.#sweep(key, time);
    let m = this.#memory.get(key);
    if (!m) {
      m = { time, strength: { ...wanted }, fade: {}, out: {} };
      for (const fx of ACTOR_FX) {
        m.fade[fx] = new Fade(wanted[fx] ? 1 : 0);
        m.out[fx] = wanted[fx] || 0;
      }
      this.#memory.set(key, m);
      return m.out;
    }
    if (time !== m.time) {
      this.#step(m, wanted, Math.max(0, Math.min(MAX_STEP, time - m.time)));
      m.time = time;
    }
    return m.out;
  }

  #step(m, wanted, dt) {
    for (const fx of ACTOR_FX) {
      const to = wanted[fx];
      const fade = m.fade[fx];
      if (to) m.strength[fx] = fade.level < UNSEEN ? to : m.strength[fx] + (to - m.strength[fx]) * (1 - Math.exp(-dt * RATE.slider));
      m.out[fx] = (m.strength[fx] || 0) * fade.step(!!to, dt, SECONDS.effectIn, SECONDS.effectOut);
    }
  }

  /** Forget this key if it is stale, and now and then every other one that is. */
  #sweep(key, time) {
    // a clock set back counts as well, or its keys would stay for ever
    const stale = (m) => Math.abs(time - m.time) > FORGET;
    const m = this.#memory.get(key);
    if (m && stale(m)) this.#memory.delete(key);
    if (Math.abs(time - this.#sweptAt) <= FORGET) return;
    this.#sweptAt = time;
    for (const [other, its] of this.#memory) if (stale(its)) this.#memory.delete(other);
  }

  /** Forget one key: next time it starts with what it asks for. */
  drop(key) {
    this.#memory.delete(key);
  }

  clear() {
    this.#memory.clear();
  }
}
