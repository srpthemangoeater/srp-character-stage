import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneInks, gradeInks, averageColor, sampleColor, WARM, COLD } from "../scripts/color.mjs";

test("scene inks keep the backdrop hue", () => {
  const { grade, rim } = sceneInks([46, 69, 71]);
  assert.match(grade, /^hsl\(\d+ 45% 45%\)$/);
  assert.match(rim, /^hsl\(\d+ 90% 82%\)$/);
  assert.equal(grade.match(/\d+/)[0], "185");
});

test("no backdrop color gives no inks", () => {
  assert.deepEqual(sceneInks(null), { grade: null, rim: null });
});

test("transparent pixels do not count", () => {
  assert.deepEqual(averageColor(new Uint8ClampedArray([0, 0, 0, 0, 10, 20, 30, 255])), [10, 20, 30]);
  assert.equal(averageColor(new Uint8ClampedArray([9, 9, 9, 0])), null);
});

test("a failed sample resolves to null instead of throwing", async () => {
  assert.equal(await sampleColor("x.webp", async () => { throw new Error("tainted"); }), null);
});

test("a sample averages what the loader returns", async () => {
  assert.deepEqual(await sampleColor("x.webp", async () => new Uint8ClampedArray([200, 100, 0, 255])), [200, 100, 0]);
});

test("warm and cold use fixed inks, off has no grade", () => {
  assert.deepEqual(gradeInks({ grade: "warm" }, [1, 2, 3]), WARM);
  assert.deepEqual(gradeInks({ grade: "cold" }, null), COLD);
  const off = gradeInks({ grade: "off" }, [46, 69, 71]);
  assert.equal(off.grade, null);
  assert.match(off.rim, /^hsl/);
});
