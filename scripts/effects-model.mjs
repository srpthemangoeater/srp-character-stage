/**
 * What the Effects and Presets tabs show for a stage: targets and tabs with their counts, tiles, and
 * the settings of the chosen effect. Values are as people see them (percentages); labels are keys of
 * the language file. Pure.
 */
import {
  ACTOR_FX_GROUPS, TINTED, BACKDROP_FX, WEATHER, PARTICLES, AIR, LIGHTS, FINISH_TILES, COVERING, LEAK_COLOR, SETTINGS, STYLES, SOURCE, CENTERED, COLORED, AREAS, WINDY,
  DEFAULT_AT, SWATCHES, ARRIVE_KINDS, LEAVE_KINDS, DISSOLVES, STATUS_FX, ACTION_KINDS, STEAM, WET, isPixel, settingOf, pointOf, airColor, rgbToHex
} from "./fx-catalog.mjs";
import { ATS, RIM_SIDES, BACK_STYLES, BRI_RANGE, SAT_RANGE, CON_RANGE } from "./state.mjs";
import { leftToRight } from "./director-model.mjs";
import { SCENE_PRESETS, ACTOR_PRESETS, presetOn } from "./presets.mjs";
import { rainReachesCast } from "./wet-cast.mjs";

/** The scene's tabs, and the effects in each. */
export const SCENE_TABS = { backdrop: BACKDROP_FX, weather: WEATHER, particles: PARTICLES, light: LIGHTS, finish: FINISH_TILES };
/** A character's tabs, and the part of their entry behind the last two. */
export const PHASES = ["onStage", "status", "action", "arriving", "leaving"];
export const TRANSITION_OF = { arriving: "arrive", leaving: "leave" };
/** The scene's fields behind each light. */
export const LIGHT_FIELDS = {
  grade: { strength: "gradeStrength" },
  rim: { strength: "rimStrength", auto: "autoRim" },
  backlight: { strength: "backlightStrength", auto: "autoBack" }
};

/** In the order of the tiles. */
const ACTOR_TILES = ACTOR_FX_GROUPS.flat();

const key = (name) => `SRPSTAGE.${name}`;
const pct = (v) => Math.round(v * 100);
const entryOf = (state, id) => state.cast.find((e) => e.actorId === id) ?? null;

// ---- what is on ----
const lightOn = (scene, name) => (name === "grade" ? scene.grade !== "off" : scene[name]);
const onInScene = (scene, name) => (LIGHTS.includes(name) ? lightOn(scene, name) : scene.fx[name] > 0);
const lookAt = (entry) => ACTOR_TILES.filter((name) => entry.fx[name] > 0);
const statusAt = (entry) => STATUS_FX.filter((name) => entry.status[name] > 0);
const onAt = (entry) => [...lookAt(entry), ...statusAt(entry)];
const sceneTabCount = (scene, tab) => SCENE_TABS[tab].filter((name) => onInScene(scene, name)).length;
const sceneCount = (scene) => Object.keys(SCENE_TABS).reduce((sum, tab) => sum + sceneTabCount(scene, tab), 0);

/** The scene's tab an effect belongs to. */
export const tabOf = (name) => Object.keys(SCENE_TABS).find((tab) => SCENE_TABS[tab].includes(name));

/** What can be changed: the scene, then the cast from left to right. */
export function targetsContext(state, target, nameOf = (entry) => entry.name) {
  return [
    { id: "scene", label: key("Scene"), active: !entryOf(state, target), count: sceneCount(state.scene) },
    ...leftToRight(state.cast).map((entry) => ({
      id: entry.actorId, name: nameOf(entry), active: entry.actorId === target, count: onAt(entry).length
    }))
  ];
}

/** Every effect that is on for a target, in the order of the tiles. */
export function effectsOn(state, target) {
  const entry = entryOf(state, target);
  return entry ? onAt(entry) : Object.values(SCENE_TABS).flat().filter((name) => onInScene(state.scene, name));
}

/**
 * Whether an effect is still what it was when its settings were drawn: another GM may have switched it
 * off or taken its character away.
 * @param {{target: string, key: string, phase?: string}} at  `key` is the kind while arriving or leaving
 */
export function isOn(state, { target, key: name, phase }) {
  if (target === "scene") return onInScene(state.scene, name);
  const entry = entryOf(state, target);
  if (!entry) return false;
  const which = TRANSITION_OF[phase];
  if (which) return entry[which].kind === name;
  return (phase === "status" ? entry.status : entry.fx)[name] > 0;
}

const counts = (state, entry) => ({
  count: entry ? onAt(entry).length : sceneCount(state.scene),
  total: sceneCount(state.scene) + state.cast.reduce((sum, e) => sum + onAt(e).length, 0)
});

