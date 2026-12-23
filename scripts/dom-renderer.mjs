/**
 * The stage as 1.4.0 painted it: art as DOM elements with CSS filters, masked layers and an SVG light
 * filter. For clients whose stage can't be painted on the canvas, and for single files the canvas can't
 * read. It knows the seven old effects only. Painted plainly it is just the art, for basic quality.
 *
 * It works on the view's records of who is on stage: { el, motion, ar, leaving }, and keeps what it
 * painted for each to itself.
 */
import { actorVisuals, plainVisuals, stageVisuals, BREATH } from "./effects.mjs";
import { ARRIVALS, revealOf } from "./pixel/effects.mjs";
import { lightFilter } from "./light-filter.mjs";
import { VIDEO } from "./gl/media.mjs";
import { SECONDS } from "./tempo.mjs";

/** How long an actor waits for its art before entering anyway. */
const LOAD_WAIT = 1500;
/** How long a backdrop fades, as in the stylesheet (ms). */
const BACKDROP_MS = SECONDS.backdrop * 1000;
/** How long the CSS glitch entrance runs (ms). */
const GLITCH_IN_MS = 800;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * `url("…")` for a CSS custom property. Made absolute: a relative url in a variable resolves against
 * the stylesheet that uses it (styles/), not the page.
 */
export const cssUrl = (src, base = document.baseURI) =>
  `url("${new URL(String(src), base).href.replace(/["\\\n]/g, encodeURIComponent)}")`;

function makeMedia(src, className) {
  const video = VIDEO.test(src);
  const el = document.createElement(video ? "video" : "img");
  el.className = className;
  if (video) Object.assign(el, { autoplay: true, preload: "auto", loop: true, muted: true, playsInline: true });
  else { el.alt = ""; el.draggable = false; el.decoding = "async"; }
  el.src = src;
  return el;
}

/** Stop a video at its first frame, or let it play. */
function standStill(video, still) {
  video.autoplay = !still;
  if (!still) return void (video.paused && video.play().catch(() => {}));
  if (video.paused) return;
  video.pause();
  video.currentTime = 0;
}

/** Resolves true when the media can paint, false when it failed. */
function mediaReady(el) {
  if (el instanceof HTMLVideoElement) {
    if (el.readyState >= 2) return Promise.resolve(true);
    return new Promise((resolve) => {
      el.addEventListener("loadeddata", () => resolve(true), { once: true });
      el.addEventListener("error", () => resolve(false), { once: true });
    });
  }
  return el.decode().then(() => true, () => false);
}

function aspectOf(el) {
  const w = el.naturalWidth ?? el.videoWidth;
  const h = el.naturalHeight ?? el.videoHeight;
  return w && h ? w / h : null;
}

export class DomRenderer {
  #backdrop;
  #glow;
  #lights;
  #setAspect;
  #onBroken;
  #playEntrance;
  #backdropSrc = null;
  #backdropReady = Promise.resolve();
  #stage = null;
  #visuals = null;
  /** record of the view -> { src, art, ready, layers, light, lightKey }: what is painted in its box */
  #painted = new WeakMap();

  /**
   * @param {object} options
   * @param {HTMLElement} options.root  the stage element
   * @param {(a: object, aspect: number) => void} options.setAspect  a file's width / height is known
   * @param {(entry: object) => void} options.onBroken  a cast entry's art can't be loaded
   * @param {(a: object, kind: string) => void} options.playEntrance  start the pixel effect of an entrance
   */
  constructor({ root, setAspect, onBroken, playEntrance }) {
    this.#backdrop = root.querySelector(".scs-backdrop");
    this.#glow = root.querySelector(".scs-glow");
    this.#lights = root.querySelector(".scs-lights defs");
    this.#setAspect = setAspect;
    this.#onBroken = onBroken;
    this.#playEntrance = playEntrance;
  }

  /** Light everything painted from now on by this stage. @param {boolean} glow  also the glow behind the cast */
  light(stage, glow) {
    this.#stage = stage;
    this.#visuals = stageVisuals(stage);
    this.#glow.style.backgroundColor = this.#visuals.rimColor;
    this.#glow.style.opacity = glow ? this.#visuals.glowOpacity : 0;
  }

