import * as fabric from "fabric";
import {
  makeId,
  ensureContrast,
  getContrastRatio,
  hexToRgba,
  lightenHex,
  resolveFontFamily,
  loadCanvasFonts,
} from "./helpers";
import { SINGLE_WEIGHT_FONTS } from "../fonts";
import { mulberry32 } from "../random";
import {
  panelClip,
  isLightColor,
  addGiantMotif,
  addBrushLabel,
  addBrandEmblem,
  addRoundSeal,
  addMotifIcon,
  addThemePattern,
  placeHero,
} from "./decor";
import { facts, addPill } from "./frontPro";
import { buildPileDataUrl } from "../heroArt";
import { getMotif, transformPathD } from "../motifs";

// =========================================================================
// FRONT COMPOSITIONS learned from the reference packs. Each one is its own
// layout idea (not a variation of one skeleton):
//   poster     - Cafe Negro / Chocolate Crunchy: huge stacked type, product
//                rising from the bottom edge, line-art botanicals
//   bands      - Crispied peanuts: the product itself fills top and bottom
//                bands, logo badge fused on the band edge, title in between
//   giantCrop  - Fruity can / Doritos: vivid gradient, giant cropped product
//                bleeding off two edges, logo + title in the free corner
//   swoosh     - Tunisia dates / Supranex: two-tone curved split with a gold
//                line, ghost brand letter, script title on a slant
//   scenic     - Mornova coffee: a soft landscape scene fading into a clean
//                white body, quiet type, folk pattern band
//   flatArt    - Nut pouches: flat illustration of big product motifs in
//                soft palette tones, calm serif title in a clear area
//   sideStack  - giant vertical title down the side, product on the other
// Text always goes in its own zone. guardFrontText() checks afterwards that
// no text sits on the product or on other text, and fixes it if it does.
// =========================================================================

const BOLD_FONTS = { title: "Anton", brand: "Great Vibes", body: "Montserrat" };

function isWide(panel) {
  return panel.w / (panel.h || 1) >= 1.2;
}

function bgFlags(layerName) {
  return { id: makeId(), layerName, isAiLayer: true, isBackgroundBand: true, locked: false };
}

function maxLineWidth(tb) {
  const n = tb.textLines ? tb.textLines.length : 1;
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, tb.getLineWidth ? tb.getLineWidth(i) : 0);
  return m;
}

// Put text in a box: shrink until it fits in width AND height. Never overflows.
async function fitText(canvas, ctx, text, opts) {
  if (!text) return null;
  const {
    x,
    y,
    w,
    h,
    font,
    size,
    minSize = 6,
    fill,
    align = "center",
    valign = "top",
    lineHeight = 1.05,
    charSpacing = 0,
    upper = false,
    weight = "bold",
    layerName = "Text",
    stroke = null,
    strokeWidth = 0,
    shadow = null,
    angle = 0,
    maxLines = 4,
  } = opts;
  const str = upper ? String(text).toUpperCase() : String(text);
  const fw = SINGLE_WEIGHT_FONTS.includes(font) ? "normal" : weight;
  let fs = Math.max(minSize, size);
  const tb = new fabric.Textbox(str, {
    id: makeId(),
    layerName,
    isAiLayer: true,
    width: w,
    fontFamily: resolveFontFamily(font),
    fontLabel: font,
    fontWeight: fw,
    fontSize: fs,
    fill,
    textAlign: align,
    lineHeight,
    charSpacing,
    stroke,
    strokeWidth,
    shadow,
    splitByGrapheme: false,
  });
  for (let i = 0; i < 40; i++) {
    tb.set({ fontSize: fs, width: w });
    tb.initDimensions();
    const lines = tb.textLines ? tb.textLines.length : 1;
    if (tb.height <= h && maxLineWidth(tb) <= w + 0.5 && lines <= maxLines) break;
    if (fs <= minSize) break;
    fs = Math.max(minSize, fs * 0.93);
  }
  tb.set({ width: w });
  tb.initDimensions();
  const th = tb.height;
  const top = valign === "bottom" ? y + h - th : valign === "middle" ? y + (h - th) / 2 : y;
  if (angle) {
    // rotate around the box centre
    tb.set({ originX: "center", originY: "center", left: x + w / 2, top: top + th / 2, angle });
  } else {
    tb.set({ originX: "left", originY: "top", left: x, top });
  }
  tb.set({ clipPath: ctx.clipFactory ? await ctx.clipFactory() : null, locked: false });
  canvas.add(tb);
  tb.setCoords();
  return tb;
}

function bottomOf(obj, fallback = 0) {
  if (!obj) return fallback;
  obj.setCoords();
  const b = obj.getBoundingRect();
  return b.top + b.height;
}

function rightOf(obj, fallback = 0) {
  if (!obj) return fallback;
  obj.setCoords();
  const b = obj.getBoundingRect();
  return b.left + b.width;
}

function addRect(canvas, panel, { x, y, w, h, fill, opacity = 1, layerName, angle = 0, clip = true }) {
  const r = new fabric.Rect({
    ...bgFlags(layerName),
    left: x,
    top: y,
    width: w,
    height: h,
    originX: "left",
    originY: "top",
    fill,
    opacity,
    angle,
    objectCaching: false,
    clipPath: clip ? panelClip(panel) : null,
  });
  canvas.add(r);
  return r;
}

function vGrad(h, stops) {
  return new fabric.Gradient({
    type: "linear",
    coords: { x1: 0, y1: 0, x2: 0, y2: h },
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
  });
}

function radialFill(r, stops) {
  return new fabric.Gradient({
    type: "radial",
    coords: { x1: r, y1: r, r1: 0, x2: r, y2: r, r2: r },
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
  });
}

function fullBg(canvas, panel, fill, layerName = "Background") {
  return addRect(canvas, panel, {
    x: panel.cx - panel.w / 2 - 2,
    y: panel.cy - panel.h / 2 - 2,
    w: panel.w + 4,
    h: panel.h + 4,
    fill,
    layerName,
  });
}

function softGlow(canvas, panel, { x, y, r, color, alpha = 0.6, layerName = "Soft Glow" }) {
  const c = new fabric.Circle({
    ...bgFlags(layerName),
    isEffectLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    radius: r,
    fill: radialFill(r, [
      [0, hexToRgba(color, alpha)],
      [0.5, hexToRgba(color, alpha * 0.35)],
      [1, hexToRgba(color, 0)],
    ]),
    clipPath: panelClip(panel),
  });
  canvas.add(c);
  return c;
}

