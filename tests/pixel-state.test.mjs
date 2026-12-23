import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultStage, normalize, bringOn, takeOff, setStatus, setTransition, playAction, clearActorFx, clearAllFx, lookOf, canonicalLook, changedLooks
} from "../scripts/state.mjs";
import { STATUS_FX, ACTION_KINDS, ACTOR_FX, SCENE_FX, ARRIVE_KINDS, LEAVE_KINDS, DISSOLVES, isPixel } from "../scripts/fx-catalog.mjs";
import { ActionLog, TOO_LATE } from "../scripts/action-log.mjs";
import { Studio } from "../scripts/studio.mjs";
import { StageStore } from "../scripts/store.mjs";

const on = (s, id, more = {}) => bringOn(s, { actorId: id, name: id, img: `${id}.webp`, ...more });
const cast = () => on(on(defaultStage(), "a"), "b");
const entry = (s, id) => s.cast.find((c) => c.actorId === id);

test("the catalog: what 1.5.0 knew is still there, and every pixel effect has the tag", () => {
  assert.deepEqual(ARRIVE_KINDS.slice(0, 10), ["none", "fade", "glitch", "decay", "dust", "shred", "poof", "arcane", "thunder", "portal"]);
  assert.deepEqual(LEAVE_KINDS.slice(0, 6), ["none", "fade", "glitch", "decay", "dust", "shred"]);
  assert.deepEqual(ARRIVE_KINDS.slice(10), ["summon", "respawn", "warp", "feathers"]);
  assert.deepEqual(LEAVE_KINDS.slice(6), ["poof", "blink", "warp", "soul"]);
  assert.equal(STATUS_FX.length, 12);
  assert.equal(ACTION_KINDS.length, 13);
  const pixel = [...STATUS_FX, ...ACTION_KINDS, ...ARRIVE_KINDS.slice(6), ...LEAVE_KINDS.slice(6)];
  assert.deepEqual(pixel.filter((key) => !isPixel(key)), []);
  assert.deepEqual([...ACTOR_FX, ...SCENE_FX, ...DISSOLVES, "none"].filter(isPixel), []);
});

test("a status has a strength, several can be on, and it goes with null", () => {
  let s = setStatus(setStatus(cast(), "a", "burning", 0.8), "a", "stunned", 4);
  assert.deepEqual(entry(s, "a").status, { burning: 0.8, stunned: 1 });
  assert.deepEqual(entry(s, "b").status, {});
  assert.deepEqual(normalize(s), s);
  s = setStatus(s, "a", "burning", null);
  assert.deepEqual(entry(s, "a").status, { stunned: 1 });
  assert.equal(setStatus(s, "a", "metal", 1), s);
  assert.equal(setStatus(s, "nobody", "burning", 1), s);
});

test("states and looks without a status, or with rubbish in it, load as before", () => {
  const { status, ...old } = entry(cast(), "a");
  const loaded = normalize({ cast: [old, { actorId: "c", status: { burning: "x", nope: 1, frozen: 0.5 } }] });
  assert.deepEqual(loaded.cast.map((e) => e.status), [{}, { frozen: 0.5 }]);
  assert.deepEqual(loaded.actions, []);
  assert.deepEqual(canonicalLook({ size: 1 }).status, {});
});

test("a status is part of the look someone is remembered with", () => {
  const s = setStatus(cast(), "a", "frozen", 0.6);
  const look = lookOf(entry(s, "a"));
  assert.deepEqual(look.status, { frozen: 0.6 });
  assert.deepEqual(entry(on(takeOff(s, "a"), "a", look), "a").status, { frozen: 0.6 });
  const saved = new Map(cast().cast.map((e) => [e.actorId, JSON.stringify(canonicalLook({}))]));
  assert.deepEqual(changedLooks(s.cast, saved).map(([id]) => id), ["a"]);
});

test("clearing someone takes the status too", () => {
  const s = setStatus(setStatus(cast(), "a", "frozen", 1), "b", "sleep", 1);
  assert.deepEqual(clearActorFx(s, "a").cast.map((e) => e.status), [{}, { sleep: 1 }]);
  assert.deepEqual(clearAllFx(s).cast.map((e) => e.status), [{}, {}]);
});

