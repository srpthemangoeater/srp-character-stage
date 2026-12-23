/** GLSL for the particle shader: how the shape of each kind is painted. Joined by points-shader.mjs. */

export const PAINT = `
in vec2 v;
in vec2 scr;
flat in float sd;
flat in float bl;
flat in float ra;
flat in vec3 cl;
flat in float al;
flat in float sh;
out vec4 o;

uniform sampler2D uImg;
uniform bool uPic; // false: there is no picture to see through glass

vec3 img(vec2 u) {
  vec2 s = uA > uIA ? vec2(1., uIA / uA) : vec2(uA / uIA, 1.);
  return textureLod(uImg, (u - .5) * s + .5, 1.).rgb;
}

// something that shines: adds light and hardly covers
void light(vec3 c) {
  c *= al;
  c = 1. - exp(-c * 1.5);
  o = vec4(c, dot(c, vec3(.3, .59, .11)) * .3);
}

// something solid
void solid(vec3 c, float cover) {
  o = vec4(min(c, vec3(1.)) * cover, cover);
}

void petal() {
  float n = 1. - .2 * exp(-v.x * v.x * 40.);
  float w = .66 * sqrt(max(0., 1. - v.y * v.y)) * (.74 + .34 * v.y);
  float e = max(abs(v.x) - w, v.y - n);
  float sf = .035 + bl * .42;
  float m = smoothstep(sf, -sf, e);
  if (m < .004) discard;
  float y = v.y * .5 + .5;
  vec3 c = mix(cl * vec3(.86, .6, .68), mix(cl, vec3(1.), .62), smoothstep(0., .95, y));
  c *= .93 + .07 * sin(v.x * 26. / (.35 + y));
  c = mix(c, cl * vec3(.8, .5, .6), exp(-v.x * v.x * 260.) * (1. - y) * .5);
  c *= .7 + .42 * sh;
  c += mix(cl, vec3(1.), .5) * smoothstep(-.16, 0., e) * .16 * (1. - bl);
  solid(c, m * al);
}

// coverage of a leaf or a feather of half width w; mid is its middle vein
float bladeCover(vec2 u, float w, out float mid) {
  float sf = .03 + bl * .42;
  float e = max(abs(u.x) - w, abs(u.y) - .98);
  mid = exp(-u.x * u.x * 900.) * (1. - bl);
  return smoothstep(sf, -sf, e);
}

void leaf() {
  vec2 u = v;
  float y = u.y * .5 + .5;
  u.x += .1 * sin(u.y * 2.2);
  float w = .5 * pow(max(0., 1. - u.y * u.y), .85) * (1. - .28 * u.y) + .012 * sin(u.y * 44.) * (1. - bl);
  float mid;
  float m = bladeCover(u, w, mid);
  if (m < .004) discard;
  vec3 c = mix(cl * vec3(1.05, 1.02, .8), cl * vec3(.72, .5, .45), smoothstep(.1, 1., y) * .6 + .4 * h(sd, 50.));
  float veins = pow(.5 + .5 * sin((u.y - abs(u.x) * .9) * 21.), 10.) * (1. - bl);
  c = mix(c, c * 1.4 + .06, max(mid * .8, veins * .28));
  c *= .62 + .46 * sh;
  solid(c, m * al);
}

void feather() {
  vec2 u = v;
  float y = u.y * .5 + .5;
  u.x += .2 * u.y * u.y - .08;
  float gaps = smoothstep(.55, 1., sin(u.y * 17. + abs(u.x) * 22. + sd)) * (1. - bl);
  float w = .25 * sqrt(max(0., 1. - u.y * u.y)) * (.8 - .3 * u.y) * (1. - .3 * gaps);
  float mid;
  float m = bladeCover(u, w, mid);
  if (m < .004) discard;
  vec3 c = mix(cl, cl * .72, smoothstep(.2, .9, y)) * (.92 + .08 * sin(u.y * 60. - abs(u.x) * 70.));
  c = mix(c, vec3(1.), mid * .5);
  c *= .62 + .46 * sh;
  solid(c, m * al * .9);
}

// a shard with four or five edges that catch the light; behind the cast it bends the picture behind it
void shard() {
  float e = -9.;
  vec2 nn = vec2(0.);
  for (int j = 0; j < 5; j++) {
    if (uV == 1 && j == 4) break;
    float f = float(j);
    float an = (f + .75 * h(sd, 20. + f)) * 1.2566;
    float d = .34 + .6 * h(sd, 30. + f);
    if (uV == 1) {
      an = f * 1.5708 + .7854 + (mod(f, 2.) < .5 ? -.36 : .36);
      d = .4 + .06 * h(sd, 30.);
    }
    vec2 n = vec2(cos(an), sin(an));
    float q = dot(v, n) - d;
    if (q > e) {
      e = q;
      nn = n;
    }
  }
  float sf = .02 + bl * .22;
  float m = smoothstep(sf, -sf, e);
  if (m < .004) discard;
  float edge = smoothstep(-.17, -.02, e) * (1. - bl * .7);
  float lit = .5 + .5 * dot(nn, normalize(vec2(-.6, -.8)));
  float sweep = pow(.5 + .5 * cos(dot(v, vec2(.8, .6)) * 2.2 + sh * 2.), 14.);
  vec3 tint = mix(cl, vec3(1.), .25);
  vec3 c = tint * .3;
  float a = .2;
  if (uPass == 0 && uPic) {
    vec2 u = vec2(scr.x / uA, scr.y);
    vec2 k = nn * edge * .05 + v * .022 + vec2(cos(sh), sin(sh)) * .02;
    c = vec3(img(u + k * 1.18).r, img(u + k).g, img(u + k * .82).b) * 1.18 + tint * .07;
    a = .96;
  }
  c = mix(c, mix(tint * .35, vec3(1.), lit), edge * .62);
  a = max(a, edge * (.3 + .6 * lit));
  c += tint * sweep * .55;
  a = max(a, sweep * .5);
  solid(c, a * m * al);
}

// which pixels of a pattern are filled: a plus, a snowflake or a diamond, a full square, a star, a heart
bool pixelOn(ivec2 q) {
  if (uV == 1) return true;
  if (ra == 1.) return q.x == 1 || q.y == 1;
  if (ra != 2.) return true;
  ivec2 d = abs(q - 2);
  if (uV == 2) return d.x + d.y < 3;
  if (uV == 3) return q.y == 0 ? d.x == 1 : q.y < 3 ? true : q.y == 3 ? d.x < 2 : d.x == 0;
  if (h(sd, 40.) > .5) return d.x + d.y < 3 && !(d.x == 1 && d.y == 1);
  return d.x == 0 || d.y == 0 || d.x == d.y;
}

void pixel() {
  ivec2 q = ivec2(floor((v * .5 + .5) * (ra == 0. ? 1. : ra == 1. ? 3. : 5.)));
  if (!pixelOn(q)) discard;
  float shade = q.x + q.y > (ra == 2. ? 4 : 2) && ra > 0. ? .85 : 0.;
  vec3 c = mix(cl, cl * vec3(.68, .8, 1.), shade);
  o = vec4(c * al, al);
}

// a falling line of light with a bright head
void streak() {
  float y = v.y * .5 + .5;
  float w = mix(.12, 1., pow(y, 2.));
  float x = v.x / w;
  float hy = (v.y - .92) * ra;
  vec3 c = cl * (exp(-x * x * 1.4) * pow(y, 2.6) * .95 + exp(-abs(v.x) * 1.3) * pow(y, 4.) * .16) * smoothstep(.97, .9, v.y);
  float hd = length(vec2(v.x, hy));
  c += mix(cl, vec3(1.), .8) * (exp(-hd * hd * .75) * 1.6) + cl * exp(-hd * .9) * .4;
  light(c * smoothstep(5., 3.6, abs(v.x)));
}

// the brightest stars have rays
void star() {
  float l = length(v);
  float s = exp(-l * l * 1.1) * 1.5 + exp(-l * 1.4) * .22;
  if (bl > .02) {
    vec2 q = abs(v);
    s += (exp(-q.x * 5.5) * exp(-q.y * .42) + exp(-q.y * 5.5) * exp(-q.x * .42)) * .85 * smoothstep(13., 4., l);
    s += exp(-l * .5) * .1;
  }
  light(cl * s * smoothstep(bl > .02 ? 13. : 5., 2., l));
}

// out of focus: a soft disc with a brighter rim, like a lens makes; in focus: a hot core, its glow, and a tail along its path
void spark() {
  float l = length(v);
  float disc = smoothstep(1.12, .86, l) * (.5 + .5 * smoothstep(.45, .95, l));
  float y = v.y;
  float e = y > 0. ? y : y / (1. + ra);
  float m = length(vec2(v.x, e));
  float core = exp(-m * m * 1.5) * 1.7 + exp(-m * 1.25) * .2;
  vec3 hot = mix(cl, vec3(1.), .6 * exp(-m * m * 2.2));
  vec3 sharp = hot * core * smoothstep(5., 3., abs(v.x)) * smoothstep(5. + ra, 3. + ra * .8, abs(y));
  light(mix(sharp, cl * disc, smoothstep(.15, .6, bl)));
}

void main() {
  if (uK == PETALS && uV == 1) leaf();
  else if (uK == PETALS && uV == 2) feather();
  else if (uK == PETALS) petal();
  else if (uK == SHARDS) shard();
  else if (uK == PIXELS) pixel();
  else if (uK == FALL) streak();
  else if (uK == GALAXY) star();
  else spark();
}
`;
