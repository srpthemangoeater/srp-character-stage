/**
 * The stage state and the pure functions that change it. Every function returns a new object;
 * nothing here touches Foundry.
 */

import { ACTOR_FX, SCENE_FX, AIR, COVERING, STYLES, SETTINGS, ARRIVE_KINDS, LEAVE_KINDS, STATUS_FX, ACTION_KINDS } from "./fx-catalog.mjs";
import { SECONDS } from "./tempo.mjs";

export const EFFECTS = ACTOR_FX;
export const GRADES = ["off", "match", "warm", "cold"];
export const RIM_SIDES = ["left", "both", "right"];
/** The glow behind the characters: an even haze, or beams that fan out from them. */
export const BACK_STYLES = ["soft", "rays"];
export const CENSORS = ["off", "question", "blocks", "initial"];

import { placeOf } from "./layout.mjs";

const BLOCK = "■";

/** The name a plate shows: censored names hide letters, keep spaces (so word lengths still read). */
export function censorName(text, mode) {
  if (mode === "question") return "???";
  if (mode === "blocks") return text.replace(/\S/gu, BLOCK);
  if (mode === "initial") {
    const [first = "", ...rest] = [...text];
    return first + rest.join("").replace(/\S/gu, BLOCK);
  }
  return text;
}

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === "string" && v ? v : null);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const hex = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export const ATS = ["behind", "both", "front"];
export const SOURCES = ["all", "left", "right", "point", "middle"];
export const BRI_RANGE = [0.3, 1.5];
export const SAT_RANGE = [0, 1.8];
export const CON_RANGE = [0.5, 1.6];
const DEFAULT_ARRIVE = { kind: "none", color: null, seconds: SECONDS.arrive, dir: 1 };
const DEFAULT_LEAVE = { kind: "none", color: null, seconds: SECONDS.leave, dir: 1 };

export function defaultStage() {
  return {
    version: 2,
    rev: 0,
    by: null,
    open: false,
    focus: null,
    namesShown: true,
    backdrop: { src: null, color: null },
    sceneColor: { src: null, color: null },
    scene: {
      grade: "match", gradeStrength: 0.5,
      backlight: false, backlightStrength: 0.5, backStyle: "soft",
      rim: false, rimStrength: 0.7, rimSide: "right",
      rimBlur: 0.25, autoRim: true, autoBack: true,
      rimLeft: "#f2b45c", rimRight: "#7fb4ff", backColor: "#7fb4ff",
      fx: {}, colors: {}, at: {}, opt: {}, wind: 1, bri: 0.85, sat: 1.05, con: 1.05
    },
    cast: [],
    actions: []
  };
}

function normalizeFx(fx, keys = EFFECTS) {
  const out = {};
  if (fx && typeof fx === "object") for (const key of keys) if (num(fx[key]) !== null) out[key] = clamp01(fx[key]);
  return out;
}

/** How many of the last actions the state remembers: a save can hold a few of them. */
const MOST_ACTIONS = 6;

/** The last actions, oldest first; the ids only grow. */
function normalizeActions(raw) {
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter((a) => isObject(a) && Number.isSafeInteger(a.id) && a.id > 0 && str(a.actorId) && ACTION_KINDS.includes(a.kind));
  const byId = new Map(valid.map(({ id, actorId, kind, at }) => [id, { id, actorId, kind, at: num(at) ?? 0 }]));
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-MOST_ACTIONS);
}

/** One scene effect's options; every invalid part is dropped, and an empty result is null. */
function normalizeOpt(key, raw) {
  if (!isObject(raw)) return null;
  const out = {};
  const styles = STYLES[key];
  if (styles && Number.isInteger(raw.v) && raw.v >= 0 && raw.v < styles.length) out.v = raw.v;
  if (num(raw.sz) !== null) out.sz = clamp(raw.sz, 0.4, 2.5);
  if (typeof raw.src === "string" && raw.src) out.src = raw.src;
  if (num(raw.x) !== null) out.x = clamp01(raw.x);
  if (num(raw.y) !== null) out.y = clamp01(raw.y);
  const settings = SETTINGS[key]?.length ?? 0;
  if (settings && Array.isArray(raw.p) && raw.p.every((v) => num(v) !== null)) out.p = raw.p.slice(0, settings).map(clamp01);
  if (typeof raw.g === "boolean") out.g = raw.g;
  if (typeof raw.gf === "boolean") out.gf = raw.gf;
  if (num(raw.fog) !== null) out.fog = clamp01(raw.fog);
  if (raw.dry === true) out.dry = true;
  if (num(raw.soak) !== null) out.soak = clamp01(raw.soak);
  if (raw.all === true && COVERING.includes(key)) out.all = true;
  return Object.keys(out).length ? out : null;
}

