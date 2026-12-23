/**
 * What the shaders share: noise, named indices, the full-area vertex shader, and turning source text
 * into a program with its uniform locations already looked up.
 */

/** Hash, value noise, five-octave noise and luminance, for any fragment shader. */
export const NOISE = `
float h1(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 h2(vec2 p) {
  return vec2(h1(p), h1(p + 71.7));
}

float ns(vec2 p) {
  vec2 i = floor(p);
  vec2 u = fract(p);
  u = u * u * (3. - 2. * u);
  float top = mix(h1(i), h1(i + vec2(1, 0)), u.x);
  float bottom = mix(h1(i + vec2(0, 1)), h1(i + 1.), u.x);
  return mix(top, bottom, u.y);
}

float fb(vec2 p) {
  float s = 0.;
  float w = .5;
  for (int i = 0; i < 5; i++) {
    s += w * ns(p);
    p = p * 2.03 + 17.1;
    w *= .5;
  }
  return s;
}

float lum(vec3 c) {
  return dot(c, vec3(.3, .59, .11));
}
`;

/** One quad over the whole viewport; U runs 0-1 from the top left corner. */
export const AREA_VERTEX = `#version 300 es
in vec2 c;
out vec2 U;

void main() {
  U = c;
  gl_Position = vec4(c.x * 2. - 1., 1. - c.y * 2., 0., 1.);
}`;

/** GLSL constants that number a list of slugs: ["rain", "snow"] gives RAIN = 0, SNOW = 1. */
export const indices = (slugs, prefix = "") => slugs.map((slug, i) => `const int ${prefix}${slug.toUpperCase()} = ${i};`).join("\n");

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

/**
 * Start compiling and linking; the corner of the quad (`c`) is always attribute 0. The browser may do
 * this beside everything else, until the first question about the program: finishProgram() waits for it.
 */
export function startProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
  for (const shader of shaders) gl.attachShader(program, shader);
  gl.bindAttribLocation(program, 0, "c");
  gl.linkProgram(program);
  return { program, shaders };
}

/** @returns {{program: WebGLProgram, at: Object<string, WebGLUniformLocation>}|null} null when it can't be built */
export function finishProgram(gl, { program, shaders }) {
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  if (!linked && !gl.isContextLost()) {
    console.error("SRP Character Stage | shader:", gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s)));
  }
  for (const shader of shaders) gl.deleteShader(shader);
  if (!linked) {
    gl.deleteProgram(program);
    return null;
  }
  const at = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i).name.replace("[0]", "");
    at[name] = gl.getUniformLocation(program, name);
  }
  return { program, at };
}
