import { defaultStage, bringOn, takeOff, setSceneColor } from "./state.mjs";
import { StageStore } from "./store.mjs";
import { Studio } from "./studio.mjs";
import { StageView } from "./stage-view.mjs";
import { actorMenuEntries, addHudButton, addSceneControl, draftEntryFor, savedChangesOf, saveAll, identityOf, syncEntry, LOOK_FLAG, MODULE_ID } from "./entry-points.mjs";
import { LookMemory } from "./look-memory.mjs";
import { StageDirector } from "./director.mjs";
import { attachDrag } from "./drag.mjs";
import { attachStageMenu } from "./actor-menu.mjs";
import { doAction } from "./director-effects.mjs";
import { SceneColorSync } from "./scene-color.mjs";
import { sampleColor } from "./color.mjs";
import { motion } from "./motion.mjs";
import { SetupWindow } from "./setup.mjs";

const SETTING = "stage";
const PRESETS = "presets";
const QUALITY = "quality";
const MOTION = "motion";
const SETUP_DONE = "setupDone";
const STUDIO = "studio";

/** What players see. */
let live = null;
/** What this client shows and edits: the live stage, for a GM through Studio. */
let store = null;
let view = null;
let director = null;

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world",
    config: false,
    type: Object,
    default: defaultStage(),
    onChange: (value) => live?.receive(value)
  });
  game.settings.register(MODULE_ID, PRESETS, {
    scope: "world",
    config: false,
    type: Object,
    default: { scene: [], actor: [] },
    onChange: () => director?.presetsChanged()
  });
  // where a GM has put the Players see screen
  game.settings.register(MODULE_ID, "monitorPlace", { scope: "client", config: false, type: Object, default: {} });
  game.settings.register(MODULE_ID, QUALITY, {
    name: "SRPSTAGE.Quality.Name",
    hint: "SRPSTAGE.Quality.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { auto: "SRPSTAGE.Quality.Auto", full: "SRPSTAGE.Quality.Full", light: "SRPSTAGE.Quality.Light", basic: "SRPSTAGE.Quality.Basic" },
    default: "auto",
    onChange: (value) => { if (view) view.quality = value; }
  });
  game.settings.register(MODULE_ID, MOTION, {
    name: "SRPSTAGE.Motion.Name",
    hint: "SRPSTAGE.Motion.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { auto: "SRPSTAGE.Motion.auto", always: "SRPSTAGE.Motion.always", still: "SRPSTAGE.Motion.still" },
    default: "auto",
    onChange: (value) => { motion.picked = value; }
  });
  game.settings.register(MODULE_ID, SETUP_DONE, { scope: "client", config: false, type: Boolean, default: false });
  game.settings.registerMenu(MODULE_ID, "setup", {
    name: "SRPSTAGE.Setup.Title",
    label: "SRPSTAGE.Setup.Open",
    hint: "SRPSTAGE.Setup.Hint",
    icon: "fa-solid fa-masks-theater",
    type: SetupWindow,
    restricted: false
  });
  motion.addEventListener("change", showMotion);
  motion.picked = game.settings.get(MODULE_ID, MOTION);
});

/** The styles ask for this class, so that the choice counts for them as well. */
function showMotion() {
  document.documentElement.classList.toggle("scs-still", motion.matches);
}

/** An action was pressed where nothing moves: say why, once. */
let toldStill = false;
function tellStill() {
  if (toldStill || !game.user.isGM) return;
  toldStill = true;
  ui.notifications.info(game.i18n.localize("SRPSTAGE.Motion.StillHere"));
}

function saveFailed(e) {
  console.error(`${MODULE_ID} |`, e);
  ui.notifications.error(game.i18n.localize("SRPSTAGE.SaveFailed"));
}

/** This client's stage has become simpler by itself: say so, but not again for the next step. */
let told = false;
function tellOnce() {
  if (told) return;
  told = true;
  ui.notifications.info(game.i18n.localize("SRPSTAGE.Quality.SteppedDown"));
}

/**
 * Studio mode over the live stage, for a GM. The draft stays in this browser's own storage: players
 * can read world settings and user flags. The browser keeps one storage for all worlds and users of a
 * server, so each GM's draft has its own key.
 */
