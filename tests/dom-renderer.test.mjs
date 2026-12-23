import { test } from "node:test";
import assert from "node:assert/strict";
import { cssUrl } from "../scripts/dom-renderer.mjs";

test("mask urls are absolute, so the stylesheet's folder never changes them", () => {
  assert.equal(cssUrl("modules/x/art.webp", "http://h:30000/game"), 'url("http://h:30000/modules/x/art.webp")');
});

test("absolute and data-free urls stay put", () => {
  assert.equal(cssUrl("https://files.srpmango.com/a.webp", "http://h/game"), 'url("https://files.srpmango.com/a.webp")');
});

test("quotes and spaces can't break out of url()", () => {
  assert.equal(cssUrl('art/a "b".webp', "http://h/game"), 'url("http://h/art/a%20%22b%22.webp")');
});
