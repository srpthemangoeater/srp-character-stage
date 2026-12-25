import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultStage, bringOn, setOpen, setBackdrop, setFocus, setAllNames, patchScene, takeOff } from "../scripts/state.mjs";
import { StageStore } from "../scripts/store.mjs";
import { Studio } from "../scripts/studio.mjs";

const who = (id, extra = {}) => ({ actorId: id, name: id.toUpperCase(), img: null, ...extra });

function setup({ saved = null, readThrows = false, writeFails = false, delay = 400, liveState, commit, savedOf, identityOf, onError } = {}) {
  const liveWrites = [];
  const live = new StageStore({
    read: () => liveState ?? defaultStage(),
    write: async (v) => { liveWrites.push(v); },
    userId: "gm",
    throttleMs: 1
  });
  const updates = [];
  const origUpdate = live.update.bind(live);
  live.update = (fn) => { updates.push(fn); return origUpdate(fn); };
  const written = [];
  const studio = new Studio({
    live,
    read: () => { if (readThrows) throw new Error("bad"); return saved; },
    write: (v) => { written.push(v); if (writeFails === "throw") throw new Error("w"); if (writeFails === "reject") return Promise.reject(new Error("r")); },
    delay,
    commit,
    savedOf,
    identityOf,
    onError
  });
  return { live, studio, written, updates, liveWrites };
}

test("off: edits pass straight to live and notify once", () => {
  const { live, studio } = setup();
  const heard = [];
  studio.subscribe((s) => heard.push(s.rev));
  studio.update((s) => setBackdrop(s, "a.png", null));
  assert.equal(studio.on, false);
  assert.equal(live.state.backdrop.src, "a.png");
  assert.equal(studio.state, live.state);
  assert.equal(studio.live, live.state);
  assert.deepEqual(heard, [1]);
  assert.equal(studio.dirty, false);
});

test("on: backdrop, cast, scene, focus and names stay out of live", () => {
  const { live, studio, updates } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.update((s) => setFocus(s, "a"));
  studio.update((s) => setBackdrop(s, "x.png", null));
  studio.update((s) => patchScene(s, { rim: true }));
  studio.update((s) => setAllNames(s, false));
  assert.equal(updates.length, 0);
  assert.equal(live.state.cast.length, 0);
  assert.equal(live.state.backdrop.src, null);
  assert.equal(live.state.scene.rim, false);
  assert.equal(live.state.namesShown, true);
  assert.equal(studio.state.cast.length, 1);
  assert.equal(studio.state.focus, "a");
  assert.equal(studio.state.backdrop.src, "x.png");
  assert.equal(studio.state.scene.rim, true);
  assert.equal(studio.state.namesShown, false);
  assert.equal(studio.dirty, true);
});

test("on: state takes open, sceneColor, rev and by from live", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => setBackdrop(s, "x.png", null));
  live.update((s) => ({ ...s, sceneColor: { src: "s", color: [1, 2, 3] } }));
  assert.deepEqual(studio.state.sceneColor, { src: "s", color: [1, 2, 3] });
  assert.equal(studio.state.rev, live.state.rev);
  assert.equal(studio.state.by, "gm");
  assert.equal(studio.state.backdrop.src, "x.png");
});

test("on: open goes live at once and is not dirty", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => setOpen(s, true));
  assert.equal(live.state.open, true);
  assert.equal(studio.state.open, true);
  assert.equal(studio.dirty, false);
  studio.update((s) => setOpen(s, false));
  assert.equal(live.state.open, false);
});

test("on: open sent live changes nothing else in live", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => ({ ...setBackdrop(s, "x.png", null), open: true }));
  assert.equal(live.state.open, true);
  assert.equal(live.state.backdrop.src, null);
  assert.equal(studio.state.backdrop.src, "x.png");
});

test("on: bringing someone on while closed does not open the live stage", () => {
  const { live, studio, updates } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  assert.equal(live.state.open, false);
  assert.equal(studio.state.open, false);
  assert.equal(updates.length, 0);
});

