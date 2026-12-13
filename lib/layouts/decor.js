import * as fabric from "fabric";
import {
  makeId,
  getLuminance,
  ensureContrast,
  hexToRgba,
  lightenHex,
  resolveFontFamily,
  addPanelTextbox,
} from "./helpers";
import { createPatternLayer } from "../patterns";
import { getMotif, transformPathD } from "../motifs";
import { getTheme, detectTheme } from "../designThemes";
import { mulberry32 } from "../random";
import { makeCutoutShadow } from "../effects";
import { SINGLE_WEIGHT_FONTS } from "../fonts";

// Shared decoration pieces used by the front, side and back layouts:
// product-themed backgrounds, badges, brush strokes, claim icons, barcodes...
// Background pieces carry isBackgroundBand so the editor never shrinks them.

export function getDesignTheme(plan) {
  if (plan?.themeId) return getTheme(plan.themeId);
  return detectTheme(`${plan?.productName || ""} ${plan?.enhancedPrompt || ""}`);
}

export function panelClip(panel) {
  return new fabric.Rect({
    left: panel.cx,
    top: panel.cy,
    width: panel.w,
    height: panel.h,
    originX: "center",
    originY: "center",
    absolutePositioned: true,
  });
}

export function isLightColor(hex, limit = 0.3) {
  return getLuminance(hex) > limit;
}

function bgFlags(layerName) {
  return {
    id: makeId(),
    layerName,
    isAiLayer: true,
    isBackgroundBand: true,
    locked: false,
  };
}

// Product-themed pattern for one panel (arabesque for dates, beans for coffee...)
export function addThemePattern(canvas, ctx, panel, { opacity = null, scaleHint = 1 } = {}) {
  if (!panel || panel.w < 14 || panel.h < 14) return null;
  const spec = ctx.layoutSpec || {};
  if (spec.patternId && spec.patternId !== "theme") return null; // old designs: editor drew it
  const theme = getDesignTheme(ctx.plan);
  const style = ctx.plan?.style || spec.style || "Modern";
  const seed = Number(spec.seed) || 1;
  let pool = theme.patterns || ["dots"];
  if (style === "Kids" && !pool.includes("confetti")) pool = [...pool, "confetti"];
  if (style === "Minimal") pool = [pool[0], "thinLines"];
  const pid = pool[seed % pool.length];
  const op =
    opacity !== null
      ? opacity
      : style === "Minimal"
        ? 0.07
        : style === "Kids"
          ? 0.16
          : 0.12;
  const rng = mulberry32(seed + Math.round(panel.cx));
  const layer = createPatternLayer(
    pid,
    { ...panel, w: panel.w * scaleHint, h: panel.h * scaleHint },
    ctx.palette,
    rng,
    { opacity: op, angle: pid === "arabesque" || pid === "halftone" ? 0 : undefined, layerName: "Theme Pattern" }
  );
  if (!layer) return null;
  layer.set({ clipPath: panelClip(panel) });
  canvas.add(layer);
  return layer;
}

// One huge, faint product motif (giant coffee bean, giant leaf, star rosette...)
export function addGiantMotif(
  canvas,
  ctx,
  panel,
  { x, y, size, angle = 0, opacity = 0.09, color = null, motifId = null, stroke = false } = {}
) {
  const theme = getDesignTheme(ctx.plan);
  const motif = getMotif(motifId || theme.motif);
  const { palette } = ctx;
  const light = isLightColor(palette.dominant);
  const col = color || (light ? palette.dominantDark : palette.dominantLight);
  const d = transformPathD(motif.d, 0, 0, size / 100, angle);
  const useStroke = stroke || !motif.fill;
  const path = new fabric.Path(d, {
    ...bgFlags("Background Motif"),
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    fill: useStroke ? "transparent" : col,
    fillRule: motif.fillRule || "nonzero",
    stroke: useStroke ? col : null,
    strokeWidth: useStroke ? Math.max(1.2, size * 0.012) : 0,
    strokeLineCap: "round",
    strokeLineJoin: "round",
    opacity,
    clipPath: panelClip(panel),
  });
  canvas.add(path);
  return path;
}

