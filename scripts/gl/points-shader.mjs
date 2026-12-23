/**
 * The shader that draws one kind of particle: many small quads, each finding its own place from its
 * number and the time, so nothing is stored between frames.
 *
 * Positions are in stage heights: x runs 0 to uA, y from 0 at the top to 1 at the bottom, and z is
 * how near a particle is, from 0 (far) to 1.
 */
import { PARTICLES } from "../fx-catalog.mjs";
import { indices } from "./shader-kit.mjs";
import { PATHS } from "./points-paths.mjs";
import { PAINT } from "./points-paint.mjs";

/** How many there are of each kind at full strength. */
export const PARTICLE_COUNT = { motes: 420, embers: 460, petals: 150, galaxy: 520, pixels: 420, shards: 120, fall: 190, burst: 620, orbit: 360 };

const HEAD = `#version 300 es
precision highp float;
precision highp int;

uniform int uK;      // which kind
uniform int uV;      // which style of it
uniform int uPass;   // 0 behind the cast, 1 in front of it
uniform bool uSplit; // true: far ones go behind the cast and near ones in front; false: all in one pass
uniform vec2 uO;     // the point they come from
uniform vec2 uX;     // the strip they come from: its middle and its width
uniform float uPt;   // 1 when they come from the point, 0 from the strip
uniform float uSz;   // size picked for this effect
uniform float uBig;  // extra size on small previews
uniform float uS;    // strength
uniform float uA, uIA;  // width / height of the area and of the picture
uniform float uT;       // seconds
uniform float uW, uWt;  // wind, and how far it has carried things
uniform vec3 uC;     // colour
uniform vec3 uF[6];  // faces to keep clear: x, y, radius

${indices(PARTICLES)}

float h(float i, float n) {
  vec3 q = fract(vec3(i, n, i + n) * vec3(.1031, .11369, .13787));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}
`;

const VERTEX_MAIN = `
in vec2 c;
out vec2 v;    // where in its own shape a pixel lies
out vec2 scr;  // where on the stage
flat out float sd; // number of the particle
flat out float bl; // how far out of focus
flat out float ra; // shape: length of its tail, or size of its pixel pattern
flat out vec3 cl;  // colour
flat out float al; // opacity
flat out float sh; // how it is turned to the light
`;

