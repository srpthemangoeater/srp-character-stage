/**
 * Which backdrops are on the stage and how much of each, while one changes into another or into none.
 * A change during a change starts from what is there at that moment. Pure.
 */
import { easeOut } from "./easing.mjs";
import { SECONDS } from "./tempo.mjs";

export class BackdropMix {
  /** file name, or null for no backdrop -> its share; together they are 1 */
  #shares = new Map([[null, 1]]);
  #from = this.#shares;
  #target = null;
  #progress = 1;

  /** What is there, or on its way in. */
  get target() {
    return this.#target;
  }

  /** How much of the stage has a picture at all, 0-1. */
  get picture() {
    return 1 - (this.#shares.get(null) ?? 0);
  }

  get files() {
    return [...this.#shares.keys()].filter((src) => src !== null);
  }

  /** @param {string|null} src  a file that is ready to be drawn, or null for none */
  set(src) {
    if (src === this.#target) return;
    this.#from = this.#shares;
    this.#target = src;
    this.#progress = 0;
  }

  step(dt, cut) {
    if (this.#progress === 1) return;
    this.#progress = cut ? 1 : Math.min(1, this.#progress + dt / SECONDS.backdrop);
    const share = easeOut(this.#progress);
    if (!share) return; // no time has passed
    const next = new Map();
    if (share < 1) for (const [src, was] of this.#from) next.set(src, was * (1 - share));
    next.set(this.#target, (next.get(this.#target) ?? 0) + share);
    this.#shares = next;
  }

  /**
   * What to paint over each other to get the mix: no backdrop goes first, because it covers nothing.
   * @returns {{src: string|null, share: number, opacity: number}[]}
   */
  layers() {
    let sum = 0;
    return [...this.#shares]
      .sort((a, b) => (b[0] === null) - (a[0] === null))
      .map(([src, share]) => ({ src, share, opacity: share / (sum += share) }));
  }
}
