/**
 * What the stage can do: every effect, its settings, styles and defaults. Pure data and a few readers;
 * nothing here touches Foundry or the canvas. Strengths and settings are fractions (0-1).
 */

// ---- effects on one character ----
export const ACTOR_FX = ["electric", "metal", "heat", "print", "holo", "ripple", "echo", "rings", "pillar", "fibers", "glitch", "blur", "fade", "bw", "silhouette", "shake", "breathe"];
export const ACTOR_FX_GROUPS = [
  ["electric", "metal", "heat", "print", "holo", "ripple", "echo"],
  ["rings", "pillar", "fibers"],
  ["bw", "silhouette", "fade", "blur", "glitch", "shake", "breathe"]
];
/** Actor effects that take the character's colour. */
export const TINTED = new Set(["electric", "rings", "pillar", "fibers"]);

// ---- effects on the whole scene ----
export const PICTURE = ["pcol", "pblur", "pbw", "pvig", "pfilm", "pwater", "pdrift", "ppix", "pripple", "pglitch", "pcrt", "pglass", "pdith", "pprint", "pascii"];
export const WEATHER = ["rain", "snow", "fog", "rays"];
export const PARTICLES = ["motes", "embers", "petals", "galaxy", "pixels", "shards", "fall", "burst", "orbit"];
/** The air effects, in the order the shader indexes them. */
export const AIR = ["rain", "snow", "fog", "embers", "motes", "rays", "petals", "galaxy", "pixels", "shards", "fall", "burst", "orbit"];
/** The finish: laid over the finished picture of backdrop, cast and air. In the order the shader indexes them. */
export const FINISH = ["bloom", "grain", "fringe", "soft", "leak", "bars"];
export const SCENE_FX = [...PICTURE, ...AIR, ...FINISH];
/** Picture effects that can cover everything instead of the backdrop alone (`all` of their options; missing: the backdrop). */
export const COVERING = ["pvig", "pfilm", "pcrt", "pglitch"];
/** The effects of the Backdrop and of the Finish tab, in the order of the tiles. */
export const BACKDROP_FX = PICTURE.filter((key) => !COVERING.includes(key));
export const FINISH_TILES = ["bloom", "pvig", "grain", "fringe", "soft", "leak", "bars", "pfilm", "pcrt", "pglitch"];
/** What is seen even where nothing is on stage: over the map. */
export const OVER_MAP = new Set(["pvig", "grain", "leak", "bars"]);

/** Settings of each effect: `key` names its label in the language file, `default` is 0-1. */
const setting = (key, percent) => ({ key, default: percent / 100 });
export const SETTINGS = {
  pblur: [setting("clearMiddle", 0)],
  pbw: [setting("brightness", 50), setting("contrast", 50)],
  pvig: [setting("size", 50), setting("softness", 50)],
  pfilm: [setting("grain", 50), setting("scratches", 50), setting("flicker", 50)],
  pwater: [setting("size", 50), setting("speed", 50), setting("shine", 50)],
  pdrift: [setting("speed", 50), setting("range", 50)],
  ppix: [setting("size", 40), setting("colors", 100)],
  pripple: [setting("size", 50), setting("speed", 50), setting("rings", 50)],
  pglitch: [setting("howOften", 50), setting("slices", 50), setting("colorSplit", 50)],
  pcrt: [setting("lines", 50), setting("curve", 50), setting("flicker", 50)],
  pglass: [setting("size", 50), setting("frost", 0)],
  pdith: [setting("size", 30), setting("colors", 25)],
  pprint: [setting("size", 40), setting("contrast", 50)],
  pascii: [setting("size", 40), setting("brightness", 50)],
  rain: [setting("speed", 50), setting("size", 50)],
  snow: [setting("speed", 50), setting("size", 50)],
  fog: [setting("speed", 50), setting("height", 50)],
  rays: [setting("angle", 50), setting("speed", 50)],
  bloom: [setting("threshold", 50), setting("radius", 50)],
  grain: [setting("size", 40)]
};
/** Which setting of an effect is a speed (its index); that one moves the effect's own clock. */
export const SPEED_SETTING = { rain: 0, snow: 0, fog: 0, rays: 1, pwater: 1, pdrift: 0, pripple: 1 };