/** Each kind sets size, colour, opacity, focus and shape; the shared state is what they write to. */
const LOOKS = `
float r = .004;      // radius
float st = 0.;       // stretch along its path
float rot = 0.;
vec2 sq = vec2(1.);  // squash, as if turned in space

void motesLook(vec3 P, float L, float a, float b, float near, float far) {
  float ends = smoothstep(0., .1, L) * smoothstep(1., .9, L);
  float z = P.z;
  if (uV == 1) {
    // fireflies: fewer, all in focus, blinking slowly
    r = mix(.0028, .0052, a) * (.6 + z);
    al = step(b, .5) * 1.6 * ends * pow(.5 + .5 * sin(uT * (.7 + .8 * a) + b * 90.), 4.);
    return;
  }
  bl = near;
  r = mix(.0016, .0042, a * a) * (.6 + z);
  r = mix(r, .012 + .03 * a, near);
  al = mix(.95, .2, near) * (1. - .55 * far) * (.25 + .75 * pow(.5 + .5 * sin(uT * (.5 + a) + b * 30.), 2.));
  float beam = .45 + .9 * pow(.5 + .5 * sin((P.x + P.y * .6) * 5.5 + uT * .12), 2.);
  al *= beam;
  cl = mix(uC, mix(uC.brg, vec3(1.), .4), .22 * b);
  al *= ends;
}

void embersLook(float z, float L, float sp, float a, float b, float near) {
  bl = near * step(.6, b);
  if (uV == 2) {
    // ash: grey flakes, some still glowing
    r = mix(.0016, .0036, a) * (.7 + .7 * z) * (1. + bl * 3.);
    al = smoothstep(0., .08, L) * smoothstep(1., .85, L) * mix(.55, .2, bl);
    cl = mix(vec3(.6, .58, .56), uC * 1.6, step(.86, b) * (.5 + .5 * sin(uT * 3. + a * 40.)));
    return;
  }
  r = mix(.0014, .0044, a * a) * (.7 + .7 * z) * (1. - .55 * L);
  r = mix(r, .011 + .014 * a, bl);
  st = clamp(sp * 5., 0., 3.4) * (1. - bl);
  al = smoothstep(0., .06, L) * smoothstep(1., .55, L) * (.6 + .4 * sin(uT * (7. + 9. * a) + b * 40.)) * mix(1.25, .28, bl);
  // white hot, then the colour, then a dying red
  vec3 hot = mix(uC, vec3(1., .96, .82), .72);
  cl = mix(hot, uC, smoothstep(0., .3, L));
  cl = mix(cl, uC * vec3(.85, .34, .22), smoothstep(.4, .95, L));
}

void petalsLook(float i, float z, float L, float a, float b, float far) {
  r = mix(.011, .019, a) * (.5 + .95 * z);
  bl = smoothstep(.86, 1., z);
  r *= 1. + bl * .8;
  float w = L * (8. + 7. * h(i, 4.)) + h(i, 3.) * 6.3;
  rot = cos(w) * .9 + b * 6.3 + uT * .12;
  float f1 = uT * (.7 + a) + b * 9.;
  float f2 = uT * (.5 + .6 * b) + a * 9.;
  sq = vec2(max(.16, abs(cos(f1))), .55 + .45 * abs(cos(f2)));
  sh = .62 + .38 * cos(f1) * sign(cos(f2));
  al = smoothstep(0., .04, L) * smoothstep(1., .94, L) * mix(1., .62, bl) * mix(1., .75, far);
}

void galaxyLook(float a, float b) {
  float m = pow(a, 9.);
  r = .0009 + .0018 * a * a + .0042 * m;
  bl = m;
  al = (.3 + .7 * a) * (.62 + .38 * sin(uT * (.6 + 2. * b) + b * 50.));
  cl = b < .33 ? mix(vec3(1.), uC, .75)
    : b < .6 ? vec3(1., .9, .76)
    : b < .8 ? mix(uC.gbr, vec3(1.), .45)
    : vec3(1.);
}

// snaps to a grid of pixels; ra picks a 1, 3 or 5 pixel pattern
void pixelsLook(inout vec3 P) {
  float z = P.z;
  float px = uSz / 210.;
  if (uV > 1) ra = z < .3 ? 0. : 2.;
  else ra = z < .4 ? 0. : z < .78 ? 1. : 2.;
  r = px * (ra == 0. ? 1. : ra == 1. ? 3. : 5.) * .5 * (z > .93 ? 2. : 1.);
  P.xy = (floor(P.xy / px) + .5) * px;
  al = ra == 0. ? .6 : ra == 1. ? .85 : .96;
}

void shardsLook(float z, float L, float a, float b, float far) {
  r = mix(.012, .046, pow(a, 2.6)) * (.55 + .75 * z);
  bl = smoothstep(.84, 1., z);
  rot = uT * (.12 + .25 * b) * (a > .5 ? 1. : -1.) + b * 6.3;
  float f1 = uT * (.35 + .5 * a) + b * 9.;
  sq = vec2(max(.2, abs(cos(f1))), 1.);
  sh = f1;
  if (uV == 1) r *= 1.35;
  if (uV == 2) sq = vec2(max(.12, abs(cos(f1)) * .34), 1.35);
  al = mix(.95, .5, bl) * mix(1., .6, far) * smoothstep(0., .08, L) * smoothstep(1., .92, L);
}

void fallLook(float z, float L, float a, float b, float near, float far) {
  r = mix(.0011, .0026, a) * (.55 + z);
  bl = near * .8;
  r *= 1. + bl * 3.;
  ra = mix(38., 95., b) / (1. + bl * 2.2);
  al = mix(1., .3, bl) * mix(1., .4, far) * smoothstep(0., .1, L);
}

void burstLook(float L, float sp, float a, float b) {
  r = mix(.0012, .0036, a * a) * (.3 + 2. * L);
  bl = smoothstep(.75, 1., L) * step(.5, b);
  r *= 1. + bl * 2.;
  st = clamp(sp * 5.5, 0., 7.) * (1. - .7 * bl);
  if (uV == 2) st = min(st, 1.5);
  al = smoothstep(.02, .2, L) * smoothstep(1., .78, L) * mix(1.1, .28, bl);
  cl = mix(uC, vec3(1., .97, .88), .55 * b * (1. - L));
}

void orbitLook(float i, float z, float L, float sp, float a, float b) {
  r = mix(.0016, .0042, a * a) * (.55 + .8 * z);
  bl = smoothstep(.93, 1., z) * step(.6, a);
  r *= 1. + bl * 2.6;
  st = clamp(sp * 13., 0., 5.) * (1. - bl);
  al = (.35 + .65 * z) * mix(1., .35, bl) * (.55 + .45 * sin(uT * (.8 + a) + b * 20.));
  cl = mix(uC, b < .5 ? mix(uC.brg, vec3(1.), .35) : vec3(1.), .38 * h(i, 5.));
  if (uV == 2) {
    st = min(st, 1.6);
    al *= smoothstep(0., .15, L) * smoothstep(1., .8, L);
  }
}
`;

