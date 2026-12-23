/** Lays the finish over what has been drawn: copies it, blurs its light, and paints it anew (see finish-shader.mjs). */
import { FINISH } from "../fx-catalog.mjs";
import { AREA_VERTEX } from "./shader-kit.mjs";
import { makeTexture } from "./media.mjs";
import { Blur, BLUR_DOWN_FRAGMENT, BLUR_UP_FRAGMENT } from "./blur.mjs";
import { FINISH_FRAGMENT } from "./finish-shader.mjs";

/** The shaders of the finish, for StageGL. */
export const FINISH_SOURCES = {
  blurDown: [AREA_VERTEX, BLUR_DOWN_FRAGMENT],
  blurUp: [AREA_VERTEX, BLUR_UP_FRAGMENT],
  finish: [AREA_VERTEX, FINISH_FRAGMENT]
};

/** Pictures on a film per second. */
const FILM_RATE = 24;
/** Their numbers start again after this many, so that the noise stays fine. */
const FILM_LENGTH = 997;
/** Seconds after which the pictures it needs are freed when no finish has been drawn. */
const KEEP = 5;
/** The brightness bloom starts at, for its threshold at 0 and at 1, and how much further it counts in full. */
const THRESHOLD = [0.42, 0.94];
const KNEE = 0.3;
const mix = (a, b, share) => a + (b - a) * share;
const [BLOOM, SOFT] = ["bloom", "soft"].map((key) => FINISH.indexOf(key));

export class Finish {
  #gl;
  #use;
  #values;
  #bright;
  #soft;
  /** The copy of what has been drawn, and its size. */
  #copy = null;
  #size = "";
  #usedAt = 0;

  /**
   * @param {WebGL2RenderingContext} gl
   * @param {(name: string) => object|null} use  makes a program current
   * @param {import("./scene-values.mjs").SceneValues} values  filled by readFinish()
   */
  constructor(gl, use, values) {
    this.#gl = gl;
    this.#use = use;
    this.#values = values;
    this.#bright = new Blur(gl, use);
    this.#soft = new Blur(gl, use);
  }

  /**
   * @param {number[]} box  [left, bottom, width, height] on the canvas in pixels
   * @param {boolean} light  light quality: the bloom is coarser and the grain stands still
   */
  draw(box, time, zoom, light) {
    const gl = this.#gl;
    const [left, bottom, w, h] = box;
    const { finishOn, finishSet } = this.#values;
    this.#usedAt = time;
    const cut = gl.isEnabled(gl.SCISSOR_TEST);
    gl.disable(gl.SCISSOR_TEST);
    this.#take(left, bottom, w, h);
    const [from, wide] = [finishSet[BLOOM * 4], finishSet[BLOOM * 4 + 1]];
    const knee = mix(...THRESHOLD, from);
    const bright = finishOn[BLOOM] > 0 ? this.#bright.run(this.#copy, w, h, { first: light ? 4 : 2, spread: mix(0.55, 0.93, wide), knee: [knee - 0.12, knee + KNEE] }) : null;
    const soft = finishOn[SOFT] > 0 ? this.#soft.run(this.#copy, w, h, { first: 4, spread: 0.55 }) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (cut) gl.enable(gl.SCISSOR_TEST);

    const at = this.#use("finish");
    if (at) {
      gl.viewport(...box);
      gl.disable(gl.BLEND);
      this.#bind([this.#copy, bright ?? this.#copy, soft ?? this.#copy], [at.uImg, at.uBright, at.uSoft]);
      this.#tell(at, time, zoom, w, h, light);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  #bind(textures, places) {
    const gl = this.#gl;
    for (let i = textures.length - 1; i >= 0; i--) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, textures[i]);
      gl.uniform1i(places[i], i);
    }
  }

  #tell(at, time, zoom, w, h, light) {
    const gl = this.#gl;
    const values = this.#values;
    gl.uniform1f(at.uA, w / h);
    gl.uniform1f(at.uZ, zoom);
    gl.uniform1f(at.uT, time);
    gl.uniform1f(at.uPx, 1 / h);
    gl.uniform1f(at.uFrame, light ? 1 : Math.floor(time * FILM_RATE) % FILM_LENGTH);
    gl.uniform1f(at.uBar, values.bar);
    gl.uniform3fv(at.uLeak, values.leak);
    gl.uniform1fv(at.f, values.finishOn);
    gl.uniform4fv(at.fs, values.finishSet);
    gl.uniform1fv(at.p, values.pictureOn);
    gl.uniform4fv(at.ps, values.pictureSet);
    gl.uniform4fv(at.pc, values.pictureColor);
    gl.uniform3fv(at.po, values.pictureFrom);
  }

  /** Copy this part of the canvas. */
  #take(left, bottom, w, h) {
    const gl = this.#gl;
    const size = `${w} ${h}`;
    if (size !== this.#size) {
      gl.deleteTexture(this.#copy);
      this.#copy = makeTexture(gl, gl.LINEAR);
      // what is bent or shifted over the edge is mirrored there, not smeared
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      this.#size = size;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#copy);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, left, bottom, w, h);
  }

  /** Free what hasn't been needed for a while. @param {number} time  seconds, as given to draw() */
  rest(time) {
    if (this.#copy && Math.abs(time - this.#usedAt) > KEEP) this.free();
  }

  free() {
    this.#gl.deleteTexture(this.#copy);
    this.#copy = null;
    this.#size = "";
    this.#bright.free();
    this.#soft.free();
  }
}
