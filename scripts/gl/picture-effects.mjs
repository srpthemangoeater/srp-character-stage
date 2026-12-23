/**
 * GLSL for the picture shader: effects that bend the picture (they move u) and effects that repaint
 * it (they change C). Joined into one shader by picture-shader.mjs, which declares what they share.
 * The COVERING ones can also be laid over the finished stage: finish-shader.mjs uses them as well.
 */

export const PICTURE_WARPS = `
float rp = 0.;       // crest (above 0) or trough of a ripple
float rib = 0.;      // where on its glass rib a pixel lies, -.5 to .5

// the picture is slightly enlarged and wanders
void drift(inout vec2 u) {
  vec4 set = ps[PDRIFT];
  float T = set.x;
  float range = mix(.35, 1.65, set.y) * p[PDRIFT];
  vec2 m = set.w < .5 ? vec2(sin(T * .13), sin(T * .097 + 1.)) * .033
    : set.w < 1.5 ? vec2(sin(T * .11) * .045, 0.)
    : vec2(0.);
  float z = 1. - .07 * range * (set.w < 1.5 ? 1. : 1. + .9 * sin(T * .14));
  u = (u - .5) * z + .5 + m * range * .85;
}

void waterWarp(inout vec2 u) {
  vec4 set = ps[PWATER];
  float w = p[PWATER];
  float z = exp2((.5 - set.x) * 3.);
  float T = set.y;
  u += vec2(
    sin(U.y * 34. * z + T * 1.7) * .0035 + (fb(U * vec2(5., 9.) * z + T * .22) - .5) * .022,
    sin(U.x * 26. * z - T * 1.3) * .003
  ) * w / sqrt(z);
}

// up to seven rings spreading at once, from anywhere or from one point
void rippleWarp(inout vec2 u) {
  vec4 set = ps[PRIPPLE];
  vec2 asp = vec2(uA, 1.) * uZ;
  float wd = mix(.035, .15, set.x);
  float n = 1. + set.z * 6.;
  for (int i = 0; i < 7; i++) {
    float T = set.y * .32 + float(i) / 7.;
    float id = floor(T);
    float fr = fract(T);
    vec2 c = mix(vec2(h1(vec2(id, float(i) + 2.)), h1(vec2(float(i) + 5., id))), po[PRIPPLE].xy, po[PRIPPLE].z) * asp;
    vec2 v = q - c;
    float r = length(v);
    float w = (r - fr * 1.25) / wd;
    float k = exp(-w * w) * (1. - fr) * smoothstep(0., .08, fr) * clamp(n - float(i), 0., 1.);
    u += v / max(r, .02) / asp * uZ * k * sin(w * 3.4) * .5 * wd * p[PRIPPLE];
    rp += k * cos(w * 3.4 + .8);
  }
}

// ribbed glass: every rib shows its own strip of the picture
void glassWarp(inout vec2 u) {
  vec4 set = ps[PGLASS];
  vec2 D = set.w < .5 ? vec2(1., 0.) : set.w < 1.5 ? vec2(0., 1.) : vec2(.7071);
  float w = .015 * pow(9., set.x);
  float fr = fract(dot(q, D) / w) - .5;
  u += (-fr * w * 2.6 * D + (fr * fr - .08) * .035 * D.yx) / vec2(uA, 1.) * p[PGLASS] * 1.4;
  rib = fr;
}
`;
export const PICTURE_LOOKS = `
// 36 samples, bright ones counting more; styles: a disc, a sideways smear, a zoom
vec3 blurred(vec2 u, float frost) {
  vec4 set = ps[PBLUR];
  float clear = mix(1., smoothstep(.08, .6, length((U - po[PBLUR].xy) * vec2(uA, 1.))), set.x);
  float R = (p[PBLUR] * p[PBLUR] * .05 + p[PBLUR] * .006) * clear;
  float V = set.w;
  float ls = V < .5 ? 3.4 : 1.8;
  vec3 m = vec3(0.);
  float W = 0.;
  for (int i = 0; i < 36; i++) {
    float k = (float(i) + .5) / 36.;
    float an = float(i) * 2.39996;
    vec2 of = V < .5 ? sqrt(k) * vec2(cos(an) / uA, sin(an))
      : V < 1.5 ? vec2((k - .5) * 3.4 / uA, 0.)
      : (U - po[PBLUR].xy) * (k - .5) * 5.;
    vec3 s = img(u + R * of, max(frost, ls * min(1., R * 22.)));
    float w = 1. + 3. * pow(lum(s), 4.);
    m += s * w;
    W += w;
  }
  return m / W;
}

// styles: squares, dots, diamonds; the cells appear one after the other while it fades in
void pixelate(inout vec3 C, vec2 u, float bl) {
  vec4 set = ps[PPIX];
  vec2 asp = vec2(uA, 1.) * uZ;
  float n = 170. * pow(.09, set.x);
  vec2 g = q * n;
  vec2 c;
  vec2 f;
  if (set.w > 1.5) {
    mat2 M = mat2(.7071, .7071, -.7071, .7071);
    g = M * g;
    c = floor(g);
    f = fract(g) - .5;
    g = transpose(M) * (c + .5);
  } else {
    c = floor(g);
    f = fract(g) - .5;
    g = c + .5;
  }
  vec3 s = img(u + g / n / asp - U, max(bl, log2(1100. / n) - 1.));
  if (set.y < .985) {
    float lv = floor(mix(2., 12., set.y));
    float sl = max(lum(s), .01);
    s = min(s * (floor(sl * lv * 1.6 + .5) + .25) / (lv * 1.6) / sl, vec3(1.));
  }
  if (set.w > .5 && set.w < 1.5) {
    float aa = fwidth(q.y) * n;
    s *= mix(.22, 1.08, smoothstep(.46 + aa, .46 - aa, length(f)));
  }
  float th = h1(c) * .65;
  C = mix(C, s * (1. + .05 * (h1(c + 9.) - .5)), smoothstep(th, th + .35, pf[PPIX]) * p[PPIX] / max(pf[PPIX], .01));
}

float bayer(vec2 c) {
  ivec2 i = ivec2(mod(c, 8.));
  int v = 0;
  int x = i.x ^ i.y;
  int y = i.y;
  for (int k = 0; k < 3; k++) v |= (((x >> k) & 1) << (5 - 2 * k)) | (((y >> k) & 1) << (4 - 2 * k));
  return (float(v) + .5) / 64.;
}

// few colours with an ordered pattern between them, or shades of one picked colour
void dither(inout vec3 C, vec2 u, float bl) {
  vec4 set = ps[PDITH];
  vec4 ink = pc[PDITH];
  vec2 asp = vec2(uA, 1.) * uZ;
  float n = 420. * pow(.16, set.x);
  float lv = floor(1.5 + set.y * 6.);
  vec2 c = floor(q * n);
  vec3 s = pow(max(img(u + (c + .5) / n / asp - U, max(bl, log2(1100. / n) - .5)), 0.), vec3(.85));
  vec3 d = floor(s * lv + bayer(c)) / lv;
  float m = floor(lum(s) * lv + bayer(c)) / lv;
  d = mix(d, mix(ink.rgb * .1, mix(ink.rgb, vec3(1.), .3 * m), m), ink.a);
  C = mix(C, d, p[PDITH]);
}

// ink on paper; styles: dots, lines, hatching. Dark lines of the picture stay solid
void newsprint(inout vec3 C, vec2 u, float bl) {
  vec4 set = ps[PPRINT];
  vec2 asp = vec2(uA, 1.) * uZ;
  float n = 190. * pow(.2, set.x);
  float ct = set.y;
  float lo = mix(-.25, .24, ct);
  float hi = mix(1., .4, ct);
  mat2 R = mat2(.7071, -.7071, .7071, .7071);
  vec2 r = R * q * n;
  vec2 c = floor(r) + .5;
  float l = smoothstep(lo, hi, lum(img(u + (transpose(R) * c) / n / asp - U, max(bl, 2.5))));
  float aa = fwidth(r.x) * .8;
  float k;
  if (set.w < .5) {
    float rad = sqrt(1. - l) * .74;
    k = smoothstep(rad + aa, rad - aa, length(r - c));
  } else {
    float l2 = smoothstep(lo, hi, lum(img(u, max(bl, 3.))));
    vec2 e = abs(r - c);
    float h = (1. - l2) * .52;
    k = smoothstep(h + aa, h - aa, e.y);
    if (set.w > 1.5) {
      k = smoothstep(h * .75 + aa, h * .75 - aa, e.y);
      float h2 = max(0., .62 - l2) * .5;
      k = max(k, smoothstep(h2 + aa, h2 - aa, e.x) * step(.01, h2));
    }
  }
  float ed = lum(img(u, max(bl, 3.))) - lum(C);
  k = max(k, smoothstep(.05, .16, ed) * .85);
  vec3 paper = vec3(.9, .865, .79) * (.94 + .08 * fb(q * 40.));
  vec3 ink = mix(vec3(.12, .11, .13), pc[PPRINT].rgb * .62, pc[PPRINT].a);
  C = mix(C, mix(paper, ink, k * (.86 + .14 * ns(q * 260.))), p[PPRINT]);
}

// each glyph is 5 by 5 pixels packed in one number, darkest first
int symbolFor(float l) {
  return l < .12 ? 0
    : l < .22 ? 4096
    : l < .32 ? 65600
    : l < .44 ? 332772
    : l < .56 ? 15255086
    : l < .68 ? 23385164
    : l < .82 ? 13199452
    : 11512810;
}

// zeros and ones that flip now and then
int digitFor(float l, vec2 c) {
  if (l < .1) return 0;
  return h1(c + floor(t * .7 + h1(c + 5.) * 9.) * 3.) > .5 ? 14815374 : 15255086;
}

// styles: symbols, binary, blocks
void letters(inout vec3 C, vec2 u, float bl) {
  vec4 set = ps[PASCII];
  vec4 ink = pc[PASCII];
  vec2 asp = vec2(uA, 1.) * uZ;
  float n = 90. * pow(.3, set.x);
  float V = set.w;
  vec2 gs = vec2(n * (V > 1.5 ? 1. : 1.25), n);
  vec2 g = q * gs;
  vec2 c = floor(g);
  vec2 f = fract(g);
  vec3 s = img(u + (c + .5) / gs / asp - U, max(bl, 4.));
  float l = pow(lum(s), .7) * mix(.7, 1.6, set.y);
  float on;
  if (V > 1.5) {
    float h = sqrt(clamp(l, 0., 1.)) * .5;
    vec2 e = abs(f - .5);
    on = step(max(e.x, e.y), h) * step(.08, l);
  } else {
    int glyph = V > .5 ? digitFor(l, c) : symbolFor(l);
    vec2 e = floor(f * vec2(7., 8.) - vec2(1., 1.5));
    e.x = 4. - e.x;
    bool outside = e.x < 0. || e.x > 4. || e.y < 0. || e.y > 4.;
    on = outside ? 0. : float((glyph >> int(e.x + 5. * e.y)) & 1);
  }
  vec3 z = mix(s / max(max(s.r, max(s.g, s.b)), .08), ink.rgb, ink.a);
  C = mix(C, mix(s, z * lum(s), ink.a) * .16 + z * on * (.3 + .85 * min(l, 1.1)), p[PASCII]);
}

void waterShine(inout vec3 C) {
  vec4 set = ps[PWATER];
  vec2 at = U * vec2(11., 26.) * exp2((.5 - set.x) * 2.) + vec2(set.y * .25, -set.y * .5);
  C += vec3(.5, .8, .9) * pow(ns(at), 7.) * .7 * set.z * p[PWATER];
}

// brightness, saturation, contrast, then the tint
void adjustColor(inout vec3 C) {
  vec3 D = C * uCA.x;
  D = mix(vec3(lum(D)), D, uCA.y);
  D = (D - .42) * uCA.z + .42;
  D = mix(D, uTint * (.12 + 1.05 * lum(D)), uTa);
  C = mix(C, max(D, 0.), p[PCOL]);
}

void blackAndWhite(inout vec3 C) {
  vec4 set = ps[PBW];
  vec4 ink = pc[PBW];
  float g = clamp((lum(C) * mix(.4, 1.6, set.x) - .45) * mix(.45, 2.1, set.y) + .45, 0., 1.);
  vec3 m = mix(vec3(g) * vec3(1., .99, .96), mix(ink.rgb * .08, mix(ink.rgb, vec3(1.), .25 + .5 * g), g), ink.a);
  C = mix(C, m, p[PBW]);
}
`;

