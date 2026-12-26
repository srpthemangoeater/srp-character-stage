/** Every text the scripts and templates ask for exists, and every text in the language file is asked for. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ACTOR_FX, SCENE_FX, AIR, PICTURE, LIGHTS, COLORED, SETTINGS, STYLES, SWATCHES, ARRIVE_KINDS, LEAVE_KINDS, STATUS_FX, ACTION_KINDS, AREAS } from "../scripts/fx-catalog.mjs";
import { ATS, RIM_SIDES, BACK_STYLES } from "../scripts/state.mjs";
import { MOTIONS } from "../scripts/motion.mjs";
import * as presets from "../scripts/presets.mjs";

const read = (dir, ending) => fs.readdirSync(new URL(`../${dir}/`, import.meta.url))
  .filter((name) => name.endsWith(ending))
  .map((name) => fs.readFileSync(new URL(`../${dir}/${name}`, import.meta.url), "utf8"));
const code = [...read("scripts", ".mjs"), ...read("scripts/gl", ".mjs"), ...read("templates", ".hbs")]
  .join("\n").replaceAll(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
const language = JSON.parse(fs.readFileSync(new URL("../lang/en.json", import.meta.url), "utf8")).SRPSTAGE;

const flat = (node, path = "") => Object.entries(node).flatMap(([key, value]) => (typeof value === "string" ? [path + key] : flat(value, `${path}${key}.`)));
const keys = new Set(flat(language));

/** What `Group.${...}` can stand for in the scripts. */
const DYNAMIC = {
  Motion: MOTIONS,
  SetupMotion: MOTIONS,
  SetupName: ["auto", "full", "light", "basic"],
  SetupTell: ["auto", "full", "light", "basic"],
  Fx: ACTOR_FX,
  SceneFx: SCENE_FX,
  LightFx: LIGHTS,
  Setting: Object.values(SETTINGS).flat().map(({ key }) => key),
  Style: Object.values(STYLES).flat(),
  Source: Object.keys(AREAS),
  At: ATS,
  Side: RIM_SIDES,
  BackStyle: BACK_STYLES,
  Kind: [...new Set([...ARRIVE_KINDS, ...LEAVE_KINDS])],
  Status: STATUS_FX,
  Action: ACTION_KINDS,
  Enter: ARRIVE_KINDS.filter((kind) => kind !== "none"),
  Color: SWATCHES.map((_, i) => i),
  OwnColor: [...COLORED],
  Adjusting: ["bri", "sat", "con"],
  SceneTab: ["backdrop", "weather", "particles", "light", "finish"],
  Covers: ["all", "backdrop"],
  Phase: ["onStage", "status", "action", "arriving", "leaving"],
  Preset: Object.values(presets).filter(Array.isArray).flat().map(({ key }) => key).filter(Boolean),
  Censor: ["Off", "Question", "Initial", "Blocks"],
  CensorHow: ["Off", "Question", "Initial", "Blocks"]
};

const groups = new Set([...code.matchAll(/`(?:SRPSTAGE\.)?(?!SRPSTAGE)([A-Z]\w+)\.\$\{/g)].map((m) => m[1]));
const literals = new Set([...code.matchAll(/["'`](?:SRPSTAGE\.)?([A-Za-z]\w*(?:\.\w+)*)["'`]/g)].map((m) => m[1]));

test("every text that is asked for exists", () => {
  const missing = [...code.matchAll(/["'`]SRPSTAGE\.([\w.]*\w)["'`]/g), ...code.matchAll(/\b(?:L|key|withName)\("([\w.]+)"/g)].map((m) => m[1]).filter((key) => !keys.has(key));
  for (const group of groups) {
    assert.ok(DYNAMIC[group], `this test doesn't know what ${group}.* can be`);
    missing.push(...DYNAMIC[group].map((key) => `${group}.${key}`).filter((key) => !keys.has(key)));
  }
  assert.deepEqual(missing, []);
});

test("every text there is is asked for", () => {
  const asked = new Set(literals);
  for (const group of groups) for (const key of DYNAMIC[group]) asked.add(`${group}.${key}`);
  assert.deepEqual([...keys].filter((key) => !asked.has(key)), []);
});
