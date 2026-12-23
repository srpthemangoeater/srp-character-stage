/**
 * A small right-click menu at the pointer. One at a time; closes on a pick, a click elsewhere,
 * Escape, scrolling or resizing.
 *
 * Items: { label, icon, onClick, active, tag, spoken } (`tag`: a small mark after the label; `spoken`: the label
 * for screen readers, with what the tag says; `items` instead of onClick: another menu that takes its place) | { header: label } | { divider: true }
 */
export const MENU_ID = "scs-menu";

let closeCurrent = null;

export function closeMenu() {
  closeCurrent?.();
}

export function showMenu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  const menu = document.createElement("nav");
  menu.id = MENU_ID;
  menu.className = "scs-menu";
  menu.setAttribute("role", "menu");
  for (const item of items) {
    if (item.divider) {
      menu.append(Object.assign(document.createElement("hr"), { className: "scs-menu-divider" }));
      continue;
    }
    if (item.header) {
      menu.append(Object.assign(document.createElement("h4"), { className: "scs-menu-header", textContent: item.header }));
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.className = `scs-menu-item${item.active ? " active" : ""}`;
    button.innerHTML = `<i class="${item.icon ?? "fa-solid fa-circle"} fa-fw" inert></i> <span></span>`;
    button.querySelector("span").textContent = item.label;
    if (item.tag) button.append(Object.assign(document.createElement("b"), { className: "scs-pixel", textContent: item.tag, ariaHidden: "true" }));
    if (item.spoken) button.setAttribute("aria-label", item.spoken);
    if (item.items) {
      button.setAttribute("aria-haspopup", "menu");
      button.append(Object.assign(document.createElement("i"), { className: "fa-solid fa-chevron-right scs-menu-more", inert: true }));
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      close();
      if (item.items) showMenu(event, item.items);
      else item.onClick?.();
    });
    menu.append(button);
  }
  document.body.append(menu);
  // Keep it on screen.
  const { innerWidth: vw, innerHeight: vh } = window;
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(event.clientX, vw - r.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(event.clientY, vh - r.height - 4))}px`;

  const outside = (ev) => { if (!menu.contains(ev.target)) close(); };
  // Escape only closes the menu: Foundry would also open its game menu on it.
  const key = (ev) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    close();
  };
  function close() {
    if (closeCurrent !== close) return;
    closeCurrent = null;
    menu.remove();
    window.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("contextmenu", outside, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("wheel", close, true);
    window.removeEventListener("resize", close);
  }
  closeCurrent = close;
  window.addEventListener("pointerdown", outside, true);
  window.addEventListener("contextmenu", outside, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("wheel", close, true);
  window.addEventListener("resize", close);
  menu.querySelector("button")?.focus({ preventScroll: true });
  return menu;
}