// SVG (data url) -> PNG at a given size, so Fabric draws it crisply
async function svgUrlToPng(url, w, h) {
  if (typeof document === "undefined") return url;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
}

const pileCache = new Map();
// A rectangle filled edge to edge with the product (peanut-bag style band)
async function addPileBand(canvas, ctx, { x, y, w, h, clipPath, layerName = "Product Band", seed = 1 }) {
  const f = facts(ctx);
  const heroId = f.theme.hero || "generic";
  const key = `${heroId}-${seed}`;
  if (!pileCache.has(key)) pileCache.set(key, await svgUrlToPng(buildPileDataUrl(heroId, seed), 1200, 600));
  const img = await fabric.FabricImage.fromURL(pileCache.get(key));
  const sc = Math.max(w / (img.width || 1), h / (img.height || 1));
  img.set({
    ...bgFlags(layerName),
    left: x + w / 2,
    top: y + h / 2,
    originX: "center",
    originY: "center",
    scaleX: sc,
    scaleY: sc,
    clipPath,
  });
  canvas.add(img);
  return img;
}

function wavyRectClip(panel, { top, bottom, amp = 0, waveTop = false, waveBottom = false, phase = 0 }) {
  const L = panel.cx - panel.w / 2 - 2;
  const R = panel.cx + panel.w / 2 + 2;
  const steps = 18;
  let d = `M ${L} ${waveTop ? top : top}`;
  for (let i = 0; i <= steps; i++) {
    const xx = L + ((R - L) * i) / steps;
    const yy = waveTop ? top + Math.sin(i * 0.9 + phase) * amp : top;
    d += ` L ${xx.toFixed(1)} ${yy.toFixed(1)}`;
  }
  for (let i = steps; i >= 0; i--) {
    const xx = L + ((R - L) * i) / steps;
    const yy = waveBottom ? bottom + Math.sin(i * 0.9 + phase) * amp : bottom;
    d += ` L ${xx.toFixed(1)} ${yy.toFixed(1)}`;
  }
  d += " Z";
  return new fabric.Path(d, { absolutePositioned: true });
}

function lineArtCorners(canvas, ctx, panel, { color, opacity = 0.18 }) {
  const f = facts(ctx);
  const s = Math.min(panel.w, panel.h);
  const L = panel.cx - panel.w / 2;
  const T = panel.cy - panel.h / 2;
  addGiantMotif(canvas, ctx, panel, {
    x: L + s * 0.12,
    y: T + panel.h * 0.42,
    size: s * 0.42,
    angle: -30,
    opacity,
    color,
    motifId: f.theme.accentMotif || f.theme.motif,
    stroke: true,
  });
  addGiantMotif(canvas, ctx, panel, {
    x: L + panel.w - s * 0.1,
    y: T + panel.h * 0.3,
    size: s * 0.36,
    angle: 150,
    opacity,
    color,
    motifId: f.theme.accentMotif || f.theme.motif,
    stroke: true,
  });
}

async function addNet(canvas, ctx, f, { x, y, w, fill, align = "right", size }) {
  return fitText(canvas, ctx, `NET WT ${String(f.net).replace(/^net\s*wt\.?\s*/i, "")}`, {
    x,
    y,
    w,
    h: size * 1.6,
    font: "Montserrat",
    size,
    fill,
    align,
    charSpacing: 80,
    layerName: "Front: Net Weight",
  });
}

function pickTitleFont(fonts, kind) {
  if (kind === "condensed") return ["Anton", "Bebas Neue"].includes(fonts.title) ? fonts.title : "Anton";
  if (kind === "script") return fonts.arabic ? fonts.title : ["Great Vibes", "Pacifico"].includes(fonts.brand) ? fonts.brand : "Great Vibes";
  return fonts.title;
}

// -------------------------------------------------------------------------
// POSTER
// -------------------------------------------------------------------------
export async function drawPoster(canvas, ctx) {
  const { panel, safe, palette, fonts } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const deep = isLightColor(palette.dominant) ? palette.ink : palette.dominantDark;
  const base = isLightColor(palette.dominant) ? palette.dominantDark : palette.dominant;
  fullBg(canvas, panel, vGrad(H + 4, [[0, base], [0.65, deep], [1, deep]]), "Poster Background");
  lineArtCorners(canvas, ctx, panel, { color: palette.accent, opacity: 0.16 });
  const ink = ensureContrast(palette.cream, deep, 4.5, "#FFFFFF", "#FFFFFF");
  const gold = getContrastRatio(palette.accent, deep) >= 3 ? palette.accent : ink;

  const colX = wide ? safe.left : safe.left;
  const colW = wide ? safe.w * 0.5 : safe.w;
  const brand = await fitText(canvas, ctx, f.brand, {
    x: colX, y: safe.top, w: colW, h: Math.min(W, H) * 0.08, font: "Montserrat", size: Math.min(W, H) * 0.055,
    fill: gold, upper: true, charSpacing: 260, align: wide ? "left" : "center", layerName: `Brand: ${f.brand}`,
  });
  const titleTop = bottomOf(brand, safe.top) + H * 0.015;
  const title = await fitText(canvas, ctx, f.product, {
    x: colX, y: titleTop, w: colW, h: wide ? safe.h * 0.52 : safe.h * 0.36, font: pickTitleFont(fonts, "condensed"),
    size: Math.min(W, H) * 0.3, fill: ink, upper: true, lineHeight: 0.92, align: wide ? "left" : "center",
    layerName: `Title: ${f.product}`,
  });
  let y = bottomOf(title, titleTop) + H * 0.025;
  const brushW = Math.min(colW * 0.75, W * 0.6);
  const brushH = Math.min(W, H) * 0.085;
  await addBrushLabel(canvas, ctx, {
    x: wide ? colX + brushW / 2 : panel.cx, y: y + brushH / 2, w: brushW, h: brushH, fill: palette.accent,
    text: String(f.kicker).toUpperCase(), textColor: ensureContrast(deep, palette.accent, 4.5, "#111111", "#FFFFFF"),
    fontLabel: "Montserrat", fontSize: brushH * 0.42, seed: (ctx.layoutSpec?.seed || 1) + 3,
  });
  y += brushH + H * 0.02;
  const fw = await fitText(canvas, ctx, f.flavorWords.join("  ·  "), {
    x: colX, y, w: colW, h: H * 0.045, font: "Montserrat", size: Math.min(W, H) * 0.04, fill: ink, upper: true,
    charSpacing: 120, align: wide ? "left" : "center", layerName: "Front: Flavour Words",
  });
  const textBottom = bottomOf(fw, y);
  await addNet(canvas, ctx, f, {
    x: wide ? colX : safe.left, y: wide ? safe.bottom - H * 0.06 : textBottom + H * 0.008, w: wide ? colW : safe.w,
    fill: gold, align: wide ? "left" : "center", size: Math.min(W, H) * 0.036,
  });

  // Product rising from the bottom edge (or filling the right half when wide)
  if (wide) {
    const size = Math.min(W * 0.62, H * 1.15);
    softGlow(canvas, panel, { x: R - size * 0.42, y: panel.cy, r: size * 0.7, color: palette.accent, alpha: 0.35 });
    await placeHero(canvas, ctx, { x: R - size * 0.4, y: panel.cy + H * 0.08, maxW: size, maxH: size, bleed: true });
  } else {
    const top = textBottom + H * 0.06;
    const avail = B + H * 0.06 - top;
    const size = Math.min(W * 1.05, avail / 0.92);
    softGlow(canvas, panel, { x: panel.cx, y: B - size * 0.35, r: size * 0.8, color: palette.accent, alpha: 0.32 });
    await placeHero(canvas, ctx, { x: panel.cx, y: B + H * 0.06 - size / 2, maxW: size, maxH: size, bleed: true });
  }
}