test("on: bringing someone on while open keeps it open and live cast untouched", () => {
  const { live, studio } = setup({ liveState: { ...defaultStage(), open: true } });
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  assert.equal(live.state.open, true);
  assert.equal(live.state.cast.length, 0);
  assert.equal(studio.state.cast.length, 1);
});

test("off: bringing someone on opens live as before", () => {
  const { live, studio } = setup();
  studio.update((s) => bringOn(s, who("a")));
  assert.equal(live.state.open, true);
  assert.equal(live.state.cast.length, 1);
});

test("on: one edit notifies once, also when it opens live", () => {
  const { studio } = setup();
  studio.turnOn();
  const heard = [];
  studio.subscribe(() => heard.push(1));
  studio.update((s) => setBackdrop(s, "x", null));
  studio.update((s) => setOpen(s, true));
  assert.equal(heard.length, 2);
});

test("show writes only the covered fields in exactly one live update and ends clean", () => {
  const { live, studio, updates } = setup({ liveState: { ...defaultStage(), open: true, sceneColor: { src: "s", color: [9, 9, 9] } } });
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.update((s) => setBackdrop(s, "x.png", null));
  const rev = live.state.rev;
  const heard = [];
  studio.subscribe(() => heard.push(1));
  studio.show();
  assert.equal(updates.length, 1);
  assert.equal(live.state.rev, rev + 1);
  assert.equal(live.state.cast[0].actorId, "a");
  assert.equal(live.state.backdrop.src, "x.png");
  assert.equal(live.state.open, true);
  assert.deepEqual(live.state.sceneColor, { src: "s", color: [9, 9, 9] });
  assert.equal(studio.dirty, false);
  assert.equal(studio.on, true);
  assert.equal(heard.length, 1);
});

test("show keeps live closed when it was closed", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.show();
  assert.equal(live.state.open, false);
  assert.equal(live.state.cast.length, 1);
});

test("show does nothing when not dirty", () => {
  const { studio, updates } = setup();
  studio.turnOn();
  studio.show();
  assert.equal(updates.length, 0);
});

test("a one-time enter reaches players on show and then never makes the draft dirty", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a", { enter: "glitch" })));
  assert.equal(studio.dirty, true);
  studio.show();
  assert.equal(live.state.cast[0].enter, "glitch");
  assert.equal(studio.dirty, false);
  // the stage consumes enter on live; the draft still holds it
  live.update((s) => ({ ...s, cast: s.cast.map((c) => ({ ...c, enter: null })) }));
  assert.equal(studio.dirty, false);
});

test("dirty compares only backdrop, scene, cast, focus, names", () => {
  const { live, studio } = setup();
  studio.turnOn();
  live.update((s) => ({ ...s, open: true, sceneColor: { src: "q", color: null } }));
  assert.equal(studio.dirty, false);
  studio.update((s) => setBackdrop(s, "x", null));
  assert.equal(studio.dirty, true);
  studio.update((s) => setBackdrop(s, null, null));
  assert.equal(studio.dirty, false);
});

test("the draft never goes through live.update except in show", () => {
  const { studio, updates, live } = setup();
  const seen = [];
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.update((s) => setBackdrop(s, "x", null));
  studio.update((s) => setOpen(s, true));
  for (const fn of updates) seen.push(fn(live.state));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].cast.length, 0);
  assert.equal(seen[0].backdrop.src, null);
});

test("undo returns the draft to live", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.update((s) => setBackdrop(s, "x", null));
  const heard = [];
  studio.subscribe(() => heard.push(1));
  studio.undo();
  assert.equal(studio.dirty, false);
  assert.equal(studio.state.cast.length, 0);
  assert.equal(live.state.cast.length, 0);
  assert.equal(heard.length, 1);
  studio.undo();
  assert.equal(heard.length, 1);
});

