/**
 * Pixel effects on the canvas: small pictures, drawn behind or in front of the figure they belong to with
 * hard-edged pixels. Their colours are already multiplied by their opacity; light is brighter than that
 * and adds to what lies under it.
 */
import { makeTexture } from "./media.mjs";

export const PIXEL_VERTEX = `#version 300 es
in vec2 c;
uniform vec4 uAt;   // left, top, width and height on the canvas, in pixels
uniform vec2 uView; // size of the canvas
uniform float uFlip;
out vec2 U;

void main() {
  U = vec2(uFlip > 0. ? 1. - c.x : c.x, c.y);
  vec2 at = (uAt.xy + c * uAt.zw) / uView;
  gl_Position = vec4(at.x * 2. - 1., 1. - at.y * 2., 0., 1.);
}`;

export const PIXEL_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 U;
uniform sampler2D uImg;
uniform float uOp, uDim;
out vec4 o;

void main() {
  o = texture(uImg, U) * vec4(vec3(uDim), 1.) * uOp;
}`;

/** A texture that nobody has used for so many draws is freed. */
const UNUSED = 45;

export class PixelLayers {
  #gl;
  /** Pictures that are uploaded: picture -> { texture, used } */
  #textures = new Map();
  #draws = 0;

  constructor(gl) {
    this.#gl = gl;
  }

  /** How many textures there are. */
  get count() {
    return this.#textures.size;
  }

  #bind(picture) {
    const gl = this.#gl;
    let held = this.#textures.get(picture);
    if (!held) {
      const texture = this.#recycled() ?? makeTexture(gl, gl.NEAREST);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, picture.w, picture.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture.pixels);
      this.#textures.set(picture, (held = { texture, used: 0 }));
    } else {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, held.texture);
    }
    held.used = this.#draws;
  }

  /** A texture whose picture was not in the last few draws. */
  #recycled() {
    for (const [picture, { texture, used }] of this.#textures) {
      if (this.#draws - used < 3) continue;
      this.#textures.delete(picture);
      return texture;
    }
    return null;
  }

  /**
   * @param {object} at       locations of the program, which is in use
   * @param {"back"|"front"} side
   * @param {import("../pixel/cast.mjs").PixelLayer[]} layers
   * @param {{x: number, y: number, h: number, dim: number, view: number[]}} figure  its feet and
   *   its height, and the size of the canvas, in canvas pixels
   */
  draw(at, side, layers, { x, y, h, dim, view }) {
    const gl = this.#gl;
    gl.uniform2f(at.uView, view[0], view[1]);
    gl.uniform1i(at.uImg, 0);
    gl.uniform1f(at.uDim, dim);
    for (const layer of layers) {
      const picture = layer.frame[side];
      if (!picture || layer.op < 0.004) continue;
      const px = h / layer.rows;
      const floor = y - (layer.rows - layer.floor) * px;
      const left = layer.flip ? -picture.x - picture.w : picture.x;
      this.#bind(picture);
      gl.uniform4f(at.uAt, Math.round(x + (left + layer.dx) * px), Math.round(floor + picture.y * px), picture.w * px, picture.h * px);
      gl.uniform1f(at.uFlip, layer.flip ? 1 : 0);
      gl.uniform1f(at.uOp, layer.op);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /** A frame of the stage begins: free what is no longer used. */
  rest() {
    this.#draws++;
    for (const [picture, { texture, used }] of this.#textures) {
      if (this.#draws - used <= UNUSED) continue;
      this.#gl.deleteTexture(texture);
      this.#textures.delete(picture);
    }
  }

  free() {
    for (const { texture } of this.#textures.values()) this.#gl.deleteTexture(texture);
    this.#textures.clear();
  }
}