  /** The picture behind the cast, or null for none. */
  get backdropSrc() {
    return this.#backdropSrc;
  }

  /**
   * Change the picture behind the cast. The one before stays until this one is there, or has failed.
   * @param {boolean} still  a video stands still
   */
  backdrop(src, still = false) {
    this.#changeBackdrop(src);
    for (const video of this.#backdrop.querySelectorAll("video")) standStill(video, still);
  }

  #changeBackdrop(src) {
    if (src === this.#backdropSrc) return;
    this.#backdropSrc = src;
    const before = [...this.#backdrop.children];
    const goSoftly = () => {
      for (const el of before) el.classList.add("scs-unseen");
      setTimeout(() => before.forEach((el) => el.remove()), BACKDROP_MS);
    };
    if (!src) return goSoftly();
    const media = makeMedia(src, "scs-backdrop-media scs-unseen");
    this.#backdrop.append(media);
    this.#backdropReady = mediaReady(media).then((ok) => {
      if (this.#backdropSrc !== src || this.#backdrop.lastElementChild !== media) return;
      if (!ok) return goSoftly();
      media.classList.remove("scs-unseen");
      setTimeout(() => before.forEach((el) => el.remove()), BACKDROP_MS);
    });
  }

  /** When everything is seen that was asked for by now: these actors' art, and the backdrop after its fade. */
  async settled(actors) {
    await Promise.race([Promise.all([this.#backdropReady, ...actors.map((a) => this.#painted.get(a)?.ready)]), wait(LOAD_WAIT)]);
    await wait(BACKDROP_MS);
  }

  /** The file of the art in an actor's box, or null for none. */
  artOf(a) {
    return this.#painted.get(a)?.src ?? null;
  }

  #of(a) {
    let own = this.#painted.get(a);
    if (!own) this.#painted.set(a, own = { src: undefined, art: null, ready: null, layers: new Map(), light: null, lightKey: "" });
    return own;
  }

  /**
   * Paint an actor in its box: its art, with filters on the box, masked layers over it and motion on the inner box.
   * @param {boolean} plain  only the art, and what costs nothing to paint again and again
   */
  paint(a, entry, plain = false) {
    const own = this.#of(a);
    if (own.src !== entry.img) this.#setArt(a, entry);
    const v = plain ? plainVisuals(entry, this.#stage) : actorVisuals(entry, this.#stage);
    if (own.art instanceof HTMLVideoElement) standStill(own.art, plain);
    a.el.style.filter = v.filter;
    a.el.style.setProperty("--fade", v.opacity);
    this.#layer(a, "scs-grade", v.grade, (el) => {
      el.style.backgroundColor = this.#visuals.gradeColor;
      el.style.opacity = this.#visuals.gradeOpacity;
    });
    this.#layer(a, "scs-dark", v.darkOpacity > 0, (el) => { el.style.opacity = v.darkOpacity; });
    own.light = v.light;
    this.#applyLight(a);
    for (const [cls, base] of [["scs-gl-a", 1.3], ["scs-gl-b", 1.7]]) {
      this.#layer(a, `scs-gl ${cls}`, v.glitch > 0 && !!own.src, (el) => {
        el.style.opacity = (0.25 + v.glitch * 0.75).toFixed(2);
        el.style.animationDuration = `${(base - v.glitch * base * 0.68).toFixed(2)}s`;
      }, () => makeMedia(own.src, ""));
    }
    const motion = [];
    if (v.shake) motion.push(`scs-shake ${(0.5 - v.shake * 0.3).toFixed(2)}s steps(1) infinite`);
    if (v.breathe) motion.push(`scs-breathe ${BREATH}s ease-in-out ${v.breatheDelay}s infinite`);
    a.motion.style.animation = motion.join(", ");
    a.motion.style.setProperty("--scs-shake", v.shake);
    a.motion.style.setProperty("--scs-breathe", v.breathe);
  }

  /** Take everything painted out of an actor's box again. */
  clear(a) {
    this.#painted.delete(a);
    this.dropLight(a);
    a.motion.replaceChildren();
    a.motion.removeAttribute("style");
    a.el.classList.remove("scs-broken", "scs-enter-fx", "scs-enter-glitch");
    a.el.style.filter = "";
    for (const name of ["--fade", "--art"]) a.el.style.removeProperty(name);
  }

  /** The light filter of an actor lives outside its box. */
  dropLight(a) {
    this.#lights.querySelector(`[id="${CSS.escape(this.#lightId(a))}"]`)?.remove();
  }

  #lightId(a) {
    return `scs-light-${a.el.dataset.actorId}`;
  }

