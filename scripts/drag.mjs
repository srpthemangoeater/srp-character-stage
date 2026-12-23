/**
 * GM dragging of actors on the stage. Moves apply locally every pointer move (the store saves them
 * throttled) and the last position is saved on release.
 */
import { patchEntry } from "./state.mjs";
import { placeOf } from "./layout.mjs";

/** Pointer travel (px) before a press becomes a drag; less is a click. */
export const DRAG_THRESHOLD = 3;

const round4 = (v) => Math.round(v * 10000) / 10000 || 0;

/** New placement after dragging by (dx, dy) pixels on a stage of viewport size {w, h}. */
export function dragPlace(start, dx, dy, viewport) {
  return {
    x: round4(Math.min(1, Math.max(0, start.x + dx / viewport.w))),
    bottom: round4(start.bottom - dy / viewport.h)
  };
}

/** Letting go of someone who was dragged is no click: that would open the Director after every drag. */
function ignoreClick(root) {
  const stop = (event) => event.stopImmediatePropagation();
  root.addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => root.removeEventListener("click", stop, { capture: true }));
}

export function attachDrag(view, store) {
  const root = view.root;
  root.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const el = event.target.closest(".scs-actor");
    if (!el || el.classList.contains("scs-leaving")) return;
    const id = el.dataset.actorId;
    const s = store.state;
    const i = s.cast.findIndex((e) => e.actorId === id);
    if (i === -1) return;
    event.preventDefault();
    const start = placeOf(s.cast[i], i, s.cast.length);
    const sx = event.clientX;
    const sy = event.clientY;
    const viewport = { w: root.clientWidth, h: root.clientHeight };
    const name = view.nameElement(id);
    let dragging = false;
    el.setPointerCapture(event.pointerId);

    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!dragging) {
        if (Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
        dragging = true;
        el.classList.add("scs-dragging");
        name?.classList.add("scs-dragging");
      }
      store.update((st) => patchEntry(st, id, dragPlace(start, dx, dy, viewport)));
    };
    const end = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
      el.removeEventListener("lostpointercapture", end);
      if (el.hasPointerCapture?.(event.pointerId)) el.releasePointerCapture(event.pointerId);
      if (!dragging) return;
      el.classList.remove("scs-dragging");
      name?.classList.remove("scs-dragging");
      ignoreClick(root);
      view.select(id, { quiet: true });
      view.render(store.state); // nobody is held any more
      store.flush();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("lostpointercapture", end);
  });
}