// Small motif icon (accent), as solid shape or line art
export async function addMotifIcon(
  canvas,
  ctx,
  { x, y, size = 16, color, motifId, angle = 0, lineArt = false, layerName = "Icon" }
) {
  const motif = getMotif(motifId);
  const d = transformPathD(motif.d, 0, 0, size / 100, angle);
  const useStroke = lineArt || !motif.fill;
  const path = new fabric.Path(d, {
    id: makeId(),
    layerName,
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    fill: useStroke ? "transparent" : color,
    fillRule: motif.fillRule || "nonzero",
    stroke: useStroke ? color : null,
    strokeWidth: useStroke ? Math.max(0.8, size * 0.035) : 0,
    strokeLineCap: "round",
    strokeLineJoin: "round",
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(path);
  return path;
}

function blobPath(rng, r, points = 7) {
  const pts = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rr = r * (0.75 + rng() * 0.45);
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  let d = `M ${((pts[0][0] + pts[points - 1][0]) / 2).toFixed(1)} ${((pts[0][1] + pts[points - 1][1]) / 2).toFixed(1)} `;
  for (let i = 0; i < points; i++) {
    const p = pts[i];
    const n = pts[(i + 1) % points];
    d += `Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${((p[0] + n[0]) / 2).toFixed(1)} ${((p[1] + n[1]) / 2).toFixed(1)} `;
  }
  return `${d}Z`;
}

// Soft colour light (no hard edge): a feathered radial glow of one colour.
// Replaces the old hard blob shapes - looks like coloured light on the board.
export function addBlob(canvas, panel, { x, y, r, fill, opacity = 1, seed = 1, layerName = "Soft Colour Light" }) {
  const rng = mulberry32(seed);
  const R = r * (1.05 + rng() * 0.2);
  const sy = 0.75 + rng() * 0.4;
  const blob = new fabric.Circle({
    ...bgFlags(layerName),
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    radius: R,
    scaleY: sy,
    angle: rng() * 60 - 30,
    opacity: Math.min(1, opacity),
    fill: new fabric.Gradient({
      type: "radial",
      coords: { x1: R, y1: R, r1: 0, x2: R, y2: R, r2: R },
      colorStops: [
        { offset: 0, color: hexToRgba(fill, 0.95) },
        { offset: 0.45, color: hexToRgba(fill, 0.6) },
        { offset: 0.8, color: hexToRgba(fill, 0.15) },
        { offset: 1, color: hexToRgba(fill, 0) },
      ],
    }),
    clipPath: panelClip(panel),
  });
  canvas.add(blob);
  return blob;
}

// Smooth wave band across a panel. fromY = where the wave sits, fills downwards.
export function addWaveBand(canvas, panel, { y, amp = 10, fill, opacity = 1, toTop = false, waves = 1.5, phase = 0, layerName = "Wave Band" }) {
  const L = panel.cx - panel.w / 2 - 4;
  const R = panel.cx + panel.w / 2 + 4;
  const edge = toTop ? panel.cy - panel.h / 2 - 4 : panel.cy + panel.h / 2 + 4;
  const steps = 24;
  let d = `M ${L.toFixed(1)} ${edge.toFixed(1)} L ${L.toFixed(1)} ${y.toFixed(1)} `;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = L + (R - L) * t;
    const yy = y + Math.sin(t * Math.PI * 2 * waves + phase) * amp;
    d += `L ${x.toFixed(1)} ${yy.toFixed(1)} `;
  }
  d += `L ${R.toFixed(1)} ${edge.toFixed(1)} Z`;
  // Soft edge: the colour fades in from the wave line, no hard border
  const top = toTop ? edge : y - amp;
  const bottom = toTop ? y + amp : edge;
  const hgt = Math.max(1, bottom - top);
  const fadeLen = Math.min(1, (amp * 5) / hgt);
  const stops = toTop
    ? [
        { offset: 0, color: hexToRgba(fill, 1) },
        { offset: 1 - fadeLen, color: hexToRgba(fill, 0.85) },
        { offset: 1, color: hexToRgba(fill, 0) },
      ]
    : [
        { offset: 0, color: hexToRgba(fill, 0) },
        { offset: fadeLen, color: hexToRgba(fill, 0.85) },
        { offset: 1, color: hexToRgba(fill, 1) },
      ];
  const p = new fabric.Path(d, {
    ...bgFlags(layerName),
    fill: new fabric.Gradient({ type: "linear", coords: { x1: 0, y1: 0, x2: 0, y2: hgt }, colorStops: stops }),
    opacity,
    objectCaching: false,
    clipPath: panelClip(panel),
  });
  canvas.add(p);
  return p;
}

// Soft sun rays from a point (festive & kids energy)
export function addRays(canvas, panel, { x, y, color, opacity = 0.1, count = 18 }) {
  const R = Math.hypot(panel.w, panel.h);
  let d = "";
  for (let i = 0; i < count; i++) {
    const a1 = (i / count) * Math.PI * 2;
    const a2 = a1 + Math.PI / count;
    d += `M 0 0 L ${(Math.cos(a1) * R).toFixed(1)} ${(Math.sin(a1) * R).toFixed(1)} L ${(Math.cos(a2) * R).toFixed(1)} ${(Math.sin(a2) * R).toFixed(1)} Z `;
  }
  const p = new fabric.Path(d, {
    ...bgFlags("Background Rays"),
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    fill: color,
    opacity,
    clipPath: panelClip(panel),
  });
  canvas.add(p);
  return p;
}

// The background treatment of a FRONT panel, picked by the style recipe
export function addFrontBackdrop(canvas, ctx) {
  const { panel, palette, layoutSpec = {} } = ctx;
  if (!panel) return;
  const kind = layoutSpec.backdrop || "pattern";
  const seed = Number(layoutSpec.seed) || 1;
  const rng = mulberry32(seed + 7);
  const light = isLightColor(palette.dominant);
  const mirrored = Boolean(layoutSpec.mirrored);
  const big = Math.max(panel.w, panel.h);

  if (kind === "none") {
    addThemePattern(canvas, ctx, panel, { opacity: 0.04 });
    return;
  }
  if (kind === "pattern") {
    addThemePattern(canvas, ctx, panel);
    return;
  }
  if (kind === "giantMotif" || kind === "frame") {
    addThemePattern(canvas, ctx, panel, { opacity: 0.06 });
    addGiantMotif(canvas, ctx, panel, {
      x: panel.cx + (mirrored ? -1 : 1) * panel.w * 0.32,
      y: panel.cy - panel.h * 0.18,
      size: big * 0.95,
      angle: -20 + rng() * 40,
      opacity: light ? 0.08 : 0.1,
    });
    if (kind === "frame") {
      const inset = Math.min(panel.w, panel.h) * 0.045;
      const fr = new fabric.Rect({
        ...bgFlags("Thin Frame"),
        left: panel.cx,
        top: panel.cy,
        originX: "center",
        originY: "center",
        width: panel.w - inset * 2,
        height: panel.h - inset * 2,
        fill: "transparent",
        stroke: palette.accent,
        strokeWidth: 0.8,
        opacity: 0.7,
      });
      canvas.add(fr);
    }
    return;
  }
  if (kind === "waves") {
    addThemePattern(canvas, ctx, panel, { opacity: 0.06 });
    addWaveBand(canvas, panel, {
      y: panel.cy + panel.h * 0.18,
      amp: panel.h * 0.035,
      fill: light ? palette.dominantDark : palette.dominantLight,
      opacity: 0.35,
      phase: rng() * 3,
    });
    addWaveBand(canvas, panel, {
      y: panel.cy + panel.h * 0.3,
      amp: panel.h * 0.03,
      fill: palette.dominantDark,
      opacity: 0.55,
      phase: rng() * 3,
      waves: 1.2,
    });
    return;
  }
  if (kind === "blobs") {
    addThemePattern(canvas, ctx, panel, { opacity: 0.1 });
    addBlob(canvas, panel, {
      x: panel.cx - panel.w * 0.45,
      y: panel.cy - panel.h * 0.36,
      r: panel.w * 0.42,
      fill: palette.dominantLight,
      opacity: 0.9,
      seed: seed + 1,
    });
    addBlob(canvas, panel, {
      x: panel.cx + panel.w * 0.5,
      y: panel.cy + panel.h * 0.05,
      r: panel.w * 0.36,
      fill: palette.accent,
      opacity: 0.55,
      seed: seed + 2,
    });
    addBlob(canvas, panel, {
      x: panel.cx - panel.w * 0.2,
      y: panel.cy + panel.h * 0.5,
      r: panel.w * 0.5,
      fill: palette.dominantDark,
      opacity: 0.45,
      seed: seed + 3,
    });
    return;
  }
  if (kind === "rays") {
    addRays(canvas, panel, {
      x: panel.cx,
      y: panel.cy + panel.h * 0.15,
      color: light ? palette.dominantDark : palette.dominantLight,
      opacity: light ? 0.08 : 0.16,
    });
    addThemePattern(canvas, ctx, panel, { opacity: 0.06 });
  }
}

// Soft oval shadow under a product so it "sits" in the design
export function addContactShadow(canvas, ctx, { x, y, w, h = null, strength = 0.45, clipPanel = null }) {
  const hh = h || w * 0.16;
  const ell = new fabric.Ellipse({
    ...bgFlags("Product Shadow"),
    isEffectLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    rx: w / 2,
    ry: hh / 2,
    fill: new fabric.Gradient({
      type: "radial",
      coords: { r1: 0, r2: w / 2, x1: w / 2, y1: hh / 2, x2: w / 2, y2: hh / 2 },
      colorStops: [
        { offset: 0, color: `rgba(0,0,0,${strength})` },
        { offset: 0.6, color: `rgba(0,0,0,${strength * 0.35})` },
        { offset: 1, color: "rgba(0,0,0,0)" },
      ],
    }),
    scaleY: 1,
    clipPath: clipPanel ? panelClip(clipPanel) : null,
  });
  canvas.add(ell);
  return ell;
}

// Hand-painted brush stroke behind a short label ("SIN AZUCAR", "Cookies"...)
function brushPathD(w, h, rng) {
  const hw = w / 2;
  const hh = h / 2;
  let top = `M ${(-hw).toFixed(1)} ${(-hh * 0.7).toFixed(1)} `;
  const n = 10;
  for (let i = 1; i <= n; i++) {
    const x = -hw + (w * i) / n;
    top += `L ${x.toFixed(1)} ${(-hh + (rng() - 0.5) * h * 0.22).toFixed(1)} `;
  }
  top += `L ${(hw + h * 0.12).toFixed(1)} ${(-hh * 0.2).toFixed(1)} L ${(hw - h * 0.05).toFixed(1)} ${(hh * 0.15).toFixed(1)} L ${(hw + h * 0.08).toFixed(1)} ${(hh * 0.6).toFixed(1)} `;
  for (let i = n; i >= 0; i--) {
    const x = -hw + (w * i) / n;
    top += `L ${x.toFixed(1)} ${(hh + (rng() - 0.5) * h * 0.22).toFixed(1)} `;
  }
  top += `L ${(-hw - h * 0.1).toFixed(1)} ${(hh * 0.3).toFixed(1)} L ${(-hw + h * 0.04).toFixed(1)} 0 Z`;
  return top;
}

export async function addBrushLabel(
  canvas,
  ctx,
  { x, y, w, h, fill, text, textColor, fontLabel, fontSize, angle = -2, seed = 1, charSpacing = 40, layerName = "Brush Label" }
) {
  const rng = mulberry32(seed);
  const shape = new fabric.Path(brushPathD(w, h, rng), {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill,
  });
  const items = [shape];
  if (text) {
    const fl = fontLabel || "Montserrat";
    const label = new fabric.Textbox(String(text), {
      left: 0,
      top: 0,
      width: w * 0.92,
      originX: "center",
      originY: "center",
      textAlign: "center",
      fontFamily: resolveFontFamily(fl),
      fontLabel: fl,
      fontWeight: SINGLE_WEIGHT_FONTS.includes(fl) ? "normal" : "bold",
      fontSize: fontSize || h * 0.5,
      charSpacing,
      fill: textColor || ensureContrast("#111111", fill, 4.5, "#FFFFFF", "#111111"),
    });
    let size = label.fontSize;
    while ((label.textLines.length > 1 || label.width > w * 0.95) && size > 6) {
      size -= 0.5;
      label.set({ fontSize: size, width: w * 0.92 });
      label.initDimensions();
    }
    items.push(label);
  }
  const g = new fabric.Group(items, {
    id: makeId(),
    layerName,
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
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

export function emblemShapePath(shape, w, h) {
  const hw = w / 2;
  const hh = h / 2;
  if (shape === "hex") {
    const c = w * 0.16;
    return `M ${-hw + c} ${-hh} L ${hw - c} ${-hh} L ${hw} 0 L ${hw - c} ${hh} L ${-hw + c} ${hh} L ${-hw} 0 Z`;
  }
  if (shape === "shield") {
    return `M ${-hw} ${-hh} L ${hw} ${-hh} L ${hw} ${hh * 0.3} Q ${hw} ${hh} 0 ${hh} Q ${-hw} ${hh} ${-hw} ${hh * 0.3} Z`;
  }
  if (shape === "burst") {
    let d = "";
    const n = 18;
    for (let i = 0; i < n * 2; i++) {
      const rr = i % 2 === 0 ? 1 : 0.88;
      const a = (i * Math.PI) / n;
      d += `${i === 0 ? "M" : "L"} ${(Math.cos(a) * hw * rr).toFixed(1)} ${(Math.sin(a) * hh * rr).toFixed(1)} `;
    }
    return `${d}Z`;
  }
  if (shape === "arch") {
    return `M ${-hw} ${hh} L ${-hw} ${-hh * 0.2} C ${-hw} ${-hh * 0.9} ${-hw * 0.4} ${-hh} 0 ${-hh} C ${hw * 0.4} ${-hh} ${hw} ${-hh * 0.9} ${hw} ${-hh * 0.2} L ${hw} ${hh} Z`;
  }
  // oval
  return `M ${-hw} 0 A ${hw} ${hh} 0 1 0 ${hw} 0 A ${hw} ${hh} 0 1 0 ${-hw} 0 Z`;
}

// Brand emblem badge: the logo sits INSIDE a designed shape (like the spice,
// peanut and biscuit references), not floating on its own.
export async function addBrandEmblem(
  canvas,
  ctx,
  {
    x,
    y,
    w,
    h,
    shape = "oval",
    fill,
    stroke,
    text,
    textColor,
    fontLabel,
    subText = null,
    subFontLabel = null,
    angle = 0,
    logoUrl = null,
    layerName = "Brand Emblem",
  }
) {
  const d = emblemShapePath(shape, w, h);
  const outer = new fabric.Path(d, {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill,
    stroke,
    strokeWidth: Math.max(1, h * 0.04),
  });
  const inner = new fabric.Path(emblemShapePath(shape, w * 0.88, h * 0.8), {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill: "transparent",
    stroke,
    strokeWidth: Math.max(0.6, h * 0.018),
    opacity: 0.85,
  });
  const items = [outer, inner];
  let textObj = null;
  if (logoUrl) {
    try {
      const img = await fabric.FabricImage.fromURL(logoUrl);
      const sc = Math.min((w * 0.62) / (img.width || 1), (h * 0.62) / (img.height || 1));
      img.set({ left: 0, top: 0, originX: "center", originY: "center", scaleX: sc, scaleY: sc });
      items.push(img);
    } catch {
      // fall back to the brand name
    }
  }
  if (items.length === 2 && text) {
    const fl = fontLabel || "Playfair Display";
    textObj = new fabric.Textbox(String(text), {
      left: 0,
      top: subText ? -h * 0.08 : 0,
      width: w * 0.74,
      originX: "center",
      originY: "center",
      textAlign: "center",
      fontFamily: resolveFontFamily(fl),
      fontLabel: fl,
      fontWeight: SINGLE_WEIGHT_FONTS.includes(fl) ? "normal" : "bold",
      fontSize: h * (subText ? 0.4 : 0.48),
      lineHeight: 0.95,
      fill: textColor,
    });
    let size = textObj.fontSize;
    while ((textObj.textLines.length > 2 || textObj.height > h * 0.62 || textObj.width > w * 0.76) && size > 6) {
      size -= 0.5;
      textObj.set({ fontSize: size, width: w * 0.74 });
      textObj.initDimensions();
    }
    items.push(textObj);
    if (subText) {
      const sfl = subFontLabel || "Montserrat";
      const sub = new fabric.Textbox(String(subText).toUpperCase(), {
        left: 0,
        top: h * 0.24,
        width: w * 0.7,
        originX: "center",
        originY: "center",
        textAlign: "center",
        fontFamily: resolveFontFamily(sfl),
        fontLabel: sfl,
        fontSize: Math.max(4.5, h * 0.11),
        charSpacing: 120,
        fill: textColor,
      });
      items.push(sub);
    }
  }
  const g = new fabric.Group(items, {
    id: makeId(),
    layerName,
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    shadow: new fabric.Shadow({ color: "rgba(0,0,0,0.35)", blur: 8, offsetX: 0, offsetY: 3 }),
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// Round quality seal ("100% NATURAL") with dashed ring
export async function addRoundSeal(canvas, ctx, { x, y, r, text, fill, ringColor, textColor, fontLabel = "Montserrat", angle = 0 }) {
  const items = [
    new fabric.Circle({ left: 0, top: 0, originX: "center", originY: "center", radius: r, fill, stroke: ringColor, strokeWidth: Math.max(0.8, r * 0.06) }),
    new fabric.Circle({ left: 0, top: 0, originX: "center", originY: "center", radius: r * 0.8, fill: "transparent", stroke: ringColor, strokeWidth: Math.max(0.5, r * 0.035), strokeDashArray: [r * 0.12, r * 0.08] }),
  ];
  const label = new fabric.Textbox(String(text || "100% NATURAL").toUpperCase(), {
    left: 0,
    top: 0,
    width: r * 1.3,
    originX: "center",
    originY: "center",
    textAlign: "center",
    fontFamily: resolveFontFamily(fontLabel),
    fontLabel,
    fontWeight: "bold",
    fontSize: r * 0.36,
    lineHeight: 1,
    fill: textColor,
  });
  let size = label.fontSize;
  while ((label.textLines.length > 3 || label.width > r * 1.35 || label.height > r * 1.2) && size > 4) {
    size -= 0.5;
    label.set({ fontSize: size, width: r * 1.3 });
    label.initDimensions();
  }
  items.push(label);
  const g = new fabric.Group(items, {
    id: makeId(),
    layerName: "Quality Seal",
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    shadow: makeCutoutShadow(isLightColor(ctx.palette.dominant), "soft"),
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// Claim icon: circle with a tick, leaf, drop... used on side panels
export async function addClaimIcon(canvas, ctx, { x, y, r, color, kind = "check" }) {
  const items = [
    new fabric.Circle({ left: 0, top: 0, originX: "center", originY: "center", radius: r, fill: "transparent", stroke: color, strokeWidth: Math.max(0.6, r * 0.1) }),
  ];
  if (kind === "check") {
    items.push(
      new fabric.Path(`M ${-r * 0.42} 0 L ${-r * 0.1} ${r * 0.32} L ${r * 0.45} ${-r * 0.32}`, {
        left: 0,
        top: 0,
        originX: "center",
        originY: "center",
        fill: "transparent",
        stroke: color,
        strokeWidth: Math.max(0.7, r * 0.14),
        strokeLineCap: "round",
        strokeLineJoin: "round",
      })
    );
  } else {
    const motif = getMotif(kind);
    items.push(
      new fabric.Path(transformPathD(motif.d, 0, 0, (r * 1.15) / 100, 0), {
        left: 0,
        top: 0,
        originX: "center",
        originY: "center",
        fill: motif.fill ? color : "transparent",
        fillRule: motif.fillRule || "nonzero",
        stroke: motif.fill ? null : color,
        strokeWidth: motif.fill ? 0 : Math.max(0.5, r * 0.08),
      })
    );
  }
  const g = new fabric.Group(items, {
    id: makeId(),
    layerName: "Claim Icon",
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// EAN-13 style barcode (looks real; the numbers are a sample, not a registered code)
export async function addBarcode(canvas, ctx, { x, y, w, h, digits = "5012345678900", angle = 0, originX = "left" }) {
  const rng = mulberry32(Number(String(digits).slice(-6)) || 7);
  const barsH = h * 0.78;
  const items = [
    new fabric.Rect({ left: 0, top: 0, originX: "left", originY: "top", width: w, height: h, fill: "#FFFFFF" }),
  ];
  const pad = w * 0.08;
  let cx = pad;
  const unit = (w - pad * 2) / 95;
  let i = 0;
  while (cx < w - pad - unit) {
    const guard = i < 3 || (i > 45 && i < 50) || cx > w - pad - unit * 4;
    const bw = unit * (guard ? 1 : 1 + Math.floor(rng() * 3));
    if (i % 2 === 0) {
      items.push(
        new fabric.Rect({
          left: cx,
          top: h * 0.05,
          originX: "left",
          originY: "top",
          width: bw,
          height: guard ? barsH + h * 0.06 : barsH,
          fill: "#111111",
        })
      );
    }
    cx += bw;
    i++;
  }
  items.push(
    new fabric.Textbox(String(digits).replace(/^(\d)(\d{6})(\d{6})$/, "$1 $2 $3"), {
      left: w / 2,
      top: h * 0.86,
      width: w,
      originX: "center",
      originY: "center",
      textAlign: "center",
      fontFamily: resolveFontFamily("Inter"),
      fontSize: Math.max(3.5, h * 0.15),
      charSpacing: 60,
      fill: "#111111",
    })
  );
  const g = new fabric.Group(items, {
    id: makeId(),
    layerName: "Barcode",
    isAiLayer: true,
    left: x,
    top: y,
    originX,
    originY: "top",
    angle,
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// Recycling mark (three chasing arrows in a triangle)
export async function addRecycleMark(canvas, ctx, { x, y, size, color }) {
  const s = size / 2;
  const arrow = (rot) =>
    new fabric.Path(
      `M ${-s * 0.55} ${s * 0.2} L ${-s * 0.1} ${-s * 0.58} L ${s * 0.12} ${-s * 0.2} M ${-s * 0.02} ${-s * 0.42} L ${s * 0.16} ${-s * 0.16} L ${-s * 0.16} ${-s * 0.12}`,
      {
        left: 0,
        top: 0,
        originX: "center",
        originY: "center",
        fill: "transparent",
        stroke: color,
        strokeWidth: Math.max(0.6, size * 0.09),
        strokeLineCap: "round",
        strokeLineJoin: "round",
        angle: rot,
      }
    );
  const g = new fabric.Group([arrow(0), arrow(120), arrow(240)], {
    id: makeId(),
    layerName: "Recycle Mark",
    isAiLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    clipPath: ctx.clipFactory ? await ctx.clipFactory() : null,
    locked: false,
  });
  canvas.add(g);
  return g;
}

// Hero picture (AI photo, user photo or vector hero) with a ground shadow.
// SVG heroes are turned into PNG first so PDF/PNG export stays reliable.
async function svgToPng(url, size = 900) {
  if (typeof document === "undefined" || !String(url).startsWith("data:image/svg")) return url;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, size, size);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
}

const pngCache = new Map();
export async function loadHeroImage(url) {
  if (!url) return null;
  let src = url;
  if (String(url).startsWith("data:image/svg")) {
    if (!pngCache.has(url)) pngCache.set(url, await svgToPng(url));
    src = pngCache.get(url);
  }
  return fabric.FabricImage.fromURL(src);
}

export async function placeHero(
  canvas,
  ctx,
  { x, y, maxW, maxH, angle = 0, clipToPanel = true, bleed = false, shadow = true, layerName = null }
) {
  const { assets, plan, panel, palette } = ctx;
  const url = assets?.productDataUrl || assets?.heroUrl;
  if (!url) return null;
  const img = await loadHeroImage(url);
  if (!img) return null;
  const scale = Math.min(maxW / (img.width || maxW), maxH / (img.height || maxH));
  img.scale(scale);
  const w = (img.width || 1) * scale;
  const h = (img.height || 1) * scale;
  if (shadow) {
    addContactShadow(canvas, ctx, {
      x: x + w * 0.02,
      y: y + h * 0.43,
      w: w * 0.9,
      strength: isLightColor(palette.dominant) ? 0.3 : 0.5,
      clipPanel: clipToPanel ? panel : null,
    });
  }
  img.set({
    id: makeId(),
    layerName: layerName || (assets?.productDataUrl ? "User Product Photo" : `AI Product: ${plan?.productName || "Hero"}`),
    isAiLayer: true,
    isHeroProduct: true,
    isBackgroundBand: bleed,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    shadow: makeCutoutShadow(isLightColor(palette.dominant), "medium"),
    clipPath: clipToPanel ? panelClip(panel) : null,
    locked: false,
  });
  canvas.add(img);
  return img;
}

// Arabic name line (e.g. "تمور فاخرة") in an Arabic typeface
export async function addArabicLine(canvas, ctx, fonts, { x, y, maxW, fontSize, fill }) {
  const text = ctx.plan?.arabicName;
  if (!text) return null;
  const fl = fonts.arabic || "Amiri";
  return addPanelTextbox(canvas, ctx.clipFactory, text, {
    layerName: "Arabic Name",
    x,
    y,
    maxW,
    fontSize,
    fontLabel: fl,
    fill,
    fontWeight: "normal",
    maxLines: 1,
    lineHeight: 1.3,
  });
}

export { hexToRgba, lightenHex };
