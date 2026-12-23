/**
 * Scene colors: the GM samples the backdrop's average color once, every client derives the grade
 * and rim inks from it.
 */

export const WARM = { grade: "#e08a3c", rim: "#ffd08a" };
export const COLD = { grade: "#3f6fd0", rim: "#bcd8ff" };

function hueOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return Math.round((h * 60 + 360) % 360);
}

/** Grade and rim inks that keep the backdrop's hue. */
export function sceneInks(rgb) {
  if (!rgb) return { grade: null, rim: null };
  const h = hueOf(rgb);
  return { grade: `hsl(${h} 45% 45%)`, rim: `hsl(${h} 90% 82%)` };
}

/** Inks for the scene's grade mode. "off" keeps the backdrop's rim ink. */
export function gradeInks(scene, backdropColor) {
  if (scene.grade === "warm") return WARM;
  if (scene.grade === "cold") return COLD;
  const inks = sceneInks(backdropColor);
  return scene.grade === "off" ? { grade: null, rim: inks.rim } : inks;
}

/** Alpha-weighted average of RGBA pixels, or null when nothing is opaque. */
export function averageColor(pixels) {
  let r = 0, g = 0, b = 0, w = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (!a) continue;
    r += pixels[i] * a; g += pixels[i + 1] * a; b += pixels[i + 2] * a; w += a;
  }
  return w ? [Math.round(r / w), Math.round(g / w), Math.round(b / w)] : null;
}

const SAMPLE = 32;
const VIDEO = /\.(webm|mp4|m4v|ogv)(\?|$)/i;

/** Draw the file onto a small canvas and return its pixels (browser only). */
export async function loadPixels(src) {
  let el;
  if (VIDEO.test(src)) {
    el = document.createElement("video");
    el.crossOrigin = "anonymous";
    el.muted = true;
    el.preload = "auto";
    await new Promise((resolve, reject) => {
      el.addEventListener("loadeddata", resolve, { once: true });
      el.addEventListener("error", () => reject(new Error(`can't load ${src}`)), { once: true });
      el.src = src;
    });
  } else {
    el = new Image();
    el.crossOrigin = "anonymous";
    el.src = src;
    await el.decode();
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(el, 0, 0, SAMPLE, SAMPLE);
  return ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
}

/** The backdrop's average color, or null when it can't be read (missing file, CORS). */
export async function sampleColor(src, load = loadPixels) {
  try {
    return averageColor(await load(src));
  } catch {
    return null;
  }
}
