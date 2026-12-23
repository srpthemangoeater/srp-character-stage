/**
 * The shader for the rain that hits a character, and for the drops that fall off them. It needs no data but
 * the outline of the drawing: every drop looks for the place where it meets it in the vertex shader.
 *
 * Drops come down along the wind, so the parts that face up get most of them, and what is under
 * something stays dry. Each one is a few quads: the drop itself, the spray it bursts into, and droplets that jump
 * off and fall back. Lengths are in figure heights, times in seconds.
 */
import { NOISE } from "./shader-kit.mjs";
import { MARGIN } from "./figure-shader.mjs";

/** Quads for each drop that hits: the drop, its burst, and the droplets. */
export const SPLASH_PARTS = 14;
/** Drops that can hit at the same time for each figure height of width, and how many can hang from the edges. */
export const SPLASHES = 150;
export const DRIPS = 22;

export const SPLASH_VERTEX = `#version 300 es
precision highp float;
in vec2 c;
uniform vec2 uView;  // the stage, in pixels
uniform vec4 uBox;   // where the feet stand (x, y), and the width and height of the art
uniform float uAsp, uFlip;
uniform sampler2D uSdf;
uniform float uT;    // the clock of the splashes, in seconds
uniform float uSeed;
uniform vec4 uRain;  // how many drops hit (0-1), how strongly they show, slant to the right, size
uniform float uDrip; // how many drops hang from the edges (0-1)
uniform float uPx;   // one canvas pixel in figure heights
uniform int uDrops;  // instances before the drips begin
out vec2 Q;          // -1 to 1 over the shape, a little more over the quad
flat out int kind;   // 0 a drop or droplet, 1 the spray of a burst
flat out vec4 look;  // how much of it there is; for spray: how far it is open, and two random numbers;
                     // for a drop: whether it hangs, and how many times as long as wide it is
${NOISE}
const vec2 MARGIN = vec2(${MARGIN.side}, ${MARGIN.top});
const float OUTLINE_HEIGHT = ${MARGIN.height};
const float PAD = 1.25;
const float GRAVITY = 2.6;

float sd(vec2 p) {
  vec2 size = vec2(uAsp + 2. * MARGIN.x, OUTLINE_HEIGHT);
  vec2 u = (p + MARGIN) / size;
  vec2 within = clamp(u, .002, .998);
  return textureLod(uSdf, within, 0.).r + length((u - within) * size);
}

vec2 slope(vec2 p) {
  vec2 e = vec2(.012, 0.);
  vec2 n = vec2(sd(p + e) - sd(p - e), sd(p + e.yx) - sd(p - e.yx));
  return n / max(length(n), 1e-5);
}

float r1(float slot, float turn, float n) {
  return h1(vec2(slot * 1.37 + n * 17.3 + uSeed * 31., turn * 3.1 + n * 5.7));
}

// a quad round p, as long as it is in the direction "along"
void place(vec2 p, vec2 along, vec2 halfSize) {
  Q = (c * 2. - 1.) * PAD;
  vec2 at = p + along * Q.y * halfSize.y + vec2(along.y, -along.x) * Q.x * halfSize.x;
  vec2 s = uBox.xy + vec2((at.x / uAsp - .5) * uFlip * uBox.z, (at.y - 1.) * uBox.w);
  gl_Position = vec4(s.x / uView.x * 2. - 1., 1. - s.y / uView.y * 2., 0., 1.);
}

// a drop of radius r that flies with v: longer the faster it is, but no longer than it has flown; one smaller than a pixel gets fainter instead
void flying(vec2 p, vec2 v, float r, float alpha, float flown) {
  float w = max(r, .85 * uPx);
  float trail = min(min(length(v) * .03, w * 12.), flown);
  kind = 0;
  look = vec4(alpha * min(1., r / w * r / w + .15), 0., 1. + trail * .5 / w, 0.);
  place(p - normalize(v + 1e-5) * trail * .5, normalize(v + vec2(0., 1e-5)), vec2(w, w + trail * .5));
}

void hide() {
  Q = vec2(0.);
  kind = 0;
  look = vec4(0.);
  gl_Position = vec4(2., 2., 2., 1.);
}

void splash(float slot, int part) {
  float period = .55 + .6 * r1(slot, 0., 1.);
  float T = uT / period + r1(slot, 0., 2.) * 9.;
  float turn = floor(T);
  float age = fract(T) * period;
  float here = r1(slot, turn, 3.);
  float on = smoothstep(here * .92, here * .92 + .08, uRain.x) * uRain.y;
  if (on <= 0. || age > .46) return;

  // the way down, to where the drop meets the outline
  vec2 way = normalize(vec2(uRain.z, 1.));
  vec2 p = vec2((r1(slot, turn, 4.) * 1.1 - .05) * uAsp - uRain.z * .4, -.2);
  bool met = false;
  for (int i = 0; i < 26; i++) {
    float d = sd(p);
    if (d < .0015) {
      met = true;
      break;
    }
    p += way * max(d, .002);
    if (p.y > .97) break;
  }
  if (!met) return;
  vec2 n = slope(p);
  // hair and shoulders are round: some drops land a little in front of the edge, but none in the face
  float deep = r1(slot, turn, 5.);
  vec2 inner = p + way * .06 * pow(deep, 2.2);
  if (length(inner - vec2(uAsp * .5, .2)) > .12 && sd(inner) < 0.) p = inner;

  float big = .65 + .75 * pow(r1(slot, turn, 6.), 2.);
  float size = big * uRain.w;
  const float FALL = .07;
  if (part == 0) {
    // the drop on its last bit of the way
    if (age > FALL) return;
    vec2 v = way * 3.6;
    flying(p - v * (FALL - age), v, .0012 * size, .6 * on, 1.);
    return;
  }
  age -= FALL;
  if (age < 0.) return;
  vec2 up = normalize(n + vec2(0., -.9));
  if (part == 1) {
    float open = age / (.15 * (.8 + .4 * big));
    if (open >= 1.) return;
    kind = 1;
    look = vec4(on * (1. - open) * min(1., .5 + open * 5.), open, r1(slot, turn, 7.), r1(slot, turn, 8.));
    float reach = max(.03 * size * (.3 + .7 * sqrt(open)), 3. * uPx);
    place(p + up * reach * .5, up, vec2(reach, reach * .6));
    return;
  }
  float k = float(part) * 11. + 20.;
  if (r1(slot, turn, k) > .25 + .55 * big) return;
  float side = r1(slot, turn, k + 1.) * 2. - 1.;
  float push = .12 + .42 * pow(r1(slot, turn, k + 2.), 1.6);
  vec2 v = (up * (1. - .35 * abs(side)) + vec2(-up.y, up.x) * side * .8) * push * (.6 + .5 * big) + vec2(uRain.z * .35, 0.);
  float life = .2 + .19 * r1(slot, turn, k + 3.);
  if (age > life) return;
  vec2 at = p + v * age + vec2(uRain.z * .5, GRAVITY * .5) * age * age;
  vec2 speed = v + vec2(uRain.z, GRAVITY) * age;
  float r = .0019 * size * (.4 + .8 * pow(r1(slot, turn, k + 4.), 1.5));
  flying(at, speed, r, on * smoothstep(life, life * .6, age) * smoothstep(0., .04, age), length(at - p));
}

// a drop that gathers at a low edge, a sleeve, a hem, the tip of a lock of hair, and lets go
void drip(float slot) {
  float period = 1.5 + 2.6 * r1(slot, 0., 41.);
  float T = uT / period + r1(slot, 0., 42.) * 9.;
  float turn = floor(T);
  float age = fract(T) * period;
  float here = r1(slot, turn, 43.);
  float on = smoothstep(here * .9, here * .9 + .1, uDrip);
  if (on <= 0.) return;
  // down from somewhere inside to the next edge; what ends at the feet is tried again elsewhere
  vec2 p;
  bool met = false;
  for (int n = 0; n < 5 && !met; n++) {
    float k = 44. + float(n) * 2.;
    p = vec2(uAsp * (.04 + .92 * r1(slot, turn, k)), .2 + .6 * r1(slot, turn, k + 1.));
    if (sd(p) > 0. || length(p - vec2(uAsp * .5, .2)) < .13) continue;
    for (int i = 0; i < 20; i++) {
      float d = -sd(p);
      if (d < .001) {
        met = p.y < .93;
        break;
      }
      p.y += max(d, .002);
    }
  }
  if (!met) return;
  // along the edge to its lowest point
  for (int i = 0; i < 8; i++) {
    vec2 n = slope(p);
    vec2 along = vec2(-n.y, n.x);
    along *= sign(along.y + 1e-5);
    p += along * .009 * smoothstep(.03, .3, along.y);
    p -= n * sd(p);
  }
  if (slope(p).y < .35) return;

  float hang = period * .5;
  float r = .0029 * (.6 + .6 * r1(slot, turn, 60.)) * uRain.w;
  float grown = smoothstep(0., hang, age);
  if (age < hang) {
    float w = max(r * (.35 + .65 * grown), .7 * uPx);
    kind = 0;
    look = vec4(on * grown * min(1., r / w), 1., 1., 0.);
    place(p + vec2(0., w * .8), vec2(0., 1.), vec2(w * .85, w * (1.1 + .5 * grown * grown)));
    return;
  }
  age -= hang;
  vec2 v = vec2(uRain.z * .4 * min(age * 2., 1.), GRAVITY * age);
  vec2 at = p + vec2(uRain.z * .3 * age * age, r + GRAVITY * .5 * age * age);
  flying(at, v + vec2(0., .02), r * .8, on * smoothstep(1.06, .98, at.y), length(at - p));
}

void main() {
  hide(); // unless there is something to show
  if (gl_InstanceID >= uDrops) drip(float(gl_InstanceID - uDrops));
  else splash(float(gl_InstanceID / ${SPLASH_PARTS}), gl_InstanceID % ${SPLASH_PARTS});
}`;