test("the new ways to come and go; an unknown one keeps what was", () => {
  let s = setTransition(cast(), "a", "leave", { kind: "warp" });
  assert.equal(entry(s, "a").leave.kind, "warp");
  assert.equal(entry(setTransition(s, "a", "leave", { kind: "portal" }), "a").leave.kind, "warp");
  assert.equal(entry(setTransition(s, "a", "arrive", { kind: "summon" }), "a").arrive.kind, "summon");
  assert.equal(normalize({ cast: [{ actorId: "a", leave: { kind: "from the future" } }] }).cast[0].leave.kind, "none");
});

test("actions: the ids grow, the last few stay, only for someone on stage", () => {
  let s = cast();
  assert.equal(playAction(s, "nobody", "hit", 1), s);
  assert.equal(playAction(s, "a", "nope", 1), s);
  for (let i = 1; i <= 9; i++) s = playAction(s, i % 2 ? "a" : "b", "hit", 1000 + i);
  assert.deepEqual(s.actions.map((a) => a.id), [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(s.actions.at(-1), { id: 9, actorId: "a", kind: "hit", at: 1009 });
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).actions, s.actions);
  assert.deepEqual(normalize({ actions: [{ id: 1.5 }, null, { id: 3, actorId: "a", kind: "nope" }, { id: 2, actorId: "a", kind: "heal" }] }).actions, [{ id: 2, actorId: "a", kind: "heal", at: 0 }]);
});

test("a client plays what is new, once, and never what happened before it came", () => {
  const see = (log, s, more) => log.next(s, { now: 5000, shown: true, ...more }).map((a) => a.id);
  let s = playAction(cast(), "a", "hit", 5000);
  const log = new ActionLog();
  assert.deepEqual(see(log, s), [], "on load");
  assert.deepEqual(see(log, s), []);
  s = playAction(playAction(s, "a", "crit", 5000), "b", "heal", 5000);
  assert.deepEqual(see(log, s), [2, 3], "two in one save");
  assert.deepEqual(see(log, s), [], "the same state again");
  s = playAction(s, "a", "hit", 5000);
  assert.deepEqual(see(log, s, { shown: false }), []);
  assert.deepEqual(see(log, s), [], "the stage was closed when it happened");
  s = playAction(s, "a", "hit", 5000);
  assert.deepEqual(see(log, s, { now: 5000 + TOO_LATE }), [], "after a reconnect");
  s = takeOff(playAction(s, "a", "hit", 5000), "a");
  assert.deepEqual(see(log, s), [], "who isn't there any more");
  s = playAction(cast(), "a", "hit", 5500);
  assert.deepEqual(see(log, s), [1], "somebody saved a stage without its actions, and the ids start again");
});

test("Studio: an action of the draft reaches neither its saved state nor the live stage", async () => {
  let written = null;
  let draft = null;
  const live = new StageStore({ read: () => cast(), write: (v) => { written = v; }, userId: "gm" });
  const studio = new Studio({ live, read: () => null, write: (v) => { draft = v; }, delay: 0 });
  studio.turnOn();
  studio.update((s) => playAction(s, "a", "hit", 1));
  studio.update((s) => setStatus(s, "a", "burning", 1));
  await studio.flush();
  assert.equal(written, null);
  assert.deepEqual(studio.live.actions, []);
  assert.equal(JSON.stringify(draft).includes('"hit"'), false);
  assert.equal(studio.live.cast[0].status.burning, undefined);
  studio.show();
  assert.equal(studio.live.cast[0].status.burning, 1);
  assert.deepEqual(studio.live.actions, []);
});

test("an action alone leaves nothing to show in Studio", () => {
  const live = new StageStore({ read: () => cast(), write: () => {}, userId: "gm" });
  const studio = new Studio({ live, read: () => null, write: () => {} });
  studio.turnOn();
  studio.update((s) => playAction(s, "a", "hit", 1));
  assert.equal(studio.dirty, false);
  studio.turnOff();
});