test("turnOff discarding drops the draft and state is live", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.turnOff({ show: false });
  assert.equal(studio.on, false);
  assert.equal(live.state.cast.length, 0);
  assert.equal(studio.state, live.state);
  assert.equal(studio.dirty, false);
});

test("turnOff showing writes the draft to live first", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  studio.turnOff({ show: true });
  assert.equal(studio.on, false);
  assert.equal(live.state.cast.length, 1);
  assert.equal(studio.state, live.state);
});

test("turning on twice or off twice does nothing and notifies nobody", () => {
  const { studio, written } = setup();
  const heard = [];
  studio.subscribe(() => heard.push(1));
  studio.turnOff({ show: false });
  assert.equal(heard.length, 0);
  assert.equal(written.length, 0);
  studio.turnOn();
  assert.equal(heard.length, 1);
  studio.turnOn();
  assert.equal(heard.length, 1);
  assert.equal(written.length, 1);
});

test("turnOn copies live", () => {
  const live0 = { ...defaultStage(), backdrop: { src: "b", color: null } };
  const { studio } = setup({ liveState: live0 });
  studio.turnOn();
  assert.equal(studio.state.backdrop.src, "b");
  assert.equal(studio.dirty, false);
});

test("another GM's change while on keeps the draft, notifies and recomputes dirty", () => {
  const { live, studio } = setup();
  studio.turnOn();
  studio.update((s) => setBackdrop(s, "mine", null));
  const heard = [];
  studio.subscribe((s) => heard.push(s.backdrop.src));
  live.receive({ ...defaultStage(), rev: 9, by: "gm2", open: true });
  assert.deepEqual(heard, ["mine"]);
  assert.equal(studio.state.backdrop.src, "mine");
  assert.equal(studio.state.open, true);
  assert.equal(studio.state.rev, 9);
  assert.equal(studio.dirty, true);
  live.receive({ ...defaultStage(), rev: 10, by: "gm2", backdrop: { src: "mine", color: null } });
  assert.equal(studio.dirty, false);
});

test("off: another GM's change notifies once", () => {
  const { live, studio } = setup();
  const heard = [];
  studio.subscribe(() => heard.push(1));
  live.receive({ ...defaultStage(), rev: 2, by: "gm2" });
  assert.equal(heard.length, 1);
});

test("refresh notifies once", () => {
  const { studio } = setup();
  studio.turnOn();
  const heard = [];
  studio.subscribe(() => heard.push(1));
  studio.refresh();
  assert.equal(heard.length, 1);
});

test("saving the draft is debounced; turning on, off and flush write at once", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { studio, written } = setup();
  studio.turnOn();
  assert.equal(written.length, 1);
  assert.equal(written[0].on, true);
  studio.update((s) => setBackdrop(s, "a", null));
  studio.update((s) => setBackdrop(s, "b", null));
  assert.equal(written.length, 1);
  t.mock.timers.tick(399);
  assert.equal(written.length, 1);
  t.mock.timers.tick(1);
  assert.equal(written.length, 2);
  assert.equal(written[1].draft.backdrop.src, "b");
  studio.update((s) => setBackdrop(s, "c", null));
  studio.flush();
  assert.equal(written.length, 3);
  assert.equal(written[2].draft.backdrop.src, "c");
  t.mock.timers.tick(1000);
  assert.equal(written.length, 3);
  studio.update((s) => setBackdrop(s, "d", null));
  studio.turnOff({ show: false });
  assert.equal(written.length, 4);
  assert.deepEqual(written[3], { on: false, draft: null });
  t.mock.timers.tick(1000);
  assert.equal(written.length, 4);
});

test("the draft is restored after a reload", () => {
  const first = setup();
  first.studio.turnOn();
  first.studio.update((s) => bringOn(s, who("a")));
  first.studio.update((s) => setBackdrop(s, "x", null));
  first.studio.flush();
  const saved = JSON.parse(JSON.stringify(first.written.at(-1)));
  const again = setup({ saved });
  assert.equal(again.studio.on, true);
  assert.equal(again.studio.state.cast[0].actorId, "a");
  assert.equal(again.studio.state.backdrop.src, "x");
  assert.equal(again.studio.dirty, true);
});

