/**
 * Turn the stage state into the values the view paints. Pure; lengths are in vh so they scale with
 * the window like the placement does.
 */
import { gradeInks } from "./color.mjs";

/** Art that CSS masks can use. Video art gets only the effects that need no mask. */
export const MASKABLE = /\.(png|webp|jpe?g|avif|gif|svg)(\?|$)/i;

/** Brightness of everyone else while one actor has the spotlight. */
export const DIMMED = 0.42;

/** Seconds per breath. */
export const BREATH = 4.5;

const round2 = (v) => Math.round(v * 100) / 100;

function hash(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

export function stageVisuals(stage) {
  const { scene } = stage;
  // A backdrop sets the mood; without one the grade follows the scene image behind the stage.
  const color = stage.backdrop.src ? stage.backdrop.color : stage.sceneColor?.color ?? null;
  const inks = gradeInks(scene, color);
  return {
    rimColor: inks.rim ?? "var(--color-light-1)",
    gradeColor: inks.grade,
    gradeOpacity: round2(scene.gradeStrength * 0.75),
    glowOpacity: scene.backlight ? round2(scene.backlightStrength * 0.55) : 0
  };
}

/**
 * Rim light and backlight for one actor, or null when neither is on. Drawn by an SVG filter on the
 * art (light-filter.mjs), which works on video art too.
 * Rim dirs are where the art's alpha is shifted: away from the light, a little down (light from above).
 * The art sits inside the mirror flip, so a mirrored actor gets the shift flipped back.
 */
export function lightOf(entry, stage) {
  const { scene } = stage;
  if (!entry.img || (!scene.rim && !scene.backlight)) return null;
  const flip = entry.mirror ? -1 : 1;
  const away = { right: [-1], left: [1], both: [-1, 1] }[scene.rimSide] ?? [-1];
  return {
    color: stageVisuals(stage).rimColor,
    rim: scene.rim ? { dirs: away.map((x) => [x * flip, 0.6]), strength: scene.rimStrength } : null,
    backlight: scene.backlight ? { strength: scene.backlightStrength } : null
  };
}

/**
 * What says who is there and who is meant, for basic quality: how much is seen of someone, and a flat
 * silhouette. No filter that changes over time, no layer and no light.
 */
export function plainVisuals(entry, stage) {
  const { fade, silhouette } = entry.fx ?? {};
  const dim = stage.focus && stage.focus !== entry.actorId;
  return {
    filter: silhouette ? `brightness(${round2(1 - silhouette)})` : "",
    opacity: round2((fade != null ? 1 - fade * 0.85 : 1) * (dim ? DIMMED : 1)),
    darkOpacity: 0, grade: false, light: null, glitch: 0, shake: 0, breathe: 0, breatheDelay: 0
  };
}

export function actorVisuals(entry, stage) {
  const { scene } = stage;
  const fx = entry.fx ?? {};
  const maskable = !!entry.img && MASKABLE.test(entry.img);
  const { gradeColor } = stageVisuals(stage);
  const dim = stage.focus && stage.focus !== entry.actorId;

  const filter = [
    dim ? `brightness(${DIMMED})` : "",
    fx.blur != null ? `blur(${round2(fx.blur * 1.56)}vh)` : "",
    fx.bw != null ? `grayscale(${fx.bw})` : "",
    // Backlight's glow is in the light filter now; the contact shadow stays.
    "drop-shadow(0 1.3vh 2.7vh rgba(0, 0, 0, 0.45))"
  ].filter(Boolean).join(" ");

  return {
    filter,
    opacity: fx.fade != null ? round2(1 - fx.fade * 0.85) : 1,
    darkOpacity: maskable ? round2(fx.silhouette ?? 0) : 0,
    grade: maskable && scene.grade !== "off" && gradeColor !== null,
    light: lightOf(entry, stage),
    glitch: fx.glitch ?? 0,
    shake: fx.shake ?? 0,
    breathe: fx.breathe ?? 0,
    breatheDelay: -round2((hash(entry.actorId) % (BREATH * 1000)) / 1000)
  };
}
