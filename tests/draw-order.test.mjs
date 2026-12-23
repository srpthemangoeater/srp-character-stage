import { test } from "node:test";
import assert from "node:assert/strict";
import { withLeavers } from "../scripts/draw-order.mjs";

test("someone leaving stays between the neighbours they had", () => {
  assert.deepEqual(withLeavers(["p", "a"], ["p", "x", "a"]), ["p", "x", "a"]);
  assert.deepEqual(withLeavers(["a"], ["p", "x", "a"]), ["p", "x", "a"]);
  assert.deepEqual(withLeavers(["p", "a"], ["x", "p", "a"]), ["x", "p", "a"]);
  assert.deepEqual(withLeavers(["p", "a"], ["p", "a", "x"]), ["p", "a", "x"]);
  assert.deepEqual(withLeavers([], ["p", "x"]), ["p", "x"]);
});

test("when the others change places, whoever moves passes the one leaving", () => {
  assert.deepEqual(withLeavers(["a", "p"], ["p", "x", "a"]), ["x", "a", "p"]);
  assert.deepEqual(withLeavers(["a", "b", "p"], ["p", "x", "a", "b"]), ["x", "a", "b", "p"]);
});

test("newcomers stand in front of someone leaving when nothing else decides", () => {
  assert.deepEqual(withLeavers(["n"], ["x"]), ["x", "n"]);
  assert.deepEqual(withLeavers(["p", "n"], ["p", "x"]), ["p", "x", "n"]);
});
