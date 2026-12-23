/**
 * The GM's Director window: Cast (who is on stage), Effects and Presets, the Studio switch with its
 * bar, and the button that opens the stage for players. The tabs live in files of their own.
 */
import { setOpen } from "./state.mjs";
import { draftEntryFor, LOOK_FLAG, MODULE_ID } from "./entry-points.mjs";
import { SELECTED_HOOK, QUALITY_HOOK } from "./stage-view.mjs";
import { CastTab } from "./director-cast.mjs";
import { EffectsDesk } from "./effects-desk.mjs";
import { Monitor } from "./monitor.mjs";
import { sizePercent } from "./director-model.mjs";
import { onStageItems, entranceItems } from "./actor-menu.mjs";
import { doAction } from "./director-effects.mjs";
import { showMenu } from "./menu.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;
const T = `modules/${MODULE_ID}/templates`;
const L = (key) => game.i18n.localize(`SRPSTAGE.${key}`);

const TABS = [["cast", "Tabs.Cast"], ["effects", "Tabs.Effects"], ["presets", "Tabs.Presets"]];
/** The parts of each tab. The search box is never drawn again: that would disturb typing in it. */
const TAB_PARTS = { cast: ["search", "cast"], effects: ["effects"], presets: ["presets"] };
const SCROLLER = ".scs-scroll";
const SCROLLERS = [SCROLLER, ".scs-targets", ".scs-panel"];
const TARGETS = [`${T}/director-targets.hbs`];
/** Changes in the world that change what the window lists. */
const LISTED = ["createActor", "deleteActor", "createFolder", "updateFolder", "deleteFolder", "createToken", "deleteToken", "canvasReady"];

/** A slider shows how far it is from its start (see director.css). */
function fillRange(input) {
  const { value, min, max } = input;
  input.style.setProperty("--scs-fill", `${((value - min) / (max - min)) * 100}%`);
}

const actorIdOf = (el) => el.closest("[data-actor-id]").dataset.actorId;

