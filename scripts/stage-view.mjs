/**
 * The stage on every client: a fixed full-screen layer above the canvas and below Foundry's windows
 * and sidebar. A painter draws everything on one canvas; over it each actor has a transparent box
 * (what the GM clicks and drags) and a name plate. Where the canvas can't be used, or can't read a
 * file, the DOM renderer paints into the boxes instead.
 */
import { motion } from "./motion.mjs";
import { shouldShow } from "./store.mjs";
import { placeOf } from "./layout.mjs";
import { rankOf } from "./state.mjs";
import { DomRenderer } from "./dom-renderer.mjs";
import { StageLoop } from "./stage-loop.mjs";
import { DomPixels } from "./pixel/dom-pixels.mjs";
import { ActionLog } from "./action-log.mjs";
import { SECONDS, RATE, framesFor, cssTempo } from "./tempo.mjs";
import { Quality } from "./quality.mjs";

export const ROOT_ID = "srp-character-stage";
export const SELECTED_HOOK = "srpCharacterStage.selected";
/** This client's stage costs more or less than before: see StageView#quality. */
export const QUALITY_HOOK = "srpCharacterStage.quality";

/** How long the box and the plate of someone who left stay, to fade out (ms). */
const LEAVE_MS = SECONDS.soft * 1000 + 100;
const SPOTLIGHT_Z = 80;
/** Space between a name plate and the macro bar below it (px). */
const NAME_GAP = 8;
/** How closely figures follow a change of place, for the GM who makes it and for everyone else. */
const FOLLOW_GM = RATE.moveGM;
const FOLLOW = RATE.movePlayer;
/** Longest time a map may take to be drawn (ms). */
const MAP_MS = 60000;
/** Most canvas pixels per screen pixel, by quality. */
const MAX_SCALE = { full: 1.5, light: 0.75 };
/** Frames painted since a file was loaded, after which the canvas certainly shows it. */
const BACKDROP_COVERED = framesFor(SECONDS.backdrop);
const ART_COVERED = framesFor(SECONDS.art);
/** The same for art in the box that has faded out over it, as fast as the stylesheet does it. */
const ART_GONE = ART_COVERED + framesFor(SECONDS.art);

/**
 * The stage without anyone's own way of arriving, and unless `leaving` is false of leaving: just soft
 * fades. The painter goes by what it was told last, so whoever leaves in a stage was in the one before.
 */
export function quietly(stage, { leaving = true } = {}) {
  return {
    ...stage,
    cast: stage.cast.map((e) => ({ ...e, enter: "none", leave: leaving ? { ...e.leave, kind: "none" } : e.leave }))
  };
}

export class StageView {
  #store;
  #isGM;
  #hasActiveGM;
  #serverTime;
  #warn;
  #root;
  #cast;
  #names;
  #dom;
  /** The pixel effects of those the DOM shows. */
  #domPixels;
  #actions = new ActionLog();
  /** Paints the canvas; the DOM renderer stands in for it while it can't. None in basic quality. */
  #loop = null;
  /** The loop that is no longer used, while its last picture stays behind what the DOM shows instead. */
  #oldLoop = null;
  /** Whether a new canvas has still to paint its first picture. */
  #starting = false;
  /** Frames painted since the backdrop's file was loaded. */
  #backdropFrames = 0;
  #resizes;
  #stillness = motion;
  #quality;
  #onStepDown;
  #onStill;
  #preparing = false;
  #wasStudio = false;
  /** The stage as this client shows it now. */
  #stage;
  #actors = new Map();
  #warned = new Set();
  #selected = null;
  #booted = false;
  /** Height of the letterbox bars the name plates know about, as a fraction of the stage. */
  #bar = 0;
  #unsubscribe;
  #hooks;
  #onWindowResize = () => this.liftNames();

