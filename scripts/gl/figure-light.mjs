/**
 * GLSL for the character shader, part 3: backlight and rim light. Joined into one shader by
 * figure-shader.mjs, which declares what they share.
 *
 * All of it is measured on the figure's shape under a Gaussian blur, blurred(), never on the distance to
 * the outline or on the brightness of the drawing: the first has creases where two edges are equally
 * near, the second turns every fold and pen line into a dab of light.
 */

export const LIGHTS = `
// how much a point is turned towards the light from D: the blurred shape, and the same moved by one sigma
// each way. 1 at an edge that faces it, 0 deep inside and at every other edge
float facing(vec2 p, vec2 D, float sigma) {
  return clamp((blurred(p - D * sigma, sigma) - blurred(p + D * sigma, sigma)) * 1.45, 0., 1.);
}

// backlight, first half: the side facing us falls into shade, more in the middle of the body than at its edges
void backlightShade() {
  float core = smoothstep(.5, 1., blurred(S, .045));
  float dk = uBk * (.34 + .34 * core) * smoothstep(-.1, .5, S.y);
  vec3 sh = C * mix(vec3(1.), uBC * .5 + .38, .55);
  C = mix(C, sh * .46, dk);
}

// second half: light from behind leaks round the top edges and glows through thin parts such as hair, cloth and wings
vec3 backlightLeak(float up) {
  float near = clamp(2. - 2. * blurred(S, .009), 0., 1.);
  float thin = clamp(2. - 2. * blurred(S, .02), 0., 1.);
  float top = .4 + .6 * facing(S, vec2(0., -1.), .02);
  vec3 thru = pow(max(C, vec3(.04)), vec3(.55)) * uBC;
  return (uBC * near * near * 1.5 + thru * thin * .75) * top * uBk * (.15 + .85 * up);
}

// one side of the rim light: a hot thin edge, and a band along it that dies away into the figure
// lc: its colour, D: where it comes from, sigma: how soft it is, rq: how much that thins it out
vec3 rimSide(vec3 lc, vec2 D, vec3 body, float sigma, float rq, float up) {
  float cut = 0.;
  for (int k = 1; k <= 4; k++) {
    cut += 1. - art(S + D * .0032 * min(sigma / .016, 5.) * float(k), .6 + .35 * float(k) + max(0., log2(sigma / .016))).a;
  }
  cut *= .25;
  float band = facing(S, D, sigma);
  float wide = facing(S, D, min(sigma * 2.6, .125));
  float hot = cut * cut * (.25 + .75 * band) * rq;
  float ht = .25 + .75 * up;
  float peak = max(lc.r, max(lc.g, lc.b));
  float k = clamp((band * .62 + wide * .3) * rq * ht * clamp(peak, 0., 1.3), 0., .8);
  vec3 hu = lc / max(peak, .001);
  // coloured light stains what it falls on, so it shows on white cloth as well as on dark; pen lines stay dark
  C = mix(C, hu * (.1 + 1.02 * lum(C)), k);
  return (mix(lc, vec3(dot(lc, vec3(.34))) * 1.1, .18) * hot * 1.9 + lc * body * (band * .34 + wide * .16) * rq) * ht;
}

void edgeLight() {
  float up = 1. - smoothstep(.52, 1.02, S.y);
  vec3 body = .08 + C * 1.15;
  vec3 add = vec3(0.);
  float any = clamp(dot(uRL + uRR, vec3(.5)), 0., 1.);
  float rw = exp2((uRB - .25) * 4.);
  float rq = pow(rw, -.22);
  float sigma = .016 * rw;
  // the light needs something to stand out from: the middle of the body steps back a little
  C *= 1. - .2 * any * smoothstep(.55, 1., blurred(S, .03)) * (1. - f[HOLO]);
  if (dot(uRL, vec3(1.)) >= .001) add += rimSide(uRL, normalize(vec2(-1., -.5)), body, sigma, rq, up);
  if (dot(uRR, vec3(1.)) >= .001) add += rimSide(uRR, normalize(vec2(1., -.5)), body, sigma, rq, up);
  if (uBk > 0.) add += backlightLeak(up);
  add *= 1. - .75 * f[HOLO];
  C = 1. - (1. - min(C, vec3(1.))) * exp(-add * 1.35);
}

// beams that fan out from the figure and drift slowly
float beams() {
  float x = (P.x - asp * .5) / asp;
  float o1 = max(d, 0.);
  float ang = atan(P.x - asp * .5, .55 - P.y);
  float ray = ns(vec2(ang * 7., t * .12)) * .6 + ns(vec2(ang * 17. + 9., t * .18)) * .4;
  return exp(-o1 * 5.) * smoothstep(.6, .3, o1) * smoothstep(.2, .85, ray) * exp(-x * x * 1.6);
}

// the glow itself, from above, never round the feet: the shape behind the figure under Gaussian blurs. As
// rays it keeps the two close ones, and beams take the place of the wide one
void backlightGlow() {
  float hz = 1. - smoothstep(.3, .98, P.y);
  float glow = blurred(S, .02) * .22 + blurred(S, .05) * .5;
  float far = uRays < 1. ? blurred(S, .125) * .9 : 0.;
  if (uRays > 0.) far = mix(far, beams() * .42, uRays);
  back += uBC * uBk * hz * (glow + far);
}

// a blurred rim also bleeds a little past the outline, on its own side only
void rimBleed() {
  float rs = smoothstep(.25, 1., uRB);
  float sigma = mix(.012, .05, rs);
  float up = 1. - smoothstep(.52, 1., P.y);
  back += (uRL * facing(S, normalize(vec2(-1., -.5)), sigma) + uRR * facing(S, normalize(vec2(1., -.5)), sigma)) * rs * .5 * up;
}
`;
