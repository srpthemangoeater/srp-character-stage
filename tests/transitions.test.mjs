import { test } from "node:test";
import assert from "node:assert/strict";
import { Transitions } from "../scripts/transitions.mjs";
import { revealOf, EXITS, lengthOf } from "../scripts/pixel/effects.mjs";
import { SECONDS } from "../scripts/tempo.mjs";

const DT = 1 / 30;
const spec = (kind, more = {}) => ({ kind, color: null, seconds: 1.3, dir: 1, ...more });
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
/** How much of the figure there is, 0-1. */
const there = (t, id, now) => {
  const at = t.at(id, now);
  return at.opacity * (1 - at.progress);
};
/** The largest change between frames while `act(now, frame)` runs alongside. */
function largestStep(t, id, from, to, act = () => {}) {
  let last = null;
  let most = 0;
  for (let i = 0; from + i * DT <= to; i++) {
    const now = from + i * DT;
    act(i);
    const v = there(t, id, now);
    if (last !== null) most = Math.max(most, Math.abs(v - last));
    last = v;
  }
  return most;
}

test("someone nobody has told to move is simply there", () => {
  const t = new Transitions();
  assert.deepEqual(t.at("a", 5), { progress: 0, kind: "none", opacity: 1, color: null, dir: 1 });
  assert.ok(t.settled(5));
});

test("arriving runs from gone to there, leaving the other way", () => {
  const t = new Transitions();
  t.arrive("a", spec("dust", { color: "#ff0000", dir: -1, seconds: 2 }), 10);
  assert.deepEqual(t.at("a", 10), { progress: 1, kind: "dust", opacity: 1, color: "#ff0000", dir: -1 });
  near(t.at("a", 10.5).progress, 0.75);
  assert.ok(!t.settled(11.9));
  assert.equal(t.at("a", 12.01).progress, 0);
  assert.ok(t.settled(12.01));
  t.leave("a", { actorId: "a" }, spec("decay", { seconds: 1 }), 20);
  near(t.at("a", 20.25).progress, 0.25);
  assert.deepEqual(t.leavers(20.5), [{ actorId: "a" }]);
  assert.deepEqual(t.leavers(21.01), []);
  assert.ok(t.settled(21.01));
});

test("none is a short soft fade whatever its seconds say, fast at first", () => {
  const t = new Transitions();
  t.arrive("a", spec("none", { seconds: 4 }), 0);
  assert.deepEqual([t.at("a", 0).opacity, t.at("a", 0).progress], [0, 0]);
  assert.ok(t.at("a", 0.1).opacity > 0.33 && t.at("a", 0.1).opacity < 1);
  assert.equal(t.at("a", SECONDS.soft + 0.01).opacity, 1);
});

for (const kind of ["poof", "arcane", "thunder", "portal", "summon", "respawn", "warp", "feathers"]) {
  test(`${kind}: hidden until it is revealed, then fades in; the effect is announced once`, () => {
    const t = new Transitions();
    t.arrive("a", spec(kind), 3);
    assert.deepEqual(t.cues(3), [{ id: "a", name: `arrive.${kind}`, at: 3 }]);
    assert.deepEqual(t.cues(3.1), []);
    const reveal = revealOf(kind);
    assert.equal(t.at("a", 3 + reveal - 0.01).opacity, 0);
    assert.ok(t.at("a", 3 + reveal + 0.1).opacity > 0.33);
    assert.equal(t.at("a", 3 + reveal + SECONDS.soft + 0.01).opacity, 1);
  });
}

for (const [kind, exit] of Object.entries(EXITS)) {
  test(`${kind}: there until the effect covers them, then gone, a leaver until it is over`, () => {
    const t = new Transitions();
    const entry = { actorId: "a" };
    t.leave("a", entry, spec(kind), 3);
    assert.deepEqual(t.cues(3), [{ id: "a", name: `leave.${kind}`, at: 3 }]);
    assert.equal(there(t, "a", 3 + exit.gone - 0.01), 1);
    assert.equal(there(t, "a", 3 + exit.gone + 0.11), 0);
    assert.deepEqual(t.leavers(3 + lengthOf(exit) - 0.05), [entry]);
    assert.deepEqual(t.leavers(3 + lengthOf(exit) + 0.05), []);
    assert.equal(there(t, "a", 3 + lengthOf(exit) + 0.05), 0);
  });
}

