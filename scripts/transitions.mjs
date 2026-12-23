/**
 * How characters arrive and leave over time. Pure: the time comes from outside, in seconds.
 *
 * Each one on the move has a list of steps that follow each other. A step runs from one amount of
 * "gone" to another (0 all there, 1 gone), either as one of the shader's dissolves or as a soft fade.
 * Whoever changes direction half-way continues from where they are, so nothing ever jumps.
 */
import { DISSOLVES, isPixel } from "./fx-catalog.mjs";
import { easeOut } from "./easing.mjs";
import { SECONDS } from "./tempo.mjs";
import { ARRIVALS, EXITS, lengthOf as playedFor } from "./pixel/effects.mjs";

/** Someone of whom no more than this is gone still counts as there: one frame of a soft fade. */
const UNNOTICED = 0.22;

/** @typedef {{kind: string, color: string|null, seconds: number, dir: -1|0|1}} TransitionSpec as in a cast entry */
/** @typedef {{look: object, from: number, to: number, seconds: number, even?: boolean, cue?: string}} Step
 *   even: at the same speed all the way. cue: the pixel effect that starts with it, as "arrive.poof" */

const lookOf = ({ kind, color = null, dir = 1 }) => ({ kind, color, dir });
const STILL = { kind: "none", color: null, dir: 1 };
/** How fast someone goes behind the pixel effect of their exit (s): that covers them by then. */
const SWALLOWED = 0.1;
const lengthOf = (spec) => (DISSOLVES.includes(spec.kind) ? spec.seconds : SECONDS.soft);

/** How far a step is: soft fades answer at once, a dissolve runs evenly and has its own shape in the shader. */
function progressOf(step, age) {
  const share = age / step.seconds;
  return step.even || DISSOLVES.includes(step.look.kind) ? share : easeOut(share);
}

/** @returns {Step[]} from nowhere to all there */
function arriving(spec) {
  const look = lookOf(spec);
  const steps = [{ look, from: 1, to: 0, seconds: lengthOf(spec) }];
  if (isPixel(spec.kind)) steps.unshift({ look, from: 1, to: 1, seconds: ARRIVALS[spec.kind].reveal, cue: `arrive.${spec.kind}` });
  return steps;
}

/** @returns {Step[]} from all there to nowhere, and until nothing is seen of the effect either */
function going(spec) {
  const look = lookOf(spec);
  if (!isPixel(spec.kind)) return [{ look, from: 0, to: 1, seconds: lengthOf(spec) }];
  const exit = EXITS[spec.kind];
  return [
    { look, from: 0, to: 0, seconds: exit.gone, cue: `leave.${spec.kind}` },
    { look, from: 0, to: 1, seconds: SWALLOWED, even: true },
    { look, from: 1, to: 1, seconds: playedFor(exit) - exit.gone - SWALLOWED }
  ];
}

export class Transitions {
  /** id -> { start, end, steps, cues: [{ at, name }], out, preview, entry } */
  #runs = new Map();