// -------------------------------------------------------------------------
// BANDS
// -------------------------------------------------------------------------
export async function drawBands(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const seed = Number(layoutSpec.seed) || 1;
  const mid = isLightColor(palette.dominant) ? palette.dominantDark : palette.dominant;
  const ink = ensureContrast(palette.cream, mid, 4.5, "#FFFFFF", palette.ink);
  fullBg(canvas, panel, vGrad(H + 4, [[0, lightenHex(mid, 0.08)], [1, palette.dominantDark]]), "Middle Band");

  if (wide) {
    // product column on the left, text on the right
    const colW = W * 0.4;
    const clip = new fabric.Rect({ left: L - 2, top: T - 2, width: colW + 2, height: H + 4, originX: "left", originY: "top", absolutePositioned: true });
    await addPileBand(canvas, ctx, { x: L, y: T, w: colW, h: H, clipPath: clip, seed });
    addRect(canvas, panel, { x: L + colW - 2, y: T - 2, w: 3, h: H + 4, fill: palette.accent, layerName: "Band Edge" });
    const tx = L + colW + W * 0.06;
    const tw = R - tx - W * 0.05;
    const emW = Math.min(tw * 0.6, H * 0.5);
    const em = await addBrandEmblem(canvas, ctx, {
      x: L + colW, y: T + H * 0.22, w: emW, h: emW * 0.62, shape: "burst", fill: palette.accent,
      stroke: palette.cream, text: f.brand, textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, "#111111", "#FFFFFF"),
      fontLabel: fonts.brand, logoUrl: f.logoUrl,
    });
    let y = Math.max(bottomOf(em, T + H * 0.3) + H * 0.04, T + H * 0.2);
    const title = await fitText(canvas, ctx, f.product, {
      x: tx + emW * 0.4, y, w: tw - emW * 0.4, h: H * 0.32, font: fonts.title, size: H * 0.18, fill: ink, align: "left",
      layerName: `Title: ${f.product}`,
    });
    y = bottomOf(title, y) + H * 0.03;
    await fitText(canvas, ctx, f.sub, { x: tx + emW * 0.4, y, w: tw - emW * 0.4, h: H * 0.1, font: fonts.body, size: H * 0.06, fill: palette.accent, align: "left", weight: "normal", layerName: "Front: Sub Line" });
    await addNet(canvas, ctx, f, { x: tx, y: B - H * 0.13, w: tw, fill: ink, size: H * 0.045 });
    return;
  }

  const topH = H * 0.3;
  const botH = H * 0.24;
  const amp = H * 0.012;
  await addPileBand(canvas, ctx, {
    x: L, y: T, w: W, h: topH + amp, seed, layerName: "Product Band Top",
    clipPath: wavyRectClip(panel, { top: T - 2, bottom: T + topH, amp, waveBottom: true }),
  });
  await addPileBand(canvas, ctx, {
    x: L, y: B - botH - amp, w: W, h: botH + amp, seed: seed + 4, layerName: "Product Band Bottom",
    clipPath: wavyRectClip(panel, { top: B - botH, bottom: B + 2, amp, waveTop: true, phase: 1.3 }),
  });
  // thin diagonal stripes on the right side (like the red stripes on the peanut bag)
  for (let i = 0; i < 3; i++) {
    addRect(canvas, panel, {
      x: R - W * 0.16 + i * W * 0.05, y: T + topH - H * 0.04, w: W * 0.018, h: H - topH - botH + H * 0.1,
      fill: palette.accent, opacity: 0.85 - i * 0.2, angle: 0, layerName: "Accent Stripe",
    }).set({ skewX: -18 });
  }
  const emW = W * 0.52;
  const emH = emW * 0.58;
  const em = await addBrandEmblem(canvas, ctx, {
    x: panel.cx - W * 0.06, y: T + topH, w: emW, h: emH, shape: "burst", fill: palette.accent, stroke: palette.cream,
    text: f.brand, textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, "#111111", "#FFFFFF"),
    fontLabel: fonts.brand, logoUrl: f.logoUrl, angle: -6,
  });
  let y = bottomOf(em, T + topH + emH / 2) + H * 0.02;
  const zoneBottom = B - botH - H * 0.03;
  const tx = safe.left;
  const tw = W * 0.7;
  const title = await fitText(canvas, ctx, f.product, {
    x: tx, y, w: tw, h: (zoneBottom - y) * 0.6, font: fonts.title, size: W * 0.14, fill: ink, align: "left",
    upper: true, lineHeight: 1.0, layerName: `Title: ${f.product}`,
  });
  y = bottomOf(title, y) + H * 0.01;
  const sub = await fitText(canvas, ctx, f.sub, {
    x: tx, y, w: tw, h: (zoneBottom - y) * 0.45, font: pickTitleFont(fonts, "script"), size: W * 0.08,
    fill: palette.accent, align: "left", weight: "normal", layerName: "Front: Sub Line",
  });
  y = bottomOf(sub, y) + H * 0.01;
  if (zoneBottom - y > H * 0.03) {
    await addPill(canvas, ctx, {
      x: tx, y: y + H * 0.018, text: String(f.kicker).toUpperCase(), fill: palette.accent,
      textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, "#111111", "#FFFFFF"), fontSize: Math.max(6, W * 0.032), originX: "left",
    });
  }
  // net weight on a small tag sitting on the bottom band
  await addPill(canvas, ctx, {
    x: R - W * 0.06, y: B - botH * 0.25, text: `NET WT ${String(f.net).replace(/^net\s*wt\.?\s*/i, "")}`, fill: mid,
    textColor: ink, fontSize: Math.max(6, W * 0.034), originX: "right",
  });
}

