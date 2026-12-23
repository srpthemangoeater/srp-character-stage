/** The shader programs of one WebGL context: each built once, beside everything else where the browser can. */
import { startProgram, finishProgram } from "./shader-kit.mjs";

/** Milliseconds between two looks at whether a program is ready. */
const LOOK_AGAIN = 60;

export class Programs {
  #gl;
  #sources;
  /** name -> { program, at }, or null when it can't be built */
  #built = new Map();
  /** name -> what startProgram() gave */
  #started = new Map();
  #timer = null;
  #later;

  /**
   * @param {Object<string, [vertex: string, fragment: string]>} sources  in the order they are needed
   * @param {Set<string>} [later]  those that only some stages need
   */
  constructor(gl, sources, later = new Set()) {
    this.#later = later;
    this.#gl = gl;
    this.#sources = sources;
  }

  /** @returns {{program: WebGLProgram, at: Object<string, WebGLUniformLocation>}|null} null when it can't be built */
  get(name) {
    if (!this.#built.has(name)) {
      this.#start(name);
      this.#built.set(name, finishProgram(this.#gl, this.#started.get(name)));
      this.#started.delete(name);
    }
    return this.#built.get(name);
  }

  /** Whether this one can be had now without stopping everything: it isn't among those still being built. */
  ready(name) {
    return !this.#timer || this.#built.has(name);
  }

  /** Whether this browser builds programs beside everything else. Not known, and so false, while the context is lost. */
  get beside() {
    return !!this.#gl.getExtension("KHR_parallel_shader_compile");
  }

  /** Whether it has turned out that this one can't be built. */
  failed(name) {
    return this.#built.get(name) === null;
  }

  #start(name) {
    if (!this.#started.has(name)) this.#started.set(name, startProgram(this.#gl, ...this.#sources[name]));
  }

  /**
   * Have all of them built, one after the other and beside everything else: in a new browser that takes
   * seconds. Where the browser can't do that without stopping, each is built when it is first needed.
   * @param {string[]} [needed]  what is needed now of those that only some stages need
   * @returns {boolean} whether some that are needed are still being built
   */
  warmUp(needed = []) {
    if (!this.#timer) this.#buildNext();
    if (!this.#timer) return false;
    return Object.keys(this.#sources).some((name) => !this.#built.has(name) && (!this.#later.has(name) || needed.includes(name)));
  }

  /** Start on the next one, if there is any, and look again in a moment. */
  #buildNext() {
    const ext = this.#gl.getExtension("KHR_parallel_shader_compile");
    if (!ext) return; // also while the context is lost
    const isReady = ({ program }) => this.#gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR);
    for (const [name, started] of this.#started) if (isReady(started)) this.get(name);
    const next = Object.keys(this.#sources).find((name) => !this.#built.has(name));
    if (!next) return;
    this.#start(next);
    this.#gl.flush();
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#buildNext();
    }, LOOK_AGAIN);
  }

  /** Free them, and build nothing any more. */
  dispose() {
    clearTimeout(this.#timer);
    for (const { program } of [...this.#built.values(), ...this.#started.values()].filter(Boolean)) this.#gl.deleteProgram(program);
    this.#built.clear();
    this.#started.clear();
  }
}
