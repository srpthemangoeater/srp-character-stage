/**
 * Ready-made looks: one press sets everything for one character or for the scene. The built-in ones are
 * data here; the ones people save ("my presets") have a `name` instead of a `key` and live in a setting.
 */
import { ACTOR_FX } from "./fx-catalog.mjs";
import { patchEntry, patchScene, normalize, defaultStage, SOURCES } from "./state.mjs";

const SCENE_BASE = { colors: {}, at: {}, opt: {}, wind: 1, grade: "match", rim: true, backlight: true, bri: 0.85, sat: 1.05, con: 1.05 };

const actor = (key, fx, color) => ({ id: `actor-${key}`, key, fx, ...(color ? { color } : {}) });
const scene = (key, fx, over = {}) => ({ id: `scene-${key}`, key, scene: { ...SCENE_BASE, fx, ...over } });

export const ACTOR_PRESETS = [
  actor("casting", { rings: 0.8, breathe: 0.6 }, "#f2b45c"),
  actor("charged", { electric: 0.8, shake: 0.25 }, "#7fb4ff"),
  actor("enraged", { heat: 0.75, shake: 0.4 }),
  actor("revived", { pillar: 0.9, breathe: 0.6 }, "#f2b45c"),
  actor("ghost", { fade: 0.7, fibers: 0.5, breathe: 0.6 }, "#86f0c8"),
  actor("cursed", { fibers: 0.9, silhouette: 0.45, shake: 0.2 }, "#c89bff"),
  actor("memory", { bw: 0.9, blur: 0.12 }),
  actor("vision", { ripple: 0.6, echo: 0.6 }),
  actor("hologram", { holo: 0.9, glitch: 0.35 }),
  actor("inTheNews", { print: 1 }),
  actor("statue", { metal: 1 }),
  actor("unknown", { silhouette: 1, breathe: 0.6 })
];

export const SCENE_PRESETS = [
  scene("rainyNight", { rain: 0.75, fog: 0.35, pcol: 1, pvig: 0.45 }, { bri: 0.62, sat: 0.75, con: 1.1, colors: { pcol: "#7fb4ff" }, grade: "cold" }),
  scene("campfire", { embers: 0.7, pcol: 1, pvig: 0.5 }, { bri: 0.8, sat: 0.45, colors: { pcol: "#ff8a3c" }, grade: "warm" }),
  scene("snowfall", { snow: 0.7, fog: 0.3, pcol: 0.9 }, { bri: 0.98, sat: 0.5, grade: "cold" }),
  scene("spring", { petals: 0.7, rays: 0.5, motes: 0.3 }),
  scene("autumn", { petals: 0.7, rays: 0.4, pcol: 1 }, { opt: { petals: { v: 1 } }, bri: 0.98, sat: 0.55, colors: { pcol: "#ffab4d" }, grade: "warm" }),
  scene("starry", { galaxy: 0.8, pcol: 1, pvig: 0.4 }, { bri: 0.45, sat: 0.8 }),
  scene("fireflies", { motes: 0.9, fog: 0.25, pcol: 1 }, { opt: { motes: { v: 1 } }, bri: 0.55, sat: 0.9 }),
  scene("underwater", { pwater: 0.8, motes: 0.6, rays: 0.6, pcol: 0.8 }, { opt: { motes: { v: 2 } }, colors: { pcol: "#7fb4ff", rays: "#7fb4ff" }, grade: "cold" }),
  scene("dream", { pblur: 0.3, pdrift: 0.6, motes: 0.7, pcol: 0.7 }, { bri: 1.05, colors: { pcol: "#c89bff" } }),
  scene("flashback", { pfilm: 0.85, pvig: 0.6, pdrift: 0.4 }),
  scene("dread", { embers: 0.6, fog: 0.5, pbw: 0.6, pvig: 0.85, pcol: 1 }, { opt: { embers: { v: 2 } }, bri: 0.58, con: 1.2, grade: "cold" }),
  scene("broadcast", { pcrt: 0.85, pglitch: 0.5 }),
  scene("cinematic", { bloom: 0.5, grain: 0.3, bars: 1, pvig: 0.45, pcol: 0.8 }, {
    opt: { bars: { v: 1 }, pvig: { p: [0.45, 0.8], all: true } }, bri: 0.86, sat: 0.9, con: 1.12
  }),
  scene("oldPhoto", { pfilm: 0.9, pvig: 0.7, soft: 0.4, leak: 0.3 }, {
    opt: { pfilm: { p: [0.35, 0, 0], all: true }, pvig: { p: [0.6, 0.8], all: true }, leak: { v: 1 } }, colors: { pvig: "#2a1a0c" }, grade: "warm"
  }),
  scene("neonNight", { bloom: 0.9, fringe: 0.45, grain: 0.25, pvig: 0.5, leak: 0.45, pcol: 0.85 }, {
    opt: { bloom: { p: [0.2, 0.65] }, pvig: { p: [0.5, 0.8], all: true }, leak: { v: 2 } },
    colors: { pcol: "#7f7bff", leak: "#ff4fa3" }, bri: 0.72, sat: 1.35, con: 1.3, grade: "cold"
  })
];