/** Keep the entries of `raw` whose key is in `keys` and whose value `fn` accepts (non-null). */
function pickMap(raw, keys, fn) {
  const out = {};
  if (isObject(raw)) for (const k of keys) { const v = fn(raw[k], k); if (v !== null && v !== undefined) out[k] = v; }
  return out;
}

function normalizeTransition(raw, kinds, defaults) {
  const r = isObject(raw) ? raw : {};
  return {
    kind: kinds.includes(r.kind) ? r.kind : defaults.kind,
    color: hex(r.color),
    seconds: num(r.seconds) !== null ? clamp(r.seconds, 0.3, 4) : defaults.seconds,
    dir: [-1, 0, 1].includes(r.dir) ? r.dir : defaults.dir
  };
}

function normalizeEntry(raw) {
  return {
    actorId: raw.actorId,
    name: typeof raw.name === "string" ? raw.name : "",
    img: str(raw.img),
    showName: raw.showName !== false,
    censor: CENSORS.includes(raw.censor) ? raw.censor : "off",
    x: num(raw.x),
    size: num(raw.size),
    bottom: num(raw.bottom),
    mirror: raw.mirror === true,
    z: num(raw.z) ?? 0,
    color: hex(raw.color) ?? "#7fb4ff",
    arrive: normalizeTransition(raw.arrive, ARRIVE_KINDS, DEFAULT_ARRIVE),
    leave: normalizeTransition(raw.leave, LEAVE_KINDS, DEFAULT_LEAVE),
    fx: normalizeFx(raw.fx),
    status: normalizeFx(raw.status, STATUS_FX),
    enter: ARRIVE_KINDS.includes(raw.enter) ? raw.enter : null
  };
}

function normalizeColor(c) {
  return Array.isArray(c) && c.length === 3 && c.every((v) => num(v) !== null) ? c.map((v) => Math.round(v)) : null;
}

/** Turn whatever the setting holds into a complete, well-formed stage. */
export function normalize(raw) {
  const base = defaultStage();
  if (!raw || typeof raw !== "object") return base;
  const scene = { ...base.scene };
  const rs = raw.scene && typeof raw.scene === "object" ? raw.scene : {};
  if (GRADES.includes(rs.grade)) scene.grade = rs.grade;
  if (RIM_SIDES.includes(rs.rimSide)) scene.rimSide = rs.rimSide;
  if (BACK_STYLES.includes(rs.backStyle)) scene.backStyle = rs.backStyle;
  for (const k of ["backlight", "rim", "autoRim", "autoBack"]) if (typeof rs[k] === "boolean") scene[k] = rs[k];
  for (const k of ["gradeStrength", "backlightStrength", "rimStrength", "rimBlur"]) if (num(rs[k]) !== null) scene[k] = clamp01(rs[k]);
  for (const k of ["rimLeft", "rimRight", "backColor"]) scene[k] = hex(rs[k]) ?? scene[k];
  scene.fx = pickMap(rs.fx, SCENE_FX, (v) => (num(v) !== null ? clamp01(v) : null));
  scene.colors = pickMap(rs.colors, SCENE_FX, hex);
  scene.at = pickMap(rs.at, AIR, (v) => (ATS.includes(v) ? v : null));
  scene.opt = pickMap(rs.opt, SCENE_FX, (v, k) => normalizeOpt(k, v));
  if ([-1, 0, 1].includes(rs.wind)) scene.wind = rs.wind;
  for (const [k, [lo, hi]] of [["bri", BRI_RANGE], ["sat", SAT_RANGE], ["con", CON_RANGE]]) if (num(rs[k]) !== null) scene[k] = clamp(rs[k], lo, hi);
  const seen = new Set();
  const cast = [];
  for (const e of Array.isArray(raw.cast) ? raw.cast : []) {
    if (!e || typeof e !== "object" || !str(e.actorId) || seen.has(e.actorId)) continue;
    seen.add(e.actorId);
    cast.push(normalizeEntry(e));
  }
  const rb = raw.backdrop && typeof raw.backdrop === "object" ? raw.backdrop : {};
  return {
    version: 2,
    rev: num(raw.rev) ?? 0,
    by: str(raw.by),
    open: raw.open === true,
    focus: seen.has(raw.focus) ? raw.focus : null,
    namesShown: raw.namesShown !== false,
    backdrop: { src: str(rb.src), color: normalizeColor(rb.color) },
    sceneColor: { src: str(raw.sceneColor?.src), color: normalizeColor(raw.sceneColor?.color) },
    scene,
    cast,
    actions: normalizeActions(raw.actions)
  };
}