  /**
   * @param {object} options
   * @param {import("./store.mjs").StageStore|import("./studio.mjs").Studio} options.store  what this client shows
   * @param {boolean} options.isGM
   * @param {() => boolean} options.hasActiveGM
   * @param {() => number} [options.serverTime]  the server's clock (ms)
   * @param {(name: string) => void} [options.warn]  tell the GM that someone's art can't be loaded
   * @param {"auto"|"full"|"light"|"basic"} [options.quality]
   * @param {() => void} [options.onStepDown]  "auto" has just gone down because this computer is too slow
   * @param {() => void} [options.onStill]  something would have happened, but the stage shows still pictures here
   */
  constructor({ store, isGM, hasActiveGM, serverTime = Date.now, warn = () => {}, quality = "auto", onStepDown = () => {}, onStill = () => {} }) {
    this.#store = store;
    this.#isGM = isGM;
    this.#hasActiveGM = hasActiveGM;
    this.#serverTime = serverTime;
    this.#warn = warn;
    this.#quality = new Quality(quality);
    this.#onStepDown = onStepDown;
    this.#onStill = onStill;
    this.#build();
    this.#unsubscribe = store.subscribe((s) => this.render(s));
    this.render(store.state);
    // Actors already on stage when this client starts just fade in; entrances are for arrivals.
    this.#booted = true;
  }

  get root() {
    return this.#root;
  }

  get selected() {
    return this.#selected;
  }

  /** The painter of the canvas, or null on a client without WebGL2. */
  get painter() {
    return this.#painter;
  }

