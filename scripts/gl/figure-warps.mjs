/**
 * GLSL for the character shader, part 1: effects that bend the drawing (they move S), and the ways a
 * figure dissolves. Joined into one shader by figure-shader.mjs, which declares what they share.
 */

export const WARPS = `
float rip = 0.; // light on the crest of a ripple
float gb = 0.;  // glitch: 1 during a burst

// slices jump sideways in bursts, and every line trembles
void glitchWarp() {
  gb = smoothstep(.5, .6, ns(vec2(t * 1.7, uSeed)));
  float st = floor(t * 16.);
  float b = floor(S.y * mix(8., 26., h1(vec2(st, 4.))) + h1(vec2(st, 1.)) * 5.);
  float on = step(.6, h1(vec2(b, st))) * gb;
  S.x += on * (h1(vec2(b, st + 3.)) - .5) * .28 * f[GLITCH];
  S.x += (h1(vec2(floor(S.y * 230.), st)) - .5) * .007 * gb * f[GLITCH];
}

// breathing lifts the chest and shoulders, the feet stay where they are
void breatheWarp() {
  float b = sin(t * 1.396) * f[BREATHE];
  float ch = exp(-pow((S.y - .4) / .2, 2.));
  S.x = asp * .5 + (S.x - asp * .5) * (1. - .014 * b * ch);
  S.y += .0065 * b * smoothstep(.95, .35, S.y);
}

// hot air shimmers, more towards the top
void heatWarp() {
  S.x += (ns(vec2(S.y * 26. - t * 3.2, t * .6)) - .5) * .006 * f[HEAT] * smoothstep(1., .1, S.y);
}

// now and then the projection slips for a moment
void holoWarp() {
  float st = floor(t * 11.);
  S.x += step(.93, h1(vec2(st, 9.))) * (h1(vec2(floor(S.y * 22.), st)) - .5) * .05 * f[HOLO];
}

// three rings at a time spread over the body
void rippleWarp() {
  for (int i = 0; i < 3; i++) {
    float beat = t * .45 + float(i) * .333;
    float id = floor(beat);
    float q = fract(beat);
    vec2 c = vec2(asp * (.25 + .5 * h1(vec2(id, float(i)))), .2 + .5 * h1(vec2(float(i) + 4., id)));
    vec2 v = S - c;
    float r = length(v);
    float w = (r - q * .75) / .07;
    S += v / max(r, .01) * exp(-w * w) * sin(w * 3.2) * .036 * f[RIPPLE] * (1. - q);
    rip += exp(-w * w * 3.) * (1. - q);
  }
}

void blurArt() {
  float R = f[BLUR] * .03;
  vec4 acc = vec4(0.);
  for (int i = 0; i < 24; i++) {
    float k = (float(i) + .5) / 24.;
    acc += art(S + R * sqrt(k) * vec2(cos(float(i) * 2.39996), sin(float(i) * 2.39996)), f[BLUR] * 2.6);
  }
  A = mix(A, acc / 24., smoothstep(0., .15, f[BLUR]));
}

// red and blue come apart, and dark lines run across during a burst
void glitchArt() {
  float q = (.003 + .012 * gb) * f[GLITCH];
  vec4 r = art(S + vec2(q, 0.), 0.);
  vec4 b = art(S - vec2(q, 0.), 0.);
  A.r = r.r;
  A.b = b.b;
  A.a = max(A.a, max(r.a, b.a) * .75 * min(1., f[GLITCH] * 1.4));
  A.rgb *= 1. - .3 * gb * f[GLITCH] * step(.5, fract(gl_FragCoord.y * .25));
}
`;

