import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize } from "../scripts/state.mjs";
import { LookMemory, parseLook } from "../scripts/look-memory.mjs";

/** The fields a saved look gained since 1.4.0, at their defaults. */
const NEW = {
  color: "#7fb4ff",
  arrive: { kind: "none", color: null, seconds: 0.9, dir: 1 },
  leave: { kind: "none", color: null, seconds: 1, dir: 1 },
  status: {}
};
const stage = (cast, by = "gm") => ({ ...normalize({ cast }), by });
const memory = (flags = {}) => {
  const writes = [];
  const m = new LookMemory({
    userId: "gm",
    read: (id) => flags[id],
    write: async (id, json) => { writes.push([id, JSON.parse(json)]); flags[id] = json; },
    delay: 800
  });
  return { m, writes };
};

test("my edits are saved once things settle", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory();
  m.observe(stage([{ actorId: "a", size: 1.2, bottom: -0.1 }]));
  m.observe(stage([{ actorId: "a", size: 1.5, bottom: -0.4, fx: { glitch: 0.6 } }]));
  assert.equal(writes.length, 0);
  t.mock.timers.tick(800);
  assert.deepEqual(writes, [["a", { ...NEW, size: 1.5, bottom: -0.4, mirror: false, fx: { glitch: 0.6 } }]]);
});

test("an unchanged look is not written again", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const look = { size: 1.5, bottom: -0.4, mirror: false, fx: {} };
  const { m, writes } = memory({ a: JSON.stringify(look) });
  m.observe(stage([{ actorId: "a", ...look }]));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 0);
});

test("a fresh actor with the default look writes nothing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory();
  m.observe(stage([{ actorId: "a" }]));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 0);
});

test("other GMs' edits are left for them to save", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory();
  m.observe(stage([{ actorId: "a", mirror: true }], "gm2"));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 0);
});

test("switching an effect off really removes it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory({ a: JSON.stringify({ size: null, bottom: null, mirror: false, fx: { glitch: 0.6 } }) });
  m.observe(stage([{ actorId: "a" }]));
  t.mock.timers.tick(800);
  assert.deepEqual(writes, [["a", { ...NEW, size: null, bottom: null, mirror: false, fx: {} }]]);
});

test("a saved look reads back; junk reads as nothing", () => {
  assert.deepEqual(parseLook('{"size":1.2,"bottom":0,"mirror":true,"fx":{"blur":0.5}}'), { size: 1.2, bottom: 0, mirror: true, fx: { blur: 0.5 } });
  assert.deepEqual(parseLook({ size: 1.2 }), { size: 1.2 });
  assert.deepEqual(parseLook("not json"), {});
  assert.deepEqual(parseLook(undefined), {});
});

test("a 1.4.0 look (without the new fields) counts as unchanged", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const look = { size: 1.5, bottom: -0.4, mirror: true, fx: { glitch: 0.6 } };
  const { m, writes } = memory({ a: JSON.stringify(look) });
  m.observe(stage([{ actorId: "a", ...look }]));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 0);
});

test("a changed colour or transition is saved", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory({ a: JSON.stringify({ size: null, bottom: null, mirror: false, fx: {} }) });
  m.observe(stage([{ actorId: "a", color: "#ff0000", arrive: { kind: "dust" } }]));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1].color, "#ff0000");
  assert.equal(writes[0][1].arrive.kind, "dust");
});

test("an actor taken off before things settle keeps its last look", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory();
  m.observe(stage([{ actorId: "a", size: 1.5 }, { actorId: "b" }]));
  m.observe(stage([{ actorId: "b" }]));
  assert.deepEqual(writes.map(([id, look]) => [id, look.size]), [["a", 1.5]]);
  t.mock.timers.tick(800);
  assert.equal(writes.length, 1);
});

test("an actor taken off with nothing changed writes nothing", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { m, writes } = memory();
  m.observe(stage([{ actorId: "a" }]));
  m.observe(stage([]));
  t.mock.timers.tick(800);
  assert.equal(writes.length, 0);
});