// -------------------------------------------------------------------------
// GIANT CROP
// -------------------------------------------------------------------------
export async function drawGiantCrop(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const rng = mulberry32((layoutSpec.seed || 1) + 21);
  const light = isLightColor(palette.dominant);
  const base = light ? palette.dominant : palette.dominant;
  const g = new fabric.Rect({
    ...bgFlags("Vivid Background"),
    left: L - 2, top: T - 2, width: W + 4, height: H + 4, originX: "left", originY: "top",
    fill: new fabric.Gradient({
      type: "radial",
      coords: { x1: W * 0.25, y1: H * 0.2, r1: 0, x2: W * 0.35, y2: H * 0.35, r2: Math.max(W, H) * 0.95 },
      colorStops: [
        { offset: 0, color: lightenHex(base, 0.35) },
        { offset: 0.5, color: base },
        { offset: 1, color: palette.dominantDark },
      ],
    }),
    clipPath: panelClip(panel),
  });
  canvas.add(g);
  // light droplets / sparkles in the empty side
  for (let i = 0; i < 16; i++) {
    const rr = Math.min(W, H) * (0.006 + rng() * 0.014);
    canvas.add(new fabric.Circle({
      ...bgFlags("Sparkle"), left: L + W * (0.05 + rng() * 0.9), top: T + H * (0.3 + rng() * 0.6), radius: rr,
      originX: "center", originY: "center", fill: radialFill(rr, [[0, "rgba(255,255,255,0.9)"], [1, "rgba(255,255,255,0)"]]),
      clipPath: panelClip(panel),
    }));
  }
  const bright = lightenHex(base, 0.35);
  const ink = light ? ensureContrast(palette.dominantDark, bright, 4.5, palette.ink, "#111111") : "#FFFFFF";
  const outline = null;
  const colW = wide ? safe.w * 0.5 : safe.w * 0.7;
  const logo = await fitText(canvas, ctx, f.brand, {
    x: safe.left, y: safe.top, w: colW, h: Math.min(W, H) * 0.2, font: pickTitleFont(fonts, "script"),
    size: Math.min(W, H) * 0.2, fill: light ? ink : "#FFFFFF", align: "left", weight: "normal",
    shadow: new fabric.Shadow({ color: light ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.35)", blur: 6, offsetX: 0, offsetY: 3 }), layerName: `Brand: ${f.brand}`,
  });
  let y = bottomOf(logo, safe.top) + H * 0.01;
  const title = await fitText(canvas, ctx, f.product, {
    x: safe.left, y, w: wide ? colW : safe.w * 0.68, h: wide ? H * 0.4 : H * 0.24, font: pickTitleFont(fonts, "condensed"),
    size: Math.min(W, H) * 0.2, fill: ink, upper: true, lineHeight: 0.95, align: "left", stroke: outline,
    layerName: `Title: ${f.product}`,
  });
  y = bottomOf(title, y) + H * 0.012;
  const sub = await fitText(canvas, ctx, f.sub, {
    x: safe.left, y, w: wide ? colW : safe.w * 0.6, h: H * 0.06, font: "Montserrat", size: Math.min(W, H) * 0.045,
    fill: light ? ink : palette.cream, align: "left", weight: "bold", layerName: "Front: Sub Line",
  });
  const textBottom = bottomOf(sub, y);
  const sealR = Math.min(W, H) * 0.085;
  await addRoundSeal(canvas, ctx, {
    x: safe.left + sealR, y: textBottom + sealR + H * 0.02, r: sealR, text: f.badge, fill: palette.accent,
    ringColor: "#FFFFFF", textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, "#111111", "#FFFFFF"),
  });
  await addNet(canvas, ctx, f, { x: safe.left, y: safe.top, w: safe.w, fill: ink, size: Math.min(W, H) * 0.034, align: "right" });

  // giant product bleeding off the right and bottom edges
  if (wide) {
    const size = Math.min(H * 1.35, W * 0.7);
    await placeHero(canvas, ctx, { x: R - size * 0.36, y: B - size * 0.38, maxW: size, maxH: size, bleed: true, angle: -8 });
  } else {
    const top = textBottom + sealR * 2 + H * 0.02;
    const avail = B + H * 0.12 - top;
    const size = Math.min(W * 1.3, Math.max(W * 0.8, avail * 1.05));
    await placeHero(canvas, ctx, { x: R - size * 0.4, y: B + H * 0.12 - size / 2, maxW: size, maxH: size, bleed: true, angle: -10 });
  }
}