  /**
   * Rim light and backlight: one SVG filter per actor on its art. Rebuilt only when the light or the
   * art's shape changes; units follow the art's box, so moves and resizes need nothing.
   */
  #applyLight(a) {
    const own = this.#of(a);
    const id = this.#lightId(a);
    const key = own.light ? JSON.stringify([own.light, a.ar ?? null]) : "";
    if (key !== own.lightKey) {
      own.lightKey = key;
      this.dropLight(a);
      if (own.light) this.#lights.insertAdjacentHTML("beforeend", lightFilter(id, own.light, a.ar));
    }
    if (own.art) own.art.style.filter = own.light ? `url("#${id}")` : "";
  }

  /** Keep one effect layer in sync: create it when on, update it, drop it when off. */
  #layer(a, cls, on, update, make = () => document.createElement("div")) {
    const { layers } = this.#of(a);
    let el = layers.get(cls);
    if (!on) {
      el?.remove();
      layers.delete(cls);
      return;
    }
    if (!el) {
      el = make();
      el.className = `scs-layer ${cls}`;
      a.motion.append(el);
      layers.set(cls, el);
    }
    update(el);
  }

  /** The art before stays until this one is there. */
  #setArt(a, entry) {
    const own = this.#of(a);
    const before = own.art;
    own.src = entry.img;
    own.art = null;
    // Glitch copies show the old art; paint() makes new ones.
    for (const cls of ["scs-gl scs-gl-a", "scs-gl scs-gl-b"]) {
      own.layers.get(cls)?.remove();
      own.layers.delete(cls);
    }
    a.el.classList.remove("scs-broken");
    if (!entry.img) {
      for (const el of a.motion.querySelectorAll(".scs-art")) el.remove();
      a.el.classList.add("scs-broken");
      own.ready = Promise.resolve();
      return;
    }
    const media = makeMedia(entry.img, "scs-art");
    own.art = media;
    if (before) media.classList.add("scs-unseen");
    a.motion.prepend(media);
    a.el.style.setProperty("--art", cssUrl(entry.img));
    own.ready = Promise.race([mediaReady(media), wait(LOAD_WAIT).then(() => null)]).then((ok) => {
      const current = () => own.art === media && this.#painted.get(a) === own;
      if (!current()) return;
      media.classList.remove("scs-unseen");
      for (const el of a.motion.querySelectorAll(".scs-art")) if (el !== media) el.remove();
      const fit = () => {
        const ar = aspectOf(media);
        if (!ar || !current()) return;
        this.#setAspect(a, ar);
        this.#applyLight(a);
      };
      fit();
      if (ok === null) for (const type of ["load", "loadeddata"]) media.addEventListener(type, fit, { once: true });
      if (ok === false) {
        a.el.classList.add("scs-broken");
        this.#onBroken(entry);
      }
    });
  }

  /** Let an actor in once its art is ready. @param {string|null} entrance  @param {() => void} show */
  enter(a, entrance, show) {
    this.#of(a).ready.then(() => {
      if (a.leaving || !a.el.isConnected) return;
      void a.el.offsetWidth;
      const arrive = () => {
        if (a.leaving) return;
        show();
        if (entrance === "glitch") {
          a.el.classList.add("scs-enter-glitch");
          setTimeout(() => a.el.classList.remove("scs-enter-glitch"), GLITCH_IN_MS);
        }
      };
      if (ARRIVALS[entrance]) {
        a.el.classList.add("scs-enter-fx");
        this.#playEntrance(a, entrance);
        setTimeout(() => requestAnimationFrame(arrive), revealOf(entrance) * 1000);
      } else {
        requestAnimationFrame(arrive);
      }
    });
  }
}
