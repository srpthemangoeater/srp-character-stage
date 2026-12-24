/**
 * The shader that draws one character. Everything is one quad, larger than the art where light, bolts and
 * dust need room around it (see figure-room.mjs), and every effect is a switch.
 *
 * Coordinates: P and S are in figure heights. x runs 0 to `asp` over the art, y from 0 at the top of
 * the art to 1 at its feet. P is the pixel itself; S is the point of the drawing it shows, after the
 * effects that bend the drawing have moved it.
 */
import { ACTOR_FX } from "../fx-catalog.mjs";
import { NOISE, indices } from "./shader-kit.mjs";
import { WARPS, EXITS } from "./figure-warps.mjs";
import { SURFACES, AURAS } from "./figure-effects.mjs";
import { LIGHTS } from "./figure-light.mjs";
import { WATER } from "./figure-water.mjs";

/** The ways a figure can dissolve, in the order the shader numbers them. */
export const EXIT_KINDS = ["fade", "decay", "dust", "shred", "glitch"];

/** What the outline texture covers, in figure heights: left and right of the art, above it, and its full height. */
export const MARGIN = { side: 0.42, top: 0.3, height: 1.34 };
/** How far the figure's shape is blurred, as Gaussian sigmas in figure heights; one channel of a texture each. */
export const SOFTNESS = [0.008, 0.02, 0.05, 0.125];
const MARGIN_GLSL = `
const vec2 MARGIN = vec2(${MARGIN.side}, ${MARGIN.top});
const float OUTLINE_HEIGHT = ${MARGIN.height};
`;

export const FIGURE_VERTEX = `#version 300 es
in vec2 c;
uniform vec2 uView; // the stage, in pixels
uniform vec4 uBox;  // where the feet stand (x, y), and the width and height of the art
uniform vec4 uRoom; // around the art, in figure heights: left, above, right, below
uniform float uAsp, uFlip;
out vec2 P;

void main() {
  P = mix(-uRoom.xy, vec2(uAsp, 1.) + uRoom.zw, c);
  vec2 s = uBox.xy + vec2((P.x / uAsp - .5) * uFlip * uBox.z, (P.y - 1.) * uBox.w);
  gl_Position = vec4(s.x / uView.x * 2. - 1., 1. - s.y / uView.y * 2., 0., 1.);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 P;
out vec4 o;

uniform sampler2D uArt;  // the picture, premultiplied, with mipmaps
uniform sampler2D uSdf;  // distance to its outline in figure heights, negative inside
uniform sampler2D uSoft; // its shape, blurred by each SOFTNESS
uniform float uAsp;      // width of the art / its height
uniform float uT, uSeed; // seconds; a number that keeps two figures from moving alike
uniform float uDim, uOp; // brightness and opacity of the whole figure
uniform float f[${ACTOR_FX.length}]; // strength of each effect
uniform vec3 uCol;       // the character's effect colour
uniform vec4 uGr;        // grading colour and its strength
uniform vec3 uRim;       // average rim light, for the edge of a silhouette
uniform vec3 uRL, uRR;   // rim light from the left and from the right
uniform float uRB;       // rim blur
uniform vec3 uBC;        // backlight colour
uniform float uBk;       // backlight strength
uniform float uRays;     // how much of its glow is beams
uniform int uExit;       // how it dissolves, and
uniform float uProg;     // how far it is gone (0-1)
uniform vec4 uXC;        // colour of the dissolve; w is 0 when it has none of its own
uniform float uDir;      // where dust blows: -1 left, 0 up, 1 right
uniform int uPass;       // 0: what lies behind every figure. 1: the figures
`;

const INDICES = `
${indices(ACTOR_FX)}
${indices(EXIT_KINDS, "EXIT_")}
`;

/** Values the effects hand to each other on the way through main(). */
const SHARED = `
float t, asp;
vec2 S;
float d;        // distance to the outline at S
vec2 nr;        // direction out of the figure at S
vec4 A = vec4(0.);     // the art at S, premultiplied
float a = 0.;          // coverage
vec3 C = vec3(0.);     // colour of the drawing
float L = 0.;      // its brightness before any effect repainted it
float g = 1.;   // how much of the drawing is still there
vec3 back = vec3(0.);  // light behind the figure
float backA = 0.;      // how solid it is
vec3 front = vec3(0.); // light in front of the figure
`;

const READERS = `
vec4 art(vec2 p, float lod) {
  vec2 u = vec2(p.x / uAsp, p.y);
  if (u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) return vec4(0.);
  return textureLod(uArt, u, lod);
}

// past the texture the way back to it is added, so light that follows the outline keeps getting weaker
float sd(vec2 p) {
  vec2 size = vec2(uAsp + 2. * MARGIN.x, OUTLINE_HEIGHT);
  vec2 u = (p + MARGIN) / size;
  vec2 within = clamp(u, .002, .998);
  return textureLod(uSdf, within, 0.).r + length((u - within) * size);
}

// the figure's shape under a Gaussian blur of this sigma: 1 deep inside, 1/2 at a straight edge, 0 far outside
float blurred(vec2 p, float sigma) {
  vec2 size = vec2(uAsp + 2. * MARGIN.x, OUTLINE_HEIGHT);
  vec2 u = (p + MARGIN) / size;
  vec4 s = textureLod(uSoft, u, 0.);
  float k = clamp(log2(sigma / ${SOFTNESS[0]}) / log2(${SOFTNESS[1] / SOFTNESS[0]}), 0., 3.);
  float v = k < 1. ? mix(s.x, s.y, k) : k < 2. ? mix(s.y, s.z, k - 1.) : mix(s.z, s.w, k - 2.);
  // nothing is left of it where the texture ends
  vec2 edge = min(u, 1. - u) * size;
  return v * smoothstep(0., .1, min(edge.x, edge.y + .06 * step(.5, u.y)));
}

vec3 heat(float x) {
  vec3 c = mix(vec3(.05, .03, .16), vec3(.42, .05, .42), smoothstep(0., .3, x));
  c = mix(c, vec3(.9, .2, .18), smoothstep(.28, .55, x));
  c = mix(c, vec3(1., .68, .16), smoothstep(.5, .78, x));
  return mix(c, vec3(1., .97, .8), smoothstep(.78, 1., x));
}
`;