export const COVERING_WARPS = `
float glitchOn = 0.; // 1 during a burst of glitching

// bursts of slices that jump sideways, with a line slipping now and then in between
void glitchWarp(inout vec2 u) {
  vec4 set = ps[PGLITCH];
  float th = mix(.8, .12, set.x);
  float z = exp2((.5 - set.y) * 3.);
  glitchOn = smoothstep(th, th + .08, ns(vec2(t * 1.5, 3.)));
  float st = floor(t * 15.);
  float row = floor(q.y * z * mix(7., 24., h1(vec2(st, 4.))) + h1(vec2(st, 1.)) * 5.);
  float slices = step(.62, h1(vec2(row, st))) * glitchOn * (h1(vec2(row, st + 3.)) - .5) * .3;
  float tremble = (h1(vec2(floor(q.y * 260.), st)) - .5) * .008 * glitchOn;
  float slip = step(.985, h1(vec2(floor(q.y * 40.), floor(t * 5.)))) * .02;
  u.x += (slices + tremble + slip) * p[PGLITCH];
}

// the bulge of an old screen
void screenWarp(inout vec2 u) {
  vec2 v = u - .5;
  float cv = ps[PCRT].y * 2.;
  u = .5 + v * (1. + (dot(v, v) * .13 - .03) * cv * p[PCRT]);
}
`;

