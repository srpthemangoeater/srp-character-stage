/**
 * The quick menus: right-click an actor on stage (or an on-stage row in the Director) for spotlight,
 * mirror, draw order, reset and take off; right-click an off-stage row to bring it on with an entrance.
 */
import { setFocus, patchEntry, toFront, toBack, resetPlace, takeOff, bringOn } from "./state.mjs";
import { ARRIVE_KINDS, ACTION_KINDS, isPixel } from "./fx-catalog.mjs";
import { showMenu } from "./menu.mjs";

/** Entrances the menu offers; "none" is what bringing on without the menu does by default. */
export const ENTER_KINDS = ARRIVE_KINDS.filter((kind) => kind !== "none");
export const ENTER_ICONS = {
  fade: "fa-solid fa-person-walking",
  glitch: "fa-solid fa-tv",
  decay: "fa-solid fa-fire",
  dust: "fa-solid fa-wind",
  shred: "fa-solid fa-scissors",
  poof: "fa-solid fa-cloud",
  arcane: "fa-solid fa-wand-sparkles",
  thunder: "fa-solid fa-bolt",
  portal: "fa-solid fa-hurricane",
  summon: "fa-solid fa-dungeon",
  respawn: "fa-solid fa-up-long",
  warp: "fa-solid fa-satellite-dish",
  feathers: "fa-solid fa-feather"
};
const ACTION_ICONS = {
  hit: "fa-solid fa-hand-fist",
  crit: "fa-solid fa-burst",
  slash: "fa-solid fa-khanda",
  claw: "fa-solid fa-paw",
  explosion: "fa-solid fa-bomb",
  fireball: "fa-solid fa-meteor",
  bolt: "fa-solid fa-bolt-lightning",
  iceSpikes: "fa-solid fa-icicles",
  smite: "fa-solid fa-gavel",
  heal: "fa-solid fa-hand-holding-medical",
  blessing: "fa-solid fa-hands-praying",
  levelUp: "fa-solid fa-angles-up",
  heart: "fa-solid fa-heart"
};

const L = (key) => game.i18n.localize(`SRPSTAGE.${key}`);

/** The name of an effect in a menu, with the tag of those that are pixel art. */
const named = (slug, name) => ({ label: name, ...(isPixel(slug) && { tag: L("Pixel.Tag"), spoken: game.i18n.format("SRPSTAGE.Pixel.Label", { name }) }) });

/** Items for an actor already on stage. `adjust` opens the Director on it; `act` lets something happen to it. */
export function onStageItems(store, actorId, { adjust, act } = {}) {
  const s = store.state;
  const e = s.cast.find((c) => c.actorId === actorId);
  if (!e) return [];
  const edit = (fn) => store.update((st) => fn(st, actorId));
  const items = [
    { header: e.name || L("Character") },
    {
      label: L(s.focus === actorId ? "SpotlightOff" : "Spotlight"),
      icon: "fa-solid fa-lightbulb",
      active: s.focus === actorId,
      onClick: () => edit((st, id) => setFocus(st, st.focus === id ? null : id))
    },
    {
      label: L("Mirror"),
      icon: "fa-solid fa-left-right",
      active: e.mirror,
      onClick: () => edit((st, id) => patchEntry(st, id, { mirror: !st.cast.find((c) => c.actorId === id)?.mirror }))
    },
    { label: L("ToFront"), icon: "fa-solid fa-arrow-up", onClick: () => edit(toFront) },
    { label: L("ToBack"), icon: "fa-solid fa-arrow-down", onClick: () => edit(toBack) },
    { label: L("ResetPlace"), icon: "fa-solid fa-rotate-left", onClick: () => edit(resetPlace) }
  ];
  if (act) {
    items.push({
      label: L("Phase.action"),
      icon: "fa-solid fa-hand-fist",
      items: [{ header: `${e.name || L("Character")}: ${L("Phase.action")}` }, ...ACTION_KINDS.map((kind) => ({
        ...named(kind, L(`Action.${kind}`)), icon: ACTION_ICONS[kind], onClick: () => act(actorId, kind)
      }))]
    });
  }
  if (adjust) items.push({ label: L("Adjust"), icon: "fa-solid fa-sliders", onClick: () => adjust(actorId) });
  items.push({ divider: true }, { label: L("TakeOff"), icon: "fa-solid fa-person-walking-arrow-right", onClick: () => edit(takeOff) });
  return items;
}

/** Items for an actor not on stage: one per entrance, for this one arrival. `entryFor` builds its cast entry. */
export function entranceItems(store, entryFor) {
  return [
    { header: L("BringOnWith") },
    ...ENTER_KINDS.map((key) => ({
      ...named(key, L(`Enter.${key}`)),
      icon: ENTER_ICONS[key],
      onClick: () => {
        const entry = entryFor();
        if (entry) store.update((s) => bringOn(s, { ...entry, enter: key }));
      }
    }))
  ];
}

/** Right-click on an actor on stage opens its quick menu (GM only). */
export function attachStageMenu(view, store, { adjust, act }) {
  view.root.addEventListener("contextmenu", (event) => {
    const el = event.target.closest(".scs-actor");
    if (!el || el.classList.contains("scs-leaving")) return;
    const id = el.dataset.actorId;
    view.select(id, { quiet: true });
    showMenu(event, onStageItems(store, id, { adjust, act }));
  });
}