  get #painter() {
    return this.#loop?.painter ?? null;
  }

  /** Whether the canvas is what people see. */
  get #painting() {
    return !!this.#loop?.painting && !this.#starting;
  }

  /**
   * How much this client's stage may cost: "full", "light", or "basic" for the characters alone, without
   * a canvas. Set it to "auto" for full until that is too much for this computer, then less.
   */
  get quality() {
    return this.#quality.now;
  }

  set quality(value) {
    this.#quality.pick(value);
    this.#applyQuality();
  }

  /**
   * Whether the GM has the Director open to work in. In Studio mode the draft then shows on the GM's
   * screen even while the stage is closed for players.
   */
  get preparing() {
    return this.#preparing;
  }

  set preparing(value) {
    if (this.#preparing === !!value) return;
    this.#preparing = !!value;
    this.render(this.#store.state);
  }

  /** The DOM element of an actor on stage. */
  actorElement(actorId) {
    return this.#actors.get(actorId)?.el ?? null;
  }

  /** The name plate of an actor on stage. */
  nameElement(actorId) {
    return this.#actors.get(actorId)?.name ?? null;
  }

  /** Select an actor (GM). `quiet` selects without opening or switching the Director; without it, selecting someone again opens it again. */
  select(actorId, { quiet = false } = {}) {
    if (!this.#isGM || (this.#selected === actorId && (quiet || !actorId))) return;
    this.#selected = actorId;
    for (const [id, a] of this.#actors) a.el.classList.toggle("scs-selected", id === actorId);
    Hooks.callAll(SELECTED_HOOK, actorId, { quiet });
  }

  /**
   * Show on this client only how an actor would arrive or leave.
   * @param {"arrive"|"leave"} phase
   * @param {{kind: string, color: string|null, seconds: number, dir: number}} spec
   */
  previewTransition(actorId, phase, spec) {
    if (this.#painting) this.#painter.preview(actorId, phase, spec);
  }

  /** Whether such a preview can be seen now. */
  get canPreview() {
    return this.#painting && this.#stage.open && !this.#stillness.matches;
  }

  /** Let something happen to an actor on this client only. @param {string} kind  an ACTION_KINDS slug */
  act(actorId, kind) {
    if (this.#basic || !this.#stage.open || document.hidden) return;
    if (this.#stillness.matches) return void this.#onStill();
    if (this.#actors.get(actorId)?.artPlace === "canvas") this.#painter.act(actorId, kind);
    else this.#domPixels.act(actorId, kind);
  }

  /** The pixel effects that are seen now: [{ id: of the actor, name: as "status.burning" }]. */
  get playing() {
    return [...(this.#painting ? this.#painter.playing : []), ...this.#domPixels.playing];
  }

  #build() {
    document.getElementById(ROOT_ID)?.remove();
    const root = document.createElement("div");
    root.id = ROOT_ID;
    root.classList.toggle("scs-gm", this.#isGM);
    const tempo = cssTempo(this.#isGM ? FOLLOW_GM : FOLLOW);
    for (const [name, value] of Object.entries(tempo)) root.style.setProperty(name, value);
    root.innerHTML = `<svg class="scs-lights" width="0" height="0" aria-hidden="true"><defs></defs></svg>`
      + `<div class="scs-backdrop"></div><div class="scs-glow"></div><div class="scs-cast"></div>`
      + `<div class="scs-scrim"></div><div class="scs-names"></div>`;
    this.#cast = root.querySelector(".scs-cast");
    this.#names = root.querySelector(".scs-names");
    root.addEventListener("click", (event) => {
      const el = event.target.closest(".scs-actor");
      this.select(el && !el.classList.contains("scs-leaving") ? el.dataset.actorId : null);
    });
    document.body.append(root);
    this.#root = root;
    this.#dom = new DomRenderer({
      root,
      setAspect: (a, aspect) => this.#setAspect(a, aspect),
      onBroken: (entry) => this.#artBroken(entry),
      playEntrance: (a, kind) => this.#domPixels.arrive(a.entry.actorId, kind)
    });
    this.#domPixels = new DomPixels({ root, reduced: () => this.#stillness.matches });
    root.classList.toggle("scs-basic", this.#basic);
    if (!this.#basic) this.#loop = this.#makeLoop();
    this.#resizes = new ResizeObserver(() => this.#resize());
    this.#resizes.observe(root);
    this.#resize();
    this.liftNames();
    window.addEventListener("resize", this.#onWindowResize);
    this.#hooks = Object.entries({
      renderHotbar: () => requestAnimationFrame(() => this.liftNames()),
      // a map that is being drawn slows everything down
      canvasInit: () => this.#loop?.excuse(MAP_MS),
      canvasReady: () => this.#loop?.excuse()
    }).map(([name, fn]) => [name, Hooks.on(name, fn)]);
  }

  /** Keep name plates above this client's macro bar, which sits over the stage. */
  liftNames() {
    const bar = document.getElementById("hotbar")?.getBoundingClientRect();
    const lift = bar?.height && bar.top < window.innerHeight ? window.innerHeight - bar.top + NAME_GAP : 0;
    this.#root.style.setProperty("--scs-names-lift", `${Math.round(lift)}px`);
  }

  /** Keep them above the lower letterbox bar as well, which slides in. */
  #liftOverBar() {
    const bar = this.#painting ? this.#painter.bar : 0;
    if (bar === this.#bar) return;
    this.#bar = bar;
    if (bar > 0) this.#root.style.setProperty("--scs-bar", `${(bar * 100).toFixed(3)}%`);
    else this.#root.style.removeProperty("--scs-bar");
  }

  // ---- what to show ----
  render(stage) {
    const studio = !!this.#store.on;
    const shown = shouldShow(stage, { isGM: this.#isGM, hasActiveGM: this.#hasActiveGM() }) || (studio && this.#preparing);
    // Undoing a draft by ending Studio mode is no entrance; from then on everyone leaves in their own way.
    const quiet = studio || this.#wasStudio;
    this.#wasStudio = studio;
    if (stage.backdrop.src !== this.#stage?.backdrop.src) this.#backdropFrames = 0;
    this.#stage = { ...(quiet ? quietly(stage, { leaving: studio }) : stage), open: shown };
    this.#draw();
    const held = this.#cast.querySelector(".scs-actor.scs-dragging")?.dataset.actorId ?? null;
    this.#loop?.setStage(this.#stage, { held });
    // a draft is the GM's own: what happens on the live stage meanwhile isn't seen on it
    const due = this.#actions.next(stage, { now: this.#serverTime(), shown: shown && !studio });
    for (const { actorId, kind } of due) this.act(actorId, kind);
  }

  /** Whether the canvas shows this file. */
  #onCanvas(src) {
    return this.#painting && !this.#painter.unreadable(src);
  }

  /** Whether nothing is seen of the canvas, so that nothing on it can be missed. */
  get #unseen() {
    return this.#painter.visibility === 0;
  }

  /**
   * The backdrop the DOM shows: one the canvas can't. It stays under the canvas until that has the
   * next one all over it, or until that can't be read either.
   */
  #domBackdrop() {
    const { src } = this.#stage.backdrop;
    if (!this.#onCanvas(src)) return src;
    return src && !this.#unseen && this.#backdropFrames < BACKDROP_COVERED ? this.#dom.backdropSrc : null;
  }

  /**
   * Where an actor's art is seen: on the "canvas", or in the "box". Art that was in the box stays there
   * until the canvas shows what replaces it, and is "yielding" while it fades out over that.
   */
  #artPlace(a, img) {
    if (!this.#onCanvas(img)) return "box";
    const moving = a.artPlace === "box" || a.artPlace === "yielding";
    if (!moving || !img || this.#unseen || a.frames >= ART_GONE) return "canvas";
    return a.frames >= ART_COVERED ? "yielding" : "box";
  }

  /** Bring everything but the canvas in line with the stage. */
  #draw() {
    const stage = this.#stage;
    const root = this.#root;
    if (stage.open && !root.classList.contains("scs-shown")) this.liftNames();
    root.classList.toggle("scs-shown", stage.open);
    root.classList.toggle("scs-painted", this.#painting);
    root.classList.toggle("scs-plain", !stage.backdrop.src);
    this.#fade();
    this.#liftOverBar();
    this.#dom.backdrop(this.#domBackdrop(), this.#plainly);
    this.#dom.light(stage, !this.#painting && !this.#plainly);
    const n = stage.cast.length;
    stage.cast.forEach((entry, i) => this.#drawActor(entry, placeOf(entry, i, n)));
    const ids = new Set(stage.cast.map((c) => c.actorId));
    for (const id of this.#actors.keys()) if (!ids.has(id)) this.#leave(id);
    if (this.#selected && !ids.has(this.#selected)) this.select(null);
    this.#showDomPixels(n);
  }

  /** Whoever's art isn't on the canvas has their pixel effects in their box; in basic quality nobody has any. */
  #showDomPixels(n) {
    const { cast, open } = this.#stage;
    const inBox = this.#plainly ? [] : [...this.#actors.values()].filter((a) => a.artPlace !== "canvas" && !a.plain);
    const placeOfBox = (a) => {
      const i = cast.findIndex((entry) => entry.actorId === a.entry.actorId);
      return i < 0 ? a.place : placeOf(a.entry, i, n);
    };
    for (const a of inBox) a.place = placeOfBox(a);
    this.#domPixels.show(inBox.map((a) => ({ a, place: a.place })), open);
  }

  #drawActor(entry, place) {
    const stage = this.#stage;
    let a = this.#actors.get(entry.actorId);
    const fresh = !a || a.leaving;
    if (!a) a = this.#create(entry);
    if (a.leaving) {
      a.leaving = false;
      a.el.classList.remove("scs-leaving");
      a.name.classList.remove("scs-leaving");
    }
    if (a.entry.img !== entry.img) a.frames = 0;
    a.entry = entry;
    const style = a.el.style;
    style.setProperty("--x", place.x);
    style.setProperty("--size", place.size);
    style.setProperty("--bottom", place.bottom);
    style.zIndex = stage.focus === entry.actorId ? SPOTLIGHT_Z : rankOf(stage, entry.actorId);
    a.el.classList.toggle("scs-spot", stage.focus === entry.actorId);
    a.el.classList.toggle("scs-mirror", entry.mirror);
    a.name.style.setProperty("--x", place.x);
    a.name.classList.toggle("scs-name-hidden", !entry.showName);
    a.label.textContent = entry.name;

    const artPlace = this.#artPlace(a, entry.img);
    const onCanvas = artPlace === "canvas";
    const moved = onCanvas !== (a.artPlace === "canvas");
    a.artPlace = artPlace;
    a.el.classList.toggle("scs-on-canvas", onCanvas);
    a.el.classList.toggle("scs-yielding", artPlace === "yielding");
    if (onCanvas) {
      if (moved) this.#dom.clear(a);
      // the painter says when there is something to see
      if (fresh) a.waiting = true;
      return;
    }
    a.waiting = false;
    // in basic quality the box takes over from the canvas without a fade
    if (moved && !this.#basic) a.el.classList.remove("scs-in");
    const onCanvasSoon = this.#onCanvas(entry.img);
    a.plain = this.#plainly || (a.plain && onCanvasSoon);
    this.#dom.paint(a, onCanvasSoon ? { ...entry, img: this.#dom.artOf(a) } : entry, a.plain);
    if (!fresh && !moved) return;
    const entrance = fresh && this.#booted && stage.open && !this.#painting && !a.plain ? entry.enter : null;
    this.#dom.enter(a, entrance, () => this.#show(a));
  }

  #create(entry) {
    const el = document.createElement("div");
    el.className = "scs-actor";
    el.dataset.actorId = entry.actorId;
    el.innerHTML = `<div class="scs-flip"><div class="scs-motion"></div></div>`;
    const name = document.createElement("div");
    name.className = "scs-name";
    name.dataset.actorId = entry.actorId;
    name.innerHTML = `<div class="scs-plate"></div>`;
    const a = {
      el, name, label: name.firstChild, motion: el.querySelector(".scs-motion"),
      entry, leaving: false, artPlace: null, plain: false, waiting: false, ar: null, removal: null,
      // painted since the art's file was loaded
      frames: 0
    };
    this.#actors.set(entry.actorId, a);
    this.#cast.append(el);
    this.#names.append(name);
    return a;
  }

  /** The box and the name plate fade in, and art in the box with it. */
  #show(a) {
    a.el.classList.add("scs-in");
    a.name.classList.add("scs-in");
  }

  #setAspect(a, aspect) {
    a.ar = aspect;
    a.el.style.setProperty("--ar", aspect);
  }

  #artBroken({ img, name }) {
    if (!this.#isGM || this.#warned.has(img)) return;
    this.#warned.add(img);
    this.#warn(name);
  }

  #leave(actorId) {
    const a = this.#actors.get(actorId);
    if (!a || a.leaving) return;
    a.leaving = true;
    a.waiting = false;
    a.el.classList.remove("scs-in");
    a.name.classList.remove("scs-in");
    a.el.classList.add("scs-leaving");
    a.name.classList.add("scs-leaving");
    clearTimeout(a.removal);
    a.removal = setTimeout(() => {
      if (!a.leaving) return;
      a.el.remove();
      a.name.remove();
      this.#dom.dropLight(a);
      this.#actors.delete(actorId);
    }, LEAVE_MS);
  }

  // ---- the canvas ----
  #resize() {
    if (!this.#painter) return;
    const { clientWidth: w, clientHeight: h } = this.#root;
    if (!w || !h) return;
    this.#painter.light = this.quality === "light";
    this.#painter.size(w, h, Math.min(MAX_SCALE[this.quality], window.devicePixelRatio || 1));
  }

  #makeLoop() {
    const canvas = document.createElement("canvas");
    canvas.className = "scs-canvas";
    this.#root.querySelector(".scs-backdrop").after(canvas);
    const options = {
      canvas,
      reduced: () => this.#stillness.matches,
      follow: this.#isGM ? FOLLOW_GM : FOLLOW,
      onPaint: () => this.#followCanvas(),
      onStop: () => this.#draw(),
      onReturn: () => this.#return(),
      onPace: (ms) => { if (this.#quality.judge(ms)) this.#stepDown(); },
      onLoss: () => { if (this.#quality.lose()) this.#stepDown(); }
    };
    try {
      return new StageLoop(options);
    } catch (e) {
      console.error("srp-character-stage |", e);
      return null; // the DOM renderer shows the stage
    }
  }

  get #basic() {
    return this.quality === "basic";
  }

  /** Whether the DOM shows the characters and the backdrop alone: in basic quality, and on the way back from it. */
  get #plainly() {
    return this.#basic || (this.#starting && !!this.#loop?.painting);
  }

  #stepDown() {
    this.#applyQuality();
    this.#onStepDown();
  }

  #applyQuality() {
    if (this.#basic && this.#loop) this.#leaveCanvas();
    else if (!this.#basic && !this.#loop) this.#enterCanvas();
    else this.#resize();
    this.#root.classList.toggle("scs-basic", this.#basic);
    Hooks.callAll(QUALITY_HOOK, this.quality);
  }

  /** From the canvas to the DOM: the last picture stays behind until the boxes show theirs. */
  #leaveCanvas() {
    const loop = this.#loop;
    loop.freeze();
    this.#loop = null;
    this.#starting = false;
    this.#oldLoop = loop;
    this.#root.classList.add("scs-basic");
    this.#draw();
    this.#dom.settled([...this.#actors.values()]).then(() => { if (this.#oldLoop === loop) this.#dropOldCanvas(); });
  }

  #dropOldCanvas() {
    this.#oldLoop?.dispose();
    this.#oldLoop = null;
    this.#root.querySelector(".scs-canvas")?.remove();
  }

  /** From the DOM to a new canvas, which takes over with its first picture. */
  #enterCanvas() {
    this.#dropOldCanvas();
    this.#starting = true;
    this.#loop = this.#makeLoop();
    this.#resize();
    this.#loop?.setStage(this.#stage, { animate: false });
    this.#draw();
  }

  /** The first picture is there: go on as after art that only the DOM could show. */
  #takeOver() {
    this.#starting = false;
    this.#backdropFrames = 0;
    for (const a of this.#actors.values()) a.frames = 0;
    this.#draw();
  }

  /** The canvas is back after the DOM renderer has stood in for it. */
  #return() {
    // it shows at once what it had loaded
    if (this.#painter.aspectOf(this.#stage.backdrop.src)) this.#backdropFrames = BACKDROP_COVERED;
    for (const a of this.#actors.values()) if (this.#painter.aspectOf(a.entry.img)) a.frames = ART_GONE;
    // everyone has been standing there all along: no arrivals to catch up with
    this.#loop.setStage(this.#stage, { animate: false });
    this.#draw();
  }

  /** Bring the DOM in line with what was just painted. */
  #followCanvas() {
    if (this.#starting) this.#takeOver();
    this.#fade();
    this.#liftOverBar();
    const { backdrop } = this.#stage;
    const actors = [...this.#actors.values()].filter((a) => !a.leaving);
    if (this.#painter.aspectOf(backdrop.src)) this.#backdropFrames++;
    for (const a of actors) if (this.#painter.aspectOf(a.entry.img)) a.frames++;
    const moved = actors.some((a) => a.artPlace !== this.#artPlace(a, a.entry.img));
    if (moved || this.#dom.backdropSrc !== this.#domBackdrop()) this.#draw();
    for (const a of actors) {
      if (a.artPlace !== "canvas") continue;
      const aspect = this.#painter.aspectOf(a.entry.img);
      if (aspect && aspect !== a.ar) this.#setAspect(a, aspect);
      if (!a.waiting || this.#painter.hidden(a.entry.actorId)) continue;
      a.waiting = false;
      this.#show(a);
    }
  }

  /** The whole layer opens and closes as the painter says; the stylesheet does it for the DOM renderer. */
  #fade() {
    const { style } = this.#root;
    const visibility = this.#painting ? this.#painter.visibility : null;
    style.opacity = visibility ?? "";
    style.visibility = visibility === null ? "" : visibility > 0 ? "visible" : "hidden";
  }

  destroy() {
    this.#unsubscribe?.();
    this.#resizes.disconnect();
    window.removeEventListener("resize", this.#onWindowResize);
    for (const [name, id] of this.#hooks) Hooks.off(name, id);
    for (const a of this.#actors.values()) clearTimeout(a.removal);
    this.#domPixels.dispose();
    this.#loop?.dispose();
    this.#oldLoop?.dispose();
    this.#root?.remove();
    this.#actors.clear();
  }
}