/** Styles of an effect: slugs for the language file, in the order of the style index `v`. */
export const STYLES = {
  motes: ["dust", "fireflies", "rising"],
  embers: ["sparks", "swirl", "ash"],
  petals: ["petals", "leaves", "feathers"],
  galaxy: ["scattered", "spiral", "band"],
  pixels: ["snow", "squares", "stars", "hearts"],
  shards: ["glass", "crystals", "splinters"],
  fall: ["down", "up", "slanted"],
  burst: ["allWays", "fountain", "ring"],
  orbit: ["rings", "sphere", "helix"],
  pblur: ["soft", "sideways", "zoom"],
  pdrift: ["wander", "sideways", "inAndOut"],
  ppix: ["squares", "dots", "diamonds"],
  pglass: ["upright", "level", "slanted"],
  pprint: ["dots", "lines", "hatching"],
  pascii: ["symbols", "binary", "blocks"],
  leak: ["left", "right", "bothSides"],
  bars: ["wide185", "wide235", "wide276"]
};
/** Where a particle effect can come from: a side ("area"), a point ("spot") or either ("both"). */
export const SOURCE = { motes: "area", embers: "both", petals: "area", pixels: "area", shards: "area", fall: "area", burst: "spot", orbit: "spot", galaxy: "spot" };
/** Effects that work from the centre of the picture. */
export const CENTERED = ["pblur", "pvig", "pripple"];
/** [x, spread, point?] of each area choice. */
export const AREAS = { all: [0.5, 1, 0], left: [0.12, 0.4, 0], right: [0.88, 0.4, 0], point: [0.5, 1, 1] };
/** Width / height of the picture between the bars of each style. */
const BAR_FORMATS = [1.85, 2.35, 2.76];
/** Height of one bar as a fraction of the stage. @param {number} aspect  width / height of the stage */
export const barOf = (style, aspect) => Math.max(0, (1 - aspect / BAR_FORMATS[style]) / 2);
/** Effects the scene's wind pushes. */
export const WINDY = new Set(["rain", "snow", "fog", "petals", "embers", "pixels", "shards", "fall"]);
/** Effects whose colour can be picked; without one they have their own. */
export const COLORED = new Set(["pcol", "pbw", "pvig", "pfilm", "pcrt", "pdith", "pprint", "pascii", "fog", "rays", "leak", ...PARTICLES]);
/** The light on the characters: grading, rim light and backlight. */
export const LIGHTS = ["grade", "rim", "backlight"];
/** Whether an air effect is drawn behind the cast, in front of it, or both; the default for each. */
export const DEFAULT_AT = Object.fromEntries(AIR.map((k) => [k, k === "galaxy" || k === "burst" ? "behind" : "both"]));
/** Steam on wet glass when none is set. */
export const STEAM = 0.6;
/** How wet rain makes the characters when nothing is set. */
export const WET = 0.6;
/** Strength an effect gets when it is first switched on: usually, and where it differs. */
export const START_SCENE = 0.7;
export const START_ACTOR = 0.8;
export const START_STRENGTH = { pblur: 0.4, ppix: 1, pdith: 1, pprint: 1, pascii: 1, pcrt: 0.85, bloom: 0.5, grain: 0.3, fringe: 0.4, soft: 0.45, leak: 0.5, bars: 1 };
/** Options an effect gets when it is switched on anew: always, and only while it has none. */
export const startOptions = (key, opt) => ({ ...(COVERING.includes(key) ? { all: true } : {}), ...(key === "bars" && !opt ? { v: 1 } : {}) });
export const SWATCHES = ["#7fb4ff", "#f2b45c", "#86f0c8", "#ff6a5c", "#c89bff"];

