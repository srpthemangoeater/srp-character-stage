import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { defaultStage, bringOn, takeOff, patchEntry, rankOf, toFront, normalize } from "../scripts/state.mjs";
import { placeOf, slotX } from "../scripts/layout.mjs";
import { ARRIVE_KINDS, isPixel } from "../scripts/fx-catalog.mjs";
import { ARRIVALS, EXITS, revealOf, lengthOf } from "../scripts/pixel/effects.mjs";
import { ENTER_KINDS, ENTER_ICONS } from "../scripts/actor-menu.mjs";

const on = (s, id, extra = {}) => bringOn(s, { actorId: id, name: id, img: `${id}.webp`, ...extra });
const ids = (s) => s.cast.map((c) => c.actorId);

test("an arrival puts a dragged actor back in the automatic line-up, keeping its height and size", () => {
  let s = on(on(defaultStage(), "a"), "b");
  s = patchEntry(s, "a", { x: 0.7, bottom: 0.12, size: 1.2 });
  s = on(s, "c");
  const a = s.cast.find((c) => c.actorId === "a");
  assert.equal(a.x, null);
  assert.equal(a.bottom, 0.12);
  assert.equal(a.size, 1.2);
  // a was dragged right of b, so the left-to-right order follows that; c arrives at the right end
  assert.deepEqual(ids(s), ["b", "a", "c"]);
  assert.equal(placeOf(s.cast[1], 1, 3).x, slotX(1, 3));
});

test("reflow keeps who is drawn in front", () => {
  let s = on(on(defaultStage(), "a"), "b");
  s = toFront(patchEntry(s, "b", { x: 0.05 }), "a");
  const before = { a: rankOf(s, "a"), b: rankOf(s, "b") };
  s = on(s, "c");
  assert.ok(rankOf(s, "a") > rankOf(s, "b"));
  assert.equal(rankOf(s, "a"), before.a);
  assert.equal(rankOf(s, "b"), before.b);
});

test("a departure also respreads the rest", () => {
  let s = on(on(on(defaultStage(), "a"), "b"), "c");
  s = takeOff(patchEntry(s, "c", { x: 0.02 }), "b");
  assert.deepEqual(ids(s), ["c", "a"]);
  assert.ok(s.cast.every((c) => c.x === null));
  assert.equal(takeOff(s, "zzz"), s);
});

test("an entrance rides on the entry; unknown ones are dropped", () => {
  assert.equal(on(defaultStage(), "a", { enter: "poof" }).cast[0].enter, "poof");
  assert.equal(on(defaultStage(), "a", { enter: "nope" }).cast[0].enter, null);
  assert.equal(normalize({ cast: [{ actorId: "a", enter: "portal" }] }).cast[0].enter, "portal");
});

test("whoever arrives in a pixel effect shows up during it, and who leaves in one goes during it", () => {
  assert.equal(revealOf("fade"), 0);
  assert.deepEqual([revealOf("poof"), revealOf("arcane"), revealOf("thunder"), revealOf("portal")], [0.16, 0.22, 0.12, 0.7]);
  for (const arrival of Object.values(ARRIVALS)) assert.ok(arrival.reveal > 0 && arrival.reveal < lengthOf(arrival));
  for (const exit of Object.values(EXITS)) assert.ok(exit.gone > 0 && exit.gone < lengthOf(exit) / 2);
});

test("the entrance menu offers every arrival but none, each with a name and an icon", async () => {
  const lang = JSON.parse(await readFile(new URL("../lang/en.json", import.meta.url), "utf8"));
  assert.deepEqual(ENTER_KINDS, ARRIVE_KINDS.slice(1));
  assert.ok(ENTER_KINDS.some(isPixel));
  for (const kind of ENTER_KINDS) {
    assert.ok(lang.SRPSTAGE.Enter[kind], `name of ${kind}`);
    assert.ok(ENTER_ICONS[kind], `icon of ${kind}`);
  }
});
