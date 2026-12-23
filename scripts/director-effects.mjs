/**
 * The Effects tab of the Director: what is on for the scene or for one character, how they arrive and
 * leave, and the settings of the chosen effect. Every edit goes through the store at once.
 */
import { playAction, setBackdrop, clearSceneFx, clearActorFx, clearAllFx, takeOff } from "./state.mjs";
import { rgbToHex } from "./fx-catalog.mjs";
import { effectsContext, spotOf, isOn, tabOf, TRANSITION_OF, SCENE_TABS, PHASES } from "./effects-model.mjs";
import { applyControl, switchOn, switchOff } from "./effects-edits.mjs";
import { sampleColor } from "./color.mjs";
import { placeOf } from "./layout.mjs";
import { leftToRight } from "./director-model.mjs";
import { VIDEO } from "./gl/media.mjs";

const L = (key) => game.i18n.localize(`SRPSTAGE.${key}`);
const withName = (key, name) => game.i18n.format(`SRPSTAGE.${key}`, { name });

/** A slider of an arrival or exit has to rest this long before it is shown once more (ms). */
const SETTLE_MS = 300;

const sceneImage = () => canvas.level?.background?.src || null;
const picture = (src) => (src && !VIDEO.test(src) ? src : null);

/** What the GM calls someone; players may see another name. */
export const nameOf = (entry) => game.actors.get(entry.actorId)?.name ?? entry.name;

/** Targets with their pictures, for the row above the Effects and the Presets. */
export function withPictures(targets, { state, on, live }) {
  return targets.map((target) => {
    const entry = state.cast.find((e) => e.actorId === target.id);
    const known = entry ? picture(entry.img) ?? picture(game.actors.get(target.id)?.img) ?? CONST.DEFAULT_TOKEN : picture(state.backdrop.src);
    return {
      ...target,
      img: known,
      fresh: !!entry && on && !live.cast.some((e) => e.actorId === target.id),
      countLabel: game.i18n.format("SRPSTAGE.CountOn", { count: target.count })
    };
  });
}

export const clearLabel = (state, target) => {
  const entry = state.cast.find((e) => e.actorId === target);
  return entry ? withName("ClearOn", nameOf(entry)) : L("ClearOnScene");
};

/**
 * Let something happen to a character: for everyone at once, or with Studio on for the GM alone, whose
 * draft doesn't keep it.
 */
export function doAction(store, view, actorId, kind) {
  if (store.on) return view.act(actorId, kind);
  store.update((s) => playAction(s, actorId, kind, game.time.serverTime));
}

export class EffectsTab {
  #store;
  #view;
  #target;
  #setTarget;
  #tab = "backdrop";
  #phase = "onStage";
  /** The chosen effect: one of the scene, and one of the character it was chosen for. */
  #scenePick = null;
  #actorPick = { id: null, key: null };
  /** The grading that was on last, for when it is switched on again. */
  #grade = "match";
  #settling = null;

  /**
   * @param {object} options
   * @param {import("./studio.mjs").Studio} options.store
   * @param {import("./stage-view.mjs").StageView} options.view
   * @param {() => string} options.target             "scene" or an actor's id
   * @param {(id: string) => void} options.setTarget
   */
  constructor({ store, view, target, setTarget }) {
    this.#store = store;
    this.#view = view;
    this.#target = target;
    this.#setTarget = setTarget;
  }

  /** The tab of a character that is open; how the tiles show arriving and leaving. */
  get phase() {
    return this.#phase;
  }