test("a restored draft is normalized", () => {
  const { studio } = setup({ saved: { on: true, draft: { cast: [{ actorId: "a", junk: 1 }, { nope: 1 }], focus: "zzz", scene: { grade: "bogus" } } } });
  assert.equal(studio.on, true);
  assert.equal("junk" in studio.state.cast[0], false);
  assert.equal(studio.state.cast.length, 1);
  assert.equal(studio.state.focus, null);
  assert.equal(studio.state.scene.grade, "match");
});

test("garbage or unreadable saved values mean off", () => {
  for (const saved of [null, undefined, "x", 5, [], {}, { on: true }, { on: true, draft: "x" }, { on: "yes", draft: {} }, { on: false, draft: {} }]) {
    assert.equal(setup({ saved }).studio.on, false, JSON.stringify(saved));
  }
  const t = setup({ readThrows: true });
  assert.equal(t.studio.on, false);
});

test("write failures are logged, not thrown", async (t) => {
  const logged = [];
  t.mock.method(console, "error", (...a) => logged.push(a));
  for (const mode of ["throw", "reject"]) {
    const { studio } = setup({ writeFails: mode });
    studio.turnOn();
    studio.update((s) => setBackdrop(s, "x", null));
    await studio.flush();
    await new Promise((r) => setImmediate(r));
  }
  assert.ok(logged.length >= 4);
  assert.equal(logged[0][0], "srp-character-stage |");
});

test("takeOff in the draft keeps live cast", () => {
  const { live, studio } = setup();
  studio.update((s) => bringOn(s, who("a")));
  studio.turnOn();
  studio.update((s) => takeOff(s, "a"));
  assert.equal(studio.state.cast.length, 0);
  assert.equal(live.state.cast.length, 1);
  assert.equal(studio.dirty, true);
});

test("a throwing listener stops neither the others nor the save", (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { studio, written } = setup();
  studio.turnOn();
  const heard = [];
  studio.subscribe(() => { throw new Error("bad listener"); });
  studio.subscribe((s) => heard.push(s.backdrop.src));
  studio.update((s) => setBackdrop(s, "x", null));
  assert.deepEqual(heard, ["x"]);
  t.mock.timers.tick(400);
  assert.equal(written.at(-1).draft.backdrop.src, "x");
});

test("turnOff with show ends off and saved off even when a live subscriber throws", (t) => {
  t.mock.method(console, "error", () => {});
  const { live, studio, written } = setup();
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a")));
  live.subscribe(() => { throw new Error("bad live listener"); });
  studio.turnOff({ show: true });
  assert.equal(studio.on, false);
  assert.equal(live.state.cast.length, 1);
  assert.deepEqual(written.at(-1), { on: false, draft: null });
});

test("a listener that updates during a notification leaves later listeners on the current state", () => {
  const { studio } = setup();
  studio.turnOn();
  let done = false;
  let last = null;
  studio.subscribe(() => {
    if (done) return;
    done = true;
    studio.update((s) => setBackdrop(s, "second", null));
  });
  studio.subscribe((s) => { last = s; });
  studio.update((s) => setBackdrop(s, "first", null));
  assert.equal(studio.state.backdrop.src, "second");
  assert.equal(last, studio.state);
});

// ---- changes to actors that wait with the draft ----
const committed = (over = {}) => {
  const commits = [];
  return { commits, ...setup({ commit: (changes) => { commits.push(changes); }, ...over }) };
};

test("off: a change to an actor is committed at once", async () => {
  const { studio, commits, written } = committed();
  await studio.setPending("a", { censor: "question" });
  assert.deepEqual(commits, [{ a: { censor: "question" } }]);
  assert.deepEqual(studio.pendingFor("a"), {});
  assert.equal(written.length, 0);
});

