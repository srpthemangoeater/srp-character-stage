/**
 * Holds the stage on each client. The GM's edits apply locally at once and are saved to the world
 * setting at most every `throttleMs`; every client receives the saved value through the setting's
 * onChange and ignores stale echoes of its own saves.
 */
import { normalize } from "./state.mjs";

/**
 * Should a received value replace the local one? Only our own older saves are dropped, and only while we show
 * our own edits: each GM counts their own revs, so they say nothing about another GM's stage.
 */
export function shouldApply(incoming, local, userId) {
  return !(incoming.by === userId && local.by === userId && incoming.rev < local.rev);
}

/** Players only see the stage while a GM is connected, so they are never stuck behind it. */
export function shouldShow(stage, { isGM, hasActiveGM }) {
  return !!stage.open && (isGM || hasActiveGM);
}

export class StageStore {
  #state;
  /** The highest rev we gave or saw, so our own always go up. */
  #rev;
  #write;
  #userId;
  #throttleMs;
  #onError;
  #timer = null;
  #dirty = false;
  #saving = Promise.resolve();
  #listeners = new Set();

  constructor({ read, write, userId, throttleMs = 150, onError = (e) => console.error("srp-character-stage |", e) }) {
    this.#state = normalize(read());
    this.#rev = this.#state.rev;
    this.#write = write;
    this.#userId = userId;
    this.#throttleMs = throttleMs;
    this.#onError = onError;
  }

  get state() {
    return this.#state;
  }

  /** Apply a change locally now and schedule a save. `fn` gets the state and returns the next one. */
  update(fn) {
    const next = fn(this.#state);
    this.#rev = Math.max(this.#rev, this.#state.rev) + 1;
    this.#state = { ...next, rev: this.#rev, by: this.#userId };
    this.#notify();
    if (this.#timer) {
      this.#dirty = true;
      return;
    }
    this.#save();
    this.#arm();
  }

  /** Save any pending change now. */
  flush() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#dirty) this.#save();
    return this.#saving;
  }

  /** A value arrived from the world setting. */
  receive(raw) {
    const incoming = normalize(raw);
    if (!shouldApply(incoming, this.#state, this.#userId)) return;
    // Our own echo of what we already show changes nothing. One that replaces another GM's write is
    // what the server kept, so it is applied.
    if (incoming.by === this.#userId && incoming.rev === this.#state.rev && this.#state.by === this.#userId) return;
    // Another GM's write wins over our unsaved edits; don't save their state stamped as ours.
    if (incoming.by !== this.#userId) this.#dirty = false;
    this.#state = incoming;
    this.#notify();
  }

  /** Re-announce the current state (e.g. when who is connected changes). */
  refresh() {
    this.#notify();
  }

  subscribe(fn) {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #arm() {
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (!this.#dirty) return;
      this.#save();
      this.#arm();
    }, this.#throttleMs);
  }

  #save() {
    this.#dirty = false;
    const value = this.#state;
    // Sent right away: Foundry delivers setting writes in the order they were emitted.
    let pending;
    try {
      pending = Promise.resolve(this.#write(value));
    } catch (e) {
      pending = Promise.reject(e);
    }
    this.#saving = pending.catch((e) => this.#onError(e));
  }

  /** A listener that throws is logged and stops neither the others nor the save. */
  #notify() {
    for (const fn of [...this.#listeners]) {
      try {
        fn(this.#state);
      } catch (e) {
        console.error("srp-character-stage |", e);
      }
    }
  }
}