  /** The chosen effect, whether it is on or not. */
  get #current() {
    const target = this.#target();
    if (target === "scene") return this.#scenePick;
    return this.#actorPick.id === target ? this.#actorPick.key : null;
  }

  #choose(key) {
    const target = this.#target();
    if (target === "scene") this.#scenePick = key;
    else this.#actorPick = { id: target, key };
  }

  /** The point the chosen effect starts at: { key, x, y } while that can be moved, else null. */
  get spot() {
    if (this.#target() !== "scene" || !SCENE_TABS[this.#tab].includes(this.#scenePick)) return null;
    return spotOf(this.#store.state, this.#scenePick);
  }

  moveSpot(key, at) {
    this.#store.update((s) => applyControl(s, { target: "scene", key }, "spot", at));
  }

  /** Open the tab of this effect with its settings. */
  reveal(key) {
    if (this.#target() === "scene") this.#tab = tabOf(key) ?? this.#tab;
    else this.#phase = "onStage";
    this.#choose(key);
  }

  // ---- what the template shows ----
  context() {
    const { state } = this.#store;
    const target = this.#target();
    const context = effectsContext({ state, target, tab: this.#tab, phase: this.#phase, current: this.#current, nameOf });
    const kind = context.transition ? "kind" : target !== "scene" ? { status: "status", action: "action" }[this.#phase] ?? "fx" : { light: "light", finish: "finish" }[this.#tab] ?? "scene";
    const entry = state.cast.find((e) => e.actorId === target);
    const key = context.transition ? entry[TRANSITION_OF[this.#phase]].kind : this.#current;
    return {
      ...context,
      targets: withPictures(context.targets, this.#store),
      tabs: context.tabs.map((tab) => ({ ...tab, countLabel: game.i18n.format("SRPSTAGE.CountOn", { count: tab.count }) })),
      tiles: context.tiles.map((tile) => ({ ...tile, tile: `${kind}:${tile.key}` })),
      backdrops: target === "scene" && this.#tab === "backdrop" ? this.#backdrops(state.backdrop.src) : null,
      drawnFor: { target, key, phase: this.#phase },
      strengthLabel: context.panel && withName("StrengthOf", game.i18n.localize(context.panel.title)),
      clearLabel: clearLabel(state, target),
      canPreview: context.transition && this.#view.canPreview,
      takeOffLabel: this.#phase === "leaving" && entry ? withName("TakeOffName", nameOf(entry)) : null
    };
  }

  #backdrops(src) {
    const scene = sceneImage();
    const own = !!src && src !== scene;
    return [
      { value: "scene", label: "SceneImage", img: picture(scene), icon: "fa-regular fa-map", on: !!src && src === scene, disabled: !scene, tooltip: scene ? null : L("NoSceneImage") },
      { value: "none", label: "NoBackdrop", icon: "fa-regular fa-ban", on: !src },
      { value: "file", label: "BackdropFile", img: own ? picture(src) : null, icon: own ? "fa-regular fa-film" : "fa-regular fa-folder-open", on: own, tooltip: L("ChooseBackdrop") }
    ];
  }

  /** Where the light a character gets is shown: strips of the colours the scene gives everyone. */
  paintStrips(root, colorsAt) {
    const strips = root.querySelectorAll("[data-strip]");
    if (!strips.length) return;
    const { cast } = this.#store.state;
    const places = leftToRight(cast).map((entry) => placeOf(entry, cast.indexOf(entry), cast.length).x);
    const colors = (places.length ? places : [0.5]).map(colorsAt);
    for (const strip of strips) {
      const side = Number(strip.dataset.strip) + 1;
      const stops = colors.map((c, i) => `${rgbToHex(c[side])} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`);
      strip.style.backgroundImage = `linear-gradient(90deg, ${stops.join(", ")})`;
    }
  }

  // ---- edits ----
  /** Something with data-do was clicked. @param {{target: string, key: string, phase: string}} at  see input() */
  act(what, { dataset: { value, control } }, at) {
    const actions = {
      target: () => this.#setTarget(value),
      tab: () => this.#openTab(value),
      tile: () => this.#press(value),
      set: () => this.#set(at, control, value ?? null),
      off: () => isOn(this.#store.state, at) && this.#switchOff(at.key),
      clear: () => this.clear(),
      clearAll: () => this.clear({ all: true }),
      preview: () => this.#preview(),
      takeOff: () => this.#takeOff(),
      backdrop: () => this.#backdrop(value)
    };
    actions[what]?.();
  }

  /**
   * A slider, a list, a checkbox or the free colour of the settings was changed.
   * @param {HTMLInputElement|HTMLSelectElement} el
   * @param {{target: string, key: string, phase: string}} at  what the settings were drawn for. While
   *   one is held they aren't drawn again, and by now something else may be chosen
   */
  input(el, at) {
    const value = el.type === "range" ? Number(el.value) : el.type === "checkbox" ? el.checked : el.value;
    this.#set(at, el.dataset.control, value);
  }

  #openTab(id) {
    if (this.#target() === "scene") this.#tab = id in SCENE_TABS ? id : this.#tab;
    else this.#phase = PHASES.includes(id) ? id : this.#phase;
  }

  get #transition() {
    return this.#target() === "scene" ? null : TRANSITION_OF[this.#phase] ?? null;
  }

  /** Off: on and chosen. On: chosen. Chosen: off. */
  #press(key) {
    if (this.#transition) return this.#setKind(key);
    if (this.#target() !== "scene" && this.#phase === "action") return doAction(this.#store, this.#view, this.#target(), key);
    const { state } = this.#store;
    const target = this.#target();
    const tile = effectsContext({ state, target, tab: this.#tab, phase: this.#phase, current: this.#current }).tiles.find((t) => t.key === key);
    if (!tile || tile.disabled) return;
    if (tile.current) return this.#switchOff(key);
    this.#choose(key);
    if (!tile.on) this.#store.update((s) => switchOn(s, target, key, { grade: this.#grade, phase: this.#phase }));
  }

  #switchOff(key) {
    if (key === "grade") this.#grade = this.#store.state.scene.grade;
    const target = this.#target();
    this.#choose(null);
    this.#store.update((s) => switchOff(s, target, key, this.#phase));
  }

  /** Take the effects off the chosen target, or off everything. The Presets tab does it here too. */
  clear({ all = false } = {}) {
    const { grade } = this.#store.state.scene;
    const target = this.#target();
    if (grade !== "off" && (all || target === "scene")) this.#grade = grade;
    this.#store.update((s) => {
      if (all) return clearAllFx(s);
      return target === "scene" ? clearSceneFx(s) : clearActorFx(s, target);
    });
  }

  /** Nothing is changed when the effect these settings belong to has gone meanwhile. */
  #set(at, control, value) {
    if (!isOn(this.#store.state, at)) return;
    this.#store.update((s) => applyControl(s, at, control, value));
    if (at.target === "scene" || !TRANSITION_OF[at.phase]) return;
    clearTimeout(this.#settling);
    this.#settling = setTimeout(() => this.#preview(at), SETTLE_MS);
  }

  #setKind(kind) {
    const at = { target: this.#target(), phase: this.#phase };
    this.#store.update((s) => applyControl(s, at, "kind", kind));
    clearTimeout(this.#settling);
    this.#preview();
  }

  /** Play the arrival or exit once more, for the GM only. */
  #preview({ target = this.#target(), phase = this.#phase } = {}) {
    const which = TRANSITION_OF[phase];
    const entry = this.#store.state.cast.find((e) => e.actorId === target);
    if (which && entry) this.#view.previewTransition(target, which, entry[which]);
  }

  /** Someone goes for good; the next one is chosen, so that several can leave one after the other. */
  #takeOff() {
    const target = this.#target();
    const next = this.#store.state.cast.find((e) => e.actorId !== target);
    clearTimeout(this.#settling);
    this.#store.update((s) => takeOff(s, target));
    this.#setTarget(next?.actorId ?? "scene");
  }

  // ---- the backdrop ----
  #backdrop(which) {
    if (which === "none") return this.#setBackdrop(null);
    if (which === "scene") return sceneImage() && this.#setBackdrop(sceneImage());
    const { src } = this.#store.state.backdrop;
    const FilePicker = foundry.applications.apps.FilePicker.implementation;
    new FilePicker({ type: "imagevideo", current: src ?? "", callback: (file) => this.#setBackdrop(file) }).render({ force: true });
  }

  /** The colour is for clients that paint without the canvas. */
  async #setBackdrop(src) {
    if (src === this.#store.state.backdrop.src) return;
    this.#store.update((s) => setBackdrop(s, src, null));
    if (!src) return;
    const color = await sampleColor(src);
    if (color && this.#store.state.backdrop.src === src) this.#store.update((s) => setBackdrop(s, src, color));
  }
}
