/**
 * Which actions of the stage a client still has to play. They travel as a list in the stage's state, so
 * a client that has just loaded, was away for a while or gets an old state again sees them too. Pure.
 */

/** An action older than this isn't played any more (ms): someone who comes back would see the past. */
export const TOO_LATE = 4000;

/** The ids start again when somebody saves the stage without its actions; the time tells such two apart. */
const keyOf = ({ id, at }) => `${id} ${at}`;

export class ActionLog {
  /** key -> when it happened; null until the first stage was seen */
  #seen = null;

  /**
   * @param {{actions: {id: number, actorId: string, kind: string, at: number}[], cast: object[]}} stage
   * @param {object} options
   * @param {number} options.now     the server's clock (ms)
   * @param {boolean} options.shown  whether the stage is seen; what happens on one that isn't is over
   * @returns {{id: number, actorId: string, kind: string}[]} what is new, oldest first; each only once
   */
  next({ actions, cast }, { now, shown }) {
    const before = this.#seen;
    this.#seen = new Map([...(before ?? [])].filter(([, at]) => now - at < TOO_LATE));
    for (const action of actions) this.#seen.set(keyOf(action), action.at);
    if (!before || !shown) return [];
    const present = new Set(cast.map((entry) => entry.actorId));
    return actions.filter((a) => !before.has(keyOf(a)) && present.has(a.actorId) && Math.abs(now - a.at) < TOO_LATE);
  }
}