  #begin(id, now, steps, more) {
    const cues = [];
    let at = now;
    for (const step of steps) {
      if (step.cue) cues.push({ at, name: step.cue });
      at += step.seconds;
    }
    this.#runs.set(id, { start: now, end: at, steps, cues, out: false, preview: false, entry: null, ...more });
  }

  /** The run that hasn't ended yet. */
  #current(id, now) {
    const run = this.#runs.get(id);
    return run && now < run.end ? run : null;
  }

  /** How much of someone is gone now, and in which way. */
  #pose(id, now) {
    const run = this.#runs.get(id);
    if (!run || (now >= run.end && !run.out)) return { look: STILL, gone: 0 };
    let age = Math.max(0, now - run.start);
    for (const step of run.steps) {
      if (age < step.seconds) return { look: step.look, gone: step.from + (step.to - step.from) * progressOf(step, age) };
      age -= step.seconds;
    }
    const last = run.steps.at(-1);
    return { look: last.look, gone: last.to };
  }

  /** From where someone is now to all there (0) or gone (1), the way they were already going. */
  #turned(pose, to, seconds) {
    return { look: pose.look, from: pose.gone, to, seconds: seconds * Math.abs(to - pose.gone) };
  }

  /**
   * Someone comes on. During an exit this replaces it: they come back the way they were going, and a
   * pixel effect plays over that, unless nobody has noticed that they were going.
   * @param {TransitionSpec} spec
   */
  arrive(id, spec, now) {
    if (!this.#current(id, now)) return this.#begin(id, now, arriving(spec));
    const pose = this.#pose(id, now);
    const back = this.#turned(pose, 0, lengthOf({ ...spec, kind: pose.look.kind }));
    if (isPixel(spec.kind) && pose.gone > UNNOTICED) back.cue = `arrive.${spec.kind}`;
    this.#begin(id, now, [back]);
  }

  /**
   * Someone goes. During an arrival they turn round where they are.
   * @param {*} entry  handed back by leavers()
   * @param {TransitionSpec} spec
   */
  leave(id, entry, spec, now) {
    const pose = this.#pose(id, now);
    const steps = pose.gone > 0 ? [this.#turned(pose, 1, lengthOf({ ...spec, kind: pose.look.kind }))] : going(spec);
    this.#begin(id, now, steps, { out: true, entry });
  }

  /**
   * Show an arrival or an exit of someone who stays. Ignored while a real one is running.
   * @param {"arrive"|"leave"} phase
   * @param {TransitionSpec} spec
   */
  preview(id, phase, spec, now) {
    const run = this.#current(id, now);
    if (run && !run.preview) return;
    const pose = this.#pose(id, now);
    const start = phase === "arrive" ? 1 : 0;
    const steps = pose.gone === start ? [] : [{ look: pose.look, from: pose.gone, to: start, seconds: SECONDS.previewLead, even: true }];
    if (start) steps.push(...arriving(spec));
    else {
      steps.push(
        ...going(spec),
        { look: STILL, from: 1, to: 1, seconds: SECONDS.previewAway },
        { look: STILL, from: 1, to: 0, seconds: SECONDS.previewBack }
      );
    }
    this.#begin(id, now, steps, { preview: true });
  }

  /**
   * How to draw someone now. Whoever has left stays gone until drop() or the next arrival.
   * `progress` is for the shader's dissolves, `opacity` for soft fades.
   * @returns {{progress: number, kind: string, opacity: number, color: string|null, dir: -1|0|1}}
   */
  at(id, now) {
    const { look, gone } = this.#pose(id, now);
    const dissolving = DISSOLVES.includes(look.kind);
    return { progress: dissolving ? gone : 0, kind: look.kind, opacity: dissolving ? 1 : 1 - gone, color: look.color, dir: look.dir };
  }

  /** Whether an exit of this one is still running. */
  leaving(id, now) {
    return !!this.#current(id, now)?.out;
  }

  /** The entries of everyone who is still on the way out. */
  leavers(now) {
    return [...this.#runs.values()].filter((run) => run.out && now < run.end).map((run) => run.entry);
  }

  /** Pixel effects that start now; each is given once. @returns {{id: string, name: string, at: number}[]} */
  cues(now) {
    const due = [];
    for (const [id, run] of this.#runs) {
      while (run.cues.length && run.cues[0].at <= now) due.push({ id, ...run.cues.shift() });
    }
    return due;
  }

  /** Whether nobody is on the move. */
  settled(now) {
    return [...this.#runs.values()].every((run) => now >= run.end);
  }

  /** End everything at once: arrivals are there, leavers are gone, previews are over. */
  settle() {
    this.#runs.clear();
  }

  /** Forget one: they are simply there. */
  drop(id) {
    this.#runs.delete(id);
  }
}
