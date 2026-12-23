/** GLSL for the particle shader: where a particle of each kind is at a time. Joined by points-shader.mjs. */

export const PATHS = `
// the numbers that make a particle itself, each 0-1
struct Seed {
  float a, b, e, g;
  float z;
};

// a place along the strip; pad widens it so nothing starts in view
float along(float s, float pad) {
  return uX.x + (s - .5) * (uX.y + pad);
}

// a life of d seconds: L is how far through it the particle is, n which life it is on
void life(float t, float d, float b, out float n, out float L) {
  float u = t / d + b;
  n = floor(u);
  L = fract(u);
}

vec2 motesPath(Seed s, float t, out float L) {
  L = fract(s.a + (t * .0035 + uWt * .012) * (.5 + s.z));
  float rise = uV == 2 ? .025 + .03 * s.e : .004 + .007 * s.e;
  vec2 at = vec2(along(L, 0.), fract(s.b - t * rise) * 1.3 - .15);
  vec2 bob = vec2(
    .055 * sin(t * .21 + s.g * 6.3) + .018 * sin(t * .57 + s.e * 9.),
    .045 * sin(t * .17 + s.e * 6.3) + .015 * cos(t * .49 + s.g * 9.)
  );
  return at + (uV == 1 ? 2.1 : 1.) * bob;
}

vec2 embersPath(float i, Seed s, float t, out float L) {
  float n;
  float d = 3.2 + 5. * s.a;
  if (uV == 2) {
    // ash sinks
    life(t, d * 2.6, s.b, n, L);
    float from = h(i, n + 11.);
    float sway = h(i, floor(t / d + s.b) + 23.);
    float x0 = mix(along(from, 0.), uO.x + (from - .5) * (.1 + .5 * L), uPt);
    return vec2(x0 + .07 * sin(L * 9. + sway * 6.3) + uW * .4 * L, mix(-.06, uO.y, uPt) + 1.16 * L);
  }
  life(t, d, s.b, n, L);
  float from = h(i, n + 11.);
  float sway = h(i, n + 23.);
  float x0 = mix(along(from, 0.), uO.x + (from - .5) * (.1 + .3 * L), uPt);
  vec2 at = vec2(
    x0 + (.03 + .13 * L) * sin(L * (4. + 7. * s.g) + sway * 6.3) + .016 * sin(t * 2.3 + sway * 9.) + uW * .3 * L * L,
    mix(1.06, uO.y, uPt) - 1.2 * pow(L, .8) * (.45 + .7 * sway)
  );
  if (uV == 1) at.x += (.04 + .17 * L) * sin(L * 17. + t * .9 + floor(s.e * 3.) * 2.09);
  return at;
}

vec2 petalsPath(float i, Seed s, float t, out float L) {
  float n;
  life(t, 8. + 8. * s.a, s.b, n, L);
  float from = h(i, n + 11.);
  float w = L * (8. + 7. * s.g) + s.e * 6.3;
  return vec2(along(from, .25) - uW * .3 + uW * .6 * L + .085 * sin(w), -.12 + 1.27 * L + .022 * cos(w * 2.));
}

// styles: scattered, spiral, band
vec2 galaxyPath(Seed s, float t) {
  if (uV == 1) {
    float R = .03 + .85 * pow(s.b, .75);
    float an = floor(s.a * 3.) * 2.0944 + R * 6.2 + (s.e + s.g - 1.) * (.62 - .3 * R) - t * .022;
    vec2 q = vec2(cos(an), sin(an) * .5) * R;
    return uO + vec2(q.x * .95 - q.y * .3, q.y + q.x * .22);
  }
  if (uV == 2) {
    float len = (s.a - .5) * (uA + .6) + .012 * sin(t * .1 + s.e * 6.);
    float w = (s.b + s.g + s.e - 1.5) * .34;
    return vec2(uA * .5, .42) + vec2(.94, -.3) * len + vec2(.3, .94) * w;
  }
  vec2 at = vec2(along(s.a, 0.), s.b * 1.1 - .05);
  return at + (vec2(s.a * uX.y, s.b) - vec2(uA * .42, .5)) * .03 * sin(t * .05) * s.z;
}

vec2 pixelsPath(float i, Seed s, float t, out float L) {
  float n;
  life(t, 6. + 7. * s.a - 3. * s.z, s.b, n, L);
  return vec2(
    along(h(i, n + 11.), .1) - uW * .2 + uW * .4 * L + .03 * sin(L * 14. + s.e * 6.3),
    -.06 + 1.14 * L
  );
}

vec2 shardsPath(Seed s, float t, out float L) {
  L = fract(s.a + (t * .006 + uWt * .014) * (.4 + s.z));
  vec2 at = vec2(along(L, 0.), fract(s.b - t * .006 * (.5 + s.e)) * 1.36 - .18);
  return at + vec2(.03 * sin(t * .2 + s.e * 6.3), .035 * sin(t * .26 + s.g * 6.3));
}

// styles: down, up, slanted
vec2 fallPath(float i, Seed s, float t, out float L) {
  float n;
  life(t, (2.4 + 3.4 * s.a) * mix(1.25, .75, s.z), s.b, n, L);
  vec2 at = vec2(
    along(h(i, n + 11.), .1) - uW * .08 + uW * .17 * L,
    -.12 + 1.75 * L * (.65 + .35 * L)
  );
  if (uV == 1) at.y = 1. - at.y;
  if (uV == 2) at.x += (at.y - .5) * .62;
  return at;
}

// styles: all ways, a fountain, a ring
vec2 burstPath(float i, Seed s, float t, out float L) {
  if (uV == 2) {
    L = fract(t / 3.6 + floor(s.b * 2.) * .5);
    float an = s.a * 6.2832;
    float R = .02 + 1.15 * pow(L, .7) * (1. + .09 * (s.g - .5) - .16 * pow(s.e, 6.));
    return uO + vec2(cos(an), sin(an) * .82) * R;
  }
  float n;
  life(t, 2.6 + 3.8 * s.a, s.b, n, L);
  float way = h(i, n + 11.);
  if (uV == 1) {
    float th = (way - .5) * 1.1;
    float push = .75 + .5 * s.e;
    return uO + vec2(sin(th) * 1.15 * L * push, -2.3 * cos(th) * L * push + 2.7 * L * L);
  }
  float an = way * 6.2832;
  float R = .02 + 1.35 * pow(L, 2.1) * (.55 + .6 * s.e);
  return uO + vec2(cos(an), sin(an) * .82) * R;
}

// styles: three rings, a sphere, a double helix; z is set here because they turn round their middle
vec2 orbitPath(float i, Seed s, float t, inout float L, out float z) {
  if (uV == 1) {
    float cp = 1. - 2. * s.b;
    float sp = sqrt(1. - cp * cp);
    float an = s.a * 6.2832 + t * .2;
    float R = .46 + .03 * pow(s.g, 4.);
    z = .5 + .5 * sin(an) * sp;
    return uO + vec2(cos(an) * sp * R, cp * R + sin(an) * sp * R * .25);
  }
  if (uV == 2) {
    L = fract(s.b + t * (.03 + .008 * s.e));
    float an = L * 11. + step(.5, s.a) * 3.1416 + t * .3 + (s.g - .5) * .35;
    float R = .3 + .05 * (s.e - .5);
    z = .5 + .5 * sin(an);
    return uO + vec2(cos(an) * R, .55 - 1.1 * L + sin(an) * R * .22);
  }
  float k = floor(s.a * 3.);
  float an = t * (.16 + .1 * s.b) * (k == 1. ? -1. : 1.) + s.e * 6.2832;
  float R = .42 + .13 * k + .1 * s.g + .035 * sin(t * .5 + s.e * 20.);
  float tilt = (k - 1.) * .3;
  vec2 q = vec2(cos(an) * R, sin(an) * R * .24);
  z = .5 + .5 * sin(an);
  return uO + vec2(q.x, q.y + q.x * tilt + (h(i, 9.) - .5) * .13 + (k - 1.) * .1 + .015 * sin(t * .8 + s.g * 9.));
}

// where particle i is at time t; L is how far through its life it is
vec3 pathOf(float i, float t, out float L) {
  Seed s = Seed(h(i, 1.), h(i, 2.), h(i, 3.), h(i, 4.), h(i, 6.));
  float z = s.z;
  L = .5;
  vec2 at;
  if (uK == MOTES) at = motesPath(s, t, L);
  else if (uK == EMBERS) at = embersPath(i, s, t, L);
  else if (uK == PETALS) at = petalsPath(i, s, t, L);
  else if (uK == GALAXY) {
    at = galaxyPath(s, t);
    z = pow(z, 2.2) * .55;
  }
  else if (uK == PIXELS) at = pixelsPath(i, s, t, L);
  else if (uK == SHARDS) at = shardsPath(s, t, L);
  else if (uK == FALL) at = fallPath(i, s, t, L);
  else if (uK == BURST) {
    at = burstPath(i, s, t, L);
    z = L * .8 + .1 * s.e;
  }
  else at = orbitPath(i, s, t, L, z);
  return vec3(at, z);
}
`;
