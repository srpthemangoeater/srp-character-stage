/** A ring on the GM's stage that shows where an effect starts, to be dragged or moved with the arrow keys. */
const STEP = 0.02;
const X_RANGE = [0.02, 0.98];
const Y_RANGE = [0.03, 0.97];
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The first two reach the ring before the Director hears that the pointer is up, and draws again. */
const ENDS = ["pointerup", "pointercancel", "lostpointercapture"];

const within = (v, [low, high]) => Math.round(Math.min(high, Math.max(low, v)) * 1000) / 1000;

export class SpotHandle {
  #root;
  #label;
  #move;
  #ring = null;
  #spot = null;

  /**
   * @param {object} options
   * @param {HTMLElement} options.root                 the stage
   * @param {(key: string) => string} options.label    says what the ring of an effect is
   * @param {(key: string, at: {x: number, y: number}) => void} options.move  fractions of the stage
   */
  constructor({ root, label, move }) {
    this.#root = root;
    this.#label = label;
    this.#move = move;
  }

  /** @param {{key: string, x: number, y: number}|null} spot  null takes the ring away */
  show(spot) {
    if (!spot) {
      this.#ring?.remove();
      this.#ring = this.#spot = null;
      return;
    }
    this.#ring ??= this.#make();
    if (spot.key !== this.#spot?.key) {
      const label = this.#label(spot.key);
      this.#ring.setAttribute("aria-label", label);
      this.#ring.dataset.tooltip = label;
    }
    this.#spot = spot;
    this.#ring.style.left = `${spot.x * 100}%`;
    this.#ring.style.top = `${spot.y * 100}%`;
  }

  #make() {
    const ring = document.createElement("button");
    ring.type = "button";
    ring.className = "scs-spot-ring";
    ring.addEventListener("pointerdown", (event) => this.#grab(event));
    ring.addEventListener("keydown", (event) => this.#onKey(event));
    // a click on the stage chooses who is changed
    ring.addEventListener("click", (event) => event.stopPropagation());
    this.#root.append(ring);
    return ring;
  }

  #to(x, y) {
    this.#move(this.#spot.key, { x: within(x, X_RANGE), y: within(y, Y_RANGE) });
  }

  #grab(event) {
    if (event.button !== 0) return;
    const ring = event.currentTarget;
    const { key, x: x0, y: y0 } = this.#spot;
    const stage = this.#root.getBoundingClientRect();
    // the window isn't drawn again while something on the stage is dragged (director.mjs)
    ring.classList.add("scs-dragging");
    ring.setPointerCapture(event.pointerId);
    const move = (ev) => {
      if (this.#spot?.key === key) this.#to(x0 + (ev.clientX - event.clientX) / stage.width, y0 + (ev.clientY - event.clientY) / stage.height);
    };
    const end = () => {
      ring.classList.remove("scs-dragging");
      ring.removeEventListener("pointermove", move);
      for (const type of ENDS) ring.removeEventListener(type, end);
    };
    ring.addEventListener("pointermove", move);
    for (const type of ENDS) ring.addEventListener(type, end);
  }

  #onKey(event) {
    const step = ARROWS[event.key];
    if (!step) return;
    // Foundry would pan the canvas
    event.preventDefault();
    event.stopPropagation();
    this.#to(this.#spot.x + step[0] * STEP, this.#spot.y + step[1] * STEP);
  }
}