// ---- controls ----
const range = (control, label, value, min = 0, max = 100) => ({ control, label: key(label), value, min, max });
const choice = (control, label, values, active) => ({
  control, label: key(label), options: values.map(([value, text]) => ({ value, label: key(text), active: value === active }))
});

/** @param {string|null} own  label of "its own colour", when there is that choice */
function colorChoice(control, picked, own = null, shown = picked) {
  const swatches = SWATCHES.map((value, i) => ({ value, label: key(`Color.${i}`), active: value === picked }));
  if (own) swatches.unshift({ value: null, label: key(own), active: !picked });
  return { control, swatches, custom: { value: shown, active: !!picked && !SWATCHES.includes(picked) } };
}

/** What the styles of these are called. */
const STYLE_LABELS = { leak: "SideOf", bars: "Format" };
const blurHasCentre = (opt) => opt.pblur?.v === 2 || settingOf("pblur", 0, opt) > 0;
const hasCentre = (name, opt) => CENTERED.includes(name) && (name !== "pblur" || blurHasCentre(opt));
/** Whether an effect can start at someone, and not only on a side. */
const startsAtSpot = (name, opt) => SOURCE[name] === "spot" && (name !== "galaxy" || opt.galaxy?.v === 1);

/** Where a scene effect starts, when that is a point on the stage that can be moved: fractions, or null. */
export function spotOf(state, name) {
  const { opt } = state.scene;
  if (opt[name]?.src !== "point" || !onInScene(state.scene, name)) return null;
  if (!hasCentre(name, opt) && !startsAtSpot(name, opt) && SOURCE[name] !== "both") return null;
  const [x, y] = pointOf(name, opt[name]);
  return { key: name, x, y };
}

const emptyPanel = (title) => ({
  title, main: null, time: null, beside: [], more: [], choice: null, wet: null, soak: null, segs: [], center: null, auto: null, lights: [], color: null
});

function statusPanel(entry, name) {
  return { ...emptyPanel(key(`Status.${name}`)), main: range("strength", "Strength", pct(entry.status[name]), 5) };
}

function actorPanel(entry, name) {
  return {
    ...emptyPanel(key(`Fx.${name}`)),
    main: range("strength", "Strength", pct(entry.fx[name]), 5),
    color: TINTED.has(name) ? colorChoice("color", entry.color) : null
  };
}

function lightPanel(scene, name) {
  const fields = LIGHT_FIELDS[name];
  const panel = {
    ...emptyPanel(key(`LightFx.${name}`)),
    main: range("strength", "Strength", pct(scene[fields.strength]), 5)
  };
  if (name === "grade") {
    panel.choice = choice("grade", "LightFx.grade", [["match", "Grade.match"], ["warm", "Grade.warm"], ["cold", "Grade.cold"]], scene.grade);
    return panel;
  }
  const lights = name === "rim"
    ? [["rimLeft", "Side.left", -1, "right"], ["rimRight", "Side.right", 1, "left"]].filter(([, , , not]) => scene.rimSide !== not)
    : [["backColor", "Behind", 0]];
  if (name === "rim") {
    panel.beside = [range("rimBlur", "Setting.blur", pct(scene.rimBlur))];
    panel.choice = choice("rimSide", "SideOf", RIM_SIDES.map((side) => [side, `Side.${side}`]), scene.rimSide);
  } else {
    panel.choice = choice("backStyle", "StyleOf", BACK_STYLES.map((style) => [style, `BackStyle.${style}`]), scene.backStyle);
  }
  const auto = scene[fields.auto];
  panel.auto = { control: fields.auto, on: auto, sides: auto ? lights.map(([, label, side]) => ({ side, label: key(label) })) : [] };
  if (!auto) panel.lights = lights.map(([control, label]) => ({ label: key(label), ...colorChoice(control, scene[control]) }));
  return panel;
}

/** The sliders of an effect besides its strength. */
function rangesOf(scene, name, soaked) {
  if (name === "pcol") {
    return [["bri", BRI_RANGE], ["sat", SAT_RANGE], ["con", CON_RANGE]]
      .map(([field, limits]) => range(field, `Adjusting.${field}`, pct(scene[field]), ...limits.map(pct)));
  }
  const opt = scene.opt[name] ?? {};
  if (PARTICLES.includes(name)) return [range("size", "Setting.size", pct(opt.sz ?? 1), 40, 250)];
  const ranges = (SETTINGS[name] ?? []).map((s, i) => range(`setting.${i}`, `Setting.${s.key}`, pct(settingOf(name, i, scene.opt))));
  if (name === "rain" && opt.g) ranges.push(range("steam", "Setting.steam", pct(opt.fog ?? STEAM)));
  if (soaked) ranges.push(range("soak", "Setting.soak", pct(opt.soak ?? WET)));
  return ranges;
}

