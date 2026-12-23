/**
 * The shader that draws the backdrop with its picture effects, and the weather that needs no
 * particles. It runs twice: pass 0 behind the cast, pass 1 in front of it (weather only).
 *
 * U runs 0-1 over the area. q is the same in stage heights, so shapes keep their proportions. u is
 * the point of the picture this pixel shows, after the effects that bend the picture have moved it.
 */
import { PICTURE, WEATHER, AIR } from "../fx-catalog.mjs";
import { NOISE, indices } from "./shader-kit.mjs";
import { PICTURE_WARPS, PICTURE_LOOKS, COVERING_WARPS, COVERING_LOOKS } from "./picture-effects.mjs";

/** What the effects read, by PICTURE. */
export const PICTURE_UNIFORMS = `
uniform float p[${PICTURE.length}];  // strength, fade included
uniform float pf[${PICTURE.length}]; // the fade alone
uniform vec4 ps[${PICTURE.length}];  // three settings and the style
uniform vec4 pc[${PICTURE.length}];  // colour, and how much of it
uniform vec3 po[${PICTURE.length}];  // where it is centred, and how much it is
`;

const HEAD = `#version 300 es
precision highp float;
in vec2 U;
out vec4 o;

uniform sampler2D uImg;
uniform bool uPic;       // false: there is no picture, only the air is drawn
uniform float uA, uIA;   // width / height of the area and of the picture
uniform float uZ;        // zoom, below 1 on small previews
uniform float uT;        // seconds
uniform float uW, uWt;   // wind, and how far it has carried things
uniform float uFa;       // opacity of the whole layer
uniform int uPass;

// picture effects
${PICTURE_UNIFORMS}
uniform vec3 uCA;        // brightness, saturation, contrast
uniform vec3 uTint;      // colour of the tint
uniform float uTa;       // and how much of it

// air effects
uniform float a[${AIR.length}];  // strength
uniform float b[${AIR.length}];  // fade
uniform vec3 k[${AIR.length}];   // colour
uniform vec4 ws[${WEATHER.length}]; // three settings of each weather
uniform vec2 uMb;        // where a burst comes from
`;

const INDICES = `
${indices(PICTURE)}
${indices(AIR)}
${indices(WEATHER, "W_")}
`;

const SHARED = `
float t;
vec2 q;
vec4 acc = vec4(0.); // what has been painted so far, premultiplied

vec3 img(vec2 at, float lod) {
  vec2 s = uA > uIA ? vec2(1., uIA / uA) : vec2(uA / uIA, 1.);
  return textureLod(uImg, (at - .5) * s + .5, lod).rgb;
}

// paint over what is there
void lay(vec3 c, float al) {
  acc = vec4(c * al, al) + acc * (1. - al);
}

// add light to what is there
void glow(vec3 c) {
  acc.rgb += c * (1. - acc.rgb * .6);
  acc.a = max(acc.a, lum(c) * .4);
}
`;

const AIR_LAYERS = `
// two layers of cloud drifting with the wind, thicker towards the floor
void fog(float near) {
  vec4 set = ws[W_FOG];
  vec2 f = q * vec2(1.25, 2.5) + vec2(-uWt * .07 - .015 * set.x, sin(set.x * .05) * .3) + near * 7.;
  float n = fb(f + fb(f * 1.7 + set.x * .03) * .9);
  float dn = smoothstep(.3, .92, n) * mix(mix(.0, .56, set.y), 1.05, smoothstep(mix(.55, -.35, set.y), 1., U.y));
  lay(k[FOG] * (.82 + .25 * n), clamp(dn * a[FOG] * b[FOG] * mix(.95, .62, near), 0., .94));
}

// shafts of light from a point above the picture
void rays(float near) {
  vec4 set = ws[W_RAYS];
  vec2 s = vec2(mix(-.25, .57, set.x) * uA, -.32) * uZ;
  vec2 v = q - s;
  float an = atan(v.x, v.y);
  float r = length(v);
  float bm = pow(ns(vec2(an * 13., set.y * .11)) * .62 + ns(vec2(an * 31. + 4., set.y * .17)) * .38, 2.4);
  float side = smoothstep(-.35, .15, an * (set.x > .8 ? -1. : 1.) + mix(.25, .9, smoothstep(.45, .8, set.x)));
  glow(k[RAYS] * bm * a[RAYS] * b[RAYS] * (1. - smoothstep(.35, 1.75, r / uZ)) * mix(1.25, .42, near) * side);
}

// four sheets of streaks, slanted by the wind
void rain() {
  vec4 set = ws[W_RAIN];
  float tk = .16 * float(uPass) + .3;
  for (int i = 0; i < 4; i++) {
    float z = ((uPass == 1 ? .75 : 1.5) + float(i) * .42) * exp2((.5 - set.y) * 2.4);
    vec2 r = q;
    r.x -= r.y * uW * .24;
    vec2 g = vec2(r.x * 34. * z, r.y * 1.25 * z - set.x * (3.6 + .5 * float(i)));
    float c = floor(g.x);
    g.y += h1(vec2(c, float(i) + 3.)) * 17.;
    vec2 id = vec2(c, floor(g.y));
    vec2 f = fract(g);
    float dn = mix(.015, .85, pow(a[RAIN], 1.4));
    float on = smoothstep(1. - dn, 1. - dn * .94, h1(id + float(i) * 9.));
    float x = abs(f.x - .5);
    float l = smoothstep(.16, .02, x) * smoothstep(0., .5, f.y) * smoothstep(1., .93, f.y);
    glow(vec3(.72, .82, .95) * l * on * tk * .72 * b[RAIN] / sqrt(z));
  }
  // heavy rain greys the distance
  if (uPass == 0) lay(vec3(.45, .53, .62), .3 * a[RAIN] * a[RAIN] * b[RAIN]);
}

// six sheets of flakes, the nearest ones out of focus
void snow() {
  vec4 set = ws[W_SNOW];
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float z = ((uPass == 1 ? 2.6 : 6.2) + fi * 1.5) * exp2((.5 - set.y) * 2.);
    vec2 g = vec2(
      q.x * z - uWt * .55 + sin(set.x * .55 + q.y * 3. + fi * 2.) * .28 + fi * 3.7,
      q.y * z - set.x * (.62 + .05 * fi)
    );
    vec2 id = floor(g);
    vec2 j = h2(id + fi * 13.);
    vec2 f = fract(g) - .5 - (j - .5) * .62;
    float rd = .035 + .06 * j.x;
    float dn = mix(.02, .95, a[SNOW]);
    float on = smoothstep(1. - dn, 1. - dn * .94, h1(id + 5. + fi));
    float flake = smoothstep(rd, rd * (uPass == 1 && i < 2 ? .1 : .45), length(f));
    lay(vec3(.93, .96, 1.), flake * on * b[SNOW] * (uPass == 1 ? .85 : .75));
  }
}

// the light some particle effects throw on the picture; the particles themselves come from points-shader.mjs
void emberLight() {
  glow(k[EMBERS] * a[EMBERS] * b[EMBERS] * smoothstep(.55, 1.15, U.y) * (.3 + .16 * ns(vec2(U.x * 5., t * .8))));
}

void galaxyClouds() {
  vec2 mid = vec2(uA * .42, .5) * uZ;
  vec2 g = (q - mid) * 1.3 + t * .008;
  float n = fb(g * 1.5 + fb(g * 2.6 + 4.) * 1.4);
  float m = fb(g * 2.1 + 40. + n);
  float v = smoothstep(.42, .95, n) * a[GALAXY];
  v *= b[GALAXY];
  glow(k[GALAXY] * v * .5 + k[GALAXY].gbr * smoothstep(.5, .95, m) * v * .42 + vec3(.5, .25, .6) * pow(v, 3.) * .5);
}

void burstLight() {
  vec2 v = (q - uMb * uZ) / uZ;
  float r = length(v);
  float an = atan(v.y, v.x);
  float streaks = .35 + ns(vec2(an * 5., t * .35)) * ns(vec2(an * 13., -t * .22)) * 2.2;
  glow(k[BURST] * a[BURST] * b[BURST] * (exp(-r * 9.) * .7 + exp(-r * 2.6) * .22 * streaks));
}
`;