function makeStudio() {
  game.settings.register(MODULE_ID, STUDIO, { scope: "client", config: false, type: Object, default: {} });
  const key = `${game.world.id}.${game.user.id}`;
  const read = () => game.settings.get(MODULE_ID, STUDIO);
  const studio = new Studio({
    live,
    read: () => read()?.[key] ?? null,
    write: (value) => {
      const { [key]: old, ...others } = read() ?? {};
      return game.settings.set(MODULE_ID, STUDIO, value.on ? { ...others, [key]: value } : others);
    },
    savedOf: (id) => savedChangesOf(game.actors.get(id)),
    commit: (changes) => saveAll(changes, (id) => game.actors.get(id)),
    identityOf: (id, pending) => {
      const actor = game.actors.get(id);
      return actor ? identityOf(actor, pending) : null;
    },
    onError: saveFailed
  });
  // A reload right after an edit keeps it.
  for (const type of ["beforeunload", "pagehide"]) window.addEventListener(type, () => { studio.flush(); });
  return studio;
}

Hooks.once("ready", () => {
  live = new StageStore({
    read: () => game.settings.get(MODULE_ID, SETTING),
    write: (value) => game.settings.set(MODULE_ID, SETTING, value),
    userId: game.user.id,
    onError: saveFailed
  });
  store = game.user.isGM ? makeStudio() : live;
  view = new StageView({
    store,
    isGM: game.user.isGM,
    hasActiveGM: () => !!game.users.activeGM,
    serverTime: () => game.time.serverTime,
    quality: game.settings.get(MODULE_ID, QUALITY),
    onStepDown: tellOnce,
    onStill: tellStill,
    warn: (name) => ui.notifications.warn(game.i18n.format("SRPSTAGE.ArtFailed", { name }))
  });
  if (game.user.isGM) {
    attachDrag(view, store);
    // Made now (not rendered) so the first click on an actor on stage can open it.
    director = new StageDirector({ store, view });
    attachStageMenu(view, store, { adjust: (id) => director.adjust(id), act: (id, kind) => doAction(store, view, id, kind) });
    // Each actor keeps the look players saw for next time.
    const looks = new LookMemory({
      userId: game.user.id,
      read: (id) => game.actors.get(id)?.getFlag(MODULE_ID, LOOK_FLAG),
      write: (id, json) => game.actors.get(id)?.setFlag(MODULE_ID, LOOK_FLAG, json)
    });
    live.subscribe((s) => looks.observe(s));
  }
  game.modules.get(MODULE_ID).api = {
    store,
    live,
    view,
    open: () => director?.open(),
    bringOn: (actor) => store.update((s) => bringOn(s, draftEntryFor(store, actor))),
    takeOff: (actor) => store.update((s) => takeOff(s, actor.id ?? actor))
  };
  // Also after any change (another GM's write can reset it); once sampled the plan is "keep".
  live.subscribe(() => syncSceneColor());
  syncSceneColor();
  if (!game.settings.get(MODULE_ID, SETUP_DONE)) new SetupWindow().render({ force: true });
});

// Players see the stage only while a GM is connected.
Hooks.on("userConnected", () => {
  store?.refresh();
  syncSceneColor();
});

/**
 * Without a backdrop the Scene grade uses the viewed scene's image; the active GM samples it once per
 * image. It belongs to the scene, not to a draft, so it always goes to the live stage.
 */
const sceneColor = new SceneColorSync({
  source: () => canvas.level?.background?.src || null,
  stage: () => live.state,
  mayRun: () => !!live && !!game.users.activeGM?.isSelf,
  sample: sampleColor,
  save: (src, color) => live.update((s) => setSceneColor(s, src, color))
});
const syncSceneColor = () => sceneColor.run();

Hooks.on("canvasReady", () => syncSceneColor());

// A new name or picture on the sheet reaches the stage: one GM changes what players see, each GM their own draft.
Hooks.on("updateActor", (actor, changed) => {
  if (!live || !game.user.isGM || !("name" in changed || "img" in changed)) return;
  if (game.users.activeGM?.isSelf && syncEntry(live.state, actor) !== live.state) live.update((s) => syncEntry(s, actor));
  store.syncDraft(actor.id, (s, pending) => syncEntry(s, actor, pending));
});

// The Actors directory builds its menu before "ready", so the entries reach the store lazily.
const lazyStore = {
  get state() { return store?.state ?? defaultStage(); },
  update: (fn) => store?.update(fn),
  pendingFor: (id) => store?.pendingFor?.(id)
};

Hooks.on("getActorContextOptions", (app, options) => {
  options.push(...actorMenuEntries({ store: lazyStore, getActor: (id) => game.actors.get(id), isGM: game.user.isGM }));
});

Hooks.on("renderTokenHUD", (hud, element) => {
  if (store && game.user.isGM) addHudButton(hud, element, { store });
});

Hooks.on("getSceneControlButtons", (controls) => {
  addSceneControl(controls, { isGM: game.user.isGM, open: () => game.modules.get(MODULE_ID).api?.open?.() });
});
