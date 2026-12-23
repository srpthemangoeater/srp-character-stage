/**
 * Everything the Effects and Presets tabs share beside their windows: the pictures in the tiles, the
 * ring on the stage, and the presets people saved.
 */
import { EffectsTab } from "./director-effects.mjs";
import { PresetsTab, PresetShelf } from "./director-presets.mjs";
import { Tiles } from "./tiles.mjs";
import { SpotHandle } from "./spot-handle.mjs";
import { MODULE_ID } from "./entry-points.mjs";

const PRESETS = "presets";
const L = (key) => game.i18n.localize(`SRPSTAGE.${key}`);

const makeShelf = () => new PresetShelf({
  read: () => game.settings.get(MODULE_ID, PRESETS),
  write: (value) => game.settings.set(MODULE_ID, PRESETS, value),
  onError: (e) => {
    console.error(`${MODULE_ID} |`, e);
    ui.notifications.error(L("PresetsFailed"));
  }
});

export class EffectsDesk {
  #target;
  #tabs;
  #tiles;
  #ring;
  /** Which of the two is shown, and its part of the window; or null. */
  #tab = null;
  #part = null;
  /** What was chosen when it was drawn last: { target, tile }. What is new is brought into view. */
  #drawn = {};
  /** What gets the focus when it is drawn next: the control that was used goes away. */
  #focus = null;

  /**
   * @param {object} options
   * @param {import("./studio.mjs").Studio} options.store
   * @param {import("./stage-view.mjs").StageView} options.view
   * @param {() => string} options.target            "scene" or an actor's id
   * @param {(id: string) => void} options.setTarget
   * @param {(tab: string) => void} options.setTab   of the Director
   */
  constructor({ store, view, target, setTarget, setTab }) {
    this.#target = target;
    const effects = new EffectsTab({ store, view, target, setTarget });
    const adjust = (key) => {
      if (key) effects.reveal(key);
      setTab("effects");
    };
    const presets = new PresetsTab({ store, shelf: makeShelf(), target, setTarget, adjust, clear: (options) => effects.clear(options) });
    this.#tabs = { effects, presets };
    this.#tiles = new Tiles({
      look: () => ({ state: store.state, target: target(), phase: effects.phase, presetOf: (id) => presets.presetOf(id) }),
      fallback: CONST.DEFAULT_TOKEN,
      quality: () => view.quality,
      onPaint: () => this.#part && effects.paintStrips(this.#part, (x) => this.#tiles.colorsAt(x))
    });
    this.#ring = new SpotHandle({
      root: view.root,
      label: (key) => game.i18n.format("SRPSTAGE.SpotHandle", { name: L(`SceneFx.${key}`) }),
      move: (key, at) => effects.moveSpot(key, at)
    });
    store.subscribe(() => {
      this.#tiles.wake();
      this.#drawRing();
    });
  }

  /** What the template of this tab shows. @param {"effects"|"presets"} tab */
  context(tab) {
    return this.#tabs[tab].context();
  }

  /** The tab was drawn, or none of the two is seen any more (null). @param {HTMLElement|null} part */
  show(tab, part) {
    this.#part = part;
    this.#tab = part ? tab : null;
    if (part) this.#tiles.show(part.querySelector("[data-tiles]"));
    else this.#tiles.stop();
    this.#drawRing();
  }

  /** The ring belongs to the effect that is chosen in the Effects tab. */
  #drawRing() {
    this.#ring.show(this.#tab === "effects" ? this.#tabs.effects.spot : null);
  }

  /** The window has closed: free the canvas. */
  close() {
    this.show(null, null);
    this.#tiles.dispose();
    this.#drawn = {};
  }

  /** Bring a newly chosen target into view, and a newly chosen tile, which its settings can cover. */
  reveal(tab, target, part) {
    const tile = part.querySelector(".scs-tile.current");
    const drawn = { target: `${tab} ${target}`, tile: tile && `${target} ${tile.id}` };
    if (drawn.target !== this.#drawn.target) part.querySelector(".scs-target.active")?.scrollIntoView({ block: "nearest" });
    if (tile && drawn.tile !== this.#drawn.tile) tile.scrollIntoView({ block: "nearest" });
    this.#drawn = drawn;
    if (this.#focus) part.querySelector(this.#focus)?.focus();
    this.#focus = null;
  }

  /** What a control was drawn for: { target, key, phase }. */
  #drawnFor(control) {
    return { ...control.closest("[data-target]").dataset };
  }

  /**
   * Something with data-do was clicked. Nothing happens when it was drawn for a target that isn't chosen
   * any more, as someone who was taken off in the middle of the click.
   * @returns {Promise|undefined} when that takes time
   */
  act(tab, control) {
    const what = control.dataset.do;
    const at = this.#drawnFor(control);
    if (control.ariaDisabled === "true" || (what !== "target" && at.target !== this.#target())) return;
    this.#focus = { off: `#scs-tile-${at.key}`, askDelete: "#scs-preset-keep", keep: "#scs-preset-ask" }[what] ?? null;
    return this.#tabs[tab].act(what, control, at);
  }

  /** A setting is being changed. */
  input(target) {
    if (target.type === "range") target.closest(".scs-range").querySelector("output").textContent = `${target.value}${target.dataset.unit}`;
    this.#tabs.effects.input(target, this.#drawnFor(target));
  }

  /** The name of a preset is being typed. */
  typed({ value, parentElement }) {
    this.#tabs.presets.typed(value);
    parentElement.querySelector("button").disabled = !value.trim();
  }

  savePreset() {
    return this.#tabs.presets.save();
  }
}
