/**
 * Ways into the stage: the Actors directory's right-click menu, a Token HUD button and a Stage tool
 * in the token scene controls. Clicking an actor still opens its sheet as usual.
 */
import { bringOn, takeOff, patchEntry, censorName } from "./state.mjs";
import { parseLook } from "./look-memory.mjs";

export const MODULE_ID = "srp-character-stage";

/** Actor flag holding the art used on stage (set by Change art in the Director). */
export const ART_FLAG = "art";

/** `pending`, here and below, holds changes that aren't saved on the actor yet (see studio.mjs). */
export function artOf(actor, pending = {}) {
  return (pending.art === undefined ? actor.getFlag(MODULE_ID, ART_FLAG) : pending.art) || actor.img;
}

/** Actor flags with the name shown on stage and how it is censored (set in the Director). */
export const NAME_FLAG = "displayName";
export const CENSOR_FLAG = "censor";
/** Actor flag with the look it had on stage last time (framing, mirror, effects, colour, arriving, leaving). */
export const LOOK_FLAG = "look";

export function displayNameOf(actor, pending = {}) {
  return (pending.displayName === undefined ? actor.getFlag(MODULE_ID, NAME_FLAG) : pending.displayName) || actor.name;
}

export function censorOf(actor, pending = {}) {
  return pending.censor ?? (actor.getFlag(MODULE_ID, CENSOR_FLAG) || "off");
}

/** What is saved on an actor, in the form of Studio's waiting changes. */
export function savedChangesOf(actor) {
  return {
    art: actor?.getFlag(MODULE_ID, ART_FLAG) || null,
    displayName: actor?.getFlag(MODULE_ID, NAME_FLAG) || null,
    censor: actor?.getFlag(MODULE_ID, CENSOR_FLAG) || "off"
  };
}

/** Save changes on an actor in one write: { art, displayName, censor }, each only when it changed. */
export async function saveChanges(actor, change) {
  const { art, displayName, censor } = change;
  const flags = { [ART_FLAG]: art, [NAME_FLAG]: displayName, [CENSOR_FLAG]: censor === "off" ? null : censor };
  const update = {};
  for (const [flag, value] of Object.entries(flags)) {
    if (value) update[flag] = value;
    else if (value !== undefined && actor.getFlag(MODULE_ID, flag) !== undefined) update[flag] = _del;
  }
  if (Object.keys(update).length) await actor.update({ flags: { [MODULE_ID]: update } });
}

/**
 * Save changes on several actors, whatever happens to one of them. A deleted actor has nothing to save.
 * @returns {Promise<string[]>} the ids of those that failed
 */
export async function saveAll(changes, getActor) {
  const failed = [];
  for (const [id, change] of Object.entries(changes)) {
    const actor = getActor(id);
    try {
      if (actor) await saveChanges(actor, change);
    } catch (e) {
      console.error(`${MODULE_ID} |`, e);
      failed.push(id);
    }
  }
  return failed;
}

/** What the stage calls an actor: only the name players may see, as everyone can read the stage. */
export function identityOf(actor, pending = {}) {
  const censor = censorOf(actor, pending);
  return { name: censorName(displayNameOf(actor, pending), censor), censor };
}

/** The stage entry for an actor. */
export function castEntryFor(actor, pending = {}) {
  const look = parseLook(actor.getFlag(MODULE_ID, LOOK_FLAG));
  return { actorId: actor.id, img: artOf(actor, pending), ...identityOf(actor, pending), ...look };
}

/** The stage with this actor's name and picture as they are now; the same object when nothing differs. */
export function syncEntry(s, actor, pending = {}) {
  const entry = s.cast.find((c) => c.actorId === actor.id);
  if (!entry) return s;
  const next = patchEntry(s, actor.id, { img: artOf(actor, pending), ...identityOf(actor, pending) });
  const now = next.cast.find((c) => c.actorId === actor.id);
  return ["img", "name", "censor"].every((key) => now[key] === entry[key]) ? s : next;
}

/** The stage entry for an actor with what a Studio draft holds for it. */
export const draftEntryFor = (store, actor) => castEntryFor(actor, store.pendingFor?.(actor.id));

const onStage = (store, actorId) => store.state.cast.some((c) => c.actorId === actorId);

/** Toggle an actor on or off the stage. */
export function toggleActor(store, actor) {
  if (onStage(store, actor.id)) store.update((s) => takeOff(s, actor.id));
  else store.update((s) => bringOn(s, draftEntryFor(store, actor)));
}

/** Entries for the Actors directory context menu (`getActorContextOptions`). */
export function actorMenuEntries({ store, getActor, isGM }) {
  const actorOf = (li) => getActor(li.dataset.entryId);
  return [
    {
      label: "SRPSTAGE.BringOn",
      icon: "fa-solid fa-person-rays",
      visible: (li) => isGM && !!actorOf(li) && !onStage(store, li.dataset.entryId),
      onClick: (event, li) => store.update((s) => bringOn(s, draftEntryFor(store, actorOf(li))))
    },
    {
      label: "SRPSTAGE.TakeOff",
      icon: "fa-solid fa-person-walking-arrow-right",
      visible: (li) => isGM && onStage(store, li.dataset.entryId),
      onClick: (event, li) => store.update((s) => takeOff(s, li.dataset.entryId))
    }
  ];
}

/** The Stage button in the token controls (`getSceneControlButtons`). */
export function addSceneControl(controls, { isGM, open }) {
  const tools = controls.tokens?.tools;
  if (!tools) return;
  tools.srpCharacterStage = {
    name: "srpCharacterStage",
    order: Object.keys(tools).length,
    title: "SRPSTAGE.Director.Title",
    icon: "fa-solid fa-masks-theater",
    button: true,
    visible: isGM,
    onChange: () => open()
  };
}

/** A toggle in the Token HUD's right column (`renderTokenHUD`, GM only). */
export function addHudButton(hud, element, { store }) {
  const actor = hud.document?.actor ?? hud.object?.actor;
  const column = element.querySelector(".col.right");
  if (!actor || !column) return;
  const active = onStage(store, actor.id);
  const button = document.createElement("button");
  button.type = "button";
  button.className = `control-icon scs-hud${active ? " active" : ""}`;
  button.dataset.tooltip = game.i18n.localize(active ? "SRPSTAGE.TakeOff" : "SRPSTAGE.BringOn");
  button.setAttribute("aria-label", button.dataset.tooltip);
  button.innerHTML = `<i class="fa-solid fa-masks-theater" inert></i>`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    toggleActor(store, actor);
    hud.render();
  });
  column.append(button);
}
