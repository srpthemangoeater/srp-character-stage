/**
 * The finish: laid over the finished picture of the stage in one pass, always in this order, which is
 * the way of the light through a camera, onto film and onto a screen:
 *
 *   1. Glitch and Old screen bend the picture
 *   2. the lens: Color fringe, Soft focus, Bloom
 *   3. Light leak
 *   4. Old film, the coloured blocks of Glitch, Old screen
 *   5. Vignette
 *   6. Film grain
 *   7. Letterbox
 *
 * Without a backdrop the map lies under the canvas, so colours stay premultiplied: light is added over
 * the map, shade and bars are painted over it, and what only changes a picture changes the cast alone.
 */
import { PICTURE, FINISH } from "../fx-catalog.mjs";
import { NOISE, indices } from "./shader-kit.mjs";
import { PICTURE_UNIFORMS } from "./picture-shader.mjs";
import { COVERING_WARPS, COVERING_LOOKS } from "./picture-effects.mjs";

const HEAD = `#version 300 es
precision highp float;
in vec2 U;
out vec4 o;

uniform sampler2D uImg;   // a copy of the canvas, premultiplied and upside down, like the next two
uniform sampler2D uBright; // its bright parts, blurred
uniform sampler2D uSoft;  // all of it, blurred
uniform float uA;         // width / height
uniform float uZ;         // zoom, below 1 on small previews
uniform float uT;         // seconds
uniform float uPx;        // one pixel in stage heights
uniform float uFrame;     // number of the picture on the film
uniform float uBar;       // height of a letterbox bar
uniform vec3 uLeak;       // colour of the light leak
uniform float f[${FINISH.length}]; // strength, fade included
uniform vec4 fs[${FINISH.length}]; // three settings and the style
${PICTURE_UNIFORMS}
${indices(PICTURE)}
${indices(FINISH)}

float t;
vec2 q;
`;

const LENS = `
vec4 read(sampler2D from, vec2 at) {
  return texture(from, vec2(at.x, 1. - at.y));
}

// the colours part towards the corners, where a lens bends them differently; the middle stays as it is
vec4 fringed(vec2 u) {
  vec2 v = (u - .5) * vec2(uA, 1.);
  float r = dot(v, v) * 4. / (uA * uA + 1.);
  vec2 d = (u - .5) * pow(r, 1.4) * f[FRINGE] * .021;
  if (max(abs(d.x) * uA, abs(d.y)) < uPx * .1) return read(uImg, u);
  vec4 c = vec4(0.);
  vec3 weight = vec3(0.);
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 4. - 1.;
    vec3 w = max(vec3(1. - abs(k - .7) * 2.2, 1. - abs(k) * 2.2, 1. - abs(k + .7) * 2.2), 0.);
    vec4 s = read(uImg, u + d * k);
    c += vec4(s.rgb * w, s.a * w.g);
    weight += w;
  }
  return c / vec4(weight, weight.g);
}

// a veil of light over the sharp picture; shadows stay shadows
vec3 diffused(vec3 c, vec2 u) {
  vec4 b = read(uSoft, u);
  vec3 veil = b.rgb / max(b.a, .004);
  vec3 lit = 1. - (1. - min(c, 1.)) * (1. - veil * veil * .62);
  return mix(c, mix(lit, veil, .3), f[SOFT]);
}

// light is added less where it is bright already, so that nothing burns out
vec4 through(vec2 u) {
  vec4 c = f[FRINGE] > 0. ? fringed(u) : read(uImg, u);
  if (f[SOFT] > 0. && c.a > 0.) c.rgb = diffused(c.rgb / c.a, u) * c.a;
  if (f[BLOOM] > 0.) {
    vec3 light = read(uBright, u).rgb * f[BLOOM] * 2.7;
    light = light / (1. + .45 * light);
    // the same for all three colours, or a blue window would turn white
    float room = 1. - min(max(c.r, max(c.g, c.b)), 1.);
    c.rgb += light * mix(vec3(room), 1. - min(c.rgb, 1.), .3) * (1. - .4 * min(lum(c.rgb), 1.));
    c.a = max(c.a, lum(light) * .4);
  }
  return c;
}

// how much of the pixel there is to change: light over the map has no body of its own
float bodyOf(vec4 c) {
  return max(max(c.a, .004), max(c.r, max(c.g, c.b)));
}

// what the looks below read
vec3 img(vec2 at, float lod) {
  vec4 c = through(at);
  return c.rgb / bodyOf(c);
}
`;