test("on: changes to actors wait, add up, count as a change and notify", () => {
  const { studio, commits } = committed();
  studio.turnOn();
  let heard = 0;
  studio.subscribe(() => heard++);
  studio.setPending("a", { art: "x.webp" });
  studio.setPending("a", { displayName: "Someone" });
  assert.deepEqual(studio.pendingFor("a"), { art: "x.webp", displayName: "Someone" });
  assert.deepEqual(studio.pendingFor("b"), {});
  assert.equal(studio.dirty, true);
  assert.equal(heard, 2);
  assert.equal(commits.length, 0);
});

test("on: a change back to what the actor has is no change", () => {
  const { studio } = committed({ savedOf: () => ({ art: null, displayName: "Old", censor: "off" }) });
  studio.turnOn();
  studio.setPending("a", { censor: "question", displayName: "New" });
  studio.setPending("a", { censor: "off" });
  assert.deepEqual(studio.pendingFor("a"), { displayName: "New" });
  studio.setPending("a", { displayName: "Old" });
  assert.equal(studio.dirty, false);
});

test("show commits the waiting changes once and ends clean", () => {
  const { studio, commits, updates } = committed();
  studio.turnOn();
  studio.setPending("a", { censor: "blocks" });
  studio.show();
  studio.show();
  assert.deepEqual(commits, [{ a: { censor: "blocks" } }]);
  assert.equal(studio.dirty, false);
  assert.equal(updates.length, 0, "the stage itself had not changed");
  assert.equal(studio.on, true);
});

test("turning off commits the waiting changes with show and drops them without", async () => {
  const { studio, commits } = committed();
  studio.turnOn();
  studio.setPending("a", { art: "x.webp" });
  studio.turnOff({ show: true });
  assert.deepEqual(commits, [{ a: { art: "x.webp" } }]);
  await studio.flush();
  studio.turnOn();
  studio.setPending("a", { art: "y.webp" });
  studio.turnOff();
  studio.turnOn();
  assert.deepEqual(studio.pendingFor("a"), {});
  assert.equal(commits.length, 1);
});

test("undo drops the waiting changes", () => {
  const { studio, commits } = committed();
  studio.turnOn();
  studio.setPending("a", { art: "x.webp" });
  studio.undo();
  assert.equal(studio.dirty, false);
  assert.deepEqual(studio.pendingFor("a"), {});
  assert.equal(commits.length, 0);
});

test("waiting changes survive a reload; anything else in there is dropped", () => {
  const first = committed();
  first.studio.turnOn();
  first.studio.setPending("a", { displayName: null, art: "x.webp" });
  first.studio.flush();
  const saved = JSON.parse(JSON.stringify(first.written.at(-1)));
  Object.assign(saved.pending, { b: "text", c: { junk: 1, censor: 5 }, d: { censor: "blocks", art: 3 } });
  const { studio } = committed({ saved });
  assert.deepEqual(studio.pendingFor("a"), { displayName: null, art: "x.webp" });
  assert.deepEqual([studio.pendingFor("b"), studio.pendingFor("c"), studio.pendingFor("d")], [{}, {}, { censor: "blocks" }]);
  assert.equal(studio.dirty, true);
});

test("a commit that throws keeps the changes while Studio is on, is reported and stops nothing", async () => {
  for (const commit of [() => { throw new Error("no"); }, () => Promise.reject(new Error("no"))]) {
    const errors = [];
    const { live, studio } = setup({ commit, onError: (e) => errors.push(e.message) });
    studio.turnOn();
    studio.setPending("a", { art: "x.webp" });
    studio.update((s) => setBackdrop(s, "b.png", null));
    studio.show();
    assert.equal(live.state.backdrop.src, "b.png");
    await studio.flush();
    assert.deepEqual(studio.pendingFor("a"), { art: "x.webp" });
    assert.equal(studio.dirty, true);
    // Studio can't be left with Show either: the change would be lost
    studio.update((s) => setBackdrop(s, "c.png", null));
    studio.turnOff({ show: true });
    assert.equal(live.state.backdrop.src, "c.png");
    await studio.flush();
    assert.equal(studio.on, true);
    assert.deepEqual(studio.pendingFor("a"), { art: "x.webp" });
    studio.turnOff({ show: false });
    assert.equal(studio.on, false);
    assert.equal(await studio.setPending("a", { art: "x.webp" }), false);
    assert.deepEqual(errors, ["no", "no", "no"]);
  }
});

