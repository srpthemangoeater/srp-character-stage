/** How much the stage may cost on this client, and when it is made to cost less. Pure. */

/** From the most to the least. "basic" is the characters alone, without a canvas. */
const STEPS = ["full", "light", "basic"];
/**
 * Milliseconds between two frames, for most of the last seconds, that are too many. A frame is due every
 * 33 ms. The last step takes the effects away, and it may be the map that is slow: it needs more than the first.
 */
const TOO_SLOW = { full: 45, light: 70 };

export class Quality {
  #picked;
  /** How far "auto" has gone down. */
  #step = 0;
  /** How far down it has to be, whatever is picked: the graphics card gave up. */
  #least = 0;
  #losses = 0;

  /** @param {"auto"|"full"|"light"|"basic"} picked */
  constructor(picked = "auto") {
    this.#picked = picked;
  }

  /** @returns {"full"|"light"|"basic"} */
  get now() {
    const picked = STEPS.indexOf(this.#picked);
    return STEPS[Math.max(picked < 0 ? this.#step : picked, this.#least)];
  }

  /**
   * What is picked in the settings, by hand: whatever went wrong before gets another chance. "auto" goes on
   * where it was: it only ever steps down, until the page is loaded again.
   */
  pick(picked) {
    this.#picked = picked;
    this.#least = 0;
    this.#losses = 0;
  }

  /** @param {number} ms  the usual time between two frames lately @returns {boolean} whether it has stepped down */
  judge(ms) {
    if (STEPS.includes(this.#picked) || !(ms > TOO_SLOW[this.now])) return false;
    this.#step = STEPS.indexOf(this.now) + 1;
    return true;
  }

  /** The graphics card has dropped the canvas. Once can happen. @returns {boolean} whether it has stepped down */
  lose() {
    if (++this.#losses < 2 || this.now === "basic") return false;
    this.#least = STEPS.indexOf(this.now) + 1;
    return true;
  }
}