const MAIN = `
void readDrawing() {
  A = art(S, 0.);
  if (f[BLUR] > 0.) blurArt();
  if (f[GLITCH] > 0.) glitchArt();
  a = A.a;
  C = a > .001 ? A.rgb / a : vec3(0.);
  L = lum(C);
}

void readSlope(float reach) {
  vec2 ex = vec2(reach, 0.);
  nr = vec2(sd(S + ex) - sd(S - ex), sd(S + ex.yx) - sd(S - ex.yx)) / (2. * ex.x);
}

// everything that belongs behind the figures; needs the outline, never the drawing
void paintBehind(float e) {
  if (f[HOLO] > 0.) hologramCone();
  if (f[ECHO] > 0.) echo();
  if (f[RINGS] > 0.) rings();
  if (f[PILLAR] > 0.) pillarShaft();
  if (f[FIBERS] > 0.) fibers();
  if (uBk > 0.) backlightGlow();
  if (uRB > .25) rimBleed();
  back *= 1. - smoothstep(.0, .7, e);
  backA *= 1. - smoothstep(0., .7, e);
}

// what repaints the drawing, in the order it is laid on; only where there is a drawing
void paintDrawing() {
  readSlope(.006);
  if (uGr.a > 0.) C = mix(C, C * uGr.rgb * 1.12, uGr.a);
#ifdef WET
  wetCloth();
#endif
  if (uBk > 0.) backlightShade();
  if (f[METAL] > 0.) metal();
  if (f[HEAT] > 0.) heatMap();
  if (f[PRINT] > 0.) newsprint();
  if (f[HOLO] > 0.) hologram();
  C += vec3(.5, .8, 1.) * rip * .16 * f[RIPPLE];
#ifdef WET
  waterShine();
#endif
  if (dot(uRL + uRR, vec3(1.)) > .001 || uBk > 0.) edgeLight();
  if (f[BW] > 0.) blackAndWhite();
  if (f[SILHOUETTE] > 0.) silhouette();
  if (f[ELECTRIC] > 0.) electricGleam();
  if (f[RINGS] > 0.) ringsGleam();
  if (f[PILLAR] > 0.) pillarGleam();
}

void paintFigure(float e) {
  readDrawing();
  if (a > 0.) paintDrawing();
  if (f[HOLO] > 0.) hologramGaps();

  // light in front of it, which reaches past the outline
  if (f[HEAT] > 0.) heatGlow();
  if (f[ELECTRIC] > 0.) electric();
  if (f[PILLAR] > 0.) pillarMotes();
  if (f[FIBERS] > 0.) fibers();

  // leaving marks on it
  if (e > 0. && uXC.a > 0.) dissolveColor(e);
  C *= 1. - fall * .55;
  vec3 fire = uXC.a > 0. ? uXC.rgb : vec3(1., .47, .13);
  bool burning = e > 0. && uExit == EXIT_DECAY;
  float flicker = burning ? .7 + .6 * ns(S * 13. + vec2(0., t * 1.5)) : 1.;
  if (burning) burn(fire, flicker);

  a *= g;
  front *= g * mix(1., 0., step(.999, e));
  if (burning && bm < .02) sparks(fire, flicker, e);
}

void main() {
  float e = uProg;
  asp = uAsp;
  t = uT + uSeed * 9.;
  S = P;

  // where on the drawing this pixel looks
  if (f[GLITCH] > 0.) glitchWarp();
  if (f[BREATHE] > 0.) breatheWarp();
  if (f[HEAT] > 0.) heatWarp();
  if (f[HOLO] > 0.) holoWarp();
  if (f[RIPPLE] > 0.) rippleWarp();
  if (e > 0.) dissolve(e);
#ifdef WET
  wetWarp();
#endif

  // two passes: everything that belongs behind goes down first, so one character's light never covers another
  d = sd(S);
#ifdef WET
  paintFigure(e);
#else
  if (uPass == 0) paintBehind(e);
  else paintFigure(e);
#endif

  vec3 rgb = (C * a + back + front) * uDim;
  float glow = max(max(back.r, back.g), back.b) * .35;
  float al = clamp(a + max(backA, 0.) + glow * step(backA, .001) + lum(front) * .3, 0., 1.);
  float op = uOp * (1. - f[FADE] * (.62 + .36 * smoothstep(.15, .95, P.y)));
  o = vec4(min(rgb, vec3(1.)), al) * op;
}`;

const PARTS = [MARGIN_GLSL, INDICES, NOISE, SHARED, READERS, WARPS, EXITS, SURFACES, LIGHTS, AURAS];

export const FIGURE_FRAGMENT = [HEAD, ...PARTS, MAIN].join("\n");
/** The same for someone in the rain. It is only used for the figures themselves, not for what lies behind them. */
export const WET_FIGURE_FRAGMENT = [HEAD, "#define WET", ...PARTS, WATER, MAIN].join("\n");
