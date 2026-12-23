/**
 * The pace of the stage: how long every change takes and how fast every value follows. What someone does
 * has to show at once, and nothing may be there, or gone, from one frame to the next. Pure.
 */

/** How long a change takes, in seconds. Most of these ease out: fast at first, then softly to the end. */
export const SECONDS = Object.freeze({
  /** An effect or a light of the scene, a character's effect, wet glass: coming and going. */
  effectIn: 0.35,
  effectOut: 0.4,
  /** Rain on the characters: until they are wet through, and until they have dried. */
  soak: 1.2,
  dry: 4,
  /** An effect that changes its style or place: out in the old one, in again in the new one. */
  styleOut: 0.22,
  styleIn: 0.3,
  /** One backdrop into another, or into none. */
  backdrop: 0.6,
  /** One picture of a character into another. */
  art: 0.42,
  /** The whole stage opening or closing. */
  opening: 0.3,
  /** Someone arriving or leaving without an effect, and showing up inside a pixel effect. */
  soft: 0.25,
  /** A preview: getting into place for it; after leaving, nobody there; coming back. */
  previewLead: 0.18,
  previewAway: 0.35,
  previewBack: 0.3,
  /** An arrival or an exit with an effect, unless the GM picks another time. */
  arrive: 0.9,
  leave: 1
});

/** How fast a value follows, per second: after 1 / rate seconds it has gone 63 % of the way. */
export const RATE = Object.freeze({
  /** Strengths, settings, sizes, brightness: what a slider changes. */
  slider: 13.5,
  /** The strengths of grading, rim light and backlight, and the blur of the rim. */
  light: 13.5,
  /** The opacity of the steam on wet glass. */
  steam: 14,
  /** Colours of effects and characters. */
  color: 12,
  /** The colour of the grading. */
  gradeColor: 8,
  /** The light on a character, as they move or the scene changes. */
  figureLight: 7,
  /** Where particles come from, and the centre of a picture effect. */
  source: 10,
  /** The part of the stage particles fall in. */
  area: 7,
  wind: 4,
  /** The others while someone is in the spotlight. */
  dim: 8.5,
  /** Share of the particles when the quality changes. */
  particles: 4,
  /** Characters on their way to a new place: for the GM who sends them, for everyone else, and while dragged. */
  moveGM: 12,
  movePlayer: 9,
  moveHeld: 28
});

/** Frames per second of the stage, at most. */
const FPS = 30;

/** Painted frames after which a change of that many seconds is certainly over. */
export const framesFor = (seconds) => Math.ceil(seconds * FPS * 1.25) + 2;

/** A follower has arrived after this many times 1 / rate: less than 0.3 % is left. */
const ARRIVED = 6;
const CURVE_POINTS = 48;

/** The way a follower goes, as a timing function for CSS, so that a box moves together with its figure. */
function followCurve() {
  const whole = 1 - Math.exp(-ARRIVED);
  const at = (i) => (1 - Math.exp((-ARRIVED * i) / CURVE_POINTS)) / whole;
  const points = Array.from({ length: CURVE_POINTS + 1 }, (_, i) => Number(at(i).toFixed(4)));
  return `linear(${points.join(", ")})`;
}

/**
 * The same pace for the stylesheet: custom properties of the stage element.
 * @param {number} move  how fast characters move on this client: one of RATE
 */
export function cssTempo(move) {
  const seconds = (value) => `${Number(value.toFixed(3))}s`;
  return {
    "--scs-t-opening": seconds(SECONDS.opening),
    "--scs-t-backdrop": seconds(SECONDS.backdrop),
    "--scs-t-art": seconds(SECONDS.art),
    "--scs-t-soft": seconds(SECONDS.soft),
    "--scs-t-effect": seconds(SECONDS.effectIn),
    "--scs-t-move": seconds(ARRIVED / move),
    "--scs-move": followCurve()
  };
}