export const SPLASH_FRAGMENT = `#version 300 es
precision highp float;
in vec2 Q;
flat in int kind;
flat in vec4 look;
uniform float uThere; // how much of the character there is
uniform vec3 uGlow; // the light that falls on the water
uniform float uFlip;
out vec4 o;
${NOISE}
// spray that opens like a fan: uneven rays that are thickest where they come from, and a breath of mist
float spray() {
  vec2 q = vec2(Q.x, .5 - Q.y * .6);
  float r = length(q);
  float an = atan(q.x, q.y);
  float rays = ns(vec2(an * 5.5 + look.z * 40., look.w * 9.)) * .65 + ns(vec2(an * 13. + look.w * 40., look.z * 9.)) * .35;
  float tall = mix(.35, 1., ns(vec2(an * 3.2 + look.w * 70., 3.)));
  float from = look.y * .55;
  float ray = smoothstep(.4, 1., rays) * smoothstep(tall, tall * .2, r) * smoothstep(from - .5, from + .1, r) * .5;
  float mist = exp(-r * r * 6.) * .4 * (1. - look.y) * (.5 + rays);
  vec2 edge = smoothstep(1., .75, abs(Q));
  return (ray + mist) * edge.x * edge.y;
}

void main() {
  float m;
  float bright;
  if (kind == 1) {
    m = spray() * look.x;
    bright = .95;
  } else {
    // round in front, thinner towards the end of its way
    float back = clamp(.5 - Q.y * .5, 0., 1.) * step(1.001, look.z);
    float l = length(vec2(Q.x / (1. - .65 * back), max(0., abs(Q.y) * look.z - look.z + 1.)));
    // thin at its edge, with light in the middle
    float core = look.y > 0. ? .8 : mix(.38, 1., smoothstep(.75, .1, l));
    m = smoothstep(1., .75, l) * core * look.x;
    // a drop that hangs shows its shape: darker above, a point of light, bright below
    vec2 s = Q - vec2(-.3 * uFlip, -.25);
    bright = look.y > 0. ? .42 + .75 * smoothstep(.4, .12, length(s)) + .35 * smoothstep(.1, .8, Q.y) : .9;
  }
  m *= uThere;
  o = vec4(min(uGlow * bright, vec3(1.)), .8) * m;
}`;
