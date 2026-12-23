/**
 * GLSL for the character shader, part 2: what the drawing is made of (SURFACES repaint C) and what
 * happens around it (AURAS add to `back` and `front`, and the *Gleam ones put its light on C). Joined into one shader by figure-shader.mjs,
 * which declares what they share.
 */

export const SURFACES = `
// polished metal: the drawing's own relief reflects a sky and a ground
void metal() {
  vec2 e2 = vec2(.011, 0.);
  vec2 gr = vec2(
    lum(art(S + e2, 3.4).rgb) - lum(art(S - e2, 3.4).rgb),
    lum(art(S + e2.yx, 3.4).rgb) - lum(art(S - e2.yx, 3.4).rgb)
  );
  vec2 N = -gr * 2.1 + nr * .75 * smoothstep(-.05, 0., d);
  float q = .5 + N.y * .52 + N.x * .22 + (fb(S * 2.4 + t * .09) - .5) * .5 + .1 * sin(S.y * 7. - t * .7);
  vec3 sky = mix(vec3(.97, .98, 1.), vec3(.4, .47, .58), smoothstep(.02, .5, q));
  vec3 ground = mix(vec3(.13, .14, .19), vec3(.74, .7, .69), smoothstep(.5, 1., q));
  vec3 m = mix(sky, ground, smoothstep(.475, .54, q));
  m *= .62 + .62 * smoothstep(0., .8, L);
  // the line work stays readable
  float ln = clamp((lum(art(S, 2.6).rgb) - L * a) * 3., 0., 1.);
  m *= 1. - ln * .65;
  m += pow(smoothstep(.72, 1., L), 2.) * .3 + smoothstep(-.01, -.001, d) * .22;
  C = mix(C, m, f[METAL]);
}

// a heat camera
void heatMap() {
  float v = smoothstep(.0, -.13, d) * .52 + (fb(S * 4.5 - vec2(0., t * .32)) - .5) * .75 + L * .38;
  C = mix(C, heat(clamp(v, 0., 1.)), f[HEAT]);
}

// its glow just outside the outline, and embers along it
void heatGlow() {
  front += heat(.58) * exp(-max(d, 0.) * 30.) * (1. - a) * .2 * f[HEAT];
  float along = smoothstep(.14, .0, abs(d - .03));
  if (along <= 0.) return;
  for (int i = 0; i < 2; i++) {
    float z = 15. + 11. * float(i);
    vec2 p = vec2(P.x * z + sin(P.y * 7. + t + float(i)) * .7, P.y * z * .7 + t * (1.5 + float(i)));
    vec2 id = floor(p);
    float on = step(.86, h1(id + 7.)) * smoothstep(.2, .04, length(fract(p) - .5 - (h2(id) - .5) * .5));
    front += heat(.7 + .2 * h1(id)) * on * along * f[HEAT];
  }
}

// ink dots on paper, on a grid turned by 45 degrees, with the drawing's dark lines kept solid
void newsprint() {
  float c = .0072;
  mat2 R = mat2(.7071, -.7071, .7071, .7071);
  vec2 r = R * S / c;
  vec2 q = fract(r) - .5;
  vec2 ce = transpose(R) * (floor(r) + .5) * c;
  vec4 K = art(ce, 1.6);
  float l = K.a > .01 ? lum(K.rgb / K.a) : 1.;
  l = smoothstep(.02, .9, l);
  float rad = sqrt(clamp(1. - l, 0., 1.)) * .73;
  float ink = smoothstep(rad + .09, rad - .09, length(q)) * step(.03, 1. - l);
  vec4 W = art(S, 2.8);
  float wl = W.a > .01 ? lum(W.rgb / W.a) : 1.;
  ink = max(ink, smoothstep(.07, .2, wl - L));
  vec3 paper = vec3(.93, .895, .82) * (.95 + .07 * fb(S * 40.));
  vec3 pr = mix(paper, vec3(.11, .1, .13), ink * (.88 + .12 * ns(S * 300.)));
  pr = mix(pr, vec3(.11, .1, .13), smoothstep(-.0035, -.0005, d) * .8);
  C = mix(C, pr, f[PRINT]);
}

const vec3 HOLO_BLUE = vec3(.32, .84, 1.);

float holoFlicker() {
  return .93 + .07 * ns(vec2(t * 13., 5.));
}

float holoEdge() {
  return smoothstep(-.016, -.001, d);
}

// blue light in fine lines and a slow bright bar
void hologram() {
  float lines = .84 + .16 * sin(S.y * 640. - t * 5.);
  float bar = exp(-pow((fract(S.y * .8 + t * .17) - .5) * 9., 2.));
  vec3 h = HOLO_BLUE * (.1 + 1.25 * smoothstep(.04, .95, L) * (.55 + .45 * L)) * lines;
  h += HOLO_BLUE * (bar * .3 + holoEdge() * .55);
  h.r += .16 * lum(art(S + vec2(.006, 0.), 0.).rgb);
  C = mix(C, h * holoFlicker(), f[HOLO]);
}

// it lets the scene through, more towards the feet
void hologramGaps() {
  g *= mix(1., (.7 + .22 * L + holoEdge() * .2) * holoFlicker() * (1. - .5 * smoothstep(.72, 1., S.y)), f[HOLO]);
}

// light from above goes on to the top of the stage, however small the figure is, and ends in a rounded pool below the feet
float fromAbove() {
  float h = max(0., -.3 - P.y);
  float x = P.x - asp * .5;
  float pool = mix(.28, .07, min(1., x * x * 5.));
  return (1. - smoothstep(0., pool, P.y - 1.04)) / (1. + .5 * h * h);
}

// the cone that projects it
void hologramCone() {
  float cx = (P.x - asp * .5) / mix(.36, .1, smoothstep(0., 1.04, P.y));
  back += HOLO_BLUE * exp(-cx * cx * 1.5) * .13 * f[HOLO] * (.6 + .4 * ns(vec2(cx * 7., t * .7))) * fromAbove();
}

void blackAndWhite() {
  float gL = lum(C);
  float q = mix(gL, smoothstep(.03, .9, gL), .75);
  vec3 bw = mix(vec3(.015, .02, .035), vec3(1., .985, .95), q);
  bw += (h1(gl_FragCoord.xy + floor(t * 12.) * 37.) - .5) * .07 * (1. - abs(q - .5));
  C = mix(C, bw, f[BW]);
}

// nearly black, with a trace of the drawing and the scene's light on its edge
void silhouette() {
  vec3 sh = mix(vec3(.05, .06, .1), vec3(.008, .008, .02), smoothstep(0., .75, S.y))
    + L * .025
    + uRim * smoothstep(-.008, -.001, d) * .62 * smoothstep(.98, .25, S.y);
  C = mix(C, sh, f[SILHOUETTE]);
}
`;

