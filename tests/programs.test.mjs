/** Building the shaders beside everything else: what the opening waits for, and what comes later. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Programs } from "../scripts/gl/programs.mjs";

/** A context whose programs are linked when `done` says so. */
function fakeContext(done) {
  const none = () => {};
  return {
    LINK_STATUS: 1, ACTIVE_UNIFORMS: 2,
    getExtension: () => ({ COMPLETION_STATUS_KHR: 3 }),
    getProgramParameter: (program, what) => (what === 3 ? done() : what === 2 ? 0 : true),
    createProgram: () => ({}), createShader: () => ({}), isContextLost: () => false,
    shaderSource: none, compileShader: none, attachShader: none, bindAttribLocation: none, linkProgram: none,
    deleteShader: none, deleteProgram: none, flush: none
  };
}
const SOURCES = { figure: ["", ""], finish: ["", ""], water: ["", ""] };
const until = async (truth) => {
  for (let i = 0; i < 60 && !truth(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(truth());
};

test("the opening waits for what every stage needs, and for the rest only where it is needed", async () => {
  let built = false;
  const programs = new Programs(fakeContext(() => built), SOURCES, new Set(["finish", "water"]));
  assert.equal(programs.ready("water"), true, "nothing is being built yet: it can be built when it is asked for");
  assert.equal(programs.warmUp(), true);
  assert.equal(programs.ready("water"), false);
  built = true;
  await until(() => programs.ready("figure"));
  built = false;
  assert.equal(programs.warmUp(), false);
  assert.equal(programs.warmUp(["finish"]), true);
  built = true;
  await until(() => !programs.warmUp(["finish"]));
  await until(() => programs.ready("water"));
  programs.dispose();
});

test("it says whether the browser builds them beside everything else", () => {
  const plain = { ...fakeContext(() => true), getExtension: () => null };
  assert.equal(new Programs(plain, SOURCES).beside, false);
  assert.equal(new Programs(fakeContext(() => true), SOURCES).beside, true);
});
