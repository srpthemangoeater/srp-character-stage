import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultStage } from "../scripts/state.mjs";
import { StageStore, shouldApply, shouldShow } from "../scripts/store.mjs";

const store = (saved, extra = {}) =>
  new StageStore({ read: defaultStage, write: async (v) => saved.push(v), userId: "gm", ...extra });

test("a stale echo of my own save is ignored", () => {
  assert.equal(shouldApply({ rev: 3, by: "gm" }, { rev: 5, by: "gm" }, "gm"), false);
});

test("another GM's write is applied", () => {
  assert.equal(shouldApply({ rev: 3, by: "gm2" }, { rev: 5 }, "gm"), true);
});

test("players see nothing without an active GM", () => {
  const s = { open: true };
  assert.equal(shouldShow(s, { isGM: false, hasActiveGM: false }), false);
  assert.equal(shouldShow(s, { isGM: false, hasActiveGM: true }), true);
  assert.equal(shouldShow({ open: false }, { isGM: true, hasActiveGM: true }), false);
});

test("rapid updates render at once and save at most every 150 ms", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const s = store(saved);
  for (let i = 0; i < 5; i++) s.update((st) => ({ ...st, focus: String(i) }));
  assert.equal(s.state.focus, "4");
  assert.equal(saved.length, 1);
  t.mock.timers.tick(150);
  assert.equal(saved.length, 2);
  assert.equal(saved.at(-1).focus, "4");
  t.mock.timers.tick(150);
  assert.equal(saved.length, 2);
});

test("flush saves the last change", async () => {
  const saved = [];
  const s = store(saved);
  s.update((st) => ({ ...st, focus: "a" }));
  s.update((st) => ({ ...st, focus: "b" }));
  await s.flush();
  assert.equal(saved.at(-1).focus, "b");
});

test("every save carries rev and by", () => {
  const saved = [];
  store(saved).update((st) => st);
  assert.deepEqual([saved[0].rev, saved[0].by], [1, "gm"]);
});

test("subscribers hear local updates and applied writes, not stale echoes", () => {
  const saved = [];
  const s = store(saved);
  const heard = [];
  const off = s.subscribe((st) => heard.push(st.rev));
  s.update((st) => st);
  s.update((st) => st);
  s.receive({ ...saved[0] });
  s.receive({ ...defaultStage(), rev: 9, by: "gm2", open: true });
  off();
  s.update((st) => st);
  assert.deepEqual(heard, [1, 2, 9]);
  assert.equal(s.state.open, true);
});

test("two GMs on the same rev end up with what the server kept", () => {
  const saved = [];
  const b = store(saved, { userId: "gmB" });
  b.update((st) => ({ ...st, backdrop: { src: "fromB", color: null } }));
  b.receive({ ...defaultStage(), rev: 1, by: "gmA", backdrop: { src: "fromA", color: null } });
  assert.equal(b.state.backdrop.src, "fromA");
  b.receive({ ...saved[0] });
  assert.equal(b.state.backdrop.src, "fromB");
});

test("a pending save never re-stamps another GM's state as mine", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const b = store(saved, { userId: "gmB" });
  b.update((st) => ({ ...st, backdrop: { src: "one", color: null } }));
  b.update((st) => ({ ...st, backdrop: { src: "two", color: null } }));
  b.receive({ ...defaultStage(), rev: 9, by: "gmA", backdrop: { src: "fromA", color: null } });
  t.mock.timers.tick(150);
  assert.equal(saved.length, 1);
  assert.equal(b.state.backdrop.src, "fromA");
});

test("received garbage is normalized", () => {
  const s = store([]);
  s.receive({ by: "gm2", rev: 4, cast: [{ actorId: "a", junk: true }] });
  assert.equal("junk" in s.state.cast[0], false);
});

test("a failed save is reported, not thrown", async () => {
  const errors = [];
  const s = new StageStore({ read: defaultStage, write: async () => { throw new Error("nope"); }, userId: "gm", onError: (e) => errors.push(e.message) });
  s.update((st) => st);
  await s.flush();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(errors, ["nope"]);
});

test("a listener that throws stops neither the save nor the other listeners", (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const saved = [];
  const heard = [];
  const s = store(saved);
  s.subscribe(() => { throw new Error("broken view"); });
  s.subscribe((st) => heard.push(st.focus));
  s.update((st) => ({ ...st, focus: "a" }));
  s.receive({ ...defaultStage(), rev: 9, by: "gm2" });
  assert.equal(saved.length, 1);
  assert.deepEqual(heard, ["a", null]);
  assert.equal(logged.mock.callCount(), 2);
  assert.match(logged.mock.calls[0].arguments[0], /srp-character-stage/);
});

test("my own older save still counts when another GM's stage is what I show", () => {
  assert.equal(shouldApply({ rev: 10, by: "gmA" }, { rev: 40, by: "gmB" }, "gmA"), true);
});

test("two GMs on very different revs end up with what the server kept", () => {
  const saved = [];
  const a = store(saved, { userId: "gmA" });
  a.update((st) => ({ ...st, backdrop: { src: "fromA", color: null } }));
  a.receive({ ...defaultStage(), rev: 40, by: "gmB", backdrop: { src: "fromB", color: null } });
  assert.equal(a.state.backdrop.src, "fromB");
  a.receive({ ...saved[0] });
  assert.equal(a.state.backdrop.src, "fromA");
});

test("an edit on top of another GM's lower rev is not undone by my older echo", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const a = store(saved, { userId: "gmA" });
  for (let i = 0; i < 10; i++) a.update((st) => ({ ...st, focus: `old${i}` }));
  t.mock.timers.tick(150);
  a.receive({ ...defaultStage(), rev: 2, by: "gmB", focus: "fromB" });
  a.update((st) => ({ ...st, focus: "newest" }));
  a.receive({ ...saved[1] });
  assert.equal(a.state.focus, "newest");
});
