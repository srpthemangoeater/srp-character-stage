import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SECONDS, RATE, framesFor, cssTempo } from "../scripts/tempo.mjs";

test("the stylesheet uses every time it is given, and no other for what the painter does as well", async () => {
  const css = await readFile(new URL("../styles/stage.css", import.meta.url), "utf8");
  const names = Object.keys(cssTempo(RATE.moveGM));
  const used = new Set(css.match(/var\(--scs-(?:t-[a-z]+|move)\)/g).map((v) => v.slice(4, -1)));
  assert.deepEqual([...used].sort(), [...names].sort());
  const own = css.split("}").filter((rule) => /transition:/.test(rule) && !/scs-basic/.test(rule));
  assert.ok(own.length > 8);
  for (const rule of own) assert.ok(!/transition:[^;]*[\d.]+m?s\b/.test(rule.replaceAll("0s linear", "")), rule);
});

test("a box moves as its figure does: never further apart than half a percent of the way", () => {
  for (const rate of [RATE.moveGM, RATE.movePlayer]) {
    const { "--scs-t-move": time, "--scs-move": curve } = cssTempo(rate);
    const points = curve.match(/[\d.]+/g).map(Number);
    const seconds = parseFloat(time);
    assert.deepEqual([points[0], points.at(-1)], [0, 1]);
    for (let t = 0; t < 1; t += 0.007) {
      const at = Math.min(1, t / seconds) * (points.length - 1);
      const i = Math.min(points.length - 2, Math.floor(at));
      const box = points[i] + (points[i + 1] - points[i]) * (at - i);
      assert.ok(Math.abs(box - (1 - Math.exp(-rate * t))) < 0.005, `${t} s at ${rate}`);
    }
  }
});

test("frames for a change last longer than it, also on a display that is a little early", () => {
  for (const seconds of Object.values(SECONDS)) assert.ok(framesFor(seconds) * (1 / 30 - 0.002) > seconds + 0.03);
});
