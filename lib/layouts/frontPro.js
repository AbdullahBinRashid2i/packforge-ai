import { netLabel, stripQuotes } from "../packText";
import * as fabric from "fabric";
import {
  makeId,
  ensureContrast,
  getContrastRatio,
  hexToRgba,
  lightenHex,
  addPanelTextbox,
  addInfoText,
  resolveFontFamily,
} from "./helpers";
import { addStarburstBadge } from "../ornaments";
import {
  getDesignTheme,
  panelClip,
  isLightColor,
  addBlob,
  addWaveBand,
  addBrushLabel,
  addBrandEmblem,
  addRoundSeal,
  addMotifIcon,
  placeHero,
  addArabicLine,
  emblemShapePath,
} from "./decor";
import { SINGLE_WEIGHT_FONTS } from "../fonts";

// Four front layouts learned from the reference packs:
//  labelCard     - framed cream label with an emblem and a bowl hero (spice / biscuit packs)
//  heroBleed     - giant product photo bleeding off the edges, badge logo (snack / can packs)
//  darkEditorial - dark poster with huge condensed title and brush label (coffee / cookie packs)
//  colorBlock    - organic colour shapes, clean big type (nut pouches, modern kids brands)

export function facts(ctx) {
  const { plan, fixedFacts } = ctx;
  const theme = getDesignTheme(plan);
  return {
    theme,
    style: plan?.style || ctx.layoutSpec?.style || "Modern",
    brand: stripQuotes(fixedFacts?.brandName || plan?.brandName) || theme.brands[0],
    product: stripQuotes(fixedFacts?.productName || plan?.productName) || theme.label,
    net: netLabel(fixedFacts?.netWeight || plan?.netWeight, theme.netWeight),
    sub: plan?.subLine || theme.subLine,
    kicker: plan?.kicker || theme.kicker,
    flavorWords: (plan?.flavorWords && plan.flavorWords.length ? plan.flavorWords : theme.flavorWords).slice(0, 3),
    badge: String(plan?.badgeText || theme.claims?.[0] || "100% NATURAL"),
    logoUrl: ctx.assets?.logoDataUrl || null,
  };
}

const isCondensed = (f) => ["Anton", "Bebas Neue"].includes(f);
const scriptFont = (fonts) =>
  ["Great Vibes", "Pacifico"].includes(fonts.brand) ? fonts.brand : "Great Vibes";

function bottomOf(obj, fallback) {
  if (!obj) return fallback;
  obj.setCoords();
  const br = obj.getBoundingRect();
  return br.top + br.height;
}

