/** The Presets tab of the Director: ready-made looks for the scene or one character, and one's own. */
import { presetsContext, presetsFor, effectsOn } from "./effects-model.mjs";
import {
  applyActorPreset, applyScenePreset, makeActorPreset, makeScenePreset, addPreset, removePreset, normalizePresets, presetOn
} from "./presets.mjs";
import { nameOf, withPictures, clearLabel } from "./director-effects.mjs";

/** Longest name of a preset of one's own. */
export const NAME_LENGTH = 24;

/**
 * The presets people saved, in a setting all GMs share. It holds one value for all of them, so every
 * change is made on what it holds at that moment, and one after the other.
 */
export class PresetShelf {
  #read;
  #write;
  #onError;
  #last = Promise.resolve();

  constructor({ read, write, onError = () => {} }) {
    this.#read = read;
    this.#write = write;
    this.#onError = onError;
  }

  get all() {
    return normalizePresets(this.#read());
  }

  /** @returns {Promise<boolean>} whether it was saved */
  change(fn) {
    this.#last = this.#last.then(() => this.#write(fn(this.all))).then(() => true, (e) => {
      this.#onError(e);
      return false;
    });
    return this.#last;
  }
}

export class PresetsTab {
  #store;
  #shelf;
  #target;
  #setTarget;
  #adjust;
  #clear;
  #name = "";
  /** The preset that is about to be deleted, if the GM says so. */
  #deleting = null;

  /**
   * @param {object} options
   * @param {import("./studio.mjs").Studio} options.store
   * @param {PresetShelf} options.shelf
   * @param {() => string} options.target
   * @param {(id: string) => void} options.setTarget
   * @param {(key: string|null) => void} options.adjust  open an effect in the Effects tab
   * @param {(options?: {all: boolean}) => void} options.clear  as in the Effects tab
   */
  constructor({ store, shelf, target, setTarget, adjust, clear }) {
    this.#store = store;
    this.#shelf = shelf;
    this.#target = target;
    this.#setTarget = setTarget;
    this.#adjust = adjust;
    this.#clear = clear;
  }

  get #now() {
    return { state: this.#store.state, target: this.#target(), own: this.#shelf.all };
  }

  /** A preset for what is chosen now, for its picture. */
  presetOf(id) {
    const { state, target, own } = this.#now;
    return presetsFor(state, target, own).find((preset) => preset.id === id);
  }

  context() {
    const now = this.#now;
    const context = presetsContext({ ...now, nameOf });
    if (this.#deleting !== context.active?.id || !context.canDelete) this.#deleting = null;
    return {
      ...context,
      target: now.target,
      targets: withPictures(context.targets, this.#store),
      name: this.#name,
      nameLength: NAME_LENGTH,
      canSaveNow: !!this.#name.trim(),
      deleting: this.#deleting ? game.i18n.format("SRPSTAGE.DeleteNamed", { name: context.active.name }) : null,
      clearLabel: clearLabel(now.state, now.target)
    };
  }

  /** The name is being typed. */
  typed(name) {
    this.#name = name;
  }

  act(what, { dataset: { value } }) {
    const actions = {
      target: () => this.#setTarget(value),
      preset: () => this.#press(value),
      save: () => this.save(),
      askDelete: () => { this.#deleting = this.#active?.id ?? null; },
      keep: () => { this.#deleting = null; },
      delete: () => this.#delete(),
      clear: () => this.#clear(),
      clearAll: () => this.#clear({ all: true }),
      adjust: () => this.#adjust(this.#firstEffect())
    };
    return actions[what]?.();
  }

  get #active() {
    return presetsContext(this.#now).active;
  }

  #entry() {
    return this.#store.state.cast.find((e) => e.actorId === this.#target()) ?? null;
  }

  #press(id) {
    const preset = this.presetOf(id);
    const target = this.#target();
    if (!preset) return;
    const entry = this.#entry();
    if (presetOn(preset, entry ?? this.#store.state.scene)) this.#clear();
    else this.#store.update((s) => (entry ? applyActorPreset(s, target, preset) : applyScenePreset(s, preset)));
  }

  /** The name stays in its field until it is saved. */
  async save() {
    const name = this.#name.trim().slice(0, NAME_LENGTH);
    if (!name || !presetsContext(this.#now).canSave) return;
    const entry = this.#entry();
    const preset = entry ? makeActorPreset(name, entry) : makeScenePreset(name, this.#store.state.scene);
    const saved = await this.#shelf.change((all) => addPreset(all, entry ? "actor" : "scene", preset));
    if (saved && this.#name.trim().slice(0, NAME_LENGTH) === name) this.#name = "";
  }

  #delete() {
    const id = this.#deleting;
    const kind = this.#entry() ? "actor" : "scene";
    this.#deleting = null;
    if (id) return this.#shelf.change((all) => removePreset(all, kind, id));
  }

  /** What to open for adjusting: the first effect of what is on. */
  #firstEffect() {
    const { state, target } = this.#now;
    return effectsOn(state, target)[0] ?? null;
  }
}