export const AURAS = `
// one bolt: a line that wanders along the outline, only where its own patch of noise is awake
float bolt(float k) {
  float beat = t * 4.2 + k * .61;
  float id = floor(beat);
  float age = fract(beat);
  float st = floor(t * 21.);
  vec2 o = vec2(k * 9.1, id * 3.7);
  float on = smoothstep(.5, .62, ns(S * 4.1 + o)) * (.25 + .75 * exp(-age * 2.2));
  float n = (fb(S * 8. + o + st * .09) - .5) * .13 + (ns(S * 52. + st) - .5) * .013;
  float m = (fb(S * 11. + o + 40. + st * .07) - .5) * .19;
  return on * (.0022 / (abs(d - .012 + n) + .0009) + .0007 / (abs(d - .03 + m) + .0009));
}

void electric() {
  float near = smoothstep(.13, .02, abs(d));
  if (near <= 0.) return;
  float b = 0.;
  for (int i = 0; i < 4; i++) b += bolt(float(i) + 1.);
  vec3 z = mix(uCol, vec3(1.), .18);
  front += (z * min(b, 2.6) * .55 + vec3(1.) * clamp(b - 1.1, 0., 1.6) * .5) * f[ELECTRIC] * near;
}

// their light on the drawing
void electricGleam() {
  float lit = ns(S * 3. + floor(t * 4.2) * 5.) * smoothstep(-.1, 0., d);
  C += uCol * lit * .26 * f[ELECTRIC];
}

// a trail of copies drifting off to one side, blue near the figure and violet at the end
void echo() {
  for (int i = 1; i <= 18; i++) {
    float k = (float(i) + h1(gl_FragCoord.xy) - .5) / 18.;
    vec2 off = vec2((.012 + .3 * k) * (.8 + .2 * sin(t * 1.1)), .012 * sin(k * 5. - t * 2.) * k);
    vec4 copy = art(S - off, 1.2 + k * 2.2);
    vec3 tint = mix(vec3(.5, .82, 1.), vec3(.55, .24, .92), k);
    float w = copy.a * .24 * pow(max(0., 1. - k), .8) * f[ECHO];
    back += (1. - backA) * tint * (.22 + lum(copy.rgb) * 1.05) * w;
    backA += (1. - backA) * w;
  }
}

// a magic circle behind the figure: four rings, ticks, seven small seals and a star
void rings() {
  vec2 v = P - vec2(asp * .5, .36);
  float r = length(v);
  float th = atan(v.y, v.x);
  float px = .0017;
  float s = 0.;
  float R[4] = float[4](.47, .445, .33, .3);
  for (int i = 0; i < 4; i++) s += px / (abs(r - R[i]) + px * .8) * (i == 0 ? 1. : .7);
  float a1 = th + t * .16;
  float seg = 6.2832 / 48.;
  float tick = abs(mod(a1, seg) - seg * .5) * r;
  s += smoothstep(.0035, .001, tick) * step(.445, r) * step(r, .47) * 1.1;
  float a2 = th - t * .22;
  float sg = 6.2832 / 7.;
  float b2 = (floor(a2 / sg) + .5) * sg + t * .22;
  vec2 cc = vec2(cos(b2), sin(b2)) * .3875;
  float rc = length(v - cc);
  s += px / (abs(rc - .036) + px * .8) * .9 + smoothstep(.013, .010, rc) * .9;
  for (int i = 0; i < 3; i++) {
    float q3 = mod(th + t * .1 + float(i) * sg / 3., sg) - sg * .5;
    s += px / (abs(r * cos(q3) - .27) + px) * .5 * step(r, .302);
  }
  s *= .72 + .38 * cos(th - t * .7);
  vec3 z = uCol * (s * .95 + exp(-abs(r - .4) * 10.) * .15 + exp(-abs(r - .47) * 60.) * .12)
    + vec3(1.) * max(0., s - .9) * .35;
  back += z * f[RINGS] * smoothstep(.86, .62, r);
}

// its light on the edge of the drawing
void ringsGleam() {
  C += uCol * .22 * f[RINGS] * smoothstep(-.035, 0., d) * a;
}

// how much of a shaft of light is there: all of it, and its bright middle
const float SHAFT = .27;
float shaftAt(float x) {
  return exp(-pow(abs(x) / SHAFT, 2.8));
}
float shaftCore(float x) {
  return exp(-x * x / (SHAFT * SHAFT * .14));
}

// the shaft from above and its pool on the floor
void pillarShaft() {
  float x = P.x - asp * .5;
  float ry = ns(vec2(x * 17. + 3., t * .22)) * .6 + ns(vec2(x * 43., t * .37)) * .4;
  float co = shaftCore(x);
  vec3 z = mix(uCol, vec3(1., .985, .94), co * .7) * shaftAt(x) * (.16 + .95 * ry * ry + co * .28) * (.62 + .38 * smoothstep(1., 0., P.y));
  z += mix(uCol, vec3(1.), .4) * exp(-pow((P.y - .985) / .035, 2.)) * exp(-x * x / .06) * .8;
  back += z * f[PILLAR] * fromAbove();
}

// light from above on the drawing
void pillarGleam() {
  float co = shaftCore(P.x - asp * .5);
  float up = smoothstep(-.05, 0., d) * clamp(nr.y * -1. + .15, 0., 1.);
  C = C * (1. + .12 * f[PILLAR]) + mix(uCol, vec3(1.), .55) * (up * .6 + .05 * co) * f[PILLAR] * a;
}

// motes rising in the shaft
void pillarMotes() {
  float shaft = shaftAt(P.x - asp * .5) * fromAbove();
  for (int i = 0; i < 2; i++) {
    float q = 26. + 17. * float(i);
    vec2 p = vec2(P.x * q, P.y * q * .6 + t * (.8 + .5 * float(i)));
    vec2 id = floor(p);
    float mote = step(.93, h1(id)) * smoothstep(.12, .02, length(fract(p) - .5 - (h2(id) - .5) * .6));
    front += vec3(1., .98, .9) * mote * shaft * .75 * f[PILLAR];
  }
}

// six threads winding round the figure, in front of it and behind it, with beads of light running along
void fibers() {
  float near = smoothstep(.84, .66, abs(P.x - asp * .5));
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    float ph = P.y * (4.4 + mod(k, 3.) * .8) + t * (.5 + .06 * k) + k * 1.05;
    float wd = .2 + .07 * sin(P.y * 2.6 + k * 1.7 + t * .25);
    float x = asp * .5 + sin(ph) * wd;
    float z = cos(ph);
    if ((z > 0.) != (uPass == 1)) continue;
    float dx = abs(P.x - x) / sqrt(1. + pow(z * wd * 5.2, 2.));
    float th = .0011 + .0016 * (.5 + .5 * z);
    float co = smoothstep(th * 1.7, th * .5, dx);
    float gl = .0016 / (dx + .004);
    float bead = pow(.5 + .5 * sin(P.y * 24. - t * 2.1 + k * 2.3), 14.);
    float en = smoothstep(-.18, .12, P.y) * smoothstep(1.04, .78, P.y) * near;
    vec3 cl = (mix(uCol, vec3(1.), .35 + bead * .6) * co * (.35 + .5 * (.5 + .5 * z) + bead * .7)
      + uCol * gl * (.45 + bead * 1.7)) * en * f[FIBERS];
    if (z > 0.) front += cl;
    else back += cl * .75;
  }
}
`;
