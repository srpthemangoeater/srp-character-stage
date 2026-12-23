/**
 * The "Players see" screen: a small picture of the live stage in a corner of the GM's screen, while
 * the GM works on a draft. It has a canvas, a painter and a WebGL context of its own.
 */
import { StagePainter } from "./painter.mjs";
import { placeOf } from "./layout.mjs";
import { ActionLog } from "./action-log.mjs";

export const MONITOR_ID = "srp-character-stage-monitor";

/** Width of the screen, and its space to Foundry's own controls (px). */
const WIDTH = 300;
const MARGIN = 12;
/** Most pixels of a picture's longer side: nothing is seen larger than this. */
const LONGEST = 1024;
/** Time between two frames (ms): half as many as the stage. A display's refresh may come a little early. */
const FRAME_MS = 1000 / 15;
const EARLY_MS = 2;
/** Foundry's controls it keeps clear of. The list of all scenes takes the whole height while it is open. */
const TOOLS = "#scene-controls";
const SCENES = "#scene-navigation";
const SCENES_SHOWN = "#scene-navigation-viewed, #scene-navigation-active";
const MOVERS = ["renderSceneControls", "renderSceneNavigation", "collapseSceneNavigation"];
/** Pointer travel (px) before a press on it moves it; less is a click on what lies under it. */
const MOVED = 3;
/** Its quality is a setting of this browser. */
const SETTINGS = "clientSettingChanged";

export class Monitor {
  #studio;
  #quality;
  #label;
  #root = null;
  #canvas;
  #names;
  #painter = null;
  #actions = null;
  #serverTime;
  /** No context, or a painter that threw: not tried again until Studio is switched on again. */
  #failed = false;
  #stage = null;
  #frame = 0;
  #paintedAt = -Infinity;
  #unsubscribe = null;
  #hooks = [];
  #stillness = matchMedia("(prefers-reduced-motion: reduce)");
  #place = () => this.#arrange();
  #memory;
  /** Where the GM is dragging it to: { left, top }. */
  #dragged = null;

  /**
   * @param {object} options
   * @param {import("./studio.mjs").Studio} options.studio  whose live stage it shows
   * @param {string} options.label
   * @param {() => number} [options.serverTime]  the server's clock (ms)
   * @param {() => "full"|"light"} [options.quality]
   * @param {{read: () => object, write: (place: {left: number, top: number}) => any}} [options.memory]
   *   where the GM has put it, in pixels; anything else is its usual place
   */
  constructor({ studio, label, serverTime = Date.now, quality = () => "full", memory = { read: () => null, write: () => {} } }) {
    this.#memory = memory;
    this.#studio = studio;
    this.#label = label;
    this.#serverTime = serverTime;
    this.#quality = quality;
  }

  get running() {
    return !!this.#painter;
  }