export async function addPill(canvas, ctx, { x, y, text, fill, textColor, fontLabel = "Montserrat", fontSize = 9, originX = "center", angle = 0 }) {
  const label = new fabric.Textbox(String(text), {
    left: 0,
    top: 0,
    width: 400,
    originX: "center",
    originY: "center",
    textAlign: "center",
    fontFamily: resolveFontFamily(fontLabel),
    fontLabel,
    fontWeight: SINGLE_WEIGHT_FONTS.includes(fontLabel) ? "normal" : "bold",
    fontSize,
    charSpacing: 40,
    fill: textColor,
  });
  const tw = label.calcTextWidth ? label.calcTextWidth() : fontSize * String(text).length * 0.6;
  label.set({ width: tw + 2 });
  label.initDimensions();
  const pw = tw + fontSize * 1.4;
  const ph = fontSize * 1.8;
  const bg = new fabric.Rect({ left: 0, top: 0, originX: "center", originY: "center", width: pw, height: ph, rx: ph * 0.22, ry: ph * 0.22, fill });
  const g = new fabric.Group([bg, label], {
    id: makeId(),
    layerName: `Pill: ${text}`,
    isAiLayer: true,
    left: originX === "right" ? x - pw / 2 : originX === "left" ? x + pw / 2 : x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// =========================================================================
// LABEL CARD (Garam masala / biscuit reference)
// =========================================================================
export async function drawLabelCard(canvas, ctx) {
  const { panel, safe, palette, fonts } = ctx;
  const f = facts(ctx);
  const wide = panel.w / (panel.h || 1) >= 0.95;
  const minimal = f.style === "Minimal";
  const cardFill = minimal ? "#FFFFFF" : palette.cream;
  const cardInk = ensureContrast(palette.dominantDark, cardFill, 4.5, palette.ink, "#111111");
  const titleInk = ensureContrast(palette.dominant, cardFill, 4.5, palette.dominantDark, palette.ink);
  const goldInk = getContrastRatio(palette.accentDark, cardFill) >= 2.6 ? palette.accentDark : cardInk;
  const onBg = ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);

  const cardW = wide ? safe.w * 0.56 : safe.w * 0.88;
  const cardTop = wide ? safe.top + safe.h * 0.16 : safe.top + safe.h * 0.13;
  const cardBottom = wide ? safe.bottom - safe.h * 0.02 : safe.top + safe.h * 0.8;
  const cardH = cardBottom - cardTop;
  const cardCX = wide ? safe.left + cardW / 2 + safe.w * 0.02 : safe.cx;

  // Card with arched top: one fine gold line and a soft shadow (no heavy borders)
  const cardItems = [
    new fabric.Path(emblemShapePath("arch", cardW, cardH), {
      left: 0, top: 0, originX: "center", originY: "center",
      fill: cardFill, stroke: hexToRgba(palette.accent, minimal ? 0.35 : 0.6), strokeWidth: 0.6,
    }),
  ];
  const card = new fabric.Group(cardItems, {
    id: makeId(),
    layerName: "Label Card",
    isAiLayer: true,
    isBackgroundBand: true,
    left: cardCX,
    top: cardTop + cardH / 2,
    originX: "center",
    originY: "center",
    shadow: new fabric.Shadow({ color: "rgba(0,0,0,0.3)", blur: 12, offsetX: 0, offsetY: 4 }),
    clipPath: panelClip(panel),
  });
  canvas.add(card);

  // Faint motif inside the card (like the leaf watermark on the spice pack)
  if (!minimal) {
    await addMotifIcon(canvas, ctx, {
      x: cardCX + cardW * 0.3,
      y: cardTop + cardH * 0.62,
      size: cardW * 0.5,
      color: hexToRgba(palette.accent, 0.12),
      motifId: f.theme.accentMotif,
      angle: -18,
      layerName: "Card Watermark",
    });
  }

  // Brand emblem overlapping the top of the card
  const emW = cardW * (wide ? 0.62 : 0.74);
  const emH = Math.max(22, safe.h * (wide ? 0.2 : 0.12));
  let y = cardTop + emH * 0.15;
  if (minimal) {
    const b = await addPanelTextbox(canvas, ctx.clipFactory, f.brand.toUpperCase(), {
      layerName: `Brand: ${f.brand}`,
      x: cardCX, y: cardTop + cardH * 0.12, maxW: cardW * 0.8,
      fontSize: Math.max(9, cardW * 0.07), fontLabel: fonts.title, fill: cardInk, charSpacing: 200, maxLines: 1,
    });
    y = bottomOf(b, y + 14) + 4;
  } else {
    const em = await addBrandEmblem(canvas, ctx, {
      x: cardCX,
      y,
      w: emW,
      h: emH,
      shape: f.style === "Festive" ? "shield" : "oval",
      fill: isLightColor(palette.dominant) ? palette.accentDark : palette.dominant,
      stroke: palette.accent,
      text: f.brand,
      textColor: isLightColor(palette.dominant) ? "#FFFFFF" : palette.cream,
      fontLabel: fonts.brand,
      subText: f.theme.nonFood ? null : f.kicker,
      logoUrl: f.logoUrl,
    });
    y = bottomOf(em, y + emH / 2) + 4;
  }

  const colW = cardW * 0.84;
  const k = await addInfoText(canvas, ctx.clipFactory, minimal ? f.kicker : "PREMIUM QUALITY", {
    layerName: "Front: Kicker", x: cardCX, y, maxW: colW, fontSize: Math.max(5.5, cardW * 0.05),
    fontLabel: fonts.body, fill: goldInk, fontWeight: "bold", textAlign: "center", originX: "center", charSpacing: 160, maxLines: 1,
  });
  y = bottomOf(k, y + 8) + 3;

  const titleSize = Math.max(14, cardW * (isCondensed(fonts.title) ? 0.2 : 0.15));
  const t = await addPanelTextbox(canvas, ctx.clipFactory, isCondensed(fonts.title) ? f.product.toUpperCase() : f.product, {
    layerName: `Title: ${f.product}`,
    x: cardCX, y: y + titleSize * 0.6, maxW: colW, fontSize: titleSize,
    fontLabel: fonts.title, fill: titleInk, fontWeight: "bold", lineHeight: 0.98, maxLines: 2,
  });
  if (t) {
    t.set("top", y + (t.height || titleSize) / 2);
    t.setCoords();
  }
  y = bottomOf(t, y + titleSize) + 2;

  if (ctx.plan?.arabicName) {
    const a = await addArabicLine(canvas, ctx, fonts, { x: cardCX, y: y + 10, maxW: colW, fontSize: Math.max(12, cardW * 0.11), fill: goldInk });
    y = bottomOf(a, y + 16) + 1;
  } else {
    const s = await addPanelTextbox(canvas, ctx.clipFactory, f.sub, {
      layerName: "Front: Sub Line",
      x: cardCX, y: y + 9, maxW: colW, fontSize: Math.max(11, cardW * 0.11),
      fontLabel: minimal ? fonts.body : scriptFont(fonts), fill: goldInk, maxLines: 1,
    });
    y = bottomOf(s, y + 16) + 1;
  }

  const fw = await addInfoText(canvas, ctx.clipFactory, f.flavorWords.join("  |  "), {
    layerName: "Front: Flavour Words", x: cardCX, y, maxW: colW, fontSize: Math.max(5.5, cardW * 0.045),
    fontLabel: fonts.body, fill: cardInk, textAlign: "center", originX: "center", maxLines: 1,
  });
  y = bottomOf(fw, y + 8) + 2;

  // Hero sits at the bottom of the card and spills over its edge
  if (wide) {
    await placeHero(canvas, ctx, {
      x: safe.right - safe.w * 0.21,
      y: safe.cy + safe.h * 0.08,
      maxW: safe.w * 0.52,
      maxH: safe.h * 0.86,
      bleed: true,
    });
  } else {
    const heroH = Math.max(30, Math.min(safe.h * 0.4, cardBottom + safe.h * 0.13 - y));
    await placeHero(canvas, ctx, {
      x: cardCX,
      y: cardBottom - heroH * 0.12,
      maxW: safe.w * 1.02,
      maxH: heroH,
      bleed: true,
    });
  }

  if (!minimal) {
    const r = Math.max(13, Math.min(safe.w, safe.h) * (wide ? 0.11 : 0.11));
    await addRoundSeal(canvas, ctx, {
      x: wide ? safe.right - r : safe.left + r * 0.95,
      y: wide ? safe.top + r : cardBottom - cardH * 0.26,
      r,
      text: f.badge,
      fill: palette.dominant,
      ringColor: palette.accent,
      textColor: ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink),
      angle: -8,
    });
  }

  // Net weight in the corner, on the background colour
  await addInfoText(canvas, ctx.clipFactory, f.net, {
    layerName: "Front: Net Weight",
    x: wide ? safe.right : safe.left,
    y: wide ? safe.bottom - 10 : Math.min(safe.bottom - 10, cardBottom + 3),
    maxW: safe.w * 0.4,
    fontSize: Math.max(7, safe.w * 0.055),
    fontLabel: fonts.body,
    fill: onBg,
    fontWeight: "bold",
    textAlign: wide ? "right" : "left",
    originX: wide ? "right" : "left",
    maxLines: 1,
  });
}

// =========================================================================
// HERO BLEED (peanut / nacho / orange-can reference)
// =========================================================================
export async function drawHeroBleed(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  const wide = panel.w / (panel.h || 1) >= 0.95;
  const kids = f.style === "Kids";
  const light = isLightColor(palette.dominant);
  const onBg = ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);
  const deep = light ? palette.ink : palette.dominantDark;
  const tilt = kids ? (layoutSpec.mirrored ? 4 : -4) : 0;

  // Colour bands behind the product (two waves = a printed ribbon edge)
  if (!wide) {
    addWaveBand(canvas, panel, { y: panel.cy + panel.h * 0.06, amp: panel.h * 0.025, fill: palette.accent, opacity: 1, phase: 0.6, waves: 1.2 });
    addWaveBand(canvas, panel, { y: panel.cy + panel.h * 0.1, amp: panel.h * 0.025, fill: kids ? palette.dominantLight : palette.dominantDark, opacity: 1, phase: 0.6, waves: 1.2 });
  } else {
    addBlob(canvas, panel, { x: panel.cx + panel.w * 0.3, y: panel.cy, r: panel.h * 0.62, fill: palette.accent, opacity: 0.9, seed: (layoutSpec.seed || 1) + 5 });
  }

  // Giant product, bleeding off the edges
  await placeHero(canvas, ctx, {
    x: wide ? panel.cx + panel.w * 0.26 : panel.cx,
    y: wide ? panel.cy + panel.h * 0.05 : panel.cy + panel.h * 0.3,
    maxW: wide ? panel.w * 0.62 : panel.w * 1.18,
    maxH: wide ? panel.h * 1.05 : panel.h * 0.56,
    angle: kids ? tilt * 1.5 : 0,
    bleed: true,
  });

  const colX = wide ? safe.left + safe.w * 0.27 : safe.cx;
  const colW = wide ? safe.w * 0.52 : safe.w * 0.96;

  // Brand badge (hexagon / burst / oval with the logo inside)
  const emH = Math.max(22, wide ? safe.h * 0.24 : safe.h * 0.13);
  const em = await addBrandEmblem(canvas, ctx, {
    x: colX,
    y: safe.top + emH / 2 + 2,
    w: colW * 0.78,
    h: emH,
    shape: kids ? "burst" : f.style === "Modern" ? "hex" : "oval",
    fill: kids ? palette.cream : palette.accent,
    stroke: kids ? palette.accent : palette.cream,
    text: f.brand,
    textColor: kids ? ensureContrast(palette.dominant, palette.cream, 4.5, palette.ink, "#111111") : ensureContrast(palette.dominantDark, palette.accent, 4.5, "#FFFFFF", "#111111"),
    fontLabel: fonts.brand,
    logoUrl: f.logoUrl,
    angle: tilt,
  });
  let y = bottomOf(em, safe.top + emH) + 4;

  // Huge product name with outline and hard shadow
  const titleSize = Math.max(16, colW * (isCondensed(fonts.title) ? 0.24 : 0.19));
  // On light boxes (yellow, cream) the title is white with a dark outline, like snack packs
  const titleFill = light ? "#FFFFFF" : onBg;
  const outline = kids || light;
  const t = await addPanelTextbox(canvas, ctx.clipFactory, f.product.toUpperCase(), {
    layerName: `Title: ${f.product}`,
    x: colX, y: y + titleSize * 0.7, maxW: colW, fontSize: titleSize,
    fontLabel: fonts.title, fill: titleFill, fontWeight: "bold", lineHeight: 0.92, maxLines: 2, angle: tilt,
    stroke: outline ? deep : null, strokeWidth: outline ? Math.max(1.2, Math.min(3, titleSize * 0.07)) : 0,
    shadow: new fabric.Shadow({ color: hexToRgba(deep, 0.85), blur: 0, offsetX: titleSize * 0.06, offsetY: titleSize * 0.08 }),
  });
  if (t) {
    t.set("top", y + (t.height || titleSize) / 2);
    t.setCoords();
  }
  y = bottomOf(t, y + titleSize) + 3;

  if (ctx.plan?.arabicName) {
    const a = await addArabicLine(canvas, ctx, fonts, { x: colX, y: y + 9, maxW: colW, fontSize: Math.max(12, colW * 0.12), fill: onBg });
    y = bottomOf(a, y + 16) + 2;
  }

  await addBrushLabel(canvas, ctx, {
    x: colX,
    y: y + safe.h * 0.035,
    w: colW * 0.66,
    h: Math.max(13, safe.h * (wide ? 0.11 : 0.06)),
    fill: kids ? palette.accent : palette.cream,
    text: f.sub.toUpperCase(),
    textColor: kids ? ensureContrast(palette.ink, palette.accent, 4.5, "#FFFFFF", "#111111") : ensureContrast(palette.dominantDark, palette.cream, 4.5, palette.ink, "#111111"),
    fontLabel: fonts.body,
    angle: tilt - 3,
    seed: layoutSpec.seed || 1,
  });

  if (kids || f.style === "Festive") {
    await addStarburstBadge(canvas, ctx.clipFactory, {
      x: layoutSpec.mirrored ? safe.left + 18 : safe.right - 18,
      y: wide ? safe.bottom - 22 : safe.top + safe.h * 0.42,
      radius: Math.max(15, Math.min(22, safe.w * 0.12)),
      text: f.badge.split(/\s+/).slice(0, 2).join(" "),
      palette,
      fonts,
      angle: layoutSpec.mirrored ? -12 : 12,
      isLightBg: light,
    });
  }

  await addPill(canvas, ctx, {
    x: safe.right,
    y: safe.bottom - 8,
    text: f.net,
    fill: deep,
    textColor: ensureContrast(palette.cream, deep, 4.5, "#FFFFFF", "#111111"),
    fontLabel: fonts.body,
    fontSize: Math.max(7, safe.w * 0.05),
    originX: "right",
  });
}

