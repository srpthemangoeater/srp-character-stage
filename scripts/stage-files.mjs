/** The files one painter uses: loading them, what is known about them, and letting go of them again. */
import { PictureLight } from "./gl/picture-light.mjs";
import { VIDEO } from "./gl/media.mjs";

/** Seconds a file is kept after its last use, in case it comes back. */
const KEEP = 10;

export class StageFiles {
  #gl;
  #onLoad;
  #longest;
  /** src -> { usedAt, loading, aspect, light, lightRead } */
  #files = new Map();
  #disposed = false;

  /**
   * @param {import("./gl/stage-gl.mjs").StageGL} gl
   * @param {() => void} onLoad  called whenever a file has loaded or turned out to be unreadable
   * @param {(backdrop: boolean) => number} longest  most pixels of the longer side of a picture
   */
  constructor(gl, onLoad, longest) {
    this.#longest = longest;
    this.#gl = gl;
    this.#onLoad = onLoad;
  }

  /**
   * This file is needed now: load it if that hasn't been done, and keep it.
   * @param {boolean} [asLight]  also read the light in it; it is then not ready before that is done
   */
  use(src, now, asLight = false) {
    let file = this.#files.get(src);
    if (!file) {
      file = { usedAt: now, loading: true, aspect: null, light: null, lightRead: false };
      this.#files.set(src, file);
      this.#load(src, file, asLight);
    }
    file.usedAt = now;
    if (!asLight || file.light) return;
    file.light = new PictureLight(src, () => {
      file.lightRead = true;
      this.#loaded();
    });
  }

  async #load(src, file, backdrop) {
    const late = (aspect) => {
      file.aspect = aspect;
      this.#loaded();
    };
    const { aspect } = await this.#gl.load(src, this.#longest(backdrop), late);
    file.loading = false;
    file.aspect = aspect;
    this.#loaded();
  }

  #loaded() {
    if (!this.#disposed) this.#onLoad();
  }

  /** Whether it can be drawn, and its light is read where that was asked for. */
  ready(src) {
    const file = this.#files.get(src);
    return !!file && this.#gl.ready(src) && (!file.light || file.lightRead);
  }

  failed(src) {
    return this.#gl.failed(src);
  }

  /** Width / height, or null while that isn't known. */
  aspectOf(src) {
    return this.#files.get(src)?.aspect ?? null;
  }

  /** @returns {PictureLight|null} */
  lightOf(src) {
    return this.#files.get(src)?.light ?? null;
  }

  /**
   * Let go of files nobody has used for a while.
   * @param {boolean} closed  nothing will be drawn until the stage opens: let go of everything not used in
   *   this frame, and of every video, because videos cost work even when they aren't seen
   * @returns {boolean} whether that is done: no unused file is waiting for its time
   */
  prune(now, closed) {
    let dropped = false;
    let done = true;
    for (const [src, file] of this.#files) {
      const used = file.usedAt === now;
      const keep = closed ? used && !VIDEO.test(src) : now - file.usedAt < KEEP;
      if (file.loading) continue; // it wakes the painter when it is there
      if (keep) {
        done &&= used;
        continue;
      }
      this.#files.delete(src);
      dropped = true;
    }
    if (dropped) this.#gl.prune(new Set(this.#files.keys()));
    return done;
  }

  dispose() {
    this.#disposed = true;
    this.#files.clear();
  }
}
