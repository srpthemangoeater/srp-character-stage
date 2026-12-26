/**
 * The window of the first time: how much the stage may cost on this computer, and whether it moves. Every
 * choice shows a small stage that really runs, so a picture that stands still says it as well.
 */
import { MODULE_ID } from "./entry-points.mjs";
import { StagePainter } from "./painter.mjs";
import { defaultStage, bringOn, setBackdrop, setFx, setSceneFx, setSceneOpt, setStatus, setOpen } from "./state.mjs";
import { SCENE_PRESETS, applyScenePreset } from "./presets.mjs";
import { MOTIONS, motion } from "./motion.mjs";

const L = (key, data) => (data ? game.i18n.format(`SRPSTAGE.${key}`, data) : game.i18n.localize(`SRPSTAGE.${key}`));
const QUALITIES = ["auto", "full", "light", "basic"];
const FRAME_MS = 1000 / 30;
const EARLY_MS = 4;
/** Most pixels of the longer side of a picture here. */
const LONGEST = 768;
/** Comes with every Foundry. */
const BACKDROP = "ui/backgrounds/setup.webp";
/** Canvas pixels per screen pixel: on the big stage Light is less sharp too. */
const SCALE = { full: 2, light: 1 };

/** Someone this user may see: their own character, or anyone with art of their own. */
function someone() {
  const plain = [CONST.DEFAULT_TOKEN, "icons/svg/mystery-man.svg"];
  const usable = (a) => !!a?.img && !plain.includes(a.img) && a.visible !== false;
  return [game.user.character, ...game.actors.filter((a) => a.hasPlayerOwner), ...game.actors].find(usable)?.img ?? CONST.DEFAULT_TOKEN;
}

/** A rainy window with sparks and one character on fire: something of everything a quality takes away. */
export function exampleStage(img) {
  let s = applyScenePreset(defaultStage(), SCENE_PRESETS.find(({ key }) => key === "campfire"));
  for (const [key, value] of [["rain", 0.6], ["embers", 1], ["soft", 0.8], ["bloom", 0.5]]) s = setSceneFx(s, key, value);
  s = setSceneOpt(s, "rain", { g: true });
  s = bringOn(setBackdrop(s, BACKDROP, [58, 38, 40]), { actorId: "example", name: "", img, size: 0.95, bottom: 0 });
  s = setStatus(setFx(s, "example", "breathe", 0.7), "example", "burning", 0.6);
  return setOpen(s, true);
}

/** One small stage. It paints until it is disposed of. */
class Example {
  #painter;
  #canvas;
  #copies;
  #frame = 0;
  #paintedAt = -Infinity;

  /** @param {HTMLCanvasElement[]} copies  show the same picture */
  constructor({ canvas, quality, still, copies = [] }) {
    this.#canvas = canvas;
    this.#copies = copies;
    this.#painter = new StagePainter({ canvas, reduced: still, longest: LONGEST });
    this.#painter.light = quality === "light";
    const { clientWidth: w, clientHeight: h } = canvas;
    this.#painter.size(w, h, SCALE[quality]);
    this.quality = quality;
    this.#next();
  }

  get ok() {
    return this.#painter.ok;
  }

  unreadable(src) {
    return this.#painter.unreadable(src);
  }

  show(stage) {
    this.#painter.setStage(stage);
  }

