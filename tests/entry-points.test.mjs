import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultStage, bringOn } from "../scripts/state.mjs";
import { artOf, castEntryFor, syncEntry, displayNameOf, draftEntryFor, savedChangesOf, saveChanges, saveAll, identityOf, actorMenuEntries, addSceneControl, ART_FLAG } from "../scripts/entry-points.mjs";

const actor = (over = {}) => ({ id: "a1", name: "Charlotte", img: "p.webp", getFlag: () => undefined, ...over });
const fakeStore = (state = defaultStage()) => ({ state, update(fn) { this.state = fn(this.state); } });
const li = { dataset: { entryId: "a1" } };

test("stage art wins over the portrait", () => {
  assert.equal(artOf(actor({ getFlag: (scope, key) => (key === ART_FLAG ? "stage.webp" : undefined) })), "stage.webp");
});

test("the portrait is the fallback", () => {
  assert.equal(artOf(actor()), "p.webp");
});

test("a cast entry snapshots id, name and art", () => {
  assert.deepEqual(castEntryFor(actor()), { actorId: "a1", name: "Charlotte", img: "p.webp", censor: "off" });
});

const flagged = (flags) => actor({ getFlag: (scope, key) => flags[key] });

test("a display name set on the actor replaces its name", () => {
  assert.equal(castEntryFor(flagged({ displayName: "The Doctor" })).name, "The Doctor");
  assert.equal(displayNameOf(flagged({})), "Charlotte");
});

test("a censored actor's real name never reaches the stage", () => {
  const e = castEntryFor(flagged({ censor: "question" }));
  assert.deepEqual([e.name, e.censor], ["???", "question"]);
  assert.doesNotMatch(JSON.stringify(e), /Charlotte/);
});

test("the GM gets Bring on stage for an actor that is off stage", () => {
  const store = fakeStore();
  const [bring, take] = actorMenuEntries({ store, getActor: () => actor(), isGM: true });
  assert.deepEqual([bring.visible(li), take.visible(li)], [true, false]);
  bring.onClick(new Event("click"), li);
  assert.equal(store.state.cast[0].actorId, "a1");
  assert.equal(store.state.open, true);
});

test("the GM gets Take off stage for an actor on stage", () => {
  const store = fakeStore(bringOn(defaultStage(), { actorId: "a1", name: "C", img: "p.webp" }));
  const [bring, take] = actorMenuEntries({ store, getActor: () => actor(), isGM: true });
  assert.deepEqual([bring.visible(li), take.visible(li)], [false, true]);
  take.onClick(new Event("click"), li);
  assert.equal(store.state.cast.length, 0);
});

test("players get neither entry", () => {
  const [bring, take] = actorMenuEntries({ store: fakeStore(), getActor: () => actor(), isGM: false });
  assert.deepEqual([bring.visible(li), take.visible(li)], [false, false]);
});

test("the Stage tool is a GM-only button in the token controls", () => {
  let opened = 0;
  const controls = { tokens: { tools: {} } };
  addSceneControl(controls, { isGM: false, open: () => opened++ });
  const tool = controls.tokens.tools.srpCharacterStage;
  assert.deepEqual([tool.button, tool.visible], [true, false]);
  tool.onChange(new Event("click"), true);
  assert.equal(opened, 1);
});

test("missing token controls do not throw", () => {
  assert.doesNotThrow(() => addSceneControl({}, { isGM: true, open: () => {} }));
});

test("the remembered look rides along in the cast entry", () => {
  const look = { size: 2.556, bottom: -1.578, mirror: false, fx: { shake: 0.3 } };
  const e = castEntryFor(flagged({ look }));
  assert.deepEqual([e.size, e.bottom, e.mirror, e.fx], [2.556, -1.578, false, { shake: 0.3 }]);
});

test("the remembered colour, arriving and leaving reach the stage", () => {
  const look = {
    color: "#ff6a5c",
    arrive: { kind: "portal", color: null, seconds: 2, dir: 1 },
    leave: { kind: "dust", color: "#c89bff", seconds: 0.8, dir: -1 }
  };
  const [e] = bringOn(defaultStage(), castEntryFor(flagged({ look: JSON.stringify(look) }))).cast;
  assert.deepEqual({ color: e.color, arrive: e.arrive, leave: e.leave }, look);
});

test("no remembered look means auto placement", () => {
  const e = castEntryFor(actor());
  assert.equal(e.size, undefined);
});

test("what waits with a Studio draft wins over what is saved on the actor", () => {
  const a = flagged({ art: "old.webp", displayName: "Old", censor: "blocks" });
  const entry = (pending) => {
    const { name, img, censor } = draftEntryFor({ pendingFor: (id) => (id === "a1" ? pending : null) }, a);
    return [name, img, censor];
  };
  assert.deepEqual(entry({ art: "new.webp", displayName: "New", censor: "off" }), ["New", "new.webp", "off"]);
  assert.deepEqual(entry({ art: null, displayName: null, censor: "initial" }), ["C■■■■■■■■", "p.webp", "initial"]);
  assert.deepEqual(entry({}), ["■■■", "old.webp", "blocks"]);
  assert.equal(draftEntryFor({}, a).img, "old.webp", "a store without a draft");
});

test("changes are saved on the actor in one write; going back to its own removes the flag", async () => {
  globalThis._del = "removed";
  const flags = { art: "old.webp", censor: "blocks" };
  const calls = [];
  const a = actor({ getFlag: (scope, key) => flags[key], update: async (data) => { calls.push(data.flags["srp-character-stage"]); } });
  assert.deepEqual(savedChangesOf(a), { art: "old.webp", displayName: null, censor: "blocks" });
  await saveChanges(a, { art: "new.webp" });
  await saveChanges(a, { displayName: null, censor: "off" });
  await saveChanges(a, { displayName: "X", censor: "question" });
  await saveChanges(a, { displayName: null });
  assert.deepEqual(calls, [{ art: "new.webp" }, { censor: "removed" }, { displayName: "X", censor: "question" }]);
});

test("saving several actors: one that fails stops nobody, a deleted one is no failure", async (t) => {
  t.mock.method(console, "error", () => {});
  const saved = [];
  const person = (id) => actor({ id, update: async () => { if (id === "b") throw new Error("no"); saved.push(id); } });
  const failed = await saveAll({ a: { art: "x" }, b: { art: "x" }, gone: { art: "x" }, c: { art: "x" } }, (id) => (id === "gone" ? undefined : person(id)));
  assert.deepEqual([saved, failed], [["a", "c"], ["b"]]);
});

test("name and censoring as the stage gets them, with what waits", () => {
  const a = flagged({ displayName: "Old", censor: "blocks" });
  assert.deepEqual(identityOf(a), { name: "■■■", censor: "blocks" });
  assert.deepEqual(identityOf(a, { displayName: "New", censor: "off" }), { name: "New", censor: "off" });
});

test("a new name or picture on the sheet reaches the entry; a hidden name stays hidden", () => {
  const on = (a) => bringOn(defaultStage(), castEntryFor(a));
  const s = on(actor());
  assert.equal(syncEntry(s, actor()), s);
  const next = syncEntry(s, actor({ name: "Lord Varn", img: "v.webp" }));
  assert.deepEqual([next.cast[0].name, next.cast[0].img], ["Lord Varn", "v.webp"]);
  const hidden = on(flagged({ censor: "question" }));
  assert.equal(syncEntry(hidden, actor({ name: "Lord Varn", getFlag: (_s, k) => ({ censor: "question" })[k] })), hidden);
  assert.equal(syncEntry(defaultStage(), actor()).cast.length, 0);
});