function choicesOf(scene, name) {
  const { opt: all } = scene;
  const opt = all[name] ?? {};
  const wet = name === "rain" && !!opt.g;
  const segs = [];
  if (COVERING.includes(name)) segs.push(choice("covers", "CoversWhat", [["all", "Covers.all"], ["backdrop", "Covers.backdrop"]], opt.all ? "all" : "backdrop"));
  if (STYLES[name]) segs.push(choice("style", STYLE_LABELS[name] ?? "StyleOf", STYLES[name].map((slug, i) => [i, `Style.${slug}`]), opt.v ?? 0));
  if (SOURCE[name] === "area" || SOURCE[name] === "both") {
    const areas = Object.keys(AREAS).filter((area) => area !== "point" || SOURCE[name] === "both");
    segs.push(choice("from", "From", areas.map((area) => [area, `Source.${area}`]), areas.includes(opt.src) ? opt.src : "all"));
  }
  if (hasCentre(name, all)) {
    const usual = name === "pripple" ? "Source.all" : "Source.middle";
    segs.push(choice("from", "From", [["middle", usual], ["point", "Source.point"]], opt.src === "point" ? "point" : "middle"));
  }
  if (AIR.includes(name) && !wet) segs.push(choice("where", "Where", ATS.map((at) => [at, `At.${at}`]), scene.at[name] ?? DEFAULT_AT[name]));
  if (wet) segs.push(choice("glass", "Glass", [["behind", "At.behind"], ["front", "At.front"]], opt.gf ? "front" : "behind"));
  if (WINDY.has(name)) segs.push(choice("wind", "Wind", [[-1, "Side.left"], [0, "Still"], [1, "Side.right"]], scene.wind));
  return segs;
}

/** Where an effect starts that needs a place: in the middle of the cast, at someone, or at a point. */
function centerChoice({ scene, cast }, name, nameOf) {
  if (!startsAtSpot(name, scene.opt)) return null;
  const { src } = scene.opt[name] ?? {};
  const known = src === "point" || cast.some((e) => e.actorId === src) ? src : "middle";
  const options = [
    { value: "middle", label: key("Source.middleOfCast") },
    ...leftToRight(cast).map((entry) => ({ value: entry.actorId, name: nameOf(entry) })),
    { value: "point", label: key("Source.pointOnStage") }
  ];
  return { control: "center", label: key("Center"), options: options.map((o) => ({ ...o, active: o.value === known })) };
}

function scenePanel(state, name, nameOf) {
  const { scene, backdrop } = state;
  if (LIGHTS.includes(name)) return lightPanel(scene, name);
  const soak = name === "rain" ? { on: !scene.opt.rain?.dry, disabled: !rainReachesCast(scene, !!backdrop.src) } : null;
  const ranges = rangesOf(scene, name, soak?.on && !soak.disabled);
  const single = ranges.length === 1;
  const picked = scene.colors[name] ?? null;
  const own = scene.opt[name]?.v && name !== "leak" ? "OwnColor.style" : `OwnColor.${name}`;
  const shown = picked ?? (AIR.includes(name) ? rgbToHex(airColor(name, scene)) : name === "leak" ? LEAK_COLOR : "#ffffff");
  const wet = !!scene.opt.rain?.g;
  return {
    ...emptyPanel(key(name === "rain" ? "RainAmount" : name === "snow" ? "SnowAmount" : `SceneFx.${name}`)),
    main: range("strength", PARTICLES.includes(name) ? "Amount" : "Strength", pct(scene.fx[name]), 5),
    beside: single ? ranges : [],
    more: single ? [] : ranges,
    // glass is opaque: without a picture there is nothing to see on it
    wet: name === "rain" ? { on: wet, disabled: !backdrop.src && !wet } : null,
    soak,
    segs: choicesOf(scene, name),
    center: centerChoice(state, name, nameOf),
    color: COLORED.has(name) ? colorChoice("color", picked, own, shown) : null
  };
}

function transitionPanel(spec) {
  if (!DISSOLVES.includes(spec.kind)) return null;
  const own = spec.kind === "decay" ? "OwnColor.decay" : "OwnColor.theirs";
  return {
    ...emptyPanel(key(`Kind.${spec.kind}`)),
    time: { ...range("seconds", "Time", spec.seconds, 0.3, 4), step: 0.1 },
    color: { ...colorChoice("color", spec.color, own, spec.color ?? "#ffffff"), label: key("ColorOf") },
    segs: spec.kind === "dust" ? [choice("dir", "Blows", [[-1, "Side.left"], [0, "Up"], [1, "Side.right"]], spec.dir)] : []
  };
}