test("Studio goes off with Show once the actors are saved, unless there are new changes by then", async () => {
  const { studio, written } = setup({ commit: () => new Promise((r) => setTimeout(r, 10)) });
  studio.turnOn();
  studio.setPending("a", { displayName: "Lady" });
  studio.turnOff({ show: true });
  assert.equal(studio.on, true);
  await studio.flush();
  assert.equal(studio.on, false);
  assert.equal(written.at(-1).on, false);
  studio.turnOn();
  studio.setPending("a", { displayName: "Lord" });
  studio.turnOff({ show: true });
  studio.update((s) => setBackdrop(s, "new.png", null));
  await studio.flush();
  assert.equal(studio.on, true);
  assert.equal(studio.state.backdrop.src, "new.png");
});

test("switched off right after Show, a change that then fails is not lost; Discard drops only what is new", async () => {
  const { studio } = setup({ commit: async (changes) => { await new Promise((r) => setTimeout(r, 10)); return Object.keys(changes); }, onError: () => {} });
  studio.turnOn();
  studio.setPending("a", { displayName: "Lady" });
  studio.show();
  studio.update((s) => setBackdrop(s, "new.png", null));
  studio.turnOff({ show: false });
  assert.equal(studio.state.backdrop.src, null);
  await studio.flush();
  assert.equal(studio.on, true);
  assert.deepEqual(studio.pendingFor("a"), { displayName: "Lady" });
});

test("when some actors can't be saved, the others are and only the failed changes wait again", async () => {
  const saved = [];
  const errors = [];
  let refuse = true;
  const { studio } = setup({
    commit: async (changes) => {
      const failed = Object.keys(changes).filter((id) => refuse && id === "b");
      saved.push(...Object.keys(changes).filter((id) => !failed.includes(id)));
      return failed;
    },
    onError: (e) => errors.push(e)
  });
  studio.turnOn();
  for (const id of ["a", "b", "c"]) studio.setPending(id, { censor: "question" });
  let heard = 0;
  studio.show();
  assert.equal(studio.dirty, false);
  assert.deepEqual(studio.pendingFor("b"), { censor: "question" }, "still known while it is being saved");
  studio.subscribe(() => heard++);
  studio.setPending("b", { art: "new.webp" });
  await studio.flush();
  assert.deepEqual(saved, ["a", "c"]);
  assert.deepEqual([studio.pendingFor("a"), studio.pendingFor("b"), studio.pendingFor("c")], [{}, { censor: "question", art: "new.webp" }, {}]);
  assert.equal(errors.length, 1);
  assert.equal(heard, 2);
  refuse = false;
  studio.show();
  await studio.flush();
  assert.equal(studio.dirty, false);
  assert.deepEqual(studio.pendingFor("b"), {});
});

test("flush waits for the actors", async () => {
  let done = false;
  const { studio } = setup({ commit: async () => { await new Promise((r) => setTimeout(r, 20)); done = true; } });
  studio.turnOn();
  studio.setPending("a", { art: "x.webp" });
  studio.show();
  await studio.flush();
  assert.equal(done, true);
});

test("an edit that goes with a change: with the draft at once, live only once the actor is saved", async () => {
  let refuse = true;
  const { live, studio } = setup({ commit: async (changes) => (refuse ? Object.keys(changes) : []), onError: () => {} });
  const edit = (s, change) => bringOn(s, who("a", { censor: change.censor }));
  assert.equal(await studio.setPending("a", { censor: "blocks" }, edit), false);
  assert.equal(live.state.cast.length, 0);
  refuse = false;
  const saving = studio.setPending("a", { censor: "blocks" }, edit);
  // decided when it was asked for: Studio turned on meanwhile doesn't make it a draft
  studio.turnOn();
  assert.equal(live.state.cast.length, 0);
  assert.equal(await saving, true);
  assert.equal(live.state.cast[0].censor, "blocks");
  assert.equal(studio.state.cast[0].censor, "blocks");
  assert.equal(studio.dirty, false);
  studio.setPending("a", { censor: "question" }, edit);
  assert.equal(live.state.cast[0].censor, "blocks");
});

