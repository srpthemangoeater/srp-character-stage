/** What the controls of the Effects tab do to the stage. Values come as people see them. Pure. */
import { LIGHTS, START_STRENGTH, START_SCENE, START_ACTOR, SETTINGS, settingOf, startOptions } from "./fx-catalog.mjs";
import { setFx, setStatus, setSceneFx, setSceneOpt, setSceneColorOf, setSceneAt, setTransition, patchScene, patchEntry } from "./state.mjs";
import { LIGHT_FIELDS, TRANSITION_OF } from "./effects-model.mjs";

/** The strengths of a character that a tab is about. */
const setterOf = (phase) => (phase === "status" ? setStatus : setFx);

/** Switch an effect on. @param {{grade?: string, phase?: string}} [with]  the grading that was on last; the tab */
export function switchOn(s, target, name, { grade = "match", phase } = {}) {
  if (target !== "scene") return setterOf(phase)(s, target, name, START_ACTOR);
  if (LIGHTS.includes(name)) return patchScene(s, { [name]: name === "grade" ? grade : true });
  const on = setSceneFx(s, name, START_STRENGTH[name] ?? START_SCENE);
  return setSceneOpt(on, name, startOptions(name, s.scene.opt[name]));
}

export function switchOff(s, target, name, phase) {
  if (target !== "scene") return setterOf(phase)(s, target, name, null);
  if (LIGHTS.includes(name)) return patchScene(s, { [name]: name === "grade" ? "off" : false });
  return setSceneFx(s, name, null);
}

/** Changes of one scene effect's options. What is as usual is taken out, so the scene is as it was before. */
const OPTIONS = {
  size: (v) => ({ sz: v / 100 }),
  steam: (v) => ({ fog: v / 100 }),
  style: (v) => ({ v: Number(v) || null }),
  from: (v) => ({ src: v === "all" || v === "middle" ? null : v }),
  center: (v) => ({ src: v === "middle" ? null : v }),
  wet: (v) => ({ g: v || null }),
  covers: (v) => ({ all: v === "all" || null }),
  soakCast: (v) => ({ dry: !v || null }),
  soak: (v) => ({ soak: v / 100 }),
  glass: (v) => ({ gf: v === "front" || null }),
  spot: ({ x, y }) => ({ x, y })
};
/** Fields of the scene, by how their value is read. */
const PERCENT = new Set(["bri", "sat", "con", "rimBlur"]);
const NUMBER = new Set(["wind"]);
const AS_IS = new Set(["grade", "rimSide", "backStyle", "autoRim", "autoBack", "rimLeft", "rimRight", "backColor"]);

function setSetting(s, name, index, value) {
  const p = SETTINGS[name].map((_, i) => (i === index ? value / 100 : settingOf(name, i, s.scene.opt)));
  return setSceneOpt(s, name, { p });
}

/**
 * @param {object} s
 * @param {{target: string, key: string, phase?: string}} at  the effect the control belongs to
 * @param {string} control
 * @param {*} value
 */
export function applyControl(s, { target, key, phase }, control, value) {
  if (target !== "scene") {
    const which = TRANSITION_OF[phase];
    if (which) return setTransition(s, target, which, { [control]: control === "color" || control === "kind" ? value : Number(value) });
    if (control === "color") return patchEntry(s, target, { color: value });
    return setterOf(phase)(s, target, key, value / 100);
  }
  if (control === "strength") {
    return LIGHTS.includes(key) ? patchScene(s, { [LIGHT_FIELDS[key].strength]: value / 100 }) : setSceneFx(s, key, value / 100);
  }
  if (control === "color") return setSceneColorOf(s, key, value);
  if (control === "where") return setSceneAt(s, key, value);
  if (control.startsWith("setting.")) return setSetting(s, key, Number(control.split(".")[1]), value);
  if (OPTIONS[control]) return setSceneOpt(s, key, OPTIONS[control](value));
  if (PERCENT.has(control)) return patchScene(s, { [control]: value / 100 });
  if (NUMBER.has(control)) return patchScene(s, { [control]: Number(value) });
  return AS_IS.has(control) ? patchScene(s, { [control]: value }) : s;
}