  /** Show the screen. Without a WebGL context for it nothing is shown. */
  start() {
    if (this.running || this.#failed) return;
    this.#build();
    this.#painter = this.#makePainter();
    if (!this.#painter) {
      this.#failed = true;
      this.#root = null;
      return;
    }
    document.body.append(this.#root);
    window.addEventListener("resize", this.#place);
    this.#hooks = [...MOVERS, SETTINGS].map((name) => [name, Hooks.on(name, () => requestAnimationFrame(this.#place))]);
    this.#arrange();
    this.#actions = new ActionLog();
    this.#unsubscribe = this.#studio.subscribe(() => this.#update());
    this.#update();
  }

  /** Remove the screen and free its painter. */
  stop() {
    if (!this.#studio.on) this.#failed = false;
    if (!this.running) return;
    this.#unsubscribe();
    for (const [name, id] of this.#hooks) Hooks.off(name, id);
    window.removeEventListener("resize", this.#place);
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#painter.dispose();
    this.#painter = null;
    this.#root.remove();
    this.#root = null;
    this.#stage = null;
    this.#dragged = null;
  }

  #build() {
    const root = document.createElement("div");
    root.id = MONITOR_ID;
    root.setAttribute("role", "img");
    root.setAttribute("aria-label", this.#label);
    root.innerHTML = `<canvas></canvas><div class="scs-monitor-names"></div><b></b>`;
    root.querySelector("b").textContent = this.#label;
    root.addEventListener("pointerdown", (event) => this.#grab(event));
    for (const type of ["click", "contextmenu"]) root.addEventListener(type, (event) => this.#passOn(event));
    this.#root = root;
    this.#canvas = root.querySelector("canvas");
    this.#names = root.querySelector(".scs-monitor-names");
  }

  #makePainter() {
    let painter = null;
    try {
      painter = new StagePainter({
        canvas: this.#canvas,
        reduced: () => this.#stillness.matches,
        onDirty: () => this.#wake(),
        longest: LONGEST
      });
      if (painter.ok) return painter;
    } catch {
      // the caller goes on without the screen
    }
    painter?.dispose();
    return null;
  }

  // ---- moving it ----
  #grab(event) {
    if (event.button !== 0) return;
    const root = this.#root;
    const { left, top } = root.getBoundingClientRect();
    root.setPointerCapture(event.pointerId);
    const move = (ev) => {
      const x = ev.clientX - event.clientX;
      const y = ev.clientY - event.clientY;
      if (!this.#dragged && Math.abs(x) + Math.abs(y) < MOVED) return;
      this.#dragged = { left: left + x, top: top + y };
      this.#arrange();
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("lostpointercapture", () => {
      root.removeEventListener("pointermove", move);
      if (!this.#dragged || root !== this.#root) return;
      this.#memory.write({ left: root.offsetLeft, top: root.offsetTop });
      // the click that follows belongs to the drag
      setTimeout(() => { this.#dragged = null; });
    }, { once: true });
  }

  /** It takes no clicks for itself: they go to what lies under it. */
  #passOn(event) {
    event.preventDefault();
    event.stopPropagation();
    if (this.#dragged) return;
    const { type, clientX, clientY, button } = event;
    this.#root.style.pointerEvents = "none";
    const under = document.elementFromPoint(clientX, clientY);
    this.#root.style.pointerEvents = "";
    under?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX, clientY, button }));
  }

  /** Where it was put, inside the window. @returns {{left: number, top: number}|null} null for its usual place */
  #chosenPlace(height) {
    const { left, top } = this.#dragged ?? this.#memory.read() ?? {};
    if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
    const within = (v, most) => Math.round(Math.max(0, Math.min(v, most)));
    return { left: within(left, window.innerWidth - WIDTH), top: within(top, window.innerHeight - height) };
  }

  /** The same shape as the GM's own stage; usually in the top left corner that Foundry's controls leave free. */
  #arrange() {
    if (!this.running) return;
    const { innerWidth: w, innerHeight: h } = window;
    const scenes = document.querySelector(SCENES);
    const open = !!scenes?.classList.contains("expanded");
    const beside = (open ? scenes : document.querySelector(TOOLS))?.getBoundingClientRect().right ?? 0;
    const above = open ? [] : [...document.querySelectorAll(SCENES_SHOWN)].filter((el) => el.childElementCount);
    const height = Math.round((WIDTH * h) / w);
    const { left, top } = this.#chosenPlace(height) ?? {
      left: Math.round(beside) + MARGIN,
      top: Math.round(Math.max(0, ...above.map((el) => el.getBoundingClientRect().bottom))) + MARGIN
    };
    Object.assign(this.#root.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${WIDTH}px`,
      height: `${height}px`
    });
    const light = this.#quality() === "light";
    this.#painter.light = light;
    this.#painter.size(WIDTH, height, Math.min(light ? 1 : 2, window.devicePixelRatio || 1));
  }

  /** The draft changes far more often than what players see. */
  #update() {
    const { live } = this.#studio;
    if (live === this.#stage) return;
    this.#stage = live;
    this.#painter.setStage(live);
    const due = this.#actions.next(live, { now: this.#serverTime(), shown: live.open && !document.hidden });
    for (const { actorId, kind } of due) this.#painter.act(actorId, kind);
    this.#plates(live);
  }

  #plates({ cast, open }) {
    const old = new Map([...this.#names.children].map((el) => [el.dataset.actorId, el]));
    cast.forEach((entry, i) => {
      const plate = old.get(entry.actorId) ?? document.createElement("span");
      old.delete(entry.actorId);
      plate.dataset.actorId = entry.actorId;
      plate.textContent = entry.name;
      plate.style.left = `${placeOf(entry, i, cast.length).x * 100}%`;
      plate.classList.toggle("scs-shown", open && entry.showName);
      if (!plate.isConnected) this.#names.append(plate);
    });
    for (const plate of old.values()) plate.remove();
  }

  #wake() {
    // the painter already asks while it is being made
    if (!this.running) return;
    this.#root.hidden = !this.#painter.ok;
    this.#frame ||= requestAnimationFrame((now) => this.#paint(now));
  }

  #paint(now) {
    this.#frame = 0;
    if (now - this.#paintedAt >= FRAME_MS - EARLY_MS) {
      this.#paintedAt = now;
      try {
        this.#painter.frame(now);
      } catch (e) {
        console.error("srp-character-stage |", e);
        this.#failed = true;
        this.stop();
        return;
      }
      this.#canvas.style.opacity = this.#painter.visibility;
      this.#root.style.setProperty("--scs-bar", `${this.#painter.bar * 100}%`);
    }
    if (!this.#painter.idle) this.#wake();
  }
}