/** Every field of a stage scene: what a preset of one's own saves (the backdrop is not part of it). */
const SCENE_FIELDS = Object.keys(defaultStage().scene);

/** Deep equality that ignores key order (the stage rebuilds its maps in catalog order). */
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => same(a[k], b[k]));
}

/** The entries of a map whose effect is on. */
const ofEffectsOn = (map, fx, read = (v) => v) => Object.fromEntries(
  Object.keys(map ?? {}).filter((key) => fx?.[key] > 0).map((key) => [key, read(map[key])]).filter(([, v]) => v !== null)
);

/** An effect's options without the character it comes from: a preset belongs to no one, and everyone can read it. */
function withoutPerson({ src, ...opt }) {
  const kept = SOURCES.includes(src) ? { ...opt, src } : opt;
  return Object.keys(kept).length ? kept : null;
}

/** A scene look, or some fields of one, without what belongs to effects that are off or to one character. */
function reduced(look) {
  const out = { ...look };
  if (look.fx) out.fx = ofEffectsOn(look.fx, look.fx);
  for (const field of ["colors", "at"]) if (look[field]) out[field] = ofEffectsOn(look[field], look.fx);
  if (look.opt) out.opt = ofEffectsOn(look.opt, look.fx, withoutPerson);
  return out;
}

/** Is the preset what the target looks like now? Target: a stage entry (actor preset) or `stage.scene` (scene preset). */
export function presetOn(preset, target) {
  if (!target) return false;
  if (preset.scene) {
    const [wanted, now] = [reduced(preset.scene), reduced(target)];
    return Object.keys(wanted).every((k) => same(wanted[k], now[k]));
  }
  return same(preset.fx, target.fx) && (!preset.color || preset.color === target.color);
}

export function applyActorPreset(s, actorId, preset) {
  return patchEntry(s, actorId, { fx: { ...preset.fx }, ...(preset.color ? { color: preset.color } : {}) });
}

/** Sets the fields the preset holds; never touches the backdrop. */
export function applyScenePreset(s, preset) {
  return patchScene(s, structuredClone(preset.scene));
}

let counter = 0;
const newId = () => `my-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/** Save an actor's effects and colour as a preset of one's own. */
export function makeActorPreset(name, entry) {
  return { id: newId(), name: name.trim(), fx: { ...entry.fx }, color: entry.color ?? null };
}

/** Save the scene look (every field, not the backdrop; only what is on) as a preset of one's own. */
export function makeScenePreset(name, sceneState) {
  return { id: newId(), name: name.trim(), scene: structuredClone(reduced(Object.fromEntries(SCENE_FIELDS.map((k) => [k, sceneState[k]])))) };
}

const KINDS = ["scene", "actor"];

/** Add a preset of one's own; one with the same name replaces it. */
export function addPreset(all, kind, preset) {
  if (!KINDS.includes(kind)) return all;
  return { ...all, [kind]: [...all[kind].filter((p) => p.name !== preset.name), preset] };
}

export function removePreset(all, kind, id) {
  if (!KINDS.includes(kind)) return all;
  return { ...all, [kind]: all[kind].filter((p) => p.id !== id) };
}

/** Whatever the setting holds, as { scene, actor } lists of well-formed presets. */
export function normalizePresets(raw) {
  let out = { scene: [], actor: [] };
  const list = (kind) => (Array.isArray(raw?.[kind]) ? raw[kind] : []);
  for (const p of list("actor")) {
    const name = typeof p?.name === "string" ? p.name.trim() : "";
    if (!name || typeof p.id !== "string" || !p.id || !p.fx || typeof p.fx !== "object") continue;
    const fx = {};
    for (const k of ACTOR_FX) if (typeof p.fx[k] === "number" && Number.isFinite(p.fx[k])) fx[k] = Math.min(1, Math.max(0, p.fx[k]));
    out = addPreset(out, "actor", { id: p.id, name, fx, color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : null });
  }
  for (const p of list("scene")) {
    const name = typeof p?.name === "string" ? p.name.trim() : "";
    if (!name || typeof p.id !== "string" || !p.id || !p.scene || typeof p.scene !== "object") continue;
    const full = normalize({ scene: p.scene }).scene;
    out = addPreset(out, "scene", { id: p.id, name, scene: reduced(Object.fromEntries(SCENE_FIELDS.filter((k) => k in p.scene).map((k) => [k, full[k]]))) });
  }
  return out;
}

