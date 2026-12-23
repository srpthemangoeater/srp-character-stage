/**
 * GLSL for the character shader in the rain: wet cloth and hair, beads that stand on it and water that runs
 * down. Joined into a shader of its own by figure-shader.mjs, so that whoever is dry pays nothing for it.
 *
 * Water lies on the drawing: it is worked out at S, so it goes wherever an effect or a dissolve takes that.
 */

export const WATER = `
uniform vec4 uWet;  // how wet (0-1), how much of it runs and stands (0-1), how far it bends the drawing, size
uniform float uLit; // from which side of the drawing the highlights come: 1 left, -1 right

const vec3 COOL = vec3(.86, .94, 1.);

float moist = 0.;    // how wet this pixel is
float water = 0.;    // how much of it is under water that runs or stands,
vec2 lens = vec2(0.); // where in that water it lies: -1 to 1, which is how the drawing is bent
float lensR = 0.;    // and how wide the water is, in figure heights
float glint = 0.;    // highlight on it
float track = 0.;    // cloth that is darker where water has just run
float onFace = 0.;
float soft = 0.;     // brightness of the drawing round here

float px = 0.;      // one canvas pixel in figure heights

// pictures of another kind (a projection, a print, a heat camera) don't get wet
float canBeWet() {
  return 1. - max(max(f[HOLO], f[PRINT]), f[HEAT]);
}

// one body of water: q is the place in it (-1 to 1), r its half width, k how much of it is there, h its highlight
void pool(vec2 q, float r, float k, float h) {
  float l = length(q);
  float m = smoothstep(1., .68, l) * k;
  if (m <= water) return;
  water = m;
  lens = q;
  lensR = r;
  vec2 s = q - vec2(-.32 * uLit, -.36);
  glint = h * m * max(smoothstep(.34, .1, length(s)), .5 * smoothstep(.45, .85, l) * smoothstep(.1, .8, q.y));
}

// water that runs down in columns that wander with the drawing's own light and shade: it sticks, slips and
// sticks again, and leaves a trail that breaks up; s: columns per figure height, den: how many run
void running(float across, float s, float den, float layer) {
  float g = across * s + layer * .37;
  float col = floor(g);
  float a = h1(vec2(col, layer));
  float T = t * (.075 + .07 * h1(vec2(col, layer + 4.))) + a * 7.;
  float n = floor(T);
  float q = fract(T);
  float b = h1(vec2(col + n * 3., layer + 8.));
  float on = smoothstep(b, b + .14, den);
  if (on <= 0.) return;

  float turn = 6.2832 * (2. + floor(b * 3.));
  float head = .02 + .3 * a * b + 1.1 * (q + .85 * sin(turn * q + a * 9.) / turn) - .1 * sin(a * 9.);
  float sway = .1 * sin(S.y * 17. + b * 40.) + .03 * sin(S.y * 37. + a * 20.);
  float dx = (g - col - .5 - (b - .5) * .45 - sway) / s;
  float r = .0029 * (.65 + .8 * b) * uWet.w;
  float w = max(r, .8 * px);
  on *= min(1., r / w) * smoothstep(0., .04, q) * smoothstep(1., .96, q);

  float behind = head - S.y;
  float left = smoothstep(.27, .0, behind) * step(0., behind);
  track = max(track, smoothstep(w * 3.2, w * .8, abs(dx)) * smoothstep(.7, .1, behind) * smoothstep(-.004, .004, behind) * on);
  float broken = smoothstep(.34, .62, ns(vec2(col * 7. + n, S.y * 60.)) * .8 + left * left * .6);
  float tw = w * mix(.45, 1.05, left * broken);
  pool(vec2(dx / tw, -.25), tw, min(1., left * 1.6) * broken * on * .85, .08 + .5 * left * left);
  float dy = S.y - head;
  pool(vec2(dx / (w * 1.35), dy / (w * (dy < 0. ? 4. : 1.7))), w * 1.35, on, 1.);
}

// beads that stand on cloth and hair, most of them tiny, for a few seconds each
void standing(float s, float den) {
  vec2 g = S * s;
  vec2 id = floor(g);
  float a = h1(id + 3.);
  float T = t * (.07 + .09 * a) + a * 5.;
  float n = floor(T);
  float q = fract(T);
  float b = h1(id + n * 7.);
  float on = smoothstep(b, b + .1, den) * smoothstep(0., .04, q) * smoothstep(1., .8, q);
  if (on <= 0.) return;
  vec2 at = .25 + .5 * vec2(h1(id + n * 5. + 1.), h1(id + n * 3. + 2.));
  float r = (.0011 + .0024 * pow(h1(id + n + 9.), 3.)) * uWet.w * (.6 + .4 * on);
  float w = max(r, .75 * px);
  vec2 v = (fract(g) - at) / s;
  pool(vec2(v.x, v.y * .86) / w, w, on * min(1., r / w), 1.);
}

// finds the water on this point of the drawing, and moves S to what is seen through it
void wetWarp() {
  px = fwidth(P.y);
  if (sd(S) > .012) return;
  moist = uWet.x * canBeWet();
  vec4 around = art(S, 5.);
  soft = lum(around.rgb) / max(around.a, .05);
  onFace = smoothstep(.15, .08, length((S - vec2(asp * .5, .2)) * vec2(1.1, 1.)));
  float amount = uWet.y * canBeWet();
  if (amount <= .001) return;
  float across = S.x + (ns(S * vec2(6., 4.) + uSeed) - .5) * .05 + (soft - .5) * .018;
  float few = 1. - .8 * onFace;
  running(across, 17., amount * .95 * few, 1.);
  running(across, 31., amount * .7 * few, 5.);
  standing(34., amount * .3 * few);
  S.x -= lens.x * lensR * water * 2.2 * uWet.z;
  S.y -= lens.y * lensR * water * 1.4 * uWet.z;
}

// wet cloth and hair: deeper in colour from the top down, and what shone before shines more
void wetCloth() {
  float skin = smoothstep(.03, .12, C.r - C.b) * smoothstep(.0, .06, C.g - C.b) * smoothstep(.5, .72, L);
  float dry = (1. - .8 * onFace) * (1. - .65 * skin);
  // it soaks in unevenly, with an edge that is still seen while it isn't through
  float into = moist * 1.75 - .42 * S.y - .5 * ns(S * vec2(9., 6.) + uSeed * 3.) - .16 * ns(S * 31.);
  float k = max(smoothstep(-.05, .22, into) * min(1., moist * 1.6), track * .7) * dry;
  C = mix(C, C * mix(vec3(.5, .56, .66), vec3(1.), .62 * C), k);

  // the drawing's own relief, for the sheen of the sky on what faces up
  vec2 e = vec2(0., .008);
  float above = lum(art(S - e, 3.).rgb);
  float below = lum(art(S + e, 3.).rgb);
  float facesUp = smoothstep(.015, .14, above - below);
  float patchy = smoothstep(.3, .65, ns(S * vec2(19., 11.) + uSeed));
  float shine = smoothstep(.05, .28, L - soft);
  C += COOL * k * (facesUp * patchy * .2 + shine * (.12 + .22 * patchy));
}

// the water itself: darker where it curves away, with a small highlight
void waterShine() {
  if (water <= 0.) return;
  float k = water * (1. - .8 * f[BLUR]);
  C *= 1. - k * (.12 + .36 * smoothstep(.2, 1., length(lens)) * smoothstep(.6, -.8, lens.y));
  C += COOL * glint * (1. - .8 * f[BLUR]) * .85;
}
`;
