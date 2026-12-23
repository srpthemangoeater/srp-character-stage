/**
 * The canvas of the stage and the loop that paints it: it runs only while something moves, waits for
 * the shaders before the stage opens, and says when the canvas is of no use, because WebGL2 is missing
 * or gone, or because painting keeps failing.
 */
import { StagePainter } from "./painter.mjs";
import { Pace } from "./pace.mjs";

/** Time between two frames (ms); a display's refresh may come a little early. */
const FRAME_MS = 1000 / 30;
const EARLY_MS = 2;
/** How long the canvas may be gone before it counts as gone (ms). */
const LOST_MS = 3000;
/** How many failures in a row end the painting. */
const MAX_FAILURES = 3;
/** Longest wait for a quiet moment to build the shaders in (ms). */
const WARM_UP_MS = 3000;
/** Not every browser can tell when it has time. */
const whenQuiet = (work) => (globalThis.requestIdleCallback ? requestIdleCallback(work, { timeout: WARM_UP_MS }) : setTimeout(work, 200));
/** How long after the map is there its own work can still slow everything down (ms). */
const SETTLING_MS = 8000;

/** A painter for this canvas, or null when it can't be painted on. */
function makePainter(options) {
  try {
    const painter = new StagePainter(options);
    if (painter.ok) return painter;
    painter.dispose();
  } catch (e) {
    console.error("srp-character-stage |", e);
  }
  return null;
}

export class StageLoop {
  #painter;
  #painting;
  #onPaint;
  #onStop;
  #onReturn;
  #onPace;
  #onLoss;
  /** Whether the last loss of the context has been told. */
  #lossTold = false;
  /** Until then nobody asks how fast it paints. */
  #excusedUntil = 0;
  #pace = new Pace();
  #lostTimer = null;
  /** Failures of the painter in a row, and whether that was enough of them. */
  #failures = 0;
  #gaveUp = false;
  #frame = 0;
  #paintedAt = -Infinity;
  #open = false;
  #frozen = false;

  /**
   * @param {object} options  those of the painter, without onDirty, and
   * @param {() => void} options.onPaint   a frame has been painted
   * @param {() => void} options.onStop    nothing can be painted from now on: show the stage without the canvas
   * @param {() => void} options.onReturn  it can again
   * @param {(ms: number) => void} options.onPace  every few seconds of painting: the usual time between two frames
   * @param {() => void} options.onLoss    the graphics card has dropped the canvas; it may come back
   */
  constructor({ onPaint, onStop, onReturn, onPace, onLoss, ...painterOptions }) {
    this.#onPaint = onPaint;
    this.#onStop = onStop;
    this.#onReturn = onReturn;
    this.#onPace = onPace;
    this.#onLoss = onLoss;
    this.#painter = makePainter({ ...painterOptions, onDirty: () => this.#wake() });
    this.#painting = !!this.#painter;
    this.excuse(SETTLING_MS);
    if (this.#painter) whenQuiet(() => { if (!this.#frozen) this.#painter.warmUp(); });
  }

  /** The painter, or null on a client without WebGL2. */
  get painter() {
    return this.#painter;
  }

  /** Whether the canvas is what people see. */
  get painting() {
    return this.#painting;
  }

  /** Something else keeps this page busy for now: slow frames say nothing about the stage. */
  excuse(ms = SETTLING_MS) {
    this.#excusedUntil = performance.now() + ms;
    this.#pace.rest();
  }

  /** Show this state: see StagePainter#setStage. */
  setStage(stage, options) {
    this.#open = stage.open;
    this.#painter?.setStage(stage, options);
  }

  /** The painter has something to paint, or can or can't paint any more. */
  #wake() {
    if (!this.#painter || this.#frozen) return; // it already asks while it is being made
    this.#watchContext();
    if (this.#painting && !this.#frame) this.#frame = requestAnimationFrame((now) => this.#paint(now));
  }

  #watchContext() {
    if (!this.#painter.ok) {
      this.#gaveUp = false; // a new context is a new chance
      if (this.#painting) this.#lostTimer ??= setTimeout(() => this.#stop(), LOST_MS);
      if (!this.#lossTold) {
        this.#lossTold = true;
        this.#onLoss();
      }
      return;
    }
    this.#lossTold = false;
    clearTimeout(this.#lostTimer);
    this.#lostTimer = null;
    if (this.#painting || this.#gaveUp) return;
    this.#painting = true;
    this.#failures = 0;
    this.#onReturn();
  }

  #stop() {
    this.#lostTimer = null;
    this.#painting = false;
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#onStop();
  }

  #paint(now) {
    this.#frame = 0;
    if (now - this.#paintedAt >= FRAME_MS - EARLY_MS && !this.#warming) {
      const usual = document.hidden || now < this.#excusedUntil ? this.#pace.rest() : this.#pace.add(now - this.#paintedAt);
      this.#paintedAt = now;
      if (!this.#tryFrame(now)) return;
      if (usual !== null) this.#onPace(usual);
    }
    if (this.#painter.idle) this.#pace.rest();
    else this.#wake();
  }

  /** Rather open a moment later than stop everything on the page until the shaders are built. */
  get #warming() {
    return this.#open && this.#painter.visibility === 0 && this.#painter.warmUp();
  }

  /** @returns {boolean} whether to go on; a painter that keeps failing is given up */
  #tryFrame(now) {
    try {
      this.#painter.frame(now);
      this.#onPaint();
      this.#failures = 0;
    } catch (e) {
      console.error("srp-character-stage |", e);
      if (++this.#failures < MAX_FAILURES) return true;
      this.#gaveUp = true;
      clearTimeout(this.#lostTimer);
      this.#stop();
      return false;
    }
    return true;
  }

  /** Paint nothing any more: the canvas stays as it is until dispose(). */
  freeze() {
    this.#frozen = true;
    this.#painting = false;
    clearTimeout(this.#lostTimer);
    cancelAnimationFrame(this.#frame);
  }

  /** Free the WebGL context. A canvas can't be used a second time. */
  dispose() {
    this.freeze();
    this.#painter?.dispose();
  }
}