export class StageDirector extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "srp-character-stage-director",
    classes: ["scs-director"],
    window: { title: "SRPSTAGE.Director.Title", icon: "fa-solid fa-masks-theater", resizable: true },
    position: { width: 384, height: "auto" },
    actions: {
      switchTab: function (event, target) { this.setTab(target.dataset.tab); },
      toggleOpen: function () { this.#store.update((s) => setOpen(s, !s.open)); },
      toggleStudio: function () { this.#toggleStudio(); },
      undoDraft: function () { this.#settle(false); },
      showDraft: function () { this.#settle(true); },
      effects: function (event, target) { this.#act("effects", target); },
      presets: function (event, target) { this.#act("presets", target); },

      openActor: function (event, target) { this.#toggleActor(actorIdOf(target)); },
      bringOn: function (event, target) { this.#cast.bringOn(actorIdOf(target)); },
      takeOff: function (event, target) { this.#cast.takeOff(actorIdOf(target)); },
      spotlight: function (event, target) { this.#cast.toggleSpotlight(actorIdOf(target)); },
      toggleName: function (event, target) { this.#cast.toggleName(actorIdOf(target)); },
      toggleNames: function () { this.#cast.toggleNames(); },
      clearStage: function () { this.#cast.clear(); },
      toggleFolder: function (event, target) {
        this.#cast.toggleFolder(target.dataset.folderId);
        this.render({ parts: ["cast"] });
      },
      frame: function (event, target) { this.#cast.frame(actorIdOf(target), target.dataset.value); },
      mirror: function (event, target) { this.#cast.mirror(actorIdOf(target)); },
      front: function (event, target) { this.#cast.move(actorIdOf(target), true); },
      back: function (event, target) { this.#cast.move(actorIdOf(target), false); },
      resetPlace: function (event, target) { this.#cast.reset(actorIdOf(target)); },
      censor: function (event, target) { this.#cast.setCensor(actorIdOf(target), target.dataset.value); }
    }
  };

  static PARTS = {
    head: { template: `${T}/director-head.hbs` },
    search: { template: `${T}/director-cast-search.hbs` },
    cast: { template: `${T}/director-cast.hbs`, scrollable: [SCROLLER] },
    effects: { template: `${T}/director-effects.hbs`, templates: TARGETS, scrollable: SCROLLERS },
    presets: { template: `${T}/director-presets.hbs`, templates: TARGETS, scrollable: SCROLLERS },
    studio: { template: `${T}/director-studio.hbs` }
  };

  #store;
  #view;
  #cast;
  #desk;
  #monitor;
  /** Kept while Foundry is open, also when the window is closed. */
  #tab = "cast";
  /** The list position of each tab that was left. */
  #scrolled = {};
  /** Turning Studio off with changes: the bar asks what to do with them. */
  #asking = false;
  /** Draw this actor's row into view next time. */
  #reveal = null;
  /** The control that had the focus in what is drawn again: { part, id, index, visible } */
  #focused = null;
  #holding = false;
  #typing = false;
  #waiting = false;
  #frame = null;

  /**
   * @param {object} options
   * @param {import("./studio.mjs").Studio} options.store
   * @param {import("./stage-view.mjs").StageView} options.view
   */
  constructor({ store, view, ...options } = {}) {
    super(options);
    this.#store = store;
    this.#view = view;
    this.#cast = new CastTab(store);
    this.#desk = new EffectsDesk({
      store, view, target: () => this.target, setTarget: (id) => this.setTarget(id), setTab: (tab) => this.setTab(tab)
    });
    const memory = {
      read: () => game.settings.get(MODULE_ID, "monitorPlace"),
      write: (place) => game.settings.set(MODULE_ID, "monitorPlace", place)
    };
    this.#monitor = new Monitor({ studio: store, label: L("Studio.PlayersSee"), serverTime: () => game.time.serverTime, quality: () => view.quality, memory });
    this.#listen();
  }

  /** Registered once: one Director is used all the time, closed or open. */
  #listen() {
    this.#store.subscribe(() => this.#scheduleRender());
    // A drag on the stage ends before this bubbles up.
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => this.#release());
    window.addEventListener("resize", () => this.#fit());
    Hooks.on(QUALITY_HOOK, () => this.#tellOthers());
    Hooks.on(SELECTED_HOOK, (actorId, { quiet = false } = {}) => {
      if (actorId && !quiet) this.adjust(actorId);
      else this.#scheduleRender();
    });
    for (const name of LISTED) Hooks.on(name, () => this.#scheduleRender());
    Hooks.on("updateActor", (actor, changed) => {
      const flags = Object.keys(changed.flags?.[MODULE_ID] ?? {});
      if ("name" in changed || "img" in changed || "folder" in changed || flags.some((key) => key !== LOOK_FLAG)) this.#scheduleRender();
    });
  }

  // ---- for callers ----
  /** What effects are changed on: "scene", or the actor that is selected on the stage. */
  get target() {
    const id = this.#view.selected;
    return id && this.#store.state.cast.some((e) => e.actorId === id) ? id : "scene";
  }

  setTarget(id) {
    this.#view.select(id === "scene" ? null : id, { quiet: true });
  }

  /** @returns {"cast"|"effects"|"presets"} */
  get tab() {
    return this.#tab;
  }

  setTab(tab) {
    if (!(tab in TAB_PARTS) || tab === this.#tab) return;
    if (this.#shown) this.#scrolled[this.#tab] = this.#scroller?.scrollTop ?? 0;
    this.#tab = tab;
    if (this.#shown) this.render({ parts: ["head", ...this.#liveParts] });
  }

  /** Show the window, beside the sidebar. */
  open() {
    if (!this.#shown) return this.render({ force: true, position: { left: Math.max(0, window.innerWidth - 700), top: 70 } });
    this.bringToFront();
    return this.maximize();
  }

  /** The presets people saved have changed, here or at another GM's. */
  presetsChanged() {
    if (this.#tab === "presets") this.#scheduleRender();
  }

  /** Show the controls of someone on stage, on the tab that was used last. */
  adjust(actorId) {
    this.setTarget(actorId);
    if (this.#tab === "cast") {
      this.#cast.reveal(actorId);
      this.#reveal = actorId;
    }
    this.#scheduleRender();
    this.open();
  }

  // ---- drawing ----
  /** Whether there is a window. Foundry's `rendered` says no while parts of it are drawn again. */
  get #shown() {
    return this.state >= ApplicationV2.RENDER_STATES.RENDERING;
  }

  get #liveParts() {
    return [...TAB_PARTS[this.#tab].filter((part) => part !== "search"), "studio"];
  }

  get #part() {
    return this.element.querySelector(`[data-application-part="${this.#tab}"]`);
  }

  get #scroller() {
    return this.#part.querySelector(SCROLLER);
  }

  async _prepareContext({ parts }) {
    const { on, dirty } = this.#store;
    this.#asking &&= on && dirty;
    return {
      tabs: TABS.map(([id, key]) => ({ id, label: L(key), active: id === this.#tab })),
      // the lists go through every actor in the world
      cast: parts.includes("cast") ? this.#cast.context() : null,
      ...(this.#tab !== "cast" && parts.includes(this.#tab) && { [this.#tab]: this.#desk.context(this.#tab) }),
      studio: { on, dirty, ask: this.#asking, undoLabel: L(this.#asking ? "Studio.Discard" : "Studio.Undo") }
    };
  }

  /** Studio and Open sit in Foundry's title bar. They count as its own controls: no dragging, gone when minimised. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const controls = await renderTemplate(`${T}/director-header.hbs`, {});
    frame.querySelector(".window-title").insertAdjacentHTML("afterend", controls);
    return frame;
  }

  #drawHeader() {
    const { on, state } = this.#store;
    this.element.querySelector(".scs-studio").setAttribute("aria-checked", on);
    const button = this.element.querySelector(".scs-open");
    button.setAttribute("aria-pressed", state.open);
    button.dataset.tooltip = L(state.open ? "Open.Close" : "Open.Show");
    button.querySelector("span").textContent = L(state.open ? "Open.Open" : "Open.Closed");
  }

  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    const el = this.element;
    el.addEventListener("input", (event) => this.#onInput(event));
    el.addEventListener("change", (event) => this.#onChange(event));
    el.addEventListener("keydown", ({ key, target }) => {
      if (key !== "Enter" || target.name !== "presetName") return;
      this.#desk.savePreset().then(() => this.#scheduleRender());
      this.#typed();
    });
    el.addEventListener("focusout", () => {
      this.#typed();
      this.#catchUp();
    });
    // While a pointer is down here (a slider drag, or a click in progress), redraws wait: replacing the
    // element under the pointer would end the drag or swallow the click.
    el.addEventListener("pointerdown", () => { this.#holding = true; });
    // In a browser window of its own, the listeners of the main one hear nothing.
    for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => this.#release());
    el.addEventListener("contextmenu", (event) => this.#onRowMenu(event));
  }

  _attachPartListeners(partId, element, options) {
    super._attachPartListeners(partId, element, options);
    // On the picker itself: it still tells about the chosen file when the row was drawn again meanwhile.
    const picker = element.querySelector('file-picker[name="art"]');
    picker?.addEventListener("change", () => this.#cast.setArt(actorIdOf(picker), picker.value));
    picker?.querySelector("input")?.setAttribute("aria-label", L("Art"));
  }

  _onRender(context, options) {
    super._onRender(context, options);
    for (const [tab, parts] of Object.entries(TAB_PARTS)) {
      for (const part of parts) this.element.querySelector(`[data-application-part="${part}"]`).hidden = tab !== this.#tab;
    }
    const search = this.element.querySelector('[name="query"]');
    if (search.value !== this.#cast.query) search.value = this.#cast.query;
    for (const range of this.element.querySelectorAll('input[type="range"]')) fillRange(range);
    this.#drawHeader();
    this.#fit();
    this.#restoreScroll();
    if (this.#tab !== "cast") this.#desk.reveal(this.#tab, this.target, this.#part);
    this.#restoreFocus();
    this.#tellOthers();
  }

  _preSyncPartState(partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state);
    const el = priorElement.querySelector(":focus");
    if (!el) return;
    const row = el.closest(".scs-row");
    const index = [...priorElement.querySelectorAll(".scs-row")].indexOf(row);
    this.#focused = { part: partId, id: row?.dataset.actorId, index, visible: el.matches(":focus-visible") };
  }

  /** Foundry gives the focus back to the same control. When that is gone: to the actor's new row or the one now in its place. */
  #restoreFocus() {
    const was = this.#focused;
    this.#focused = null;
    const el = this.element;
    if (!was || el.contains(el.ownerDocument.activeElement)) return;
    const rows = was.index < 0 ? [] : [...el.querySelectorAll(".scs-row")];
    const row = rows.find((r) => r.dataset.actorId === was.id) ?? rows[Math.min(was.index, rows.length - 1)];
    const next = row?.querySelector(".scs-row-main") ?? el.querySelector(was.part === "studio" ? ".scs-studio" : ".scs-tab.active");
    // with the mouse the list stays where it is
    next.focus({ preventScroll: !was.visible });
  }

  #restoreScroll() {
    // Folded, or still unfolding: afterwards (see maximize).
    if (this.element.matches(".minimizing, .minimized, .maximizing")) return;
    const scroller = this.#scroller;
    if (scroller && this.#tab in this.#scrolled) scroller.scrollTop = this.#scrolled[this.#tab];
    delete this.#scrolled[this.#tab];
    if (this.#reveal) this.element.querySelector(`.scs-row[data-actor-id="${this.#reveal}"]`)?.scrollIntoView({ block: "nearest" });
    this.#reveal = null;
  }

  #scheduleRender() {
    if (!this.#shown) return;
    // Not while a slider or an actor on stage is held, or a text is half typed: one render afterwards.
    if (this.#holding || this.#typing || this.#view.root.querySelector(".scs-dragging")) {
      this.#waiting = true;
      return;
    }
    this.#frame ??= requestAnimationFrame(() => {
      this.#frame = null;
      // held again since it was asked for
      if (this.#holding || this.#typing) return this.#scheduleRender();
      this.#waiting = false;
      this.render({ parts: this.#liveParts });
    });
  }

  #release() {
    this.#holding = false;
    this.#catchUp();
  }

  #catchUp() {
    if (this.#waiting) this.#scheduleRender();
  }

  // ---- the window ----
  /** The window ends above the bottom of the screen, wherever it is; its lists scroll (see director.css). */
  _updatePosition(position) {
    const tell = (top) => this.element?.style.setProperty("--scs-top", `${Math.max(0, top ?? 0)}px`);
    tell(position.top);
    const next = super._updatePosition(position);
    tell(next.top);
    return next;
  }

  #fit() {
    if (this.rendered && !this.minimized) this.setPosition();
  }

  async minimize() {
    const done = super.minimize();
    this.#tellOthers();
    return done;
  }

  async maximize() {
    // Foundry comes back with the height it had; one that follows the content should go on doing so.
    const follows = this.minimized && this.position.height === "auto";
    const done = super.maximize();
    this.#tellOthers();
    await done;
    if (follows) this.setPosition({ height: "auto" });
    if (this.rendered) this.#restoreScroll();
  }

  _onClose(options) {
    super._onClose(options);
    this.#asking = false;
    this.#holding = false;
    this.#typing = false;
    this.#tellOthers();
    this.#desk.close();
  }

  /** The GM's screen shows a draft, and the small one what players see, while this window is in use. */
  #tellOthers() {
    const inUse = this.rendered && !this.minimized;
    this.#view.preparing = inUse;
    // in basic quality there is no canvas but Foundry's own
    if (inUse && this.#store.on && this.#view.quality !== "basic") this.#monitor.start();
    else this.#monitor.stop();
    const drawn = inUse && this.#tab !== "cast";
    this.#desk.show(this.#tab, drawn ? this.#part : null);
  }

  /** Something of the Effects or the Presets tab was clicked. */
  #act(tab, target) {
    this.#desk.act(tab, target)?.then(() => this.#scheduleRender());
    this.#scheduleRender();
  }

  // ---- Studio ----
  #toggleStudio() {
    if (!this.#store.on) return this.#store.turnOn();
    if (!this.#store.dirty) return this.#store.turnOff();
    this.#asking = !this.#asking;
    this.render({ parts: ["studio"] });
  }

  /** Undo or show the draft. When asked by the switch, Studio ends with it. */
  #settle(show) {
    if (this.#asking) this.#store.turnOff({ show });
    else if (show) this.#store.show();
    else this.#store.undo();
    this.#asking = false;
  }

  // ---- the lists ----
  #toggleActor(actorId) {
    if (this.#cast.toggle(actorId)) {
      this.setTarget(actorId);
      this.#reveal = actorId;
    }
    this.render({ parts: ["cast"] });
  }

  /** Right-click a row: the quick menu when on stage, else bring on with an entrance. */
  #onRowMenu(event) {
    const row = event.target.closest(".scs-row[data-actor-id]");
    // Text fields keep their own menu, for copy and paste.
    if (!row || event.target.closest("input")) return;
    const id = row.dataset.actorId;
    this.#release();
    if (this.#store.state.cast.some((e) => e.actorId === id)) {
      showMenu(event, onStageItems(this.#store, id, { adjust: (actorId) => this.adjust(actorId), act: (...args) => doAction(this.#store, this.#view, ...args) }));
      return;
    }
    showMenu(event, entranceItems(this.#store, () => {
      const actor = game.actors.get(id);
      return actor ? draftEntryFor(this.#store, actor) : null;
    }));
  }

  #onInput({ target }) {
    if (target.type === "range") fillRange(target);
    if (target.name === "query") {
      this.#cast.query = target.value;
      this.render({ parts: ["cast"] });
    } else if (target.name === "size") {
      const size = Number(target.value);
      target.closest(".scs-range").querySelector("output").textContent = `${sizePercent(size)}%`;
      this.#cast.resize(actorIdOf(target), size);
    } else if (target.dataset.control) {
      // a colour is still being picked: a new input would close the picker
      if (target.type === "color") this.#typing = true;
      this.#desk.input(target);
    } else if (target.type === "text") {
      this.#typing = true;
      if (target.name === "presetName") this.#desk.typed(target);
      // One click on them both leaves the field and does it; a disabled button would swallow it.
      for (const button of this.element.querySelectorAll(".scs-studio-bar button")) button.disabled = false;
    }
  }

  /** Done typing. Drawn again also when nothing changed, for the buttons above. */
  #typed() {
    if (this.#typing) this.#waiting = true;
    this.#typing = false;
  }

  #onChange({ target }) {
    this.#typed();
    if (target.name === "displayName") this.#cast.setDisplayName(actorIdOf(target), target.value.trim());
    this.#catchUp();
  }
}