const MAIN = `
void paintPicture() {
  vec2 u = U;
  if (p[PDRIFT] > 0.) drift(u);
  if (p[PWATER] > 0.) waterWarp(u);
  if (p[PRIPPLE] > 0.) rippleWarp(u);
  if (p[PGLASS] > 0.) glassWarp(u);
  if (p[PGLITCH] > 0.) glitchWarp(u);
  if (p[PCRT] > 0.) screenWarp(u);

  float frost = p[PGLASS] * ps[PGLASS].y * 5.5;
  float bl = max(p[PBLUR] * 3.4, frost);
  vec3 C = p[PBLUR] > 0. ? blurred(u, frost) : img(u, frost);
  if (p[PGLITCH] > 0.) splitColors(C, u, frost);

  // looks drawn on a grid: one colour is read for each cell, then the cell is drawn its own way
  if (p[PPIX] > 0.) pixelate(C, u, bl);
  if (p[PDITH] > 0.) dither(C, u, bl);
  if (p[PPRINT] > 0.) newsprint(C, u, bl);
  if (p[PASCII] > 0.) letters(C, u, bl);

  // light and shade of the effects that bent the picture
  if (p[PWATER] > 0.) waterShine(C);
  if (p[PRIPPLE] > 0.) C += (vec3(.75, .9, 1.) * max(rp, 0.) * .22 - max(-rp, 0.) * .1) * p[PRIPPLE];
  if (p[PGLASS] > 0.) C *= 1. + (.2 * rib + .22 * smoothstep(.36, .5, rib) - .3 * smoothstep(-.4, -.5, rib)) * pf[PGLASS];

  if (p[PCOL] > 0.) adjustColor(C);
  if (p[PBW] > 0.) blackAndWhite(C);
  if (p[PFILM] > 0.) oldFilm(C);
  if (p[PGLITCH] > 0.) glitchBlocks(C);
  if (p[PCRT] > 0.) oldScreen(C);
  if (p[PVIG] > 0.) C = mix(C, pc[PVIG].rgb * pc[PVIG].a, vignetteShade());
  acc = vec4(C, 1.);
}

void main() {
  q = vec2(U.x * uA, U.y) * uZ;
  t = uT;
  if (uPass == 0 && uPic) paintPicture();
  float near = float(uPass);
  if (a[FOG] > 0.) fog(near);
  if (a[RAYS] > 0.) rays(near);
  if (a[RAIN] > 0.) rain();
  if (a[SNOW] > 0.) snow();
  if (a[EMBERS] > 0. && uPass == 0) emberLight();
  if (a[GALAXY] > 0.) galaxyClouds();
  if (a[BURST] > 0.) burstLight();
  o = vec4(min(acc.rgb, vec3(1.)), uPass == 0 && uPic ? 1. : acc.a) * uFa;
}`;

export const PICTURE_FRAGMENT = [HEAD, INDICES, NOISE, SHARED, PICTURE_WARPS, COVERING_WARPS, PICTURE_LOOKS, COVERING_LOOKS, AIR_LAYERS, MAIN].join("\n");
