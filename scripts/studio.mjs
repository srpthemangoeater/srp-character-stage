/**
 * Studio mode, like a video switcher's studio mode. Off: every GM edit goes to players at once (it
 * is the live StageStore). On: the GM edits a private draft and players keep the live stage until
 * Show. The surface matches StageStore (state, update, flush, refresh, subscribe), so the Director,
 * drag code, menus and view take a Studio wherever they take a store.
 *
 * The draft covers backdrop, scene, cast, focus and namesShown. `open`, `sceneColor`, `rev` and `by`
 * always come from live. The draft is saved through `write` (a client setting, never a world one).
 *
 * Changes to the actors themselves (stage art, shown name, censoring) wait with the draft as well,
 * because players' clients can read an actor's flags. `commit` gets them when the draft is shown;
 * those it can't save wait again. Another GM may rename or censor someone meanwhile, so a draft takes
 * names from `identityOf` when it is shown or restored, never from an older entry of its own.
 */
import { normalize } from "./state.mjs";

const COVERED = ["backdrop", "scene", "cast", "focus", "namesShown"];

const pick = (s) => Object.fromEntries(COVERED.map((k) => [k, s[k]]));

/** Structural equality for plain JSON values, independent of key order. */
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/** What can wait for an actor. A value of null goes back to the actor's own. */
const ACTOR_CHANGES = ["art", "displayName", "censor"];

const fits = (value) => value === null || typeof value === "string";

/** Waiting changes as they were saved, without anything that can't be one. */
function readPending(raw) {
  const pending = {};
  if (!raw || typeof raw !== "object") return pending;
  for (const [id, change] of Object.entries(raw)) {
    const known = ACTOR_CHANGES.filter((key) => change && Object.hasOwn(change, key) && fits(change[key]));
    if (known.length) pending[id] = Object.fromEntries(known.map((key) => [key, change[key]]));
  }
  return pending;
}

/** What a compare looks at: `enter` is one-time and never counts as a change. */
const comparable = (s) => ({ ...pick(s), cast: s.cast.map(({ enter, ...rest }) => rest) });

export class Studio {
  #live;
  #write;
  #delay;
  #commit;
  #savedOf;
  #identityOf;
  #onError;
  #on = false;
  #draft = null;
  /** actorId -> { art, displayName, censor }, each only when it changed */
  #pending = {};
  /** Changes on their way to the actors: { changes, done } */
  #commits = new Set();
  #timer = null;
  #saving = Promise.resolve();
  #quiet = 0;
  #listeners = new Set();
  #cache = null;

