import { test } from "node:test";
import assert from "node:assert/strict";
import { groupActors, sceneColorPlan, MAX_ROWS, sizePercent, leftToRight, frameOf } from "../scripts/director-model.mjs";

const folders = [
  { id: "f1", name: "NPCs", parent: null, sort: 200 },
  { id: "f2", name: "Heroes", parent: null, sort: 100 },
  { id: "f3", name: "Town", parent: "f1", sort: 0 }
];
const people = [
  { id: "h1", name: "Hero", folder: "f2" },
  { id: "n1", name: "Guard", folder: "f1" },
  { id: "t1", name: "Baker", folder: "f3" },
  { id: "x1", name: "Loose", folder: null },
  { id: "s1", name: "Star", folder: "f2" }
];
const opts = (over = {}) => ({ onStage: new Set(), inScene: new Set(), query: "", expanded: new Set(), ...over });
const shape = (sections) => sections.map((s) => `${s.id}:${s.depth}:${s.collapsed ? "c" : "o"}:${s.rows.map((r) => r.id).join(",")}`);

test("names sort naturally, and a search takes any case", () => {
  const list = [{ id: "1", name: "Goblin 10" }, { id: "2", name: "goblin 2" }, { id: "3", name: "Archer" }];
  assert.deepEqual(shape(groupActors(list, [], opts())), ["none:0:o:3,2,1"]);
  assert.deepEqual(shape(groupActors(list, [], opts({ query: "GOB" }))), ["none:0:o:2,1"]);
  assert.deepEqual(groupActors(list, [], opts({ query: "zed" })), []);
});

test("folders follow the sidebar order, collapsed until opened", () => {
  assert.deepEqual(shape(groupActors(people, folders, opts())), ["f2:0:c:", "f1:0:c:", "none:0:o:x1"]);
});

test("an open folder shows its actors and its subfolders", () => {
  assert.deepEqual(shape(groupActors(people, folders, opts({ expanded: new Set(["f1"]) }))),
    ["f2:0:c:", "f1:0:o:n1", "f3:1:c:", "none:0:o:x1"]);
});

test("on stage and in this scene sit on top and leave their folders", () => {
  const out = groupActors(people, folders, opts({ onStage: new Set(["s1"]), inScene: new Set(["n1"]), expanded: new Set(["f1", "f2"]) }));
  assert.deepEqual(shape(out), ["stage:0:o:s1", "scene:0:o:n1", "f2:0:o:h1", "f1:0:o:", "f3:1:c:", "none:0:o:x1"]);
});

test("search opens every folder with a match and hides the rest", () => {
  assert.deepEqual(shape(groupActors(people, folders, opts({ query: "bak" }))), ["f1:0:o:", "f3:1:o:t1"]);
});

test("search results stop at the row limit", () => {
  const many = Array.from({ length: 150 }, (_, i) => ({ id: `a${i}`, name: `a${i}`, folder: null }));
  assert.equal(groupActors(many, [], opts({ query: "a" })).flatMap((s) => s.rows).length, MAX_ROWS);
});

test("an actor in a folder that no longer exists goes to No folder", () => {
  assert.deepEqual(shape(groupActors([{ id: "z", name: "Z", folder: "gone" }], [], opts())), ["none:0:o:z"]);
});

test("each scene image is sampled once, even when sampling fails", () => {
  const st = (src, color = null) => ({ sceneColor: { src, color } });
  assert.equal(sceneColorPlan(st(null), "map.webp"), "sample");
  assert.equal(sceneColorPlan(st("map.webp", [1, 2, 3]), "map.webp"), "keep");
  assert.equal(sceneColorPlan(st("map.webp", null), "map.webp"), "keep");
  assert.equal(sceneColorPlan(st("map.webp", [1, 2, 3]), "other.webp"), "sample");
  assert.equal(sceneColorPlan(st("map.webp", [1, 2, 3]), null), "clear");
  assert.equal(sceneColorPlan(st(null), null), "keep");
});

test("size reads as a percentage of a full-body shot", () => {
  assert.deepEqual([0.933, 1.667, 0.44].map(sizePercent), [100, 179, 47]);
});

test("the cast is listed as it stands, wherever people were put", () => {
  const ids = (...xs) => leftToRight(xs.map((x, i) => ({ actorId: "abc"[i], x }))).map((e) => e.actorId).join("");
  assert.equal(ids(null, null, null), "abc");
  assert.equal(ids(0.9, null, 0.1), "cba");
  assert.equal(ids(0.5, 0.5, 0.2), "cab");
});

test("a size shows as a framing only when it is one", () => {
  assert.deepEqual([0.933, 0.94, 1.667, 2.556, 0.75, 1.2].map(frameOf), ["full", "full", "half", "bust", null, null]);
});
