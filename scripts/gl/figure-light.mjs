/**
 * GLSL for the character shader, part 3: backlight and rim light. Joined into one shader by
 * figure-shader.mjs, which declares what they share.
 */

export const LIGHTS = `
// backlight, first half: the side facing us falls into shade, more in the middle of the body than at its edges
void backlightShade() {
  float core = smoothstep(0., -.11, d);
  float dk = uBk * (.34 + .34 * core) * smoothstep(-.1, .5, S.y);
  vec3 sh = C * mix(vec3(1.), uBC * .5 + .38, .55);
  C = mix(C, sh * .46, dk);
}

// second half: light from behind leaks round the top edges and glows through thin parts such as hair, cloth and wings
vec3 backlightLeak(float up) {
  float th = exp(min(d, 0.) * 75.);
  float top = clamp(-nr.y * .75 + .45, 0., 1.);
  float cut = 0.;
  for (int k = 0; k < 6; k++) {
    float w = float(k) * 1.0472;
    cut += 1. - art(S + vec2(cos(w), sin(w) - .5) * .008, 1.4).a;
  }
  cut /= 6.;
  vec3 thru = pow(max(C, vec3(.04)), vec3(.55)) * uBC;
  return (uBC * cut * cut * 2.1 + thru * th * .75) * top * uBk * (.15 + .85 * up);
}

// one side of the rim light: a hot thin edge, a band along it, and a wrap that follows the folds
// lc: its colour, D: where it comes from, rw: how wide the blur makes it, rq: how much that thins it out
vec3 rimSide(vec3 lc, vec2 D, vec2 fold, vec3 body, float rw, float rq, float up) {
  float face = clamp(dot(nr, D), 0., 1.);
  float cut = 0.;
  for (int k = 1; k <= 4; k++) {
    cut += 1. - art(S + D * .0032 * min(rw, 5.) * float(k), .6 + .35 * float(k) + max(0., log2(rw))).a;
  }
  cut *= .25;
  float hot = cut * cut * (.35 + .65 * face) * rq;
  float band = exp(min(d, 0.) * max(46. / rw, 7.)) * pow(face, 1.6) * rq;
  float wrap = exp(min(d, 0.) * max(13. / sqrt(rw), 5.)) * rq
    * smoothstep(.02, .3, dot(fold, D)) * smoothstep(-.25, .5, dot(nr, D));
  float ht = .25 + .75 * up;
  float peak = max(lc.r, max(lc.g, lc.b));
  float pw = clamp(peak, 0., 1.3);
  float k = clamp((band * .8 + wrap * .7) * ht * pw, 0., .86);
  vec3 hu = lc / max(peak, .001);
  // coloured light stains what it falls on, so it shows on white cloth as well as on dark
  C = mix(C, hu * (.3 + .85 * lum(C)), k);
  return (mix(lc, vec3(dot(lc, vec3(.34))) * 1.1, .18) * hot * 1.9 + lc * body * (band * .3 + wrap * .45)) * ht;
}

void edgeLight() {
  // forms inside the drawing (hair, folds, arms) turn the light too, not only the outline
  vec2 q = vec2(.009, 0.);
  vec4 aX = art(S + q, 2.4);
  vec4 bX = art(S - q, 2.4);
  vec4 aY = art(S + q.yx, 2.4);
  vec4 bY = art(S - q.yx, 2.4);
  vec2 fold = vec2(lum(bX.rgb) - lum(aX.rgb), lum(bY.rgb) - lum(aY.rgb)) * 2.6;
  float up = 1. - smoothstep(.52, 1.02, S.y);
  vec3 body = .2 + C * 1.05;
  vec3 add = vec3(0.);
  float any = clamp(dot(uRL + uRR, vec3(.5)), 0., 1.);
  float rw = exp2((uRB - .25) * 4.);
  float rq = pow(rw, -.22);
  // the light needs something to stand out from: the middle of the body steps back a little
  C *= 1. - .2 * any * smoothstep(-.004, -.075, d) * (1. - f[HOLO]);
  if (dot(uRL, vec3(1.)) >= .001) add += rimSide(uRL, normalize(vec2(-1., -.5)), fold, body, rw, rq, up);
  if (dot(uRR, vec3(1.)) >= .001) add += rimSide(uRR, normalize(vec2(1., -.5)), fold, body, rw, rq, up);
  if (uBk > 0.) add += backlightLeak(up);
  add *= 1. - .75 * f[HOLO];
  C = 1. - (1. - min(C, vec3(1.))) * exp(-add * 1.35);
}

// the glow itself: tight at the shoulders, wide and uneven behind the head, never a ring round the feet
void backlightGlow() {
  float x = (P.x - asp * .5) / asp;
  float o1 = max(d, 0.);
  float hz = 1. - smoothstep(.3, .98, P.y);
  float ang = atan(P.x - asp * .5, .55 - P.y);
  float ray = ns(vec2(ang * 7., t * .12)) * .6 + ns(vec2(ang * 17. + 9., t * .18)) * .4;
  back += uBC * uBk * hz * smoothstep(.6, .3, o1)
    * (exp(-o1 * 60.) * .34 + exp(-o1 * 15.) * .3 + exp(-o1 * 5.) * .34 * smoothstep(.2, .85, ray) * exp(-x * x * 1.6));
}

// a blurred rim also bleeds a little past the outline, on its own side only
void rimBleed() {
  float o1 = max(d, 0.);
  float rs = smoothstep(.25, 1., uRB);
  float up = 1. - smoothstep(.52, 1.02, P.y);
  vec3 sides = uRL * clamp(dot(nr, vec2(-.9, -.44)), 0., 1.) + uRR * clamp(dot(nr, vec2(.9, -.44)), 0., 1.);
  back += sides * exp(-o1 * mix(70., 26., rs)) * rs * .42 * (.3 + .7 * up);
}
`;
