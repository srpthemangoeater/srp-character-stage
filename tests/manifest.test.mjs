import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("module.json lists only the files 1.4.0 listed: a server that isn't restarted loads no others", () => {
  const manifest = JSON.parse(read("module.json"));
  assert.deepEqual(manifest.esmodules, ["scripts/main.mjs"]);
  assert.deepEqual(manifest.styles, ["styles/stage.css"]);
  assert.deepEqual(manifest.languages.map((l) => l.path), ["lang/en.json"]);
  for (const key of ["scripts", "packs", "templates"]) assert.equal(manifest[key], undefined);
});

test("stage.css brings in the Director's styles, before any rule of its own", () => {
  const css = read("styles/stage.css").replace(/\/\*[\s\S]*?\*\//g, "").trim();
  assert.match(css, /^@import url\("director\.css"\);/);
});