const mapEntry = (s, actorId, fn) => {
  if (!s.cast.some((c) => c.actorId === actorId)) return s;
  return { ...s, cast: s.cast.map((c) => (c.actorId === actorId ? fn(c) : c)) };
};

/**
 * When someone arrives or leaves, everyone goes back to automatic left-right slots so the line-up
 * spreads out again. Their left-to-right order, draw order, size and height (bottom) are kept.
 */
export function reflow(s) {
  const n = s.cast.length;
  const order = s.cast
    .map((c, i) => ({ c, i, x: placeOf(c, i, n).x, rank: rankOf(s, c.actorId) }))
    .sort((a, b) => a.x - b.x || a.i - b.i);
  return { ...s, cast: order.map(({ c, rank }, j) => ({ ...c, x: null, z: rank - 10 - j })) };
}

/**
 * Put an actor on stage, at the right end of the line-up; its plate follows the last Show names /
 * Hide names. A remembered look (size, bottom, mirror, fx, status) may come with it, and an entrance.
 */
export function bringOn(s, { actorId, name, img, censor, size, bottom, mirror, color, arrive, leave, fx, status, enter }) {
  if (s.cast.some((c) => c.actorId === actorId)) return { ...s, open: true };
  const entry = normalizeEntry({ actorId, name, img, censor, size, bottom, mirror, color, arrive, leave, fx, status, enter, showName: s.namesShown !== false });
  const base = reflow(s);
  return { ...base, open: true, cast: [...base.cast, entry] };
}

export function takeOff(s, actorId) {
  if (!s.cast.some((c) => c.actorId === actorId)) return s;
  const base = reflow(s);
  return { ...base, focus: s.focus === actorId ? null : s.focus, cast: base.cast.filter((c) => c.actorId !== actorId) };
}

export function clearStage(s) {
  return { ...s, focus: null, cast: [] };
}

export function setOpen(s, open) {
  return { ...s, open: !!open };
}

export function patchEntry(s, actorId, patch) {
  return mapEntry(s, actorId, (c) => normalizeEntry({ ...c, ...patch, actorId }));
}

export function setAllNames(s, show) {
  return { ...s, namesShown: !!show, cast: s.cast.map((c) => ({ ...c, showName: !!show })) };
}

function setStrength(s, actorId, field, key, value) {
  return mapEntry(s, actorId, (c) => {
    const strengths = { ...c[field] };
    if (value === null) delete strengths[key];
    else strengths[key] = clamp01(value);
    return { ...c, [field]: strengths };
  });
}

/** Set an actor effect's strength (0-1), or remove it with null. */
export const setFx = (s, actorId, key, value) => (EFFECTS.includes(key) ? setStrength(s, actorId, "fx", key, value) : s);

/** The same for a status. */
export const setStatus = (s, actorId, key, value) => (STATUS_FX.includes(key) ? setStrength(s, actorId, "status", key, value) : s);

/**
 * Let something happen to someone on stage, once, for everyone who sees the stage now.
 * @param {number} at  when, by the server's clock (ms)
 */
export function playAction(s, actorId, kind, at) {
  if (!ACTION_KINDS.includes(kind) || !s.cast.some((c) => c.actorId === actorId)) return s;
  const id = Math.max(0, ...s.actions.map((a) => a.id)) + 1;
  return { ...s, actions: [...s.actions, { id, actorId, kind, at }].slice(-MOST_ACTIONS) };
}

export function patchScene(s, patch) {
  return { ...s, scene: normalize({ scene: { ...s.scene, ...patch } }).scene };
}

export function setBackdrop(s, src, color) {
  return { ...s, backdrop: { src: str(src), color: normalizeColor(color) } };
}

/** The viewed scene's image and its sampled color (null when it couldn't be read). */
export function setSceneColor(s, src, color) {
  return { ...s, sceneColor: { src: str(src), color: normalizeColor(color) } };
}

export function setFocus(s, actorId) {
  return { ...s, focus: actorId && s.cast.some((c) => c.actorId === actorId) ? actorId : null };
}

const RANK_MIN = 2;
const RANK_MAX = 75;

