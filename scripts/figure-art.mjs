/**
 * The picture one character is drawn with. A new one is only used once it is ready; the old one stays
 * until then, and stays under the new one until that covers it, so nobody turns transparent. Pure.
 */
import { easeOut, clamp01 } from "./easing.mjs";
import { SECONDS } from "./tempo.mjs";

export class FigureArt {
  /** The picture in use; null for none. */
  #now = null;
  /** The one it replaces; undefined when nothing is changing. */
  #old = undefined;
  #progress = 0;

  get files() {
    return [this.#now, this.#old].filter(Boolean);
  }

  /**
   * @param {string|null} wanted  null for none, also when the file can't be read
   * @param {boolean} ready       whether `wanted` can be drawn
   * @param {boolean} cut         change at once
   */
  step(wanted, ready, dt, cut) {
    if (this.#old !== undefined) {
      this.#progress += dt / SECONDS.art;
      if (this.#progress >= 1 || cut) this.#old = undefined;
    }
    if (this.#old !== undefined || wanted === this.#now || !ready) return;
    if (!cut) {
      this.#old = this.#now;
      this.#progress = 0;
    }
    this.#now = wanted;
  }

  /** What to draw, back to front. @returns {{src: string, opacity: number}[]} */
  layers() {
    if (this.#old === undefined) return this.#now ? [{ src: this.#now, opacity: 1 }] : [];
    const p = this.#progress;
    if (!this.#old) return [{ src: this.#now, opacity: easeOut(p) }];
    if (!this.#now) return [{ src: this.#old, opacity: 1 - easeOut(p) }];
    return [
      { src: this.#old, opacity: 1 - easeOut(clamp01(p * 2 - 1)) },
      { src: this.#now, opacity: easeOut(clamp01(p * 2)) }
    ];
  }
}
