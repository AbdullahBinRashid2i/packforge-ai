// Poster "art direction": turns a style (Premium, Festive, Modern, Minimal,
// Kids), the product's own box colours and an optional prompt into a full
// poster plan: colours, background scene, where the light is, the surface
// the product stands on, the layout and the words.
// The user is not a designer, so every choice here is made for them; the
// prompt only nudges it ("dark gold Eid poster, 30% off").

import { mulberry32, pickRandom } from "../random.js";
import { PALETTES } from "../palettes.js";
import { stripQuotes } from "../packText.js";

export const POSTER_STYLES = [
  { id: "Premium", label: "Premium", hint: "Dark, gold light, spotlight" },
  { id: "Festive", label: "Festive", hint: "Party lights, confetti, warm glow" },
  { id: "Modern", label: "Modern", hint: "Bold colour, big type" },
  { id: "Minimal", label: "Minimal", hint: "Calm, light, lots of space" },
  { id: "Kids", label: "Kids", hint: "Bright, playful, sunny" },
];

// ---------- colour helpers ----------
function toRgb(hex) {
  const h = String(hex || "#888888").replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
function toHex([r, g, b]) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
export function mix(a, b, t) {
  const A = toRgb(a);
  const B = toRgb(b);
  return toHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
export function rgba(hex, a) {
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function saturate(hex, amt) {
  const [r, g, b] = toRgb(hex);
  const avg = (r + g + b) / 3;
  return toHex([r + (r - avg) * amt, g + (g - avg) * amt, b + (b - avg) * amt]);
}

// ---------- prompt reading ----------
const PARTICLE_WORDS = [
  { re: /\b(snow|winter|christmas|xmas|frost|ice|icy)\b/i, particles: "snow" },
  { re: /\b(eid|ramadan|diwali|night|stars?|starry|moon|crescent)\b/i, particles: "stars" },
  { re: /\b(party|birthday|celebrat\w*|confetti|new year|carnival|festival|fest)\b/i, particles: "confetti" },
  { re: /\b(love|valentine|heart|romantic)\b/i, particles: "hearts" },
  { re: /\b(nature|organic|fresh|garden|herbal|green|leaf|leaves|spring|eco)\b/i, particles: "leaves" },
  { re: /\b(fizz|fizzy|soda|bubbles?|water|drink|splash|ocean)\b/i, particles: "bubbles" },
  { re: /\b(summer|sun|sunny|beach|tropical|morning)\b/i, particles: "sunflare" },
  { re: /\b(gold|golden|luxury|luxe|royal|sparkl\w*|shine|glitter)\b/i, particles: "gold" },
];

export function readPrompt(prompt = "") {
  const text = String(prompt || "").trim();
  const out = { text };
  if (!text) return out;
  const quoted = text.match(/["“]([^"”]{2,60})["”]/);
  if (quoted) out.headline = quoted[1].trim();
  const off = text.match(/(\d{1,2})\s?%\s?(off|discount)?/i);
  if (off) out.offer = `${off[1]}% OFF`;
  else if (/\b(sale|discount|offer|deal)\b/i.test(text)) out.offer = "SALE";
  if (/\b(new|launch|introducing|just landed)\b/i.test(text)) out.isNew = true;
  if (/\b(dark|night|black|moody|deep)\b/i.test(text)) out.tone = "dark";
  else if (/\b(light|white|bright|clean|airy|pastel|soft)\b/i.test(text)) out.tone = "light";
  for (const p of PARTICLE_WORDS) {
    if (p.re.test(text)) {
      out.particles = p.particles;
      break;
    }
  }
  // A colour word ("red", "purple", "gold") picks one of the app palettes
  const low = text.toLowerCase();
  for (const pal of PALETTES) {
    if ((pal.keywords || []).some((k) => new RegExp(`\\b${k}\\b`, "i").test(low))) {
      out.colors = pal.colors;
      break;
    }
  }
  return out;
}

// ---------- copy ----------
const STYLE_COPY = {
  Premium: {
    kickers: ["THE RESERVE COLLECTION", "CRAFTED WITH CARE", "SIGNATURE EDITION", "SMALL BATCH"],
    ctas: ["Discover the collection", "Made to be savoured", "Taste the difference"],
  },
  Festive: {
    kickers: ["LIMITED FESTIVE EDITION", "SEASON OF JOY", "CELEBRATE TOGETHER"],
    ctas: ["Share the joy", "Celebrate every moment", "Made for celebrations"],
  },
  Modern: {
    kickers: ["NEW DROP", "BOLD BY NATURE", "THE NEW CLASSIC"],
    ctas: ["Grab yours today", "Taste the bold side", "Now in stores"],
  },
  Minimal: {
    kickers: ["SIMPLY MADE", "PURE & HONEST", "LESS, BUT BETTER"],
    ctas: ["Simply good.", "Nothing extra.", "Everyday goodness."],
  },
  Kids: {
    kickers: ["YUMMY TIME!", "SUPER FUN", "SNACK ATTACK!"],
    ctas: ["Fun in every bite!", "Grab a box!", "Happy snacking!"],
  },
};

// ---------- the plan ----------
// info = { productName, brandName, tagline, kicker, colors, arabic, arabicName }
export function planPoster({ style = "Premium", prompt = "", info = {}, seed = 1, shape = "tall", aiCopy = null }) {
  const rng = mulberry32(seed);
  const p = readPrompt(prompt);
  const st = STYLE_COPY[style] ? style : "Premium";
  const base = p.colors || info.colors || {
    dominant: "#B4532A",
    dominantDark: "#6B2A12",
    dominantLight: "#E08A55",
    accent: "#F2C14E",
    cream: "#FFF4E2",
    ink: "#1E1410",
  };
  const mirror = rng() < 0.5; // light from the left or the right
  const lx = (x) => (mirror ? 1 - x : x);
  let tone = p.tone;

  let spec;
  if (st === "Premium") {
    const dark = mix(base.dominantDark || base.dominant, "#050505", 0.62);
    const gold = mix(base.accent || "#D9B26A", "#E6C27A", 0.5);
    const lightBg = tone === "light";
    spec = {
      palette: lightBg
        ? { bg1: "#F6F1E8", bg2: mix(base.cream || "#EFE6D6", "#E2D6C2", 0.5), bg3: mix(base.dominant, "#FFFFFF", 0.75), accent: mix(gold, "#8A6A2A", 0.35), text: mix(base.dominantDark || "#222", "#111", 0.4), textSoft: rgba(mix(base.dominantDark || "#222", "#111", 0.4), 0.72), floor: "#E3D8C6" }
        : { bg1: mix(base.dominant, "#000000", 0.45), bg2: dark, bg3: "#020202", accent: gold, text: "#F7EBD3", textSoft: "rgba(247,235,211,0.72)", floor: mix(dark, "#000", 0.3) },
      scene: "spotlight",
      surface: pickRandom(rng, ["podium", "glossy", "glossy"]),
      particles: p.particles || "gold",
      layouts: ["center", "behind", "split"],
      fonts: { head: "DM Serif Display", headWeight: 400, kicker: "Montserrat", kickerWeight: 700, body: "Montserrat", script: "Great Vibes" },
      headCase: "title",
      light: { x: lx(0.32), y: -0.08, front: 0.5, color: "#FFE4B5", intensity: 1.05, rim: gold, rimIntensity: 0.9, sky: lightBg ? "#FFF6E8" : "#6B5A44", ground: lightBg ? "#E3D8C6" : "#1A140D", fill: lightBg ? 1 : 0.55 },
    };
  } else if (st === "Festive") {
    const hot = saturate(mix(base.dominant, "#C21F4B", 0.35), 0.35);
    spec = {
      palette: { bg1: mix(hot, "#FFB347", 0.35), bg2: hot, bg3: mix(hot, "#1A0420", 0.7), accent: "#FFD36E", text: "#FFFFFF", textSoft: "rgba(255,255,255,0.85)", floor: mix(hot, "#1A0420", 0.5), bokeh: ["#FFD36E", "#FF7AB6", "#7BD3FF", "#FFFFFF", mix(base.accent || "#FFD36E", "#FFF", 0.3)] },
      scene: "bokeh",
      surface: "glow",
      particles: p.particles || "confetti",
      layouts: ["behind", "center", "split"],
      fonts: { head: pickRandom(rng, ["Abril Fatface", "Poppins"]), headWeight: 700, kicker: "Montserrat", kickerWeight: 800, body: "Montserrat", script: "Pacifico" },
      headCase: "upper",
      light: { x: lx(0.5), y: 0.18, front: 0.35, color: "#FFE0B0", intensity: 1.05, rim: "#FF8CC6", rimIntensity: 1.1, sky: "#FFC27A", ground: mix(hot, "#000", 0.3), fill: 0.85 },
    };
  } else if (st === "Modern") {
    const c1 = saturate(base.dominant, 0.25);
    const c2 = mix(base.dominantLight || base.dominant, base.accent || "#FFFFFF", 0.35);
    const darkish = tone === "dark" || luminance(c1) < 0.18;
    spec = {
      palette: { bg1: c2, bg2: c1, bg3: mix(c1, "#000000", 0.35), accent: base.accent || "#FFFFFF", text: darkish ? "#FFFFFF" : mix(base.ink || "#111", "#000", 0.3), textSoft: darkish ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)", floor: mix(c1, "#000", 0.25) },
      scene: "gradient",
      surface: "floor",
      particles: p.particles || null,
      layouts: ["behind", "split", "center"],
      fonts: { head: pickRandom(rng, ["Anton", "Bebas Neue"]), headWeight: 400, kicker: "Montserrat", kickerWeight: 800, body: "Montserrat" },
      headCase: "upper",
      light: { x: lx(0.08), y: 0.3, front: 0.4, color: "#FFFFFF", intensity: 1.1, rim: mix(base.accent || "#FFFFFF", "#FFFFFF", 0.3), rimIntensity: 1.2, sky: c2, ground: mix(c1, "#000", 0.3), fill: 0.8 },
    };
  } else if (st === "Minimal") {
    const tint = mix(base.dominantLight || base.dominant, "#FFFFFF", tone === "dark" ? 0.55 : 0.86);
    spec = {
      palette: { bg1: mix(tint, "#FFFFFF", 0.5), bg2: tint, bg3: mix(tint, base.dominant, 0.12), accent: base.dominant, text: mix(base.dominantDark || base.ink || "#222", "#111", 0.35), textSoft: rgba(mix(base.dominantDark || "#333", "#111", 0.3), 0.62), floor: mix(tint, base.dominant, 0.08) },
      scene: "soft",
      surface: "floor",
      particles: p.particles === "gold" ? null : p.particles || null,
      layouts: ["center", "split", "behind"],
      fonts: { head: pickRandom(rng, ["Montserrat", "DM Serif Display"]), headWeight: 700, kicker: "Montserrat", kickerWeight: 600, body: "Montserrat" },
      headCase: "title",
      light: { x: lx(0.04), y: 0.04, front: 0.55, color: "#FFF8EE", intensity: 1, rim: "#FFFFFF", rimIntensity: 0.35, sky: "#FFFFFF", ground: tint, fill: 1.05 },
    };
  } else {
    // Kids
    const skies = [
      ["#9EE3FF", "#5BC0F8", "#3A8EE6"],
      ["#FFE07A", "#FFB547", "#FF8A3D"],
      ["#B9F5D0", "#6BD9A8", "#2FB386"],
      ["#FFC4E1", "#FF8DC1", "#E2559C"],
    ];
    const sky = pickRandom(rng, skies);
    spec = {
      palette: { bg1: sky[0], bg2: sky[1], bg3: sky[2], accent: "#FFFFFF", text: "#FFFFFF", textSoft: "rgba(255,255,255,0.92)", floor: mix(sky[2], "#2E7D32", 0.25), fun: ["#FFD23F", "#FF5E7E", "#3EC1F3", "#7ED957", "#B57BFF"] },
      scene: "sky",
      surface: "hill",
      particles: p.particles || "stars",
      layouts: ["center", "behind"],
      fonts: { head: "Fredoka", headWeight: 700, kicker: "Fredoka", kickerWeight: 600, body: "Fredoka" },
      headCase: "title",
      light: { x: lx(0.86), y: 0.06, front: 0.55, color: "#FFF3C4", intensity: 1.1, rim: "#FFFFFF", rimIntensity: 0.6, sky: sky[0], ground: "#9BE08F", fill: 1.1 },
    };
  }

  // Arabic products keep their Arabic feel (dates, sweets)
  if (info.arabic) {
    spec.fonts = { ...spec.fonts, head: st === "Kids" || st === "Modern" ? "Lalezar" : "Amiri", arabic: st === "Premium" ? "Reem Kufi" : "Amiri" };
  }

  // Layout: wide posters like text beside the product
  let layouts = spec.layouts;
  if (shape === "wide") layouts = ["split", ...layouts.filter((l) => l !== "split")];
  if (shape === "circle") layouts = layouts.filter((l) => l !== "split");
  spec.layout = shape === "wide" && rng() < 0.75 ? "split" : pickRandom(rng, layouts.slice(0, 2));

  // Words
  const copy = STYLE_COPY[st];
  const productName = stripQuotes(aiCopy?.headline || p.headline || info.productName) || "Your Product";
  spec.text = {
    kicker: (aiCopy?.kicker || (p.isNew ? "NEW" : null) || info.kicker || pickRandom(rng, copy.kickers) || "").toUpperCase(),
    headline: productName,
    brand: stripQuotes(info.brandName),
    sub: aiCopy?.sub || info.tagline || "",
    cta: aiCopy?.cta || pickRandom(rng, copy.ctas),
    offer: aiCopy?.offer || p.offer || null,
    arabic: info.arabic ? info.arabicName || "" : "",
  };
  spec.style = st;
  spec.seed = seed;
  spec.promptRead = p;
  return spec;
}

// Where the product stands, before the user's own zoom and move.
// Returns centre x, floor line y (both 0..1 of the poster) and height (0..1 of poster height).
export function basePlacement(spec, shape) {
  const L = spec.layout;
  if (shape === "wide") {
    if (L === "split") return { cx: 0.68, floor: 0.84, h: 0.66 };
    return { cx: 0.5, floor: 0.86, h: 0.6 };
  }
  if (shape === "circle") {
    if (L === "behind") return { cx: 0.5, floor: 0.8, h: 0.46 };
    return { cx: 0.5, floor: 0.78, h: 0.4 };
  }
  if (shape === "square") {
    if (L === "split") return { cx: 0.66, floor: 0.86, h: 0.56 };
    if (L === "behind") return { cx: 0.5, floor: 0.86, h: 0.54 };
    return { cx: 0.5, floor: 0.84, h: 0.46 };
  }
  // tall
  if (L === "split") return { cx: 0.6, floor: 0.86, h: 0.48 };
  if (L === "behind") return { cx: 0.5, floor: 0.84, h: 0.46 };
  return { cx: 0.5, floor: 0.8, h: 0.42 };
}