  /**
   * @param {object} options
   * @param {import("./store.mjs").StageStore} options.live
   * @param {() => object|null} options.read  the value last given to `write`
   * @param {(value: object) => any} options.write
   * @param {(changes: Record<string, object>) => any} [options.commit]  save changes on the actors; may
   *   return the ids of those that failed
   * @param {(actorId: string) => object} [options.savedOf]  what an actor has now, as { art, displayName, censor }
   * @param {(actorId: string, pending: object) => {name: string, censor: string}|null} [options.identityOf]
   *   what the stage calls an actor, with these changes; null for a deleted one
   * @param {(error: Error) => void} [options.onError]  a change to an actor wasn't saved
   * @param {number} [options.delay]
   */
  constructor({ live, read, write, commit = () => {}, savedOf = () => ({}), identityOf = () => null, onError = (e) => console.error("srp-character-stage |", e), delay = 400 }) {
    this.#live = live;
    this.#write = write;
    this.#commit = commit;
    this.#savedOf = savedOf;
    this.#identityOf = identityOf;
    this.#onError = onError;
    this.#delay = delay;
    let saved = null;
    try {
      saved = read();
    } catch (e) {
      console.error("srp-character-stage |", e);
    }
    if (saved && typeof saved === "object" && saved.on === true && saved.draft && typeof saved.draft === "object" && !Array.isArray(saved.draft)) {
      this.#on = true;
      this.#pending = readPending(saved.pending);
      this.#draft = this.#named(pick(normalize(saved.draft)));
    }
    live.subscribe(() => {
      if (!this.#quiet) this.#notify();
    });
  }

  get on() {
    return this.#on;
  }

  /** The live stage, what players see. */
  get live() {
    return this.#live.state;
  }

  /** On: the draft over live's `open`, `sceneColor`, `rev` and `by`. Off: the live stage. */
  get state() {
    if (!this.#on) return this.#live.state;
    const live = this.#live.state;
    if (this.#cache?.draft !== this.#draft || this.#cache?.live !== live) this.#cache = { draft: this.#draft, live, merged: { ...live, ...this.#draft } };
    return this.#cache.merged;
  }

  /** Whether there is anything to show to players. */
  get dirty() {
    return this.#on && (this.#staged || this.#waiting);
  }

  /** Whether the stage of the draft differs from the live one. Names that are only out of date don't count. */
  get #staged() {
    return !same(comparable(this.#named(this.#draft)), comparable(this.#named(this.#live.state)));
  }

  /** A stage with everyone's name and censoring as they are now, with what waits in the draft. */
  #named(stage) {
    return { ...stage, cast: stage.cast.map((e) => ({ ...e, ...this.#identityOf(e.actorId, this.pendingFor(e.actorId)) })) };
  }

  get #waiting() {
    return Object.keys(this.#pending).length > 0;
  }

  /** The changes to an actor that aren't saved on it yet: { art, displayName, censor }, or {}. */
  pendingFor(actorId) {
    return { ...this.#onTheWay(actorId), ...this.#pending[actorId] };
  }

  #onTheWay(actorId) {
    return Object.assign({}, ...[...this.#commits].map(({ changes }) => changes[actorId]));
  }

  /**
   * Change an actor: with the draft when Studio is on, else at once.
   * @param {string} actorId
   * @param {object} change
   * @param {(stage: object, change: object) => object} [edit]  what it does to the stage; live only once
   *   the actor is saved, so that they never disagree. `change` is all that isn't on the actor yet.
   * @returns {Promise<boolean>} whether it is saved, or waits with the draft
   */
  async setPending(actorId, change, edit) {
    if (!this.#on) {
      const failed = await this.#commitNow({ [actorId]: change });
      if (failed.length) {
        // fields go back to what is saved
        this.#notify();
        return false;
      }
      if (!edit) return true;
      this.#liveUpdate((s) => edit(s, change), true);
      // turned on meanwhile
      if (this.#on) {
        this.#draft = pick(edit(this.state, { ...change, ...this.#pending[actorId] }));
        this.#later();
      }
      this.#notify();
      return true;
    }
    const saved = { ...this.#savedOf(actorId), ...this.#onTheWay(actorId) };
    const next = Object.entries({ ...this.#pending[actorId], ...change }).filter(([key, value]) => value !== saved[key]);
    const { [actorId]: old, ...others } = this.#pending;
    this.#pending = next.length ? { ...others, [actorId]: Object.fromEntries(next) } : others;
    if (edit) this.#draft = pick(edit(this.state, this.pendingFor(actorId)));
    this.#later();
    this.#notify();
    return true;
  }

  /** An actor changed on its sheet: bring the draft up to date. Live is not touched, and nothing is saved on the actor. */
  syncDraft(actorId, edit) {
    if (!this.#on) return;
    const next = edit(this.state, this.pendingFor(actorId));
    if (next === this.state) return;
    this.#draft = pick(next);
    this.#later();
    this.#notify();
  }

  /** @returns {Promise<string[]>} the ids of the actors that could not be saved */
  #commitNow(changes) {
    const job = { changes };
    this.#commits.add(job);
    job.done = this.#tryCommit(changes).then((failed) => {
      this.#commits.delete(job);
      return failed;
    });
    return job.done;
  }

  async #tryCommit(changes) {
    try {
      const failed = (await this.#commit(changes)) ?? [];
      if (failed.length) this.#onError(new Error(`Not saved on the actors ${failed.join(", ")}`));
      return failed;
    } catch (e) {
      this.#onError(e);
      return Object.keys(changes);
    }
  }

  /** What could not be saved waits again, under what was changed since. */
  #keep(changes, failed) {
    if (!failed.length || !this.#on) return;
    const again = Object.fromEntries(failed.map((id) => [id, { ...changes[id], ...this.#pending[id] }]));
    this.#pending = { ...this.#pending, ...again };
    this.#later();
    this.#notify();
  }

  update(fn) {
    if (!this.#on) {
      this.#liveUpdate(fn);
      return;
    }
    const cur = this.state;
    const next = fn(cur);
    // Opening or closing is always live, unless the same edit also changed the cast (bringing someone
    // on opens the stage, which must not happen by surprise while preparing).
    const openLive = !!next.open !== !!cur.open && same(next.cast, cur.cast);
    this.#draft = pick(next);
    if (openLive) this.#liveUpdate((s) => ({ ...s, open: !!next.open }), true);
    this.#later();
    this.#notify();
  }

  flush() {
    if (this.#timer) {
      this.#clear();
      this.#save();
    }
    return Promise.all([this.#live.flush(), this.#saving, ...[...this.#commits].map((job) => job.done)]);
  }

  refresh() {
    this.#live.refresh();
  }

  subscribe(fn) {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  turnOn() {
    if (this.#on) return;
    this.#on = true;
    this.#draft = pick(this.#live.state);
    this.#pending = {};
    this.#saveNow();
    this.#notify();
  }

  /**
   * Back to working live, after showing the draft or without it. While changes are still being saved on
   * the actors Studio stays on, and it does so for good when one of them fails: it waits here again.
   */
  turnOff({ show = false } = {}) {
    if (!this.#on) return;
    if (show) this.#show();
    else this.#drop();
    if (!this.#commits.size) return this.#end();
    this.#notify();
    Promise.all([...this.#commits].map((job) => job.done)).then(() => {
      if (this.#on && !this.dirty) this.#end();
    });
  }

  #end() {
    this.#on = false;
    this.#draft = null;
    this.#pending = {};
    this.#saveNow();
    this.#notify();
  }

  /** Put the draft on the live stage in one update, and what waits on the actors. Studio stays on. */
  show() {
    if (this.#show()) this.#notify();
  }

  #show() {
    if (!this.dirty) return false;
    const draft = this.#named(this.#draft);
    const changes = this.#pending;
    this.#draft = draft;
    this.#pending = {};
    if (Object.keys(changes).length) this.#commitNow(changes).then((failed) => this.#keep(changes, failed));
    if (!same(comparable(draft), comparable(this.#live.state))) this.#liveUpdate((s) => ({ ...s, ...draft }), true);
    this.#later();
    return true;
  }

  /**
   * Update live without Studio's own subscription notifying (the caller notifies once). A throwing
   * live subscriber must not abort the caller, so the error is logged here.
   */
  #liveUpdate(fn, quiet = false) {
    if (quiet) this.#quiet++;
    try {
      this.#live.update(fn);
    } catch (e) {
      console.error("srp-character-stage |", e);
    } finally {
      if (quiet) this.#quiet--;
    }
  }

  /** Back to what players see. */
  undo() {
    if (!this.dirty) return;
    this.#drop();
    this.#notify();
  }

  #drop() {
    this.#draft = pick(this.#live.state);
    this.#pending = {};
    this.#later();
  }

  /** Each listener gets the state as it is when its turn comes, so re-entrant updates never leave one stale. */
  #notify() {
    for (const fn of [...this.#listeners]) {
      try {
        fn(this.state);
      } catch (e) {
        console.error("srp-character-stage |", e);
      }
    }
  }

  #clear() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }

  #later() {
    this.#clear();
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#save();
    }, this.#delay);
  }

  #saveNow() {
    this.#clear();
    this.#save();
  }

  #save() {
    const value = { on: this.#on, draft: this.#draft, ...(this.#waiting && { pending: this.#pending }) };
    let pending;
    try {
      pending = Promise.resolve(this.#write(value));
    } catch (e) {
      pending = Promise.reject(e);
    }
    this.#saving = pending.catch((e) => console.error("srp-character-stage |", e));
  }
}