// =========================================================================
// DARK EDITORIAL (cafe negro / chocolate cookies reference)
// =========================================================================
export async function drawDarkEditorial(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  const wide = panel.w / (panel.h || 1) >= 0.95;
  const light = isLightColor(palette.dominant);
  const latte = ensureContrast(lightenHex(palette.accent, 0.35), palette.dominant, 4.5, palette.cream, palette.ink);
  const onBg = ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);

  const colX = wide ? safe.left + safe.w * 0.28 : safe.cx;
  const colW = wide ? safe.w * 0.54 : safe.w * 0.96;

  // Hero with a warm glow (wide: on the right, drawn first; tall: below the text)
  const drawHero = async (heroX, heroY, maxW, maxH) => {
    const glowR = Math.max(maxW, maxH) * 0.6;
    canvas.add(
      new fabric.Circle({
        id: makeId(), layerName: "Hero Glow", isAiLayer: true, isEffectLayer: true, isBackgroundBand: true,
        left: heroX, top: heroY, originX: "center", originY: "center", radius: glowR,
        fill: new fabric.Gradient({
          type: "radial",
          coords: { r1: 0, r2: glowR, x1: glowR, y1: glowR, x2: glowR, y2: glowR },
          colorStops: [
            { offset: 0, color: hexToRgba(palette.accent, light ? 0.18 : 0.32) },
            { offset: 1, color: hexToRgba(palette.accent, 0) },
          ],
        }),
        clipPath: panelClip(panel),
      })
    );
    await placeHero(canvas, ctx, { x: heroX, y: heroY, maxW, maxH, bleed: true });
  };
  if (wide) {
    await drawHero(safe.right - safe.w * 0.22, safe.cy + safe.h * 0.06, safe.w * 0.5, safe.h * 0.9);
  }

  // Small icon + spaced brand name on top
  let y = safe.top + safe.h * (wide ? 0.08 : 0.045);
  await addMotifIcon(canvas, ctx, {
    x: colX, y, size: Math.max(10, safe.w * 0.09), color: palette.accent, motifId: f.theme.accentMotif, lineArt: true, layerName: "Top Icon",
  });
  y += Math.max(10, safe.w * 0.07);
  const b = await addPanelTextbox(canvas, ctx.clipFactory, f.brand.toUpperCase(), {
    layerName: `Brand: ${f.brand}`, x: colX, y: y + 6, maxW: colW, fontSize: Math.max(9, safe.w * 0.065),
    fontLabel: fonts.body, fill: latte, fontWeight: "bold", charSpacing: 260, maxLines: 1,
  });
  y = bottomOf(b, y + 12) + 3;

  // Huge stacked title
  const words = f.product.toUpperCase().split(/\s+/);
  const stacked = words.length > 1 ? (words.length === 2 ? words.join("\n") : `${words.slice(0, Math.ceil(words.length / 2)).join(" ")}\n${words.slice(Math.ceil(words.length / 2)).join(" ")}`) : words[0];
  const titleSize = Math.max(
    18,
    Math.min(colW * (isCondensed(fonts.title) ? 0.3 : 0.2), safe.h * (wide ? 0.17 : 0.13))
  );
  const t = await addPanelTextbox(canvas, ctx.clipFactory, stacked, {
    layerName: `Title: ${f.product}`,
    x: colX, y: y + titleSize, maxW: colW, fontSize: titleSize,
    fontLabel: fonts.title, fill: latte, fontWeight: "bold", lineHeight: 0.9, maxLines: 3,
    shadow: new fabric.Shadow({ color: "rgba(0,0,0,0.35)", blur: 6, offsetX: 0, offsetY: 2 }),
  });
  if (t) {
    t.set("top", y + (t.height || titleSize) / 2);
    t.setCoords();
  }
  y = bottomOf(t, y + titleSize * 2) + 3;

  if (ctx.plan?.arabicName) {
    const a = await addArabicLine(canvas, ctx, fonts, { x: colX, y: y + 8, maxW: colW, fontSize: Math.max(11, colW * 0.11), fill: onBg });
    y = bottomOf(a, y + 14) + 1;
  }

  const kk = await addInfoText(canvas, ctx.clipFactory, f.kicker, {
    layerName: "Front: Kicker", x: colX, y, maxW: colW, fontSize: Math.max(6, safe.w * 0.05),
    fontLabel: fonts.body, fill: onBg, textAlign: "center", originX: "center", charSpacing: 180, maxLines: 1,
  });
  const brushH = Math.max(13, safe.h * (wide ? 0.11 : 0.065));
  y = bottomOf(kk, y + 8) + safe.h * 0.015 + brushH / 2;

  await addBrushLabel(canvas, ctx, {
    x: colX, y, w: colW * 0.7, h: brushH,
    fill: palette.accent, text: f.sub.toUpperCase(),
    textColor: ensureContrast(palette.dominantDark, palette.accent, 4.5, palette.ink, "#111111"),
    fontLabel: fonts.body, angle: -2, seed: (layoutSpec.seed || 1) + 3,
  });

  if (!wide) {
    const heroTop = y + brushH / 2 + 2;
    const heroBottom = safe.bottom - safe.h * 0.04;
    const span = Math.max(40, heroBottom - heroTop);
    await drawHero(safe.cx, heroTop + span * 0.5, safe.w * 1.05, span * 1.08);
  }

  // Footer: fade so small text stays readable over the photo
  const footH = safe.h * 0.16;
  canvas.add(
    new fabric.Rect({
      id: makeId(), layerName: "Footer Fade", isAiLayer: true, isBackgroundBand: true,
      left: panel.cx, top: panel.cy + panel.h / 2 - footH / 2, originX: "center", originY: "center",
      width: panel.w, height: footH,
      fill: new fabric.Gradient({
        type: "linear",
        coords: { x1: 0, y1: 0, x2: 0, y2: footH },
        colorStops: [
          { offset: 0, color: hexToRgba(palette.dominantDark, 0) },
          { offset: 0.6, color: hexToRgba(palette.dominantDark, 0.85) },
          { offset: 1, color: palette.dominantDark },
        ],
      }),
      clipPath: panelClip(panel),
    })
  );
  const footInk = ensureContrast(palette.cream, palette.dominantDark, 4.5, "#FFFFFF", palette.ink);
  await addInfoText(canvas, ctx.clipFactory, f.flavorWords.map((w) => w.toUpperCase()).join("  •  "), {
    layerName: "Front: Flavour Words", x: wide ? colX : safe.cx, y: safe.bottom - Math.max(18, safe.h * 0.085), maxW: wide ? colW : safe.w,
    fontSize: Math.max(5.5, safe.w * 0.045), fontLabel: fonts.body, fill: footInk, textAlign: "center", originX: "center", charSpacing: 80, maxLines: 1,
  });
  await addInfoText(canvas, ctx.clipFactory, f.net.toUpperCase(), {
    layerName: "Front: Net Weight", x: wide ? colX : safe.cx, y: safe.bottom - Math.max(8, safe.h * 0.035), maxW: wide ? colW : safe.w,
    fontSize: Math.max(6, safe.w * 0.05), fontLabel: fonts.body, fill: latte, fontWeight: "bold", textAlign: "center", originX: "center", charSpacing: 120, maxLines: 1,
  });
}