const PLACE = `
// the corner of the quad: turned and squashed, square, or stretched along the path
void placeCorner(vec2 at, vec2 V, float sp) {
  vec2 k = c * 2. - 1.;
  if (uK == PETALS || uK == SHARDS) {
    v = k * vec2(1.25 + bl * .5);
    vec2 off = v * sq * r;
    float sn = sin(rot);
    float cs = cos(rot);
    scr = at + mat2(cs, sn, -sn, cs) * off;
    return;
  }
  if (uK == PIXELS) {
    v = k;
    scr = at + k * r;
    return;
  }
  if (uK == GALAXY) {
    v = k * (bl > .02 ? 13. : 5.);
    scr = at + v * r;
    ra = st;
    return;
  }
  vec2 D = sp > .0005 ? normalize(V) : vec2(0., 1.);
  vec2 N = vec2(-D.y, D.x);
  if (uK == FALL) {
    v = vec2(k.x * 5., k.y);
    scr = at + N * v.x * r + D * (k.y - .92) * ra * r;
    return;
  }
  float pad = bl > .3 ? 1.3 : 5.;
  v = k * vec2(pad, pad + st);
  scr = at + N * v.x * r + D * v.y * r;
  ra = st;
}

// in front of the cast, faces stay clear
float clearOfFaces(vec2 at) {
  float keep = 1.;
  for (int n = 0; n < 6; n++) {
    if (uF[n].z <= 0.) continue;
    float away = length((at - uF[n].xy) * vec2(1.15, 1.));
    keep *= mix(.1, 1., smoothstep(uF[n].z * .75, uF[n].z * 1.45, away));
  }
  return keep;
}

void main() {
  float i = float(gl_InstanceID) + 1.;
  float L;
  float L0;
  vec3 P = pathOf(i, uT, L);
  vec3 Q = pathOf(i, uT - .03, L0);
  float z = P.z;
  float a = h(i, 7.);
  float b = h(i, 8.);
  vec2 V = P.xy - Q.xy;
  if (L0 > L) V = vec2(0., .001); // it has just started over
  float sp = length(V) / .03;
  sd = i;
  bl = 0.;
  ra = 1.;
  sh = 1.;
  al = 1.;
  cl = uC;
  float near = smoothstep(.72, 1., z);
  float far = smoothstep(.45, 0., z);

  if (uK == MOTES) motesLook(P, L, a, b, near, far);
  else if (uK == EMBERS) embersLook(z, L, sp, a, b, near);
  else if (uK == PETALS) petalsLook(i, z, L, a, b, far);
  else if (uK == GALAXY) galaxyLook(a, b);
  else if (uK == PIXELS) pixelsLook(P);
  else if (uK == SHARDS) shardsLook(z, L, a, b, far);
  else if (uK == FALL) fallLook(z, L, a, b, near, far);
  else if (uK == BURST) burstLook(L, sp, a, b);
  else orbitLook(i, z, L, sp, a, b);

  r *= uBig * (uK == PIXELS ? 1. : uSz);
  placeCorner(P.xy, V, sp);
  if (uPass == 1) al *= clearOfFaces(P.xy);
  if (uSplit && (uPass == 1) != (z > .6)) al = 0.;
  gl_Position = al <= .002 ? vec4(2., 2., 0., 1.) : vec4(scr.x / uA * 2. - 1., 1. - scr.y * 2., 0., 1.);
  al *= uS;
}`;

export const POINTS_VERTEX = [HEAD, VERTEX_MAIN, PATHS, LOOKS, PLACE].join("\n");
export const POINTS_FRAGMENT = [HEAD, PAINT].join("\n");