/** The kinds that are drawn as a dissolve; the others are a soft fade, some behind a pixel effect. */
export const DISSOLVES = ["fade", "glitch", "decay", "dust", "shred"];
const PIXEL_ARRIVALS = ["poof", "arcane", "thunder", "portal", "summon", "respawn", "warp", "feathers"];
const PIXEL_EXITS = ["poof", "blink", "warp", "soul"];
export const ARRIVE_KINDS = ["none", ...DISSOLVES, ...PIXEL_ARRIVALS];
export const LEAVE_KINDS = ["none", ...DISSOLVES, ...PIXEL_EXITS];

// ---- pixel effects on one character ----
/** What someone suffers or enjoys: loops on the body, each with a strength. */
export const STATUS_FX = ["burning", "frozen", "poisoned", "bleeding", "electrified", "cursed", "stunned", "sleep", "confused", "charmed", "rage", "haste"];
/** Of those that are on, how many are painted on one character at once. */
export const MOST_STATUS = 3;
/** What happens to someone once. */
export const ACTION_KINDS = ["hit", "crit", "slash", "claw", "explosion", "fireball", "bolt", "iceSpikes", "smite", "heal", "blessing", "levelUp", "heart"];

/** Effects that pixelfx plays (see pixel/effects.mjs). Whatever is in here is marked as pixel art wherever it can be picked. */
const PIXEL = new Set([...PIXEL_ARRIVALS, ...PIXEL_EXITS, ...STATUS_FX, ...ACTION_KINDS]);
export const isPixel = (slug) => PIXEL.has(slug);

/** How much of its tint the colour adjustment (pcol) gives. */
export const TINT = 0.55;

// ---- readers ----
/** A setting's value (0-1): the one picked in `opt[key].p[i]`, else its default; 0 for an unknown setting. */
export function settingOf(key, i, opt) {
  const def = SETTINGS[key]?.[i];
  if (!def) return 0;
  const picked = opt?.[key]?.p?.[i];
  return typeof picked === "number" ? picked : def.default;
}

/** Whether anything of the finish is on in a scene of the stage. */
export const hasFinish = ({ fx, opt }) => FINISH.some((key) => fx[key] > 0) || COVERING.some((key) => fx[key] > 0 && opt[key]?.all);

/** The point an effect with `src: "point"` comes from, as fractions of the stage. */
export const pointOf = (key, opt) => [opt.x ?? 0.42, opt.y ?? (key === "embers" ? 0.8 : 0.5)];

/** Clock speed for a speed setting 0-1: half is normal, each quarter turn doubles or halves it. */
export const clockRate = (v) => 2 ** ((v - 0.5) * 4);

/** The colour of a light leak when none is picked. */
export const LEAK_COLOR = "#ff8a3d";

const AIR_COLORS = { fog: "#c9d6dc", embers: "#ff9a4a", motes: "#ffe9b8", rays: "#fff0cc", petals: "#f3a6bd", galaxy: "#a9c8ff", pixels: "#f4f8ff", shards: "#9fc4e8", fall: "#9ad0ff", burst: "#ffc27a", orbit: "#d9e6ff" };
/** Colours of the styles that change the effect's colour; 0 keeps the usual one. */
const AIR_STYLE_COLORS = { petals: [0, "#d98a3c", "#f2eee4"], motes: [0, "#d8f07a"], pixels: [0, 0, "#ffe28a", "#ff8fa8"] };

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const rgbToHex = (rgb) => "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");

/** The colour an air effect is drawn in, as [r,g,b] 0-1: the one picked, its style's, or its usual. */
export function airColor(key, scene) {
  const style = scene?.opt?.[key]?.v || 0;
  const hex = scene?.colors?.[key] || AIR_STYLE_COLORS[key]?.[style] || AIR_COLORS[key] || "#ffffff";
  return hexToRgb(hex);
}
