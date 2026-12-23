/**
 * The Cast tab of the Director: who is on stage, from left to right, with the controls of the one
 * that is opened; below them everyone else, by scene and folder, to bring on.
 */
import {
  bringOn, takeOff, clearStage, patchEntry, setAllNames, setFocus, toFront, toBack, resetPlace, censorName
} from "./state.mjs";
import { placeOf, framed, resized, FRAMES, SIZE_RANGE } from "./layout.mjs";
import { artOf, displayNameOf, draftEntryFor, identityOf } from "./entry-points.mjs";
import { groupActors, leftToRight, frameOf, sizePercent } from "./director-model.mjs";
import { VIDEO } from "./gl/media.mjs";

const L = (key) => game.i18n.localize(`SRPSTAGE.${key}`);
const withName = (key, name) => game.i18n.format(`SRPSTAGE.${key}`, { name });

const FRAME_LABELS = [["full", "Frame.Full"], ["half", "Frame.Half"], ["bust", "Frame.Bust"]];
const CENSOR_LABELS = [["off", "Off"], ["question", "Question"], ["initial", "Initial"], ["blocks", "Blocks"]];

/** The first of these pictures that can be shown small. */
const thumbOf = (...pictures) => pictures.find((src) => src && !VIDEO.test(src)) ?? CONST.DEFAULT_TOKEN;

export class CastTab {
  #store;
  #query = "";
  /** The actor on stage whose controls are shown. */
  #opened = null;
  #folders = new Set();

  constructor(store) {
    this.#store = store;
  }

  get query() {
    return this.#query;
  }

  set query(text) {
    this.#query = text;
  }

  // ---- what the template shows ----
  context() {
    const { state } = this.#store;
    const sections = this.#sections(state);
    const onStage = leftToRight(state.cast)
      .map((entry) => this.#castRow(entry, state))
      .filter((row) => row.name.toLowerCase().includes(this.#query.trim().toLowerCase()));
    return {
      query: this.#query,
      onStage,
      sections,
      empty: !onStage.length && !sections.length,
      namesLabel: L(this.#anyName(state) ? "HideNames" : "ShowNames")
    };
  }

  #castRow(entry, state) {
    const id = entry.actorId;
    const actor = game.actors.get(id);
    const name = actor?.name ?? entry.name;
    return {
      id,
      name,
      img: thumbOf(entry.img, actor?.img),
      spotlight: state.focus === id,
      showName: entry.showName,
      fresh: !!this.#store.on && !this.#store.live.cast.some((e) => e.actorId === id),
      labels: { spotlight: withName("SpotlightOn", name), plate: withName("NamePlateOf", name), takeOff: withName("TakeOffName", name) },
      detail: id === this.#opened ? this.#detail(entry, actor, state) : null
    };
  }

  #detail(entry, actor, { cast }) {
    const { size } = placeOf(entry, cast.indexOf(entry), cast.length);
    return {
      frames: FRAME_LABELS.map(([value, key]) => ({ value, label: L(key), active: value === frameOf(size) })),
      size,
      sizePct: sizePercent(size),
      sizeMin: SIZE_RANGE[0],
      sizeMax: SIZE_RANGE[1],
      mirror: entry.mirror,
      art: entry.img ?? "",
      displayName: actor ? displayNameOf(actor, this.#store.pendingFor(actor.id)) : entry.name,
      censors: CENSOR_LABELS.map(([value, key]) => ({
        value, label: L(`Censor.${key}`), tooltip: L(`CensorHow.${key}`), active: value === entry.censor
      }))
    };
  }

  /** Everyone who isn't on stage. */
  #sections({ cast }) {
    const onStage = new Set(cast.map((e) => e.actorId));
    const inScene = new Set(canvas.scene?.tokens.map((t) => t.actorId).filter(Boolean) ?? []);
    const actors = game.actors.contents.map((a) => ({ id: a.id, name: a.name, folder: a.folder?.id ?? null }));
    const folders = game.folders.filter((f) => f.type === "Actor")
      .map((f) => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null, sort: f.sort }));
    const labels = { scene: L("InScene"), none: L("NoFolder") };
    return groupActors(actors, folders, { onStage, inScene, query: this.#query, expanded: this.#folders })
      .filter((section) => section.id !== "stage")
      .map((section) => ({
        ...section,
        folder: !(section.id in labels),
        label: labels[section.id] ?? section.name,
        rows: section.rows.map(({ id, name }) => {
          const actor = game.actors.get(id);
          const img = thumbOf(artOf(actor, this.#store.pendingFor(id)), actor.img);
          return { id, name, img, addLabel: withName("BringOnName", name) };
        })
      }));
  }

  /** Without anyone on stage: whether the next one gets a name plate. */
  #anyName({ cast, namesShown }) {
    return cast.length ? cast.some((e) => e.showName) : namesShown;
  }

  // ---- what is opened ----
  toggle(actorId) {
    this.#opened = this.#opened === actorId ? null : actorId;
    return this.#opened;
  }

  /** Show someone's controls, also when a search hides them. */
  reveal(actorId) {
    this.#opened = actorId;
    this.#query = "";
  }

  toggleFolder(id) {
    if (!this.#folders.delete(id)) this.#folders.add(id);
  }

  // ---- edits ----
  #patch(actorId, patch) {
    this.#store.update((s) => patchEntry(s, actorId, patch));
  }

  #entry(actorId) {
    return this.#store.state.cast.find((e) => e.actorId === actorId);
  }

  bringOn(actorId) {
    const actor = game.actors.get(actorId);
    if (actor) this.#store.update((s) => bringOn(s, draftEntryFor(this.#store, actor)));
  }

  takeOff(actorId) {
    this.#store.update((s) => takeOff(s, actorId));
  }

  clear() {
    this.#store.update(clearStage);
  }

  toggleNames() {
    this.#store.update((s) => setAllNames(s, !this.#anyName(s)));
  }

  toggleName(actorId) {
    this.#patch(actorId, { showName: !this.#entry(actorId)?.showName });
  }

  toggleSpotlight(actorId) {
    this.#store.update((s) => setFocus(s, s.focus === actorId ? null : actorId));
  }

  frame(actorId, frame) {
    this.#patch(actorId, framed(FRAMES[frame]));
  }

  resize(actorId, size) {
    this.#store.update((s) => {
      const i = s.cast.findIndex((e) => e.actorId === actorId);
      return i === -1 ? s : patchEntry(s, actorId, resized(placeOf(s.cast[i], i, s.cast.length), size));
    });
  }