// =========================================================================
// COLOUR BLOCK (nut pouch / modern kids brands)
// =========================================================================
export async function drawColorBlock(canvas, ctx) {
  const { panel, safe, palette, fonts, layoutSpec = {} } = ctx;
  const f = facts(ctx);
  const wide = panel.w / (panel.h || 1) >= 0.95;
  const minimal = f.style === "Minimal";
  const kids = f.style === "Kids";
  const seed = Number(layoutSpec.seed) || 1;
  const m = layoutSpec.mirrored ? -1 : 1;

  // Organic colour shapes
  addBlob(canvas, panel, { x: panel.cx - m * panel.w * 0.45, y: panel.cy - panel.h * 0.42, r: panel.w * 0.5, fill: palette.dominantLight, opacity: minimal ? 0.6 : 0.9, seed: seed + 11 });
  addBlob(canvas, panel, { x: panel.cx + m * panel.w * 0.42, y: panel.cy + panel.h * 0.2, r: panel.w * 0.46, fill: palette.accent, opacity: minimal ? 0.22 : kids ? 0.95 : 0.75, seed: seed + 12 });
  addBlob(canvas, panel, { x: panel.cx - m * panel.w * 0.3, y: panel.cy + panel.h * 0.5, r: panel.w * 0.55, fill: palette.dominantDark, opacity: minimal ? 0.18 : 0.55, seed: seed + 13 });

  const onBg = ensureContrast(minimal ? palette.ink : palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);
  const colX = wide ? safe.left + safe.w * 0.3 : safe.cx;
  const colW = wide ? safe.w * 0.56 : safe.w * 0.94;
  let y = safe.top + safe.h * (wide ? 0.1 : 0.07);

  // Little script line on top ("Dry Roasted")
  const s = await addPanelTextbox(canvas, ctx.clipFactory, f.sub, {
    layerName: "Front: Sub Line", x: colX, y: y + 7, maxW: colW * 0.8, fontSize: Math.max(10, colW * 0.09),
    fontLabel: minimal ? fonts.body : scriptFont(fonts), fill: onBg, maxLines: 1, angle: minimal ? 0 : -5,
  });
  y = bottomOf(s, y + 14) + 4;

  const titleSize = Math.max(16, colW * (isCondensed(fonts.title) ? 0.26 : 0.18));
  const t = await addPanelTextbox(canvas, ctx.clipFactory, f.product.toUpperCase(), {
    layerName: `Title: ${f.product}`, x: colX, y: y + titleSize, maxW: colW, fontSize: titleSize,
    fontLabel: fonts.title, fill: onBg, fontWeight: "bold", lineHeight: 0.95, maxLines: 2, charSpacing: minimal ? 60 : 10,
  });
  if (t) {
    t.set("top", y + (t.height || titleSize) / 2);
    t.setCoords();
  }
  y = bottomOf(t, y + titleSize) + 3;

  if (ctx.plan?.arabicName) {
    const a = await addArabicLine(canvas, ctx, fonts, { x: colX, y: y + 9, maxW: colW, fontSize: Math.max(12, colW * 0.12), fill: onBg });
    y = bottomOf(a, y + 16) + 2;
  }

  await addInfoText(canvas, ctx.clipFactory, f.flavorWords.map((w) => w.toUpperCase()).join(" / "), {
    layerName: "Front: Flavour Words", x: colX, y, maxW: colW, fontSize: Math.max(5.5, colW * 0.05),
    fontLabel: fonts.body, fill: onBg, fontWeight: "bold", textAlign: "center", originX: "center", charSpacing: 120, maxLines: 1,
  });

  await placeHero(canvas, ctx, {
    x: wide ? safe.right - safe.w * 0.22 : safe.cx + m * safe.w * 0.06,
    y: wide ? safe.cy + safe.h * 0.04 : safe.top + safe.h * 0.66,
    maxW: wide ? safe.w * 0.46 : safe.w * (minimal ? 0.7 : 0.88),
    maxH: wide ? safe.h * 0.86 : safe.h * (minimal ? 0.32 : 0.4),
    angle: kids ? m * 6 : 0,
  });

  // Small brand mark and weight at the bottom
  await addPanelTextbox(canvas, ctx.clipFactory, f.brand, {
    layerName: `Brand: ${f.brand}`,
    x: wide ? colX : safe.left + safe.w * 0.3,
    y: safe.bottom - Math.max(8, safe.h * 0.04),
    maxW: safe.w * 0.55,
    fontSize: Math.max(10, safe.w * 0.085),
    fontLabel: fonts.brand,
    fill: onBg,
    fontWeight: "bold",
    maxLines: 1,
  });
  await addInfoText(canvas, ctx.clipFactory, f.net, {
    layerName: "Front: Net Weight",
    x: safe.right,
    y: safe.bottom - Math.max(10, safe.h * 0.05),
    maxW: safe.w * 0.4,
    fontSize: Math.max(6, safe.w * 0.05),
    fontLabel: fonts.body,
    fill: onBg,
    fontWeight: "bold",
    textAlign: "right",
    originX: "right",
    maxLines: 1,
  });
}
