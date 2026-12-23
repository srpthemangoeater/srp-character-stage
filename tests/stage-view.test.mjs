import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultStage, bringOn } from "../scripts/state.mjs";
import { quietly } from "../scripts/stage-view.mjs";

test("a GM's own Studio stage has soft fades only, and the draft itself stays as it is", () => {
  const draft = bringOn(defaultStage(), {
    actorId: "a", name: "A", img: "a.webp", enter: "poof",
    arrive: { kind: "portal", seconds: 2 }, leave: { kind: "dust", color: "#ff6a5c", seconds: 3, dir: -1 }
  });
  const before = structuredClone(draft);
  const [e] = quietly(draft).cast;
  assert.equal(e.enter, "none");
  assert.deepEqual(e.leave, { kind: "none", color: "#ff6a5c", seconds: 3, dir: -1 });
  assert.deepEqual(draft, before);
});

test("the change that ends Studio mode replays no arrival, and everyone keeps their own way of leaving", () => {
  const stage = bringOn(defaultStage(), { actorId: "a", name: "A", img: "a.webp", enter: "poof", leave: { kind: "dust" } });
  const [e] = quietly(stage, { leaving: false }).cast;
  assert.equal(e.enter, "none");
  assert.deepEqual(e.leave, stage.cast[0].leave);
});
