/**
 * Whether the stage moves on this client. Usually as the computer asks (Windows calls it "Animation effects",
 * browsers "reduced motion"), unless the person has picked otherwise for the stage.
 */

export const MOTIONS = ["auto", "always", "still"];

export class Motion extends EventTarget {
  #media;
  #picked = "auto";

  /** @param {{matches: boolean, addEventListener: Function}|null} media  the browser's own answer */
  constructor(media = null) {
    super();
    this.#media = media;
    media?.addEventListener("change", () => this.#tell());
  }

  /** Whether the computer asks for less motion. */
  get asked() {
    return !!this.#media?.matches;
  }

  /** Whether the stage shows still pictures. Named like a MediaQueryList. */
  get matches() {
    return this.stillWith(this.#picked);
  }

  /** Whether it would with this choice. */
  stillWith(picked) {
    return picked === "still" || (picked !== "always" && this.asked);
  }

  get picked() {
    return this.#picked;
  }

  set picked(value) {
    this.#picked = MOTIONS.includes(value) ? value : "auto";
    this.#tell();
  }

  #tell() {
    this.dispatchEvent(new Event("change"));
  }
}

export const motion = new Motion(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)"));
