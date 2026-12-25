/**
 * Each actor remembers its look on stage (framing, mirror, effects) in an actor flag, so it comes back
 * the same next time. Saved as a JSON string: Foundry merges object flags, which would keep effects
 * that were switched off.
 */
import { changedLooks, canonicalLook } from "./state.mjs";

const DEFAULT_LOOK = JSON.stringify(canonicalLook({}));

/** A saved look as fields for bringOn; anything unreadable is no look. */
export function parseLook(value) {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string") return {};
  try {
    const look = JSON.parse(value);
    return look && typeof look === "object" ? look : {};
  } catch {
    return {};
  }
}

export class LookMemory {
  #userId;
  #read;
  #write;
  #delay;
  #timer = null;
  #latest = null;

  /** read(actorId) → saved flag value; write(actorId, json) saves one. */
  constructor({ userId, read, write, delay = 800 }) {
    this.#userId = userId;
    this.#read = read;
    this.#write = write;
    this.#delay = delay;
  }

  /** Called with every stage state; saves this user's own edits once they settle. */
  observe(stage) {
    if (stage.by !== this.#userId) return;
    if (this.#timer) {
      clearTimeout(this.#timer);
      // Someone who just left the stage won't be in the next save: keep their last look now.
      const here = new Set(stage.cast.map((e) => e.actorId));
      this.#keep(this.#latest.cast.filter((e) => !here.has(e.actorId)));
    }
    this.#latest = stage;
    this.#timer = setTimeout(() => this.#save(), this.#delay);
  }

  #save() {
    this.#timer = null;
    this.#keep(this.#latest.cast);
  }

  /** Save the looks in this cast that differ from the saved ones. */
  #keep(cast) {
    const saved = new Map(cast.map((e) => {
      const flag = this.#read(e.actorId);
      return [e.actorId, flag === undefined ? DEFAULT_LOOK : JSON.stringify(canonicalLook(parseLook(flag)))];
    }));
    for (const [id, look] of changedLooks(cast, saved)) {
      Promise.resolve(this.#write(id, JSON.stringify(look))).catch((e) => console.error("srp-character-stage |", e));
    }
  }
}

