/**
 * A wet window: what is already drawn is copied, then seen through steam, standing drops, and drops
 * that run down and wipe a path. U runs 0-1 over the area, q is the same in stage heights.
 */
import { NOISE } from "./shader-kit.mjs";

const HEAD = `#version 300 es
precision highp float;
in vec2 U;
out vec4 o;

uniform sampler2D uImg; // a copy of the canvas, with mipmaps
uniform float uA;       // width / height
uniform float uT;       // seconds
uniform float uG;       // how much of the glass is there (its fade)
uniform float uFog;     // steam
uniform float uAmt;     // how hard it rains
uniform float uPx;      // one pixel in stage heights
uniform bool uFr;       // the glass is in front of the cast: keep faces clear
uniform vec3 uF[6];     // faces: x, y, radius
`;

const DROPS = `
vec2 nrm = vec2(0.); // where in its drop a pixel lies, which is how the drop bends the view
float wet = 0.;      // coverage by drops
float wipe = 0.;     // steam wiped away by a drop that ran past
float shine = 0.;

vec3 see(vec2 u, float lod) {
  u = clamp(u, .001, .999);
  return textureLod(uImg, vec2(u.x, 1. - u.y), lod).rgb;
}

// one drop of radius r; d is the way from its middle, k how much of it is there
void drop(vec2 d, float r, float k) {
  float l = length(d) / r;
  if (l > 1.15 || k <= 0.) return;
  float m = smoothstep(1.05, .8, l) * k;
  if (m > wet) {
    nrm = d / r;
    wet = m;
  }
  vec2 s = d / r - vec2(-.34, -.42);
  shine = max(shine, m * smoothstep(.26, .05, length(s)));
}

// drops that stay a while, then dry; s: how small they are, den: how many
void standing(vec2 q, float s, float den) {
  vec2 g = q * s;
  vec2 id = floor(g);
  for (int y = 0; y < 2; y++) {
    for (int x = 0; x < 2; x++) {
      vec2 c = id + vec2(x, y) - step(fract(g), vec2(.5));
      float a = h1(c + s);
      float T = uT * (.035 + .05 * h1(c + 3.)) + a;
      float n = floor(T);
      float f = fract(T);
      vec2 j = vec2(h1(c + n * 7. + 1.), h1(c + n * 5. + 2.));
      float r = (.07 + .2 * pow(h1(c + n + 9.), 3.)) * smoothstep(0., .08, f);
      vec2 d = g - c - .25 - j * .5;
      d.x *= 1.08 + .12 * sin(d.y * 20. + a * 9.);
      drop(d / s, r / s, step(1. - den, h1(c + n * 3. + 5.)) * smoothstep(1., .8, f));
    }
  }
}

// drops that run: they stick, slip, stick again, and leave small ones behind; o keeps two layers apart
void running(vec2 q, float s, float den, float o) {
  vec2 g = q * vec2(s, s * .16);
  float col = floor(g.x);
  g.y += h1(vec2(col, o)) * 9.;
  vec2 id = vec2(col, floor(g.y));
  float a = h1(id + o);
  float T = uT * (.05 + .07 * h1(id + 4.)) + a;
  float n = floor(T);
  float f = fract(T);
  float b = h1(id + n * 3. + 8.);
  if (h1(id + n * 11. + o) > den) return;

  float y = .06 + .24 * smoothstep(.06, .2, f) + .3 * smoothstep(.34, .5, f) + .34 * smoothstep(.66, .92, f);
  float k = smoothstep(0., .05, f) * smoothstep(1., .95, f);
  vec2 p = vec2(fract(g.x), fract(g.y));
  float wob = .1 * sin(p.y * 13. + b * 40.) + .05 * sin(p.y * 31. + a * 20.);
  float cx = .5 + (b - .5) * .4 + wob;
  float asp = 1. / .16;
  float r = .11 + .07 * a;
  vec2 d = vec2(p.x - cx, (p.y - y) * asp);

  // the path it wiped
  float up = step(p.y, y) * smoothstep(.02, .06, p.y);
  float w = r * (.55 + .35 * smoothstep(y - .3, y, p.y));
  wipe = max(wipe, smoothstep(w, w * .55, abs(p.x - cx)) * up * k * mix(.35, 1., smoothstep(y - .75, y, p.y)));

  // small drops left on that path
  float bs = 24.;
  float bi = floor(p.y * bs);
  float by = (bi + .5) / bs;
  if (h1(vec2(bi, a * 50.)) > .55) {
    vec2 e = vec2(p.x - cx - (h1(vec2(bi, b * 30.)) - .5) * .08, (p.y - by) * asp);
    drop(e / s, r * (.2 + .3 * h1(vec2(bi, 3. + a))) / s, up * k * smoothstep(y - .7, y - .1, p.y));
  }

  d.y *= d.y < 0. ? .72 : 1.1;
  drop(d / s, r / s, k);
}
`;

const MAIN = `
float clearOfFaces(vec2 q) {
  float clr = 0.;
  if (!uFr) return clr;
  for (int n = 0; n < 6; n++) {
    if (uF[n].z <= 0.) continue;
    float away = length((q - uF[n].xy) * vec2(1.1, 1.));
    clr = max(clr, smoothstep(uF[n].z * 2.3, uF[n].z * .9, away));
  }
  return clr;
}

// the view through steam: blurred, paler and greyer
vec3 steamed() {
  vec3 f = vec3(0.);
  float R = .004 + .022 * uFog;
  float lod = max(log2(R / uPx) - 1.2, 0.);
  float turn = h1(gl_FragCoord.xy) * .6;
  for (int i = 0; i < 20; i++) {
    float k = sqrt((float(i) + .5) / 20.);
    float an = float(i) * 2.39996 + turn;
    f += see(U + R * k * vec2(cos(an) / uA, sin(an)), lod);
  }
  f /= 20.;
  return mix(f, vec3(dot(f, vec3(.33))) * .7 + vec3(.2, .23, .25), .3 * uFog);
}

// the view through a drop: bent, dark at the rim, with a highlight
vec3 throughDrop() {
  float l = length(nrm);
  vec3 d = see(U - vec2(nrm.x / uA, nrm.y) * (.035 + .05 * l * l), .5);
  d = d * (1.08 - .5 * smoothstep(.55, 1.05, l) * (nrm.y < 0. ? 1. : .35)) + .1 * smoothstep(.45, 1., l) * max(nrm.y, 0.);
  d += shine * .5;
  return d;
}

void main() {
  vec2 q = vec2(U.x * uA, U.y);
  standing(q, 34., .25 + .4 * uAmt);
  standing(q + 3.1, 17., .1 + .3 * uAmt);
  running(q, 9., .12 + .5 * uAmt, 1.);
  running(q + vec2(.37, .2), 5.5, .06 + .4 * uAmt, 5.);

  float clr = clearOfFaces(q);
  float steam = uFog * (1. - .8 * clr) * (.72 + .28 * ns(q * 3. + 4.)) * (.75 + .25 * smoothstep(0., .8, U.y));
  steam *= 1. - wipe * .92;
  steam = clamp(steam * 1.6, 0., 1.);
  vec3 c = see(U, 0.);
  if (steam > 0.) c = mix(c, steamed(), steam);
  if (wet > 0.) c = mix(c, throughDrop(), wet * (1. - .7 * clr));
  o = vec4(c, 1.) * uG;
}`;

export const GLASS_FRAGMENT = [HEAD, NOISE, DROPS, MAIN].join("\n");