export const COVERING_LOOKS = `
void splitColors(inout vec3 C, vec2 u, float frost) {
  float s = (.0025 + .014 * glitchOn) * p[PGLITCH] * ps[PGLITCH].z * 2.;
  C = vec3(img(u + vec2(s, 0.), frost).r, C.g, img(u - vec2(s, 0.), frost).b);
}

// sepia, flicker, grain and up to four scratches
void oldFilm(inout vec3 C) {
  vec4 set = ps[PFILM];
  vec4 ink = pc[PFILM];
  float st = floor(t * 14.);
  float g = lum(C);
  vec3 s = g * mix(vec3(1.06, .94, .74), .35 + ink.rgb * .85, ink.a) + mix(vec3(.05, .035, .01), ink.rgb * .05, ink.a);
  s *= 1. - .28 * set.z * (1. - h1(vec2(st, 2.)));
  s += (h1(gl_FragCoord.xy + st * 13.) - .5) * .26 * set.x;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float T = floor(t * 3. + fi * .37);
    float sx = h1(vec2(T, 6. + fi));
    float line = smoothstep(.0015, .0, abs(U.x - sx + .002 * sin(U.y * 9. + fi)));
    s += .13 * line * step(1. - set.y * (i == 0 ? 1.1 : .75), h1(vec2(T, 9. + fi))) * step(fi * .25, set.y);
  }
  C = mix(C, s, p[PFILM]);
}

// blocks with their colours swapped, and dark lines during a burst
void glitchBlocks(inout vec3 C) {
  float w = floor(q.y * 14.) + floor(q.x * 5.) * 7.;
  float st = floor(t * 12.);
  C = mix(C, C.gbr * 1.15 + vec3(.02, .06, .08), step(.94, h1(vec2(w, st))) * glitchOn * p[PGLITCH]);
  C *= 1. - .22 * glitchOn * p[PGLITCH] * step(.5, fract(q.y * 150.));
}

// scan lines, a mask of red, green and blue, a rolling bar, flicker and dark corners
void oldScreen(inout vec3 C) {
  vec4 set = ps[PCRT];
  vec4 ink = pc[PCRT];
  float px = max(.0056 * exp2((set.x - .5) * 3.4), fwidth(q.y) * 3.);
  float l = .5 + .5 * cos(q.y / px * 6.2832);
  float fl = set.z * 2.;
  vec3 m = .8 + .5 * cos(6.2832 * (q.x / (px * 1.05) - vec3(0., .333, .667)));
  m = mix(m, vec3(1.), ink.a);
  vec3 D = pow(max(C, 0.), vec3(1.08));
  D = mix(D, ink.rgb * (.04 + 1.25 * lum(D)), ink.a) * mix(1., .55 + .65 * l, .8) * m * 1.22;
  D *= 1. + .12 * fl * exp(-pow((fract(U.y - t * .09) - .5) * 9., 2.));
  D *= 1. - .06 * fl * ns(vec2(t * 18., 1.));
  vec2 v = abs(U - .5) * 2.;
  D *= 1. - .55 * pow(max(v.x, v.y), 7.) * min(1., set.y * 2.);
  C = mix(C, D, p[PCRT]);
}

// how dark it is here
float vignetteShade() {
  vec4 set = ps[PVIG];
  float r = length((U - po[PVIG].xy) * vec2(1.05, 1.15));
  float a0 = mix(.5, .04, set.x);
  return clamp(p[PVIG] * .95 * smoothstep(a0, a0 + mix(.06, 1.02, set.y), r), 0., 1.);
}
`;