// -------------------------------------------------------------------------
// SWOOSH
// -------------------------------------------------------------------------
export async function drawSwoosh(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const mir = layoutSpec.mirrored && !isWide(panel) ? -1 : 1;
  const topCol = isLightColor(palette.dominant) ? palette.dominantDark : palette.dominant;
  const lowCol = palette.dominantDark === topCol ? palette.ink : palette.dominantDark;
  fullBg(canvas, panel, vGrad(H + 4, [[0, lightenHex(topCol, 0.1)], [1, topCol]]), "Top Colour");
  // ghost brand letter
  const ghost = new fabric.Textbox(String(f.brand).trim().charAt(0).toUpperCase(), {
    ...bgFlags("Ghost Letter"), left: mir > 0 ? R - W * 0.05 : L + W * 0.05, top: T - H * 0.05,
    originX: mir > 0 ? "right" : "left", originY: "top", width: W, textAlign: mir > 0 ? "right" : "left",
    fontFamily: resolveFontFamily(pickTitleFont(fonts, "script")), fontSize: H * 0.62, fill: "#FFFFFF", opacity: 0.06,
    clipPath: panelClip(panel),
  });
  canvas.add(ghost);
  // curved lower region with a gold edge line
  const yL = wide ? T + H * 0.8 : T + H * 0.7;
  const yR = wide ? T + H * 0.4 : T + H * 0.56;
  const a = mir > 0 ? yL : yR;
  const b = mir > 0 ? yR : yL;
  const curve = `M ${L - 4} ${a} C ${L + W * 0.35} ${a - H * 0.02} ${L + W * 0.6} ${b + H * 0.12} ${R + 4} ${b}`;
  canvas.add(new fabric.Path(`${curve} L ${R + 4} ${B + 4} L ${L - 4} ${B + 4} Z`, {
    ...bgFlags("Swoosh Panel"), fill: vGrad(H, [[0, lowCol], [1, lightenHex(lowCol, 0.08)]]), clipPath: panelClip(panel), objectCaching: false,
  }));
  canvas.add(new fabric.Path(curve, {
    ...bgFlags("Gold Swoosh Line"), fill: "", stroke: palette.accent, strokeWidth: Math.max(1.2, Math.min(W, H) * 0.012),
    clipPath: panelClip(panel), objectCaching: false,
  }));
  canvas.add(new fabric.Path(`M ${L - 4} ${a + H * 0.025} C ${L + W * 0.35} ${a + H * 0.005} ${L + W * 0.6} ${b + H * 0.145} ${R + 4} ${b + H * 0.025}`, {
    ...bgFlags("Thin Swoosh Line"), fill: "", stroke: palette.accent, strokeWidth: 0.6, opacity: 0.6, clipPath: panelClip(panel), objectCaching: false,
  }));

  const ink = ensureContrast(palette.cream, topCol, 4.5, "#FFFFFF", palette.ink);
  const colW = wide ? safe.w * 0.55 : safe.w;
  const emW = Math.min(colW * 0.4, H * 0.24);
  const em = await addBrandEmblem(canvas, ctx, {
    x: safe.left + emW / 2, y: safe.top + emW * 0.3, w: emW, h: emW * 0.6, shape: "oval", fill: lowCol,
    stroke: palette.accent, text: f.brand, textColor: palette.cream, fontLabel: fonts.brand, logoUrl: f.logoUrl,
  });
  let y = bottomOf(em, safe.top + emW * 0.6) + H * 0.02;
  const zoneBottom = (wide ? a : Math.min(a, b)) - H * 0.05;
  const title = await fitText(canvas, ctx, f.product, {
    x: safe.left, y, w: colW, h: (zoneBottom - y) * 0.62, font: pickTitleFont(fonts, "script"), size: Math.min(W, H) * 0.24,
    fill: ink, align: "left", weight: "normal", lineHeight: 0.95, angle: -5, layerName: `Title: ${f.product}`,
  });
  y = bottomOf(title, y) + H * 0.005;
  if (f.theme && ctx.plan?.arabicName) {
    const ar = await fitText(canvas, ctx, ctx.plan.arabicName, {
      x: safe.left, y, w: colW * 0.8, h: (zoneBottom - y) * 0.5, font: fonts.arabic || "Amiri", size: Math.min(W, H) * 0.09,
      fill: palette.accent, align: "left", weight: "normal", layerName: "Arabic Name",
    });
    y = bottomOf(ar, y) + H * 0.005;
  }
  await fitText(canvas, ctx, f.sub, {
    x: safe.left, y, w: colW * 0.9, h: Math.max(H * 0.03, zoneBottom - y), font: "Montserrat", size: Math.min(W, H) * 0.038,
    fill: ink, align: "left", upper: true, charSpacing: 150, weight: "bold", layerName: "Front: Sub Line",
  });

  // product sits on the swoosh, cropped by the edge
  const size = wide ? Math.min(H * 0.95, W * 0.5) : Math.min(W * 0.92, H * 0.5);
  const hx = mir > 0 ? R - size * 0.4 : L + size * 0.4;
  await placeHero(canvas, ctx, { x: hx, y: B - size * 0.42, maxW: size, maxH: size, bleed: true });
  const lowInk = ensureContrast(palette.cream, lowCol, 4.5, "#FFFFFF", palette.ink);
  const nx = mir > 0 ? safe.left : safe.right - W * 0.4;
  await addNet(canvas, ctx, f, { x: nx, y: safe.bottom - H * 0.045, w: W * 0.4, fill: lowInk, size: Math.min(W, H) * 0.036, align: mir > 0 ? "left" : "right" });
  const sealR = Math.min(W, H) * 0.075;
  await addRoundSeal(canvas, ctx, {
    x: mir > 0 ? safe.left + sealR : safe.right - sealR, y: safe.bottom - H * 0.07 - sealR, r: sealR, text: f.badge,
    fill: palette.accent, ringColor: palette.cream, textColor: ensureContrast(lowCol, palette.accent, 4.5, "#111111", "#FFFFFF"),
  });
}

