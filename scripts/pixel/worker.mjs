/** Draws the frames of pixel effects beside the page. Takes jobs, and gives back their frames one by one. */
import { makeClip } from "./clip.mjs";

/** id -> { clip, at } in the order they came */
const jobs = new Map();
let running = false;

/** One frame of each in turn, and between them whatever else has arrived. */
async function run() {
  running = true;
  while (jobs.size) {
    for (const [id, job] of [...jobs]) {
      if (!jobs.has(id)) continue;
      const { clip } = job;
      let frame;
      try {
        frame = clip.frame(job.at);
      } catch (e) {
        // it stops alone: the others go on
        jobs.delete(id);
        postMessage({ id, error: String(e?.message ?? e) });
        continue;
      }
      const buffers = [frame.back, frame.front].filter(Boolean).map((p) => p.pixels.buffer);
      postMessage({ id, at: job.at, count: clip.count, fps: clip.fps, loop: clip.loop, frame }, buffers);
      if (++job.at >= clip.count) jobs.delete(id);
    }
    await new Promise((resolve) => setTimeout(resolve));
  }
  running = false;
}

/** Jobs that aren't wanted any more before they have begun. */
const dropped = new Set();

onmessage = async ({ data: { id, job, drop } }) => {
  if (drop) {
    if (!jobs.delete(id)) dropped.add(id);
    return;
  }
  let clip = null;
  let error = null;
  try {
    clip = await makeClip(job);
  } catch (e) {
    error = String(e?.message ?? e);
  }
  if (dropped.delete(id)) return;
  if (!clip) return postMessage({ id, error: error ?? "nothing to play on" });
  jobs.set(id, { clip, at: 0 });
  if (!running) run();
};
