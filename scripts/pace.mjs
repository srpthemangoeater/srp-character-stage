/** How fast a client really paints: the usual time between two frames, every few seconds. Pure. */

/** How long it is watched for each answer (ms). */
const WATCHED_MS = 5000;
/** Longer than this nobody was painting: the window was hidden. Without a graphics card a frame takes up to 2 s. */
const PAUSE_MS = 3000;

export class Pace {
  #gaps = [];
  #sum = 0;

  /** Start again: the loop has rested. */
  rest() {
    this.#gaps = [];
    this.#sum = 0;
    return null;
  }

  /** @param {number} ms  since the frame before @returns {number|null} the median of the last seconds, once they are over */
  add(ms) {
    if (ms > PAUSE_MS) {
      this.rest();
      return null;
    }
    this.#gaps.push(ms);
    this.#sum += ms;
    if (this.#sum < WATCHED_MS) return null;
    const middle = this.#gaps.sort((a, b) => a - b)[this.#gaps.length >> 1];
    this.rest();
    return middle;
  }
}