export const EXITS = `
float fall = 0.; // shred: how close to the cut edge of a falling strip
float dw = 0.;   // dust: how far this grain has flown
float bm = 1.;   // decay: distance to the fire, below 0 where it has burnt away

// burning: noise decides which parts go first, lower parts before higher ones
void decayExit(float e) {
  float n = clamp((fb(S * 3.1 + uSeed) - .2) / .56, 0., 1.) * .74
    + (1. - clamp(S.y, 0., 1.)) * .26
    + (fb(S * 21. + uSeed) - .48) * .075;
  bm = n - mix(.1, mix(.93, 1.04, smoothstep(.8, 1., e)), e) + .3 * (1. - smoothstep(0., .14, e));
  vec2 w = vec2(fb(S * 6. + vec2(3., t * .2)), fb(S * 6. + vec2(9., -t * .2))) - .48;
  S += w * .05 * smoothstep(.12, 0., bm);
  g = smoothstep(-.005, .005, bm);
}

// dust: the drawing breaks into grains that shrink and blow away, from the top down
void dustExit(float e) {
  float c = .0056;
  vec2 id = floor(P / c);
  vec2 jt = h2(id) - .5;
  float w = clamp(e * 2.15 - (P.y * .72 + (P.x / asp) * .28) * .95 - h1(id) * .24, 0., 1.);
  vec2 fl = vec2(fb(id * c * 4. + t * .12) - .3, fb(id * c * 4. + 31.) - .22);
  vec2 mv = vec2(.5 * uDir, -.4 - .16 * (1. - abs(uDir))) * w * w * (.3 + fl * 1.7) + jt * .05 * w;
  dw = w;
  S -= mv;
  vec2 q = fract(P / c) - .5 - jt * .55 * w;
  if (w > .001) {
    S = floor(S / c) * c + c * .5;
    float r = mix(.74, .16 + .36 * h1(id + 5.), smoothstep(0., .5, w));
    g = smoothstep(r, r - .2, length(q)) * (1. - smoothstep(.45 + .4 * h1(id + 9.), 1., w));
  }
}

// shred: upright strips drop, the ones in the middle first
void shredExit(float e) {
  float w = .034;
  float id = floor(S.x / w);
  float dl = h1(vec2(id, uSeed)) * .22 + abs(id * w - asp * .5) * .5;
  float q = max(0., e * 1.5 - dl);
  S.y -= q * q * 1.25;
  S.x += sin(S.y * 7. + id) * .012 * q;
  float edge = abs(fract(S.x / w) - .5);
  g = (1. - smoothstep(.75, 1., q)) * smoothstep(.5, .5 - min(.12, q * .5) - .005, edge * step(.001, q));
  fall = step(.001, q) * pow(edge * 2., 3.);
}

// glitch: slices jump further and further and drop out one by one
void glitchExit(float e) {
  float st = floor(e * 22.);
  float b = floor(S.y * mix(10., 40., e));
  float h = h1(vec2(b, st));
  S.x += (h - .5) * e * .7 * step(.35, h1(vec2(st, b * 3.)));
  g = step(e, h1(vec2(b, 7.)) * .9 + .1);
}

void dissolve(float e) {
  if (uExit == EXIT_DECAY) decayExit(e);
  else if (uExit == EXIT_DUST) dustExit(e);
  else if (uExit == EXIT_SHRED) shredExit(e);
  else if (uExit == EXIT_GLITCH) glitchExit(e);
  else g = 1. - smoothstep(0., 1., e);
}

// the picked colour takes over what is on its way out
void dissolveColor(float e) {
  vec3 tn = uXC.rgb * (.32 + .95 * lum(C));
  if (uExit == EXIT_FADE) C = mix(C, tn, smoothstep(0., .55, e));
  else if (uExit == EXIT_DUST) C = mix(C, tn * 1.15, smoothstep(0., .45, dw) * .9);
  else if (uExit == EXIT_SHRED) C += uXC.rgb * fall * .8;
  else if (uExit == EXIT_GLITCH) C = mix(C, tn, step(.45, h1(vec2(floor(S.y * 18.), floor(e * 22.)))) * smoothstep(0., .2, e));
}

// burning, from the fire inwards: white hot, the colour, a deep ember red, black char, a brown scorch, then the drawing itself
void burn(vec3 fire, float flicker) {
  float wv = .75 + .5 * ns(S * 9. + 5.);
  float m = max(bm, 0.) / wv;
  vec3 deep = fire * fire * vec3(.8, .5, .5);
  C = mix(C, lum(C) * mix(fire, vec3(.62, .46, .36), .65) * .95, smoothstep(.34, .13, m) * .8);
  C *= mix(1., .07, smoothstep(.21, .075, m));
  C += deep * .75 * flicker * smoothstep(.13, .04, m) * smoothstep(.0, .03, m + .02)
    + pow(fire, vec3(1.7)) * flicker * pow(smoothstep(.075, .008, m), 1.7)
    + mix(fire, vec3(1., .97, .88), .8) * pow(smoothstep(.026, .0, m), 1.4) * (.75 + .5 * flicker);
}

// its light spills a little into the hole, and sparks lift off behind it
void sparks(vec3 fire, float flicker, float e) {
  front += fire * exp(min(bm, 0.) * 34.) * .3 * flicker * A.a * (1. - g);
  for (int i = 0; i < 2; i++) {
    float z = 34. + 22. * float(i);
    vec2 p = vec2(P.x * z + sin(P.y * 11. + t * 1.3 + float(i) * 2.) * .8, P.y * z * .75 + t * (3. + 1.6 * float(i)));
    vec2 id = floor(p);
    float on = step(.8, h1(id + 3.)) * smoothstep(.24, .03, length(fract(p) - .5 - (h2(id) - .5) * .5));
    front += mix(fire, vec3(1., .95, .8), .45 * h1(id + 8.)) * on
      * smoothstep(-.3, -.02, bm) * smoothstep(.06, .0, sd(P)) * (1. - smoothstep(.9, 1., e)) * 1.1;
  }
}
`;