  mirror(actorId) {
    this.#patch(actorId, { mirror: !this.#entry(actorId)?.mirror });
  }

  move(actorId, front) {
    this.#store.update((s) => (front ? toFront : toBack)(s, actorId));
  }

  reset(actorId) {
    this.#store.update((s) => resetPlace(s, actorId));
  }

  /** Change the art on stage; the actor keeps it. Without a file: the actor's own portrait. */
  setArt(actorId, src) {
    const actor = game.actors.get(actorId);
    const art = src && src !== actor?.img ? src : null;
    const img = art ?? actor?.img;
    if (!img || img === this.#entry(actorId)?.img) return;
    if (actor) return this.#store.setPending(actorId, { art }, (s) => patchEntry(s, actorId, { img }));
    this.#patch(actorId, { img });
  }

  /** The name players see; empty or the actor's own name goes back to following the actor. */
  setDisplayName(actorId, text) {
    const own = game.actors.get(actorId)?.name;
    return this.#rename(actorId, { displayName: text && text !== own ? text : null });
  }

  setCensor(actorId, censor) {
    return this.#rename(actorId, { censor });
  }

  /** The actor keeps the change; the stage only ever gets the censored text, as players can read it. */
  #rename(actorId, change) {
    const actor = game.actors.get(actorId);
    if (actor) return this.#store.setPending(actorId, change, (s, all) => patchEntry(s, actorId, identityOf(actor, all)));
    // A deleted actor: only what the stage already holds is left to work with.
    const entry = this.#entry(actorId);
    if (!entry) return;
    const censor = change.censor ?? entry.censor;
    this.#patch(actorId, { name: censorName(change.displayName || entry.name, censor), censor });
  }
}