const FILM = `
float blob(vec2 e, float height, vec2 size) {
  vec2 d = vec2(e.x + .06, e.y - height) / size;
  return exp(-dot(d, d));
}

// light that got into the camera at one edge: clouds of it, hot at the edge and redder further in, wander slowly
vec3 leakFrom(vec2 e, float seed) {
  float T = t * .07 + seed;
  e.x += .2 * (fb(vec2(e.y * 1.2 - T, e.x * .9 + T * .7)) - .5) + .1 * (e.y - .5) * sin(T * .8);
  float high = .5 + .38 * sin(T * 1.3 + seed);
  float other = .5 + .5 * sin(T * .9 + seed * 3.1);
  float veil = exp(-log(1. + exp(e.x * 14.)) * .19) * (.3 + .7 * ns(vec2(e.y * 1.4 + seed, T * 1.5)));
  float cloud = blob(e, high, vec2(.4, .42));
  float second = blob(e, other, vec2(.3, .28));
  float core = blob(e, high + .06 * sin(T * 2.1), vec2(.17, .25));
  float glint = .82 + .18 * sin(T * 3.1 + seed);
  vec3 deep = uLeak * uLeak * vec3(1., .8, .8);
  vec3 hot = mix(uLeak, vec3(1., .93, .8), .5);
  return (deep * (veil * .5 + second * .5) + uLeak * cloud * .55 + hot * core * .5) * glint;
}

void lightLeak(inout vec4 c, vec2 u) {
  float side = fs[LEAK].w;
  vec3 light = vec3(0.);
  if (side < .5 || side > 1.5) light += leakFrom(vec2(u.x * uA, u.y), 2.);
  if (side > .5) light += leakFrom(vec2((1. - u.x) * uA, u.y), 7.);
  light *= f[LEAK];
  c.rgb += light * (1. - min(c.rgb, 1.) * .85);
  c.a = max(c.a, lum(light) * .4);
}

// from -1 to 1, mostly near 0; every picture on the film has its own
float grainAt() {
  float size = max(mix(1., 3.4, fs[GRAIN].x) / 1080. / uPx, 1.);
  float turn = h1(vec2(uFrame, 7.)) * 6.2832;
  mat2 R = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec2 g = R * gl_FragCoord.xy / size + h2(vec2(uFrame, 3.)) * 700.;
  mat2 S = mat2(.8, .6, -.6, .8);
  float n = ns(g) + ns(S * g * 1.7 + 19.) * .8 + h1(gl_FragCoord.xy + uFrame * 5.) * .35;
  return (n - 1.075) / 1.075;
}

// strongest in the mid tones; over the map it lightens and darkens what lies below
void filmGrain(inout vec4 c) {
  float n = grainAt() * f[GRAIN] * .24;
  float l = min(lum(c.rgb) / bodyOf(c), 1.);
  float open = (1. - min(c.a, 1.)) * .55;
  c.rgb = max(c.rgb + n * (.16 + 2.6 * l * (1. - l) * (1.25 - .5 * l)) * c.a, 0.) + max(n, 0.) * open;
  c.a += abs(n) * open;
}

void letterbox(inout vec4 c) {
  float edge = min(U.y, 1. - U.y);
  c = mix(c, vec4(0., 0., 0., 1.), clamp((uBar - edge) / uPx + .5, 0., 1.) * f[BARS]);
}
`;

const MAIN = `
void main() {
  q = vec2(U.x * uA, U.y) * uZ;
  t = uT;
  vec2 u = U;
  if (p[PGLITCH] > 0.) glitchWarp(u);
  if (p[PCRT] > 0.) screenWarp(u);
  vec4 c = through(u);
  if (f[LEAK] > 0.) lightLeak(c, u);

  if (p[PFILM] + p[PGLITCH] + p[PCRT] > 0.) {
    float body = bodyOf(c);
    vec3 C = c.rgb / body;
    if (p[PGLITCH] > 0.) splitColors(C, u, 0.);
    if (p[PFILM] > 0.) oldFilm(C);
    if (p[PGLITCH] > 0.) glitchBlocks(C);
    if (p[PCRT] > 0.) oldScreen(C);
    c.rgb = C * body;
  }
  if (p[PVIG] > 0.) c = mix(c, vec4(pc[PVIG].rgb * pc[PVIG].a, 1.), vignetteShade());
  if (f[GRAIN] > 0.) filmGrain(c);
  if (f[BARS] > 0.) letterbox(c);
  // half a step of noise, or a soft light would show steps
  if (c.a > .003) c += (h1(gl_FragCoord.xy) - .5) / 255. * vec4(vec3(1.), step(c.a, .996));
  o = clamp(c, 0., 1.);
}`;

export const FINISH_FRAGMENT = [HEAD, NOISE, LENS, COVERING_WARPS, COVERING_LOOKS, FILM, MAIN].join("\n");
