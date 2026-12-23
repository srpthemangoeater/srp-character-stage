import { test } from "node:test";
import assert from "node:assert/strict";
import { Quality } from "../scripts/quality.mjs";

test("automatic quality steps down from full to light to basic, and stays there", () => {
  const quality = new Quality("auto");
  assert.equal(quality.now, "full");
  assert.equal(quality.judge(40), false);
  assert.equal(quality.judge(50), true);
  assert.equal(quality.now, "light");
  assert.equal(quality.judge(50), false, "taking the effects away needs a slower computer");
  assert.equal(quality.judge(80), true);
  assert.equal(quality.now, "basic");
  assert.equal(quality.judge(500), false);
  assert.equal(quality.now, "basic");
});

test("a picked quality is kept, however slow", () => {
  for (const picked of ["full", "light", "basic"]) {
    const quality = new Quality(picked);
    assert.equal(quality.judge(500), false);
    assert.equal(quality.now, picked);
  }
});

test("back to automatic it goes on where it was", () => {
  const quality = new Quality("auto");
  quality.judge(60);
  quality.pick("full");
  assert.equal(quality.now, "full");
  quality.pick("auto");
  assert.equal(quality.now, "light");
});

test("a value nobody knows counts as automatic", () => {
  assert.equal(new Quality("ultra").now, "full");
  assert.equal(new Quality().now, "full");
});

test("a canvas lost twice means less from then on, also when the quality was picked", () => {
  for (const picked of ["full", "auto"]) {
    const quality = new Quality(picked);
    assert.deepEqual([quality.lose(), quality.now], [false, "full"]);
    assert.deepEqual([quality.lose(), quality.now], [true, "light"]);
    assert.deepEqual([quality.lose(), quality.now], [true, "basic"]);
    assert.deepEqual([quality.lose(), quality.now], [false, "basic"]);
  }
});

test("picking by hand gives it another chance", () => {
  const quality = new Quality("full");
  quality.lose();
  quality.lose();
  quality.pick("light");
  quality.pick("full");
  assert.equal(quality.now, "full");
  assert.equal(quality.lose(), false);
});