  #next() {
    this.#frame = requestAnimationFrame((now) => {
      if (now - this.#paintedAt >= FRAME_MS - EARLY_MS && this.#painter.ok) {
        this.#paintedAt = now;
        try {
          this.#painter.frame(now);
        } catch (e) {
          console.error(`${MODULE_ID} |`, e);
          return;
        }
        for (const copy of [this.#canvas, ...this.#copies]) copy.style.opacity = this.#painter.visibility;
        // at once: a WebGL canvas is empty again after this frame
        for (const copy of this.#copies) {
          Object.assign(copy, { width: this.#canvas.width, height: this.#canvas.height });
          copy.getContext("2d").drawImage(this.#canvas, 0, 0);
        }
      }
      this.#next();
    });
  }

  dispose() {
    cancelAnimationFrame(this.#frame);
    this.#painter.dispose();
  }
}

export class SetupWindow extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "srp-character-stage-setup",
    classes: ["scs-setup"],
    tag: "form",
    window: { title: "SRPSTAGE.Setup.Title", icon: "fa-solid fa-masks-theater", contentClasses: ["standard-form"] },
    position: { width: 880 },
    form: { handler: SetupWindow.#save, closeOnSubmit: true }
  };

  #examples = [];
  #motion = "auto";

  async _renderHTML() {
    const esc = foundry.utils.escapeHTML;
    const quality = game.settings.get(MODULE_ID, "quality");
    this.#motion = motion.picked;
    const img = esc(foundry.utils.getRoute(this.#img = someone()));
    const picture = (q) => (q === "basic"
      ? `<img class="scs-setup-back" src="${foundry.utils.getRoute(BACKDROP)}" alt=""><img class="scs-setup-who" src="${img}" alt="">`
      : `<canvas data-quality="${q}"></canvas>`);
    const card = (q) => `<label class="scs-setup-card"><input type="radio" name="quality" value="${q}" ${q === quality ? "checked" : ""}>
      <span class="scs-setup-picture">${picture(q)}</span><strong>${esc(L(`SetupName.${q}`))}</strong><small>${esc(L(`SetupTell.${q}`))}</small></label>`;
    const move = (m) => `<label class="scs-setup-move"><input type="radio" name="motion" value="${m}" ${m === this.#motion ? "checked" : ""}>
      <span><strong>${esc(L(`Motion.${m}`))}</strong><small>${esc(L(`SetupMotion.${m}`))}</small></span></label>`;
    return `<h3>${esc(L("Setup.QualityHead"))}</h3><div class="scs-setup-cards">${QUALITIES.map(card).join("")}</div>
      <h3>${esc(L("Setup.MotionHead"))}</h3>
      <p class="scs-setup-note ${motion.asked ? "scs-setup-asked" : ""}"><i class="fa-solid ${motion.asked ? "fa-triangle-exclamation" : "fa-circle-info"}"></i><span>${esc(motion.asked ? L("Setup.Asked") : L("Setup.NotMoving"))}</span></p>
      <div class="scs-setup-moves">${MOTIONS.map(move).join("")}</div>
      <footer class="form-footer"><p>${esc(L("Setup.Later"))}</p><button type="submit"><i class="fa-solid fa-check"></i> ${esc(L("Setup.Done"))}</button></footer>`;
  }

  #img;

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.addEventListener("change", ({ target }) => { if (target.name === "motion") this.#motion = target.value; });
    this.#run();
  }

  /** Automatic starts with Full, so it shows the same picture. */
  #run() {
    this.#stop();
    const canvas = (q) => this.element.querySelector(`canvas[data-quality="${q}"]`);
    const stage = exampleStage(this.#img);
    try {
      for (const quality of ["full", "light"]) {
        const example = new Example({ canvas: canvas(quality), quality, still: () => motion.stillWith(this.#motion), copies: quality === "full" ? [canvas("auto")] : [] });
        this.#examples.push(example);
        example.show(stage);
      }
    } catch (e) {
      console.error(`${MODULE_ID} |`, e);
    }
    this.element.classList.toggle("scs-setup-dark", !this.#examples.length || this.#examples.some((e) => !e.ok));
    // art from another website may not be readable: the usual figure instead
    this.#check = setInterval(() => {
      if (!this.#examples.some((e) => e.unreadable(this.#img))) return;
      clearInterval(this.#check);
      this.#img = CONST.DEFAULT_TOKEN;
      for (const example of this.#examples) example.show(exampleStage(this.#img));
    }, 1000);
  }

  #check = null;

  #stop() {
    clearInterval(this.#check);
    for (const example of this.#examples) example.dispose();
    this.#examples = [];
  }

  static async #save(event, form, data) {
    for (const key of ["quality", "motion"]) await game.settings.set(MODULE_ID, key, data.object[key]);
  }

  /** Closed without a choice is an answer too: it isn't asked again. */
  _onClose(options) {
    super._onClose(options);
    this.#stop();
    game.settings.set(MODULE_ID, "setupDone", true);
  }
}
