/** Samples the viewed scene's colour for the "match" grade: one picture at a time, always ending on the current one. */
import { sceneColorPlan } from "./director-model.mjs";

export class SceneColorSync {
  #o;
  #sampling = null;

  /**
   * @param {object} o
   * @param {() => string|null} o.source   the viewed scene's image
   * @param {() => object|null} o.stage    the live stage
   * @param {() => boolean} o.mayRun       is it this client's job?
   * @param {(src: string) => Promise<string|null>} o.sample
   * @param {(src: string|null, color: string|null) => void} o.save
   */
  constructor(o) {
    this.#o = o;
  }

  async run() {
    const { source, stage, mayRun, sample, save } = this.#o;
    if (!mayRun() || this.#sampling) return;
    const src = source();
    const plan = sceneColorPlan(stage(), src);
    if (plan === "keep") return;
    if (plan === "clear") return save(null, null);
    this.#sampling = src;
    try {
      const color = await sample(src);
      if (source() === src) save(src, color);
    } finally {
      this.#sampling = null;
      // Another scene was opened meanwhile; its own call came while this one was busy.
      if (source() !== src) this.run();
    }
  }
}
