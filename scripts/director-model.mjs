/** Pure helpers behind the Director window. */
import { FRAMES, placeOf } from "./layout.mjs";

export const MAX_ROWS = 100;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const byName = (a, b) => collator.compare(a.name, b.name);

/**
 * The Actors tab as sections: On stage, In this scene, then the Actors sidebar's folders (depth-first,
 * collapsed unless in `expanded`; a search opens them all and hides folders without a match), then No folder.
 * Each actor appears once.
 */
export function groupActors(actors, folders, { onStage, inScene, query, expanded }) {
  const q = query.trim().toLowerCase();
  let budget = q ? MAX_ROWS : Infinity;
  const take = (list) => {
    const rows = list.slice(0, Math.max(0, budget));
    budget -= rows.length;
    return rows;
  };
  const found = actors.filter((a) => !q || a.name.toLowerCase().includes(q));
  const known = new Set(folders.map((f) => f.id));
  const folderOf = (a) => (known.has(a.folder) ? a.folder : null);
  const sections = [];
  const pinned = (id, test) => {
    const rows = take(found.filter(test).sort(byName));
    if (rows.length) sections.push({ id, depth: 0, collapsed: false, rows });
  };
  pinned("stage", (a) => onStage.has(a.id));
  pinned("scene", (a) => !onStage.has(a.id) && inScene.has(a.id));
  const loose = found.filter((a) => !onStage.has(a.id) && !inScene.has(a.id));

  const children = new Map();
  for (const f of folders) {
    const parent = known.has(f.parent) ? f.parent : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(f);
  }
  for (const list of children.values()) list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || byName(a, b));
  // A folder is listed when any actor (on stage or not) that matches sits somewhere below it.
  const holds = new Map();
  const count = (id) => {
    if (holds.has(id)) return holds.get(id);
    const n = found.filter((a) => folderOf(a) === id).length + (children.get(id) ?? []).reduce((t, f) => t + count(f.id), 0);
    holds.set(id, n);
    return n;
  };
  const walk = (parent, depth) => {
    for (const f of children.get(parent) ?? []) {
      if (!count(f.id)) continue;
      const collapsed = !q && !expanded.has(f.id);
      sections.push({ id: f.id, name: f.name, depth, collapsed, rows: collapsed ? [] : take(loose.filter((a) => folderOf(a) === f.id).sort(byName)) });
      if (!collapsed) walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  const none = take(loose.filter((a) => !folderOf(a)).sort(byName));
  if (none.length) sections.push({ id: "none", depth: 0, collapsed: false, rows: none });
  return sections;
}

/**
 * The Scene grade without a backdrop uses the viewed scene's image: "sample" an image not sampled yet
 * (each once, even if it failed), "clear" when the scene has no image, else "keep".
 */
export function sceneColorPlan(stage, sceneSrc) {
  const done = stage.sceneColor?.src ?? null;
  if (!sceneSrc) return done ? "clear" : "keep";
  return sceneSrc === done ? "keep" : "sample";
}

/** Size shown next to the slider: 100% is a full-body shot. */
export function sizePercent(size) {
  return Math.round((size / FRAMES.full) * 100);
}

/** The cast as it stands on the stage, from left to right. */
export function leftToRight(cast) {
  const places = new Map(cast.map((entry, i) => [entry, placeOf(entry, i, cast.length).x]));
  return [...cast].sort((a, b) => places.get(a) - places.get(b));
}

/** The framing a size belongs to, or null for a size of one's own. */
export function frameOf(size) {
  return Object.keys(FRAMES).find((key) => Math.abs(FRAMES[key] - size) < 0.01) ?? null;
}