// ---- names while two GMs work ----
/** Actors with what is saved on them, as main.mjs reads them. */
const people = (flags) => (id, pending) => (flags[id] ? { name: "real", censor: "off", ...flags[id], ...pending } : null);

test("show takes name and censoring from the actor, not from an older draft", () => {
  const flags = { a: {}, b: {} };
  const { live, studio } = setup({ identityOf: people(flags) });
  live.update((s) => bringOn(s, who("a", { name: "real", censor: "off" })));
  studio.turnOn();
  // another GM censors a
  flags.a = { name: "???", censor: "question" };
  live.update((s) => ({ ...s, cast: s.cast.map((e) => ({ ...e, name: "???", censor: "question" })) }));
  assert.equal(studio.dirty, false, "only the name differs");
  studio.update((s) => setBackdrop(s, "x.png", null));
  studio.update((s) => bringOn(s, who("gone", { name: "Late", censor: "off" })));
  studio.setPending("b", { censor: "blocks", name: "■■■■" });
  studio.update((s) => bringOn(s, who("b", { name: "real" })));
  studio.show();
  assert.deepEqual(live.state.cast.map((e) => [e.name, e.censor]), [["???", "question"], ["Late", "off"], ["■■■■", "blocks"]]);
  assert.equal(studio.state.cast[0].name, "???");
  assert.equal(studio.dirty, false);
});

test("a name changed in the draft alone reaches the stage on show", () => {
  const { live, studio } = setup({ identityOf: people({ a: {} }) });
  live.update((s) => bringOn(s, who("a", { name: "real", censor: "off" })));
  studio.turnOn();
  studio.setPending("a", { name: "???", censor: "question" });
  studio.show();
  assert.equal(live.state.cast[0].name, "???");
});

test("show with a change waiting for a deleted actor keeps their entry and ends clean", async () => {
  const flags = { a: {} };
  const commits = [];
  const { live, studio } = setup({ identityOf: people(flags), commit: (changes) => { commits.push(changes); } });
  studio.turnOn();
  studio.update((s) => bringOn(s, who("a", { name: "real", censor: "off" })));
  studio.setPending("a", { name: "???", censor: "question" }, (s) => ({ ...s, cast: s.cast.map((e) => ({ ...e, name: "???", censor: "question" })) }));
  delete flags.a;
  studio.show();
  await studio.flush();
  assert.equal(live.state.cast[0].name, "???");
  assert.deepEqual(studio.pendingFor("a"), {});
  assert.equal(studio.dirty, false);
});

test("a restored draft takes the names as they are now", () => {
  const draft = bringOn(defaultStage(), who("a", { name: "real", censor: "off" }));
  const { studio } = setup({ saved: { on: true, draft }, identityOf: people({ a: { name: "???", censor: "question" } }) });
  assert.deepEqual([studio.state.cast[0].name, studio.state.cast[0].censor], ["???", "question"]);
});

test("syncDraft changes the draft only, and does nothing with Studio off", () => {
  const { live, studio } = setup();
  const rename = (s) => ({ ...s, cast: s.cast.map((c) => ({ ...c, img: "new.webp" })) });
  studio.update((s) => bringOn(s, who("a")));
  studio.syncDraft("a", rename);
  assert.equal(studio.state.cast[0].img, null);
  studio.turnOn();
  studio.syncDraft("a", rename);
  assert.equal(studio.state.cast[0].img, "new.webp");
  assert.equal(live.state.cast[0].img, null);
});