// ---- the tabs ----
/**
 * @param {object} options
 * @param {object} options.state      a normalized stage
 * @param {string} options.target     "scene" or the id of someone on stage; anyone else counts as the scene
 * @param {string} [options.tab]      the scene's tab, of SCENE_TABS
 * @param {string} [options.phase]    a character's tab, of PHASES
 * @param {string|null} [options.current]  the effect that is chosen; it counts only while it is on
 * @param {(entry: object) => string} [options.nameOf]  what the GM calls someone
 */
export function effectsContext({ state, target, tab = "backdrop", phase = "onStage", current = null, nameOf = (e) => e.name }) {
  const entry = entryOf(state, target);
  const base = { targets: targetsContext(state, target, nameOf), scene: !entry, tab, phase, transition: false, action: false, point: null, ...counts(state, entry) };
  if (!entry) {
    const { scene, backdrop } = state;
    const labels = tab === "light" ? "LightFx" : "SceneFx";
    const chosen = SCENE_TABS[tab].includes(current) && onInScene(scene, current) ? current : null;
    return {
      ...base,
      tabs: Object.keys(SCENE_TABS).map((id) => ({ id, label: key(`SceneTab.${id}`), active: id === tab, count: sceneTabCount(scene, id) })),
      tiles: SCENE_TABS[tab].map((name) => {
        const on = onInScene(scene, name);
        return { key: name, label: key(`${labels}.${name}`), pixel: isPixel(name), on, current: name === chosen, disabled: tab === "backdrop" && !backdrop.src && !on };
      }),
      panel: chosen && scenePanel(state, chosen, nameOf),
      point: chosen && spotOf(state, chosen)
    };
  }
  const tabs = PHASES.map((id) => {
    const kind = entry[TRANSITION_OF[id]]?.kind ?? "none";
    const count = { onStage: lookAt(entry).length, status: statusAt(entry).length }[id] ?? (kind === "none" ? 0 : 1);
    return { id, label: key(`Phase.${id}`), active: id === phase, count };
  });
  if (phase === "action") {
    return { ...base, action: true, tabs, tiles: ACTION_KINDS.map((name) => ({ key: name, label: key(`Action.${name}`), pixel: isPixel(name), on: false, press: true })), panel: null };
  }
  if (phase === "status") {
    const chosen = entry.status[current] > 0 ? current : null;
    return {
      ...base,
      tabs,
      tiles: STATUS_FX.map((name) => ({ key: name, label: key(`Status.${name}`), pixel: isPixel(name), on: entry.status[name] > 0, current: name === chosen })),
      panel: chosen && statusPanel(entry, chosen)
    };
  }
  if (phase !== "onStage") {
    const spec = entry[TRANSITION_OF[phase]];
    const tiles = (phase === "arriving" ? ARRIVE_KINDS : LEAVE_KINDS).map((kind) => (
      { key: kind, label: key(`Kind.${kind}`), pixel: isPixel(kind), on: kind === spec.kind }));
    return { ...base, transition: true, tabs, tiles, panel: transitionPanel(spec) };
  }
  const chosen = entry.fx[current] > 0 ? current : null;
  return {
    ...base,
    tabs,
    tiles: ACTOR_TILES.map((name) => ({ key: name, label: key(`Fx.${name}`), pixel: isPixel(name), on: entry.fx[name] > 0, current: name === chosen })),
    panel: chosen && actorPanel(entry, chosen)
  };
}

/** Every preset for a target, its own ones first. @param {{scene: object[], actor: object[]}} own */
export function presetsFor(state, target, own) {
  return entryOf(state, target) ? [...own.actor, ...ACTOR_PRESETS] : [...own.scene, ...SCENE_PRESETS];
}

export function presetsContext({ state, target, own, nameOf }) {
  const entry = entryOf(state, target);
  const presets = presetsFor(state, target, own);
  const active = presets.find((preset) => presetOn(preset, entry ?? state.scene)) ?? null;
  const { count, total } = counts(state, entry);
  return {
    targets: targetsContext(state, target, nameOf),
    scene: !entry,
    tiles: presets.map((preset) => ({
      id: preset.id, on: preset === active, ...(preset.key ? { label: key(`Preset.${preset.key}`) } : { name: preset.name })
    })),
    active,
    // a status is no part of a preset
    canSave: (entry ? lookAt(entry).length : count) > 0 && !active,
    canDelete: !!active && !active.key,
    count,
    total
  };
}