/** Draw order of an actor (higher is in front). The spotlit actor is drawn above all of these. */
export function rankOf(s, actorId) {
  const i = s.cast.findIndex((c) => c.actorId === actorId);
  if (i === -1) return 0;
  return Math.max(RANK_MIN, Math.min(RANK_MAX, 10 + i + s.cast[i].z));
}

function restack(s, actorId, front) {
  const i = s.cast.findIndex((c) => c.actorId === actorId);
  if (i === -1) return s;
  const others = s.cast.filter((c) => c.actorId !== actorId).map((c) => rankOf(s, c.actorId));
  if (!others.length) return s;
  const target = front ? Math.max(...others) + 1 : Math.min(...others) - 1;
  return patchEntry(s, actorId, { z: target - 10 - i });
}

export const toFront = (s, actorId) => restack(s, actorId, true);
export const toBack = (s, actorId) => restack(s, actorId, false);

/** What an actor remembers between visits: framing, mirror, colour, transitions, effects and statuses (not position or name). */
export function lookOf(entry) {
  return {
    size: entry.size, bottom: entry.bottom, mirror: entry.mirror, color: entry.color,
    arrive: { ...entry.arrive }, leave: { ...entry.leave }, fx: { ...entry.fx }, status: { ...entry.status }
  };
}

/** A saved look completed with defaults, so an older look (without colour or transitions) equals a new one. */
export function canonicalLook(raw) {
  return lookOf(normalizeEntry({ ...(isObject(raw) ? raw : {}), actorId: "-" }));
}

/** [actorId, look] for every actor whose look differs from `saved` (actorId → JSON of the last saved look). */
export function changedLooks(cast, saved) {
  return cast.map((e) => [e.actorId, lookOf(e)]).filter(([id, look]) => saved.get(id) !== JSON.stringify(look));
}

export function resetPlace(s, actorId) {
  return patchEntry(s, actorId, { x: null, size: null, bottom: null });
}

// ---- scene effects ----
const withScene = (s, patch) => ({ ...s, scene: { ...s.scene, ...patch } });

/** Set a scene effect's strength (0-1), or remove it with null. */
export function setSceneFx(s, key, value) {
  if (!SCENE_FX.includes(key)) return s;
  const fx = { ...s.scene.fx };
  if (value === null) delete fx[key];
  else fx[key] = clamp01(value);
  return withScene(s, { fx });
}

/** Change one scene effect's options; a part set to null is removed. */
export function setSceneOpt(s, key, patch) {
  if (!SCENE_FX.includes(key)) return s;
  const opt = { ...s.scene.opt };
  const next = normalizeOpt(key, { ...opt[key], ...patch });
  if (next) opt[key] = next;
  else delete opt[key];
  return withScene(s, { opt });
}

/** Pick the colour of a scene effect (a #rrggbb), or go back to its own with null. */
export function setSceneColorOf(s, key, color) {
  if (!SCENE_FX.includes(key) || (color !== null && !hex(color))) return s;
  const colors = { ...s.scene.colors };
  if (color === null) delete colors[key];
  else colors[key] = hex(color);
  return withScene(s, { colors });
}

/** Behind, both or in front of the cast (air effects only). */
export function setSceneAt(s, key, at) {
  if (!AIR.includes(key) || !ATS.includes(at)) return s;
  return withScene(s, { at: { ...s.scene.at, [key]: at } });
}

/** Clear the scene's effects and switch grade, rim light and backlight off; the backdrop stays. */
export function clearSceneFx(s) {
  return withScene(s, { fx: {}, grade: "off", rim: false, backlight: false });
}

export function clearActorFx(s, actorId) {
  return mapEntry(s, actorId, (c) => ({ ...c, fx: {}, status: {} }));
}

export function clearAllFx(s) {
  const cleared = clearSceneFx(s);
  return { ...cleared, cast: cleared.cast.map((c) => ({ ...c, fx: {}, status: {} })) };
}

/** Change how an actor arrives or leaves ("arrive" | "leave"): kind, color, seconds, dir. */
export function setTransition(s, actorId, which, patch) {
  if (which !== "arrive" && which !== "leave") return s;
  const kinds = which === "arrive" ? ARRIVE_KINDS : LEAVE_KINDS;
  // An invalid part of the patch keeps the previous value.
  return mapEntry(s, actorId, (c) => ({ ...c, [which]: normalizeTransition({ ...c[which], ...patch }, kinds, c[which]) }));
}
