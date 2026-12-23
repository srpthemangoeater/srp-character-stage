/**
 * The clips of pixel effects that are in use on this page. Their frames are drawn in a worker, or in short
 * turns on the page where there can't be one, and kept while they may be needed again.
 */

/** What the frames may take up all together (bytes), and how long one is left alone after its last use (ms). */
const MOST_BYTES = 64 * 1024 * 1024;
const IN_USE = 1500;
/** When everything is let go of that isn't used after the stage has closed (ms). */
const REST = 2000;
/** A worker that says nothing about a job for so long is gone (ms). */
const SILENT = 10000;
/** Longest turn on the page without a worker (ms). */
const TURN = 4;

export class Clip {
  /** @type {{back: object|null, front: object|null}[]} as far as they are drawn */
  frames = [];
  count = 0;
  fps = 15;
  loop = false;
  failed = false;
  /** Its art isn't there yet: it is on no shelf, and has to be asked for again. */
  waiting = false;
  bytes = 0;
  usedAt = 0;

  /** Whether there is something to show, or never will be. */
  get ready() {
    return this.failed || this.frames.length > 0;
  }

  add({ count, fps, loop, frame }) {
    Object.assign(this, { count, fps, loop });
    this.frames.push(frame);
    for (const picture of [frame.back, frame.front]) this.bytes += picture?.pixels.length ?? 0;
  }

  /** It can't be drawn, or not all of it. */
  fail() {
    Object.assign(this, { failed: true, frames: [], bytes: 0 });
  }

  get complete() {
    return this.failed || (this.count > 0 && this.frames.length >= this.count);
  }

  /** The frame for a moment: of a loop always one, else null once it is over. The last one there is while others are still to come. */
  at(seconds) {
    if (!this.frames.length || seconds < 0) return null;
    const wanted = Math.floor(seconds * this.fps + 1e-6);
    if (!this.loop && wanted >= this.count) return null;
    return this.frames[Math.min(wanted % this.count, this.frames.length - 1)];
  }
}

/** Draws clips on the page itself. The same surface as a Worker, as far as it is needed here. */
class PageWorker {
  onmessage = null;
  onerror = null;
  #jobs = new Map();
  #running = false;

  async postMessage({ id, job, drop }) {
    if (drop) return void this.#jobs.delete(id);
    this.#jobs.set(id, null);
    const { makeClip } = await import("./clip.mjs");
    const clip = await makeClip(job).catch(() => null);
    if (!this.#jobs.has(id)) return;
    if (!clip) {
      this.#jobs.delete(id);
      return void this.onmessage?.({ data: { id, error: "can't be played" } });
    }
    this.#jobs.set(id, { clip, at: 0 });
    if (!this.#running) this.#run();
  }

  async #run() {
    this.#running = true;
    for (;;) {
      const next = [...this.#jobs].find(([, job]) => job);
      if (!next) break;
      const [id, job] = next;
      const { clip } = job;
      try {
        for (const end = performance.now() + TURN; job.at < clip.count && performance.now() < end; job.at++) {
          this.onmessage?.({ data: { id, count: clip.count, fps: clip.fps, loop: clip.loop, frame: clip.frame(job.at) } });
        }
      } catch (e) {
        job.at = Infinity;
        this.onmessage?.({ data: { id, error: String(e?.message ?? e) } });
      }
      if (job.at >= clip.count) this.#jobs.delete(id);
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
    this.#running = false;
  }
}

export class ClipShelf {
  /** key -> { id, clip, job, heard: when the worker last said something about it } */
  #clips = new Map();
  #byId = new Map();
  #worker = null;
  #lastId = 0;
  #watching = null;
  #resting = null;
  #makeWorker;

  /** @param {() => Worker} [makeWorker] */
  constructor(makeWorker = () => new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" })) {
    this.#makeWorker = makeWorker;
  }

  /**
   * The clip of this name, started now if there is none.
   * @param {string} key
   * @param {() => import("./clip.mjs").ClipJob|null} makeJob  null: its art isn't there yet; false: it can't be played
   */
  get(key, makeJob) {
    let entry = this.#clips.get(key);
    if (!entry) {
      const job = makeJob();
      if (job === null) return Object.assign(new Clip(), { waiting: true, usedAt: performance.now() });
      entry = { id: ++this.#lastId, clip: new Clip(), job, heard: 0 };
      entry.clip.usedAt = performance.now(); // or it would be the first to go when the shelf is full
      this.#clips.set(key, entry);
      if (entry.job) {
        this.#byId.set(entry.id, entry);
        this.#send(entry);
      } else entry.clip.fail();
      this.trim(MOST_BYTES);
    }
    entry.clip.usedAt = performance.now();
    return entry.clip;
  }

  #send(entry) {
    this.#worker ??= this.#start();
    entry.heard = performance.now();
    this.#worker.postMessage({ id: entry.id, job: entry.job });
    this.#watch();
  }

  /** A worker can be ended without a word: whoever waits for it would wait forever. */
  #watch() {
    if (this.#watching || !this.#byId.size || this.#worker instanceof PageWorker) return;
    this.#watching = setTimeout(() => {
      this.#watching = null;
      const now = performance.now();
      if ([...this.#byId.values()].some(({ heard }) => now - heard >= SILENT)) this.#worker.onerror();
      this.#watch();
    }, SILENT / 4);
    this.#watching.unref?.();
  }

  #start() {
    let worker;
    try {
      worker = this.#makeWorker();
    } catch {
      worker = new PageWorker();
    }
    this.#listen(worker);
    // a worker that can't start says so once: everything that waits for it is drawn here
    worker.onerror = (event) => {
      event?.preventDefault?.();
      if (this.#worker !== worker || worker instanceof PageWorker) return;
      worker.terminate?.();
      this.#worker = new PageWorker();
      this.#listen(this.#worker);
      for (const entry of this.#byId.values()) {
        Object.assign(entry.clip, { frames: [], bytes: 0 });
        this.#send(entry);
      }
    };
    return worker;
  }

  #listen(worker) {
    worker.onmessage = ({ data }) => {
      const entry = this.#byId.get(data.id);
      if (!entry) return;
      const { clip } = entry;
      entry.heard = performance.now();
      if (data.error) {
        clip.fail();
        console.warn(`srp-character-stage | pixel effect: ${data.error}`);
      } else clip.add(data);
      if (!clip.complete) return;
      entry.job = null;
      this.#byId.delete(data.id);
      this.trim(MOST_BYTES);
    };
  }

  get bytes() {
    let sum = 0;
    for (const { clip } of this.#clips.values()) sum += clip.bytes;
    return sum;
  }

  /** The stage has closed: let go of everything, and of what was used until now in a moment. */
  rest() {
    this.trim();
    clearTimeout(this.#resting);
    this.#resting = setTimeout(() => this.trim(), REST);
    this.#resting.unref?.();
  }

  /** Let go of what wasn't used for longest, until the rest takes no more than this. */
  trim(most = 0) {
    let { bytes } = this;
    if (bytes <= most && most > 0) return;
    const before = performance.now() - IN_USE;
    const old = [...this.#clips].filter(([, { clip }]) => clip.usedAt < before).sort((a, b) => a[1].clip.usedAt - b[1].clip.usedAt);
    for (const [key, { id, clip }] of old) {
      if (bytes <= most && most > 0) return;
      bytes -= clip.bytes;
      this.#clips.delete(key);
      if (this.#byId.delete(id)) this.#worker?.postMessage({ id, drop: true });
    }
  }
}

/** The one of this page: the stage, the Players see screen and the tiles share it. */
export const clips = new ClipShelf();