test("quick on, off, on: turned round where it is, and one figure is fully there", () => {
  for (const [on, off] of [["dust", "decay"], ["none", "none"], ["none", "warp"], ["warp", "soul"], ["shred", "none"], ["portal", "glitch"], ["none", "fade"]]) {
    const t = new Transitions();
    const step = largestStep(t, "a", 0, 6, (i) => {
      if (i === 0) t.arrive("a", spec(on), 0);
      if (i === 25) t.leave("a", { actorId: "a" }, spec(off), i * DT);
      if (i === 32) t.arrive("a", spec(on), i * DT);
    });
    assert.ok(step < 0.25, `${on}/${off}: ${step}`);
    assert.equal(there(t, "a", 6), 1);
    assert.deepEqual(t.leavers(6), []);
    assert.ok(t.settled(6));
  }
});

test("back before anything of the exit was seen: no pixel effect over a figure that is all there", () => {
  for (const [frames, announced] of [[0, 0], [1, 0], [30, 1]]) {
    const t = new Transitions();
    t.leave("a", { actorId: "a" }, spec("dust"), 5);
    t.arrive("a", spec("thunder"), 5 + frames * DT);
    assert.equal(t.cues(6.5).length, announced, `after ${frames} frames`);
    assert.equal(there(t, "a", 8), 1);
  }
});

test("leaving before anything was seen is over at once", () => {
  const t = new Transitions();
  t.arrive("a", spec("portal"), 0);
  t.leave("a", { actorId: "a" }, spec("decay"), 0.2);
  assert.deepEqual(t.leavers(0.21), []);
});

test("preview of leaving: gone for a moment, back with a soft fade, never a leaver", () => {
  const t = new Transitions();
  t.preview("a", "leave", spec("dust", { seconds: 1 }), 0);
  near(t.at("a", 0.5).progress, 0.5);
  assert.deepEqual(t.leavers(0.5), []);
  const back = 1 + SECONDS.previewAway;
  assert.equal(there(t, "a", back - 0.05), 0);
  assert.ok(t.at("a", back + 0.1).opacity > 0.33);
  const end = back + SECONDS.previewBack + 0.01;
  assert.equal(there(t, "a", end), 1);
  assert.ok(t.settled(end));
});

test("preview of arriving steps out softly first, and announces a pixel effect when it starts", () => {
  const t = new Transitions();
  let cues = [];
  const step = largestStep(t, "a", 0, 3, (i) => {
    if (i === 0) t.preview("a", "arrive", spec("poof"), 0);
    cues.push(...t.cues(i * DT).map((c) => [c.kind, i * DT]));
  });
  assert.ok(step < 0.25, String(step));
  assert.equal(cues.length, 1);
  assert.ok(cues[0][1] > 0.1);
  assert.equal(there(t, "a", 3), 1);
});

test("previews restarted while a slider moves, and a real exit during one, don't jump", () => {
  const t = new Transitions();
  const step = largestStep(t, "a", 0, 9, (i) => {
    if (i === 0 || i === 20 || i === 70) t.preview("a", "leave", spec("shred"), i * DT);
    if (i === 90) t.preview("a", "arrive", spec("dust"), i * DT);
    if (i === 110) t.leave("a", { actorId: "a" }, spec("decay"), i * DT);
    if (i === 120) t.arrive("a", spec("fade"), i * DT);
  });
  assert.ok(step < 0.25, String(step));
  assert.equal(there(t, "a", 9), 1);
});

test("a preview never interrupts a real arrival or exit", () => {
  const t = new Transitions();
  t.arrive("a", spec("dust"), 0);
  t.preview("a", "leave", spec("shred"), 0.5);
  assert.equal(t.at("a", 0.6).kind, "dust");
  assert.equal(there(t, "a", 1.31), 1);
});

test("settle ends everything at once: arrivals are there, leavers and previews are over", () => {
  const t = new Transitions();
  t.arrive("a", spec("dust"), 0);
  t.leave("b", { actorId: "b" }, spec("dust"), 0);
  t.preview("c", "leave", spec("dust"), 0);
  t.settle();
  assert.ok(t.settled(0));
  assert.equal(there(t, "a", 0), 1);
  assert.deepEqual(t.leavers(0), []);
  assert.deepEqual(t.cues(0), []);
});