// -------------------------------------------------------------------------
// SCENIC
// -------------------------------------------------------------------------
export async function drawScenic(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const rng = mulberry32((layoutSpec.seed || 1) + 5);
  const paper = "#FBF8F2";
  fullBg(canvas, panel, paper, "Paper");
  const sceneH = wide ? H * 0.95 : H * 0.48;
  const sceneB = T + sceneH;
  // sky
  addRect(canvas, panel, { x: L - 2, y: T - 2, w: W + 4, h: sceneH + 4, fill: vGrad(sceneH + 4, [[0, lightenHex(palette.dominant, 0.55)], [1, paper]]), layerName: "Sky" });
  softGlow(canvas, panel, { x: L + W * (layoutSpec.mirrored ? 0.25 : 0.72), y: T + sceneH * 0.32, r: Math.min(W, H) * 0.22, color: palette.accent, alpha: 0.55, layerName: "Sun" });
  // layered hills: far = pale, near = deeper
  const layers = [
    { y: 0.5, amp: 0.1, col: lightenHex(palette.dominant, 0.6), op: 0.9 },
    { y: 0.64, amp: 0.08, col: lightenHex(palette.dominant, 0.4), op: 0.9 },
    { y: 0.78, amp: 0.06, col: lightenHex(palette.dominant, 0.18), op: 0.85 },
  ];
  const ridges = [];
  layers.forEach((ly, li) => {
    const steps = 10;
    let d = `M ${L - 4} ${B}`;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const xx = L - 4 + ((W + 8) * i) / steps;
      const yy = T + sceneH * ly.y + Math.sin(i * (0.7 + li * 0.25) + rng() * 0.6 + li) * sceneH * ly.amp;
      pts.push([xx, yy]);
    }
    d += ` L ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i - 1];
      const [cx2, cy2] = pts[i];
      d += ` Q ${px + (cx2 - px) / 2} ${py} ${(px + cx2) / 2} ${(py + cy2) / 2}`;
    }
    d += ` L ${R + 4} ${pts[pts.length - 1][1]} L ${R + 4} ${B} Z`;
    canvas.add(new fabric.Path(d, {
      ...bgFlags(`Hill ${li + 1}`), fill: vGrad(H, [[0, ly.col], [0.45, ly.col], [0.55, hexToRgba(ly.col, 0)]]),
      opacity: ly.op, clipPath: panelClip(panel), objectCaching: false,
    }));
    ridges.push(pts);
  });
  // product motif silhouettes on the middle hill (palms for dates, leaves for tea...)
  const motifId = f.theme.accentMotif || f.theme.motif;
  const mid = ridges[1];
  [2, 3, 7].forEach((idx, k) => {
    const p = mid[Math.min(idx, mid.length - 1)];
    addGiantMotif(canvas, ctx, panel, {
      x: p[0], y: p[1] - Math.min(W, H) * 0.06, size: Math.min(W, H) * (0.16 - k * 0.03), angle: 0, opacity: 0.55,
      color: lightenHex(palette.dominantDark, 0.1), motifId,
    });
  });
  // the scene fades into the paper
  addRect(canvas, panel, { x: L - 2, y: sceneB - sceneH * 0.35, w: W + 4, h: sceneH * 0.35 + 2, fill: vGrad(sceneH * 0.35, [[0, hexToRgba(paper, 0)], [1, paper]]), layerName: "Scene Fade" });
  addRect(canvas, panel, { x: L - 2, y: sceneB, w: W + 4, h: B - sceneB + 2, fill: paper, layerName: "Paper Body" });
  if (wide) {
    // clean paper on the left for the text, scene shows on the right
    addRect(canvas, panel, {
      x: L - 2, y: T - 2, w: W * 0.62, h: H + 4, layerName: "Paper Side",
      fill: new fabric.Gradient({ type: "linear", coords: { x1: 0, y1: 0, x2: W * 0.62, y2: 0 }, colorStops: [
        { offset: 0, color: paper }, { offset: 0.7, color: hexToRgba(paper, 0.92) }, { offset: 1, color: hexToRgba(paper, 0) }] }),
    });
  }

  const ink = palette.dominantDark && getContrastRatio(palette.dominantDark, paper) >= 4.5 ? palette.dominantDark : palette.ink;
  const accentInk = getContrastRatio(palette.accentDark, paper) >= 3 ? palette.accentDark : ink;
  const colX = wide ? L + W * 0.08 : safe.left;
  const colW = wide ? W * 0.5 : safe.w;
  let y = wide ? T + H * 0.16 : sceneB + H * 0.01;
  const iconS = Math.min(W, H) * 0.07;
  await addMotifIcon(canvas, ctx, { x: wide ? colX + iconS / 2 : panel.cx, y: y + iconS / 2, size: iconS, color: accentInk, motifId, lineArt: true, layerName: "Brand Mark" });
  y += iconS + H * 0.008;
  const brand = await fitText(canvas, ctx, f.brand, {
    x: colX, y, w: colW, h: H * 0.04, font: "Montserrat", size: Math.min(W, H) * 0.038, fill: ink, upper: true,
    charSpacing: 300, align: wide ? "left" : "center", layerName: `Brand: ${f.brand}`,
  });
  y = bottomOf(brand, y) + H * 0.01;
  const title = await fitText(canvas, ctx, `“${f.product}”`, {
    x: colX, y, w: colW, h: H * 0.14, font: fonts.title, size: Math.min(W, H) * 0.12, fill: ink, upper: true,
    lineHeight: 0.98, align: wide ? "left" : "center", layerName: `Title: ${f.product}`,
  });
  y = bottomOf(title, y) + H * 0.008;
  const sub = await fitText(canvas, ctx, f.sub, {
    x: colX, y, w: colW, h: H * 0.035, font: fonts.body, size: Math.min(W, H) * 0.032, fill: accentInk,
    align: wide ? "left" : "center", weight: "normal", layerName: "Front: Sub Line",
  });
  y = bottomOf(sub, y);
  // folk pattern band at the bottom
  const bandH = H * 0.045;
  const by = B - bandH * 1.6;
  const tri = Math.max(6, bandH * 0.8);
  let d = "";
  for (let xx = L; xx < R + tri; xx += tri) d += `M ${xx} ${by + bandH} L ${xx + tri / 2} ${by} L ${xx + tri} ${by + bandH} `;
  canvas.add(new fabric.Path(d, { ...bgFlags("Folk Pattern Band"), fill: "", stroke: hexToRgba(ink, 0.55), strokeWidth: 0.8, clipPath: panelClip(panel), objectCaching: false }));
  addRect(canvas, panel, { x: L - 2, y: by + bandH + bandH * 0.25, w: W + 4, h: 0.8, fill: hexToRgba(ink, 0.55), layerName: "Folk Line" });
  // product, small and calm, between text and band
  const heroTop = y + H * 0.01;
  const heroBot = by - H * 0.01;
  const size = Math.min(W * 0.62, heroBot - heroTop);
  if (wide) {
    const s2 = Math.min(W * 0.36, H * 0.6);
    await placeHero(canvas, ctx, { x: R - W * 0.22, y: by - s2 * 0.5 - H * 0.02, maxW: s2, maxH: s2, shadow: true });
  } else if (size > H * 0.08) {
    await placeHero(canvas, ctx, { x: panel.cx, y: heroTop + size / 2, maxW: size, maxH: size, shadow: true });
  }
  await addNet(canvas, ctx, f, wide
    ? { x: colX, y: y + H * 0.04, w: colW, fill: ink, size: Math.min(W, H) * 0.045, align: "left" }
    : { x: safe.left, y: by - H * 0.045, w: safe.w, fill: ink, size: Math.min(W, H) * 0.03, align: "right" });
}

// -------------------------------------------------------------------------
// FLAT ART
// -------------------------------------------------------------------------
export async function drawFlatArt(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const rng = mulberry32((layoutSpec.seed || 1) + 9);
  const bg = lightenHex(palette.dominant, 0.72);
  fullBg(canvas, panel, bg, "Soft Background");
  const artH = wide ? H : H * 0.56;
  const artX = wide ? L + W * 0.45 : L;
  const artW = wide ? W * 0.55 : W;
  const tones = [lightenHex(palette.dominant, 0.35), palette.dominant, lightenHex(palette.accent, 0.2), lightenHex(palette.dominantDark, 0.25), lightenHex(palette.dominant, 0.5)];
  const ORGANIC = ["leaf", "sprig", "drop", "bean", "date", "nut", "cocoa", "citrus", "cookie", "chip", "chili", "wheat", "flower", "heart", "palm", "cup"];
  const own = [f.theme.motif, f.theme.accentMotif].filter((m) => ORGANIC.includes(m));
  const motifs = [...own, "leaf", ...own, "sprig", "leaf"];
  const clip = new fabric.Path(
    `M ${artX - 2} ${T - 2} L ${artX + artW + 2} ${T - 2} L ${artX + artW + 2} ${T + artH * 0.92} Q ${artX + artW * 0.5} ${T + artH * 1.06} ${artX - 2} ${T + artH * 0.9} Z`,
    { absolutePositioned: true }
  );
  for (let i = 0; i < 7; i++) {
    const m = getMotif(motifs[i % motifs.length]);
    const size = Math.min(W, H) * (0.45 + rng() * 0.45);
    const d = transformPathD(m.d, 0, 0, size / 100, rng() * 360);
    canvas.add(new fabric.Path(d, {
      ...bgFlags("Flat Illustration"), left: artX + artW * (0.05 + rng() * 0.9), top: T + artH * (0.05 + rng() * 0.8),
      originX: "center", originY: "center", fill: m.fill === false ? "" : tones[i % tones.length],
      stroke: m.fill === false ? tones[i % tones.length] : null, strokeWidth: m.fill === false ? size * 0.05 : 0,
      fillRule: m.fillRule || "nonzero", opacity: 0.55 + rng() * 0.3, clipPath: clip, objectCaching: false,
    }));
  }
  const ink = getContrastRatio(palette.dominantDark, bg) >= 4.5 ? palette.dominantDark : palette.ink;
  const heroS = wide ? Math.min(artW * 0.7, H * 0.8) : Math.min(W * 0.62, artH * 0.75);
  await placeHero(canvas, ctx, { x: artX + artW / 2, y: T + (wide ? H * 0.5 : artH * 0.58), maxW: heroS, maxH: heroS, shadow: true });

  const colX = wide ? L + W * 0.06 : safe.left;
  const colW = wide ? W * 0.36 : safe.w;
  let y = wide ? T + H * 0.18 : T + artH + H * 0.045;
  const brand = await fitText(canvas, ctx, f.brand, {
    x: colX, y, w: colW, h: H * 0.05, font: pickTitleFont(fonts, "script"), size: Math.min(W, H) * 0.07, fill: palette.dominant && getContrastRatio(palette.dominant, bg) >= 3 ? palette.dominant : ink,
    align: wide ? "left" : "center", weight: "normal", layerName: `Brand: ${f.brand}`,
  });
  y = bottomOf(brand, y) + H * 0.006;
  const title = await fitText(canvas, ctx, f.product, {
    x: colX, y, w: colW, h: wide ? H * 0.36 : H * 0.17, font: fonts.title, size: Math.min(W, H) * 0.15, fill: ink, upper: true,
    charSpacing: 60, lineHeight: 1.0, align: wide ? "left" : "center", layerName: `Title: ${f.product}`,
  });
  y = bottomOf(title, y) + H * 0.01;
  const fw = await fitText(canvas, ctx, f.flavorWords.join("  •  "), {
    x: colX, y, w: colW, h: H * 0.035, font: "Montserrat", size: Math.min(W, H) * 0.03, fill: ink, upper: true,
    charSpacing: 140, align: wide ? "left" : "center", layerName: "Front: Flavour Words",
  });
  y = bottomOf(fw, y);
  await addNet(canvas, ctx, f, { x: colX, y: Math.max(y + H * 0.02, safe.bottom - H * 0.04), w: colW, fill: ink, size: Math.min(W, H) * 0.03, align: wide ? "left" : "center" });
}

// -------------------------------------------------------------------------
// SIDE STACK
// -------------------------------------------------------------------------
export async function drawSideStack(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  await loadCanvasFonts(BOLD_FONTS);
  const W = panel.w;
  const H = panel.h;
  const wide = isWide(panel);
  const T = panel.cy - H / 2;
  const B = panel.cy + H / 2;
  const L = panel.cx - W / 2;
  const R = panel.cx + W / 2;
  const base = isLightColor(palette.dominant) ? palette.dominant : palette.dominant;
  fullBg(canvas, panel, vGrad(H + 4, [[0, lightenHex(base, 0.12)], [1, palette.dominantDark]]), "Side Stack Background");
  addThemePattern(canvas, ctx, panel, { opacity: 0.07 });
  const light = isLightColor(base);
  const ink = light ? ensureContrast(palette.dominantDark, lightenHex(base, 0.12), 4.5, palette.ink, "#111111") : "#FFFFFF";
  // A strip of accent colour behind the giant title
  const stripW = wide ? W * 0.42 : W * 0.34;
  addRect(canvas, panel, { x: L - 2, y: T - 2, w: stripW, h: H + 4, fill: vGrad(H, light ? [[0, hexToRgba("#FFFFFF", 0.45)], [1, hexToRgba("#FFFFFF", 0.15)]] : [[0, hexToRgba(palette.dominantDark, 0.55)], [1, hexToRgba(palette.dominantDark, 0.2)]]), layerName: "Title Strip" });
  if (wide) {
    const title = await fitText(canvas, ctx, f.product, {
      x: safe.left, y: safe.top + H * 0.12, w: stripW - W * 0.05, h: H * 0.7, font: pickTitleFont(fonts, "condensed"),
      size: H * 0.3, fill: ink, upper: true, lineHeight: 0.9, align: "left", layerName: `Title: ${f.product}`,
    });
  } else {
    // vertical title, reading bottom to top along the left edge
    const len = H * 0.86;
    const thick = stripW * 0.92;
    const tb = await fitText(canvas, ctx, f.product, {
      x: 0, y: 0, w: len, h: thick, font: pickTitleFont(fonts, "condensed"), size: thick * 0.9, fill: ink, upper: true,
      lineHeight: 0.88, align: "left", maxLines: 2, layerName: `Title: ${f.product}`,
    });
    if (tb) {
      tb.set({ originX: "left", originY: "bottom", angle: -90, left: L + (stripW - tb.height) / 2 + tb.height, top: B - H * 0.06 });
      // with origin bottom-left and -90deg the text grows upwards; shift so it sits inside the strip
      tb.set({ left: L + (stripW + tb.height) / 2 });
      tb.setCoords();
    }
  }
  const rx = L + stripW + W * 0.04;
  const rw = R - rx - W * 0.04;
  const brand = await fitText(canvas, ctx, f.brand, {
    x: rx, y: safe.top, w: rw, h: H * 0.09, font: pickTitleFont(fonts, "script"), size: Math.min(W, H) * 0.12,
    fill: light ? ink : palette.accent, align: "right", weight: "normal", layerName: `Brand: ${f.brand}`,
  });
  let y = bottomOf(brand, safe.top) + H * 0.01;
  const sub = await fitText(canvas, ctx, f.sub, {
    x: rx, y, w: rw, h: H * 0.08, font: "Montserrat", size: Math.min(W, H) * 0.04, fill: ink, align: "right",
    upper: true, charSpacing: 100, layerName: "Front: Sub Line",
  });
  y = bottomOf(sub, y) + H * 0.02;
  const bottomZone = B - H * 0.16;
  const size = Math.min(wide ? W * 0.5 : W * 0.95, bottomZone - y);
  softGlow(canvas, panel, { x: R - size * 0.35, y: y + size / 2, r: size * 0.7, color: palette.accent, alpha: 0.35 });
  await placeHero(canvas, ctx, { x: R - size * 0.38, y: y + size / 2, maxW: size, maxH: size, bleed: true });
  const brushW = Math.min(rw, W * 0.5);
  const brushH = Math.min(W, H) * 0.075;
  await addBrushLabel(canvas, ctx, {
    x: R - W * 0.04 - brushW / 2, y: bottomZone + brushH * 0.7, w: brushW, h: brushH, fill: palette.accent,
    text: String(f.kicker).toUpperCase(), textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, "#111111", "#FFFFFF"),
    fontLabel: "Montserrat", fontSize: brushH * 0.42, seed: (layoutSpec.seed || 1) + 8,
  });
  if (wide) {
    await addNet(canvas, ctx, f, { x: safe.left, y: safe.bottom - H * 0.07, w: stripW - W * 0.05, fill: ink, size: Math.min(W, H) * 0.05, align: "left" });
  } else {
    await addNet(canvas, ctx, f, { x: rx, y: safe.bottom - H * 0.04, w: rw, fill: ink, size: Math.min(W, H) * 0.032, align: "right" });
  }
}

// =========================================================================
// TEXT GUARD: no text on the product, no text on other text.
// =========================================================================
function isTextObj(o) {
  return Boolean(o) && !o.isBackgroundBand && (o instanceof fabric.FabricText || o instanceof fabric.IText || o instanceof fabric.Textbox);
}

function boxOf(o, shrink = 0) {
  o.setCoords();
  const b = o.getBoundingRect();
  const sx = b.width * shrink;
  const sy = b.height * shrink;
  return { l: b.left + sx, t: b.top + sy, r: b.left + b.width - sx, b: b.top + b.height - sy };
}

function hit(a, b) {
  return Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
}

// Returns a list of problems (for tests) - text over product core or over other text
export function findTextOverlaps(canvas, startIndex = 0) {
  const objs = canvas.getObjects().slice(startIndex);
  const texts = objs.filter(isTextObj);
  const heroes = objs.filter((o) => o.isHeroProduct);
  const out = [];
  texts.forEach((t, i) => {
    const tb = boxOf(t);
    const area = Math.max(1, (tb.r - tb.l) * (tb.b - tb.t));
    heroes.forEach((h) => {
      const a = hit(tb, boxOf(h, 0.22));
      if (a / area > 0.12) out.push({ kind: "text-on-product", text: t.layerName, amount: a / area });
    });
    for (let j = i + 1; j < texts.length; j++) {
      const a = hit(tb, boxOf(texts[j], 0.08));
      if (a / area > 0.05) out.push({ kind: "text-on-text", text: t.layerName, other: texts[j].layerName, amount: a / area });
    }
  });
  return out;
}

// Safety net: if text ended up on the product, put a soft fade behind that text
export function guardFrontText(canvas, ctx, startIndex = 0) {
  const { palette, panel } = ctx;
  const problems = findTextOverlaps(canvas, startIndex).filter((p) => p.kind === "text-on-product");
  const done = new Set();
  problems.forEach((p) => {
    if (done.has(p.text)) return;
    done.add(p.text);
    const t = canvas.getObjects().find((o) => o.layerName === p.text && isTextObj(o));
    if (!t) return;
    const b = boxOf(t);
    const padX = (b.r - b.l) * 0.18 + 6;
    const padY = (b.b - b.t) * 0.5 + 4;
    const w = b.r - b.l + padX * 2;
    const h = b.b - b.t + padY * 2;
    const dark = isLightColor(typeof t.fill === "string" ? t.fill : "#FFFFFF") ? palette.dominantDark : "#FFFFFF";
    const r = Math.max(w, h) / 2;
    const fade = new fabric.Ellipse({
      ...bgFlags("Text Fade"),
      isEffectLayer: true,
      left: (b.l + b.r) / 2,
      top: (b.t + b.b) / 2,
      originX: "center",
      originY: "center",
      rx: w / 2,
      ry: h / 2,
      fill: new fabric.Gradient({
        type: "radial",
        coords: { x1: w / 2, y1: h / 2, r1: 0, x2: w / 2, y2: h / 2, r2: r },
        colorStops: [
          { offset: 0, color: hexToRgba(dark, 0.8) },
          { offset: 0.6, color: hexToRgba(dark, 0.55) },
          { offset: 1, color: hexToRgba(dark, 0) },
        ],
      }),
      scaleY: h / w > 0 ? 1 : 1,
      clipPath: panelClip(panel),
    });
    const idx = canvas.getObjects().indexOf(t);
    canvas.insertAt(idx, fade);
  });
  return problems.length;
}

export const COMPOSITION_LABELS = {
  poster: "Poster",
  bands: "Product Bands",
  giantCrop: "Giant Crop",
  swoosh: "Swoosh",
  scenic: "Scenic",
  flatArt: "Flat Art",
  sideStack: "Side Title",
};
