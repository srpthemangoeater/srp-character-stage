/**
 * Rim light and backlight as one SVG filter on the actor's art. Pure: returns markup.
 *
 * Rim: the art's alpha minus itself shifted away from the light, on a slant (light from above),
 * so heads and shoulders catch it as well as the sides. A thin hot core plus a short falloff that
 * stays inside the art, faded toward the feet, ADDED to the art so it reads on light and dark clothes.
 * Backlight: the body darkens (multiply, keeps the line work), light from behind wraps both sides and
 * the top, and a soft bloom sits outside the art, stronger at the top. No even halo round the feet.
 *
 * Units are fractions of the art's box (primitiveUnits objectBoundingBox), so the filter scales with
 * the actor; only the art's aspect ratio is baked in, to keep blurs round.
 */

/** Light-from-above fade, as an image the filter can read: white at the top to clear near the feet. */
const FADE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="100" viewBox="0 0 10 100" preserveAspectRatio="none">'
  + '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/>'
  + '<stop offset=".47" stop-color="#fff" stop-opacity=".85"/><stop offset=".88" stop-color="#fff" stop-opacity="0"/>'
  + '</linearGradient><rect width="10" height="100" fill="url(#g)"/></svg>'
)}`;

/** Filter region, as a fraction of the art's box: room for the bloom above and beside the art. */
const REGION = { x: -0.2, y: -0.12, w: 1.4, h: 1.24 };

const r4 = (v) => Math.round(v * 10000) / 10000;
const attr = (v) => String(v).replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * @param {string} id  element id for the filter
 * @param {{color: string, rim: {dirs: number[][], strength: number}|null, backlight: {strength: number}|null}} light
 * @param {number} ar  the art's width / height
 */
export function lightFilter(id, light, ar = 0.6) {
  const a = ar > 0 ? ar : 0.6;
  // u = 1% of the art's height; in bbox units that's 0.01 vertically and 0.01 / ar across.
  const ux = (v) => r4((v * 0.01) / a);
  const uy = (v) => r4(v * 0.01);
  const blur = (v) => `${ux(v)} ${uy(v)}`;
  const color = attr(light.color);
  const p = [];

  p.push(`<feFlood flood-color="#fff" result="white"/>`);
  p.push(`<feFlood style="flood-color:${color}" result="ink"/>`);
  p.push(`<feImage href="${FADE}" x="${REGION.x}" y="${REGION.y}" width="${REGION.w}" height="${REGION.h}" preserveAspectRatio="none" result="fade"/>`);
  p.push(`<feComposite in="white" in2="ink" operator="arithmetic" k2="0.45" k3="0.55" result="hot"/>`);

  const edge = (dx, dy, b, name) => {
    p.push(`<feOffset in="SourceAlpha" dx="${ux(dx)}" dy="${uy(dy)}" result="${name}o"/>`);
    p.push(`<feComposite in="SourceAlpha" in2="${name}o" operator="out" result="${name}e"/>`);
    p.push(`<feGaussianBlur in="${name}e" stdDeviation="${blur(b)}" result="${name}b"/>`);
    p.push(`<feComposite in="${name}b" in2="SourceAlpha" operator="in" result="${name}"/>`);
  };
  const lightNode = (name, dirs, strength, width = 1) => {
    dirs.forEach(([x, y], k) => {
      edge(x * 0.6 * width, y * 0.6 * width, 0.14, `${name}c${k}`);
      edge(x * 1.5 * width, y * 1.5 * width, 0.35, `${name}s${k}`);
    });
    const merge = (t) => `<feMerge result="${name}${t}">${dirs.map((_, k) => `<feMergeNode in="${name}${t}${k}"/>`).join("")}</feMerge>`;
    p.push(merge("c"), merge("s"));
    p.push(`<feComposite in="hot" in2="${name}c" operator="in" result="${name}cC"/>`);
    p.push(`<feComposite in="ink" in2="${name}s" operator="in" result="${name}sC"/>`);
    p.push(`<feComponentTransfer in="${name}cC" result="${name}cD"><feFuncA type="linear" slope="${r4(1.6 * strength)}"/></feComponentTransfer>`);
    p.push(`<feComponentTransfer in="${name}sC" result="${name}sD"><feFuncA type="linear" slope="${r4(0.7 * strength)}"/></feComponentTransfer>`);
    p.push(`<feMerge result="${name}All"><feMergeNode in="${name}sD"/><feMergeNode in="${name}cD"/></feMerge>`);
    p.push(`<feComposite in="${name}All" in2="fade" operator="in" result="${name}"/>`);
    return name;
  };

  const lights = [];
  if (light.rim) lights.push(lightNode("rim", light.rim.dirs, light.rim.strength));

  let base = "SourceGraphic";
  const behind = [];
  if (light.backlight) {
    const bs = light.backlight.strength;
    p.push(`<feFlood flood-color="#10142a" result="night"/>`);
    p.push(`<feComposite in="night" in2="SourceAlpha" operator="in" result="nightA"/>`);
    p.push(`<feBlend in="SourceGraphic" in2="nightA" mode="multiply" result="mul"/>`);
    p.push(`<feComposite in="mul" in2="SourceGraphic" operator="arithmetic" k2="${r4(bs * 0.85)}" k3="${r4(1 - bs * 0.85)}" result="darker"/>`);
    base = "darker";
    lights.push(lightNode("wrap", [[1, 0.3], [-1, 0.3], [0, 1]], r4(bs * 0.6), 0.6));
    const glow = (b, dy, name, alpha) => {
      p.push(`<feGaussianBlur in="SourceAlpha" stdDeviation="${blur(b)}" result="${name}g"/>`);
      p.push(`<feOffset in="${name}g" dy="${uy(dy)}" result="${name}go"/>`);
      p.push(`<feComposite in="${name}go" in2="SourceAlpha" operator="out" result="${name}x"/>`);
      p.push(`<feComposite in="${name}x" in2="fade" operator="in" result="${name}xf"/>`);
      p.push(`<feComposite in="ink" in2="${name}xf" operator="in" result="${name}cc"/>`);
      p.push(`<feComponentTransfer in="${name}cc" result="${name}"><feFuncA type="linear" slope="${r4(alpha)}"/></feComponentTransfer>`);
      behind.push(name);
    };
    glow(3.2, -1.2, "bloom", 1.3 * bs);
    glow(0.45, -0.2, "bleed", 0.9 * bs);
  }

  p.push(`<feMerge result="body">${[...behind, base].map((n) => `<feMergeNode in="${n}"/>`).join("")}</feMerge>`);
  if (lights.length) {
    p.push(`<feMerge result="lights">${lights.map((n) => `<feMergeNode in="${n}"/>`).join("")}</feMerge>`);
    // Light adds to the art (like plus-lighter).
    p.push(`<feComposite in="body" in2="lights" operator="arithmetic" k2="1" k3="1"/>`);
  }

  return `<filter id="${attr(id)}" x="${REGION.x}" y="${REGION.y}" width="${REGION.w}" height="${REGION.h}" `
    + `primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">${p.join("")}</filter>`;
}
