/**
 * A wide soft blur: the picture is halved again and again, then the small ones are laid back over the
 * larger ones, so that it falls off like light in a lens and not like a smeared copy.
 */
import { makeTexture } from "./media.mjs";

/** Most sizes there are, and the height (px) below which none is made. */
const MOST = 6;
const SMALLEST = 14;
/** The samples lie this many pixels of the picture apart when it is halved. */
const APART = 1;

/** Reads the picture, keeping only what is brighter than the threshold when there is one. */
export const BLUR_DOWN_FRAGMENT = `#version 300 es
precision highp float;
in vec2 U;
out vec4 o;
uniform sampler2D uImg;  // premultiplied, upside down like everything read from the canvas
uniform vec2 uStep;
uniform vec2 uKnee;      // where brightness starts to count, and where it counts in full; none below 0

vec4 at(float x, float y) {
  vec4 c = texture(uImg, vec2(U.x, 1. - U.y) + vec2(x, y) * uStep);
  if (uKnee.y <= 0.) return c;
  float most = max(c.r, max(c.g, c.b));
  float bright = mix(dot(c.rgb, vec3(.3, .59, .11)), most, .45);
  // a single glaring pixel must not flicker through the whole blur
  return c * smoothstep(uKnee.x, uKnee.y, bright) / (1. + .6 * most);
}

void main() {
  vec4 near = at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.);
  vec4 far = at(-2., -2.) + at(2., -2.) + at(-2., 2.) + at(2., 2.);
  vec4 side = at(0., -2.) + at(0., 2.) + at(-2., 0.) + at(2., 0.);
  o = near * .125 + far * .03125 + side * .0625 + at(0., 0.) * .125;
  if (uKnee.y > 0.) o *= 1.45;
}`;

/** Lays a small one over the next larger one. */
export const BLUR_UP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 U;
out vec4 o;
uniform sampler2D uImg;
uniform vec2 uStep;

vec4 at(float x, float y) {
  return texture(uImg, vec2(U.x, 1. - U.y) + vec2(x, y) * uStep);
}

void main() {
  o = at(0., 0.) * .25
    + (at(-1., 0.) + at(1., 0.) + at(0., -1.) + at(0., 1.)) * .125
    + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .0625;
}`;

/** Sizes of the pictures: the first is 1 / `first` of the whole. @returns {[number, number][]} */
export function sizesOf(w, h, first) {
  const sizes = [];
  for (let by = first; sizes.length < MOST; by *= 2) {
    const size = [Math.max(1, Math.round(w / by)), Math.max(1, Math.round(h / by))];
    if (sizes.length && size[1] < SMALLEST) break;
    sizes.push(size);
  }
  return sizes;
}

export class Blur {
  #gl;
  #use;
  /** { texture, frame, w, h } from large to small */
  #levels = [];
  #made = "";

  /** @param {(name: string) => object|null} use  makes a program current: see StageGL */
  constructor(gl, use) {
    this.#gl = gl;
    this.#use = use;
  }

  /**
   * Blending, the scissor test and the framebuffer are the caller's to set up and to put back.
   * @param {WebGLTexture} source  w by h pixels
   * @param {object} how
   * @param {number} how.first     the largest blurred picture is 1 / this of the source
   * @param {number} how.spread    0-1: how much the wide parts count against the narrow ones
   * @param {[number, number]} [how.knee]  only what is brighter counts: from, and in full from
   * @returns {WebGLTexture|null} the blurred picture
   */
  run(source, w, h, { first, spread, knee = [0, 0] }) {
    this.#fit(w, h, first);
    const gl = this.#gl;
    const levels = this.#levels;
    const down = this.#use("blurDown");
    if (!down) return null;
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(down.uImg, 0);
    gl.disable(gl.BLEND);
    levels.forEach((level, i) => {
      const from = levels[i - 1] ?? { texture: source, w: w * (2 / first), h: h * (2 / first) };
      gl.uniform2f(down.uKnee, ...(i ? [0, 0] : knee));
      gl.uniform2f(down.uStep, APART / from.w, APART / from.h);
      this.#paint(from.texture, level);
    });
    const up = this.#use("blurUp");
    if (!up) return null;
    gl.uniform1i(up.uImg, 0);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, spread);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    for (let i = levels.length - 1; i > 0; i--) {
      gl.uniform2f(up.uStep, 1 / levels[i].w, 1 / levels[i].h);
      this.#paint(levels[i].texture, levels[i - 1]);
    }
    return levels[0].texture;
  }

  #paint(texture, { frame, w, h }) {
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Make the pictures, unless they are there in the right sizes. */
  #fit(w, h, first) {
    const sizes = sizesOf(w, h, first);
    const wanted = sizes.join();
    if (wanted === this.#made) return;
    this.free();
    const gl = this.#gl;
    // eight bits show steps in a wide soft light
    const fine = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
    this.#levels = sizes.map(([width, height]) => {
      const texture = makeTexture(gl, gl.LINEAR);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fine ? gl.RGBA16F : gl.RGBA8, width, height);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, frame, w: width, h: height };
    });
    this.#made = wanted;
  }

  free() {
    for (const { texture, frame } of this.#levels) {
      this.#gl.deleteTexture(texture);
      this.#gl.deleteFramebuffer(frame);
    }
    this.#levels = [];
    this.#made = "";
  }
}
