import * as fabric from "fabric";
import { FONT_PAIRINGS, SINGLE_WEIGHT_FONTS } from "../fonts.js";

export function makeId() {
  return `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getLuminance(hex) {
  if (typeof hex !== "string") return 0.5;
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return 0.5;
  const rgb = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    if (Number.isNaN(c)) return 0.5;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function getContrastRatio(hex1, hex2) {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

export function pickTextColor(
  bgHex,
  cream = "#FFFDF8",
  ink = "#1B1B1B",
  minRatio = 4.5
) {
  const candidates = [cream, ink];
  let best = cream;
  let bestRatio = -1;
  for (const c of candidates) {
    const ratio = getContrastRatio(c, bgHex);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = c;
    }
  }
  if (bestRatio >= minRatio) return best;

  for (const fallback of ["#FFFFFF", "#111111", "#000000"]) {
    const ratio = getContrastRatio(fallback, bgHex);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      best = fallback;
    }
  }
  return best;
}

export function ensureContrast(
  fg,
  bg,
  minRatio = 4.5,
  cream = "#FFFDF8",
  ink = "#1B1B1B"
) {
  if (getContrastRatio(fg, bg) >= minRatio) return fg;
  return pickTextColor(bg, cream, ink, minRatio);
}

export function hexToRgba(hex, alpha = 1) {
  const clean = (hex || "#D9A93A").replace("#", "").trim();
  if (clean.length !== 6) return `rgba(217, 169, 58, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function lightenHex(hex, amount = 0.35) {
  const clean = (hex || "#D9A93A").replace("#", "").trim();
  if (clean.length !== 6) return "#FFF3B8";
  const parts = [0, 2, 4].map((i) => {
    const val = parseInt(clean.slice(i, i + 2), 16);
    const next = Math.min(255, Math.round(val + (255 - val) * amount));
    return next.toString(16).padStart(2, "0");
  });
  return `#${parts.join("")}`;
}

export function resolveFontFamily(label) {
  if (typeof window === "undefined") return label;
  const styles = getComputedStyle(document.documentElement);
  const varMap = {
    Poppins: "--font-poppins",
    Inter: "--font-inter",
    "Playfair Display": "--font-playfair",
    "Abril Fatface": "--font-abril",
    "Great Vibes": "--font-great-vibes",
    "Bebas Neue": "--font-bebas",
    "DM Serif Display": "--font-dm-serif",
    Montserrat: "--font-montserrat",
    Anton: "--font-anton",
    Fredoka: "--font-fredoka",
    Pacifico: "--font-pacifico",
    Amiri: "--font-amiri",
    "Reem Kufi": "--font-reem-kufi",
    Lalezar: "--font-lalezar",
  };
  const cssVar = varMap[label];
  if (cssVar) {
    const val = styles.getPropertyValue(cssVar).trim();
    if (val) return val;
  }
  return label;
}

export async function loadCanvasFonts(pairing) {
  if (typeof document === "undefined" || !document.fonts) return;
  const labels = Array.from(
    new Set(
      [pairing.brand, pairing.title, pairing.body, pairing.arabic, "Poppins", "Inter"].filter(Boolean)
    )
  );
  await Promise.all(
    labels.map(async (label) => {
      const fam = resolveFontFamily(label);
      const firstFam = fam.split(",")[0].trim();
      try {
        await document.fonts.load(`48px ${firstFam}`);
        await document.fonts.load(`700 24px ${firstFam}`);
      } catch {
        // Ignore font load errors for system fonts
      }
    })
  );
  try {
    await document.fonts.ready;
  } catch {
    // Ignore
  }
}

// Compute a safe rectangle inset by 5 mm (converted to canvas px) for any panel
export function getPanelSafeRect(panel, insetPx = 10) {
  if (!panel) return null;
  const maxInsetX = Math.max(2, (panel.w - 18) / 2);
  const maxInsetY = Math.max(2, (panel.h - 20) / 2);
  const ix = Math.min(insetPx, maxInsetX);
  const iy = Math.min(insetPx, maxInsetY);
  const w = Math.max(18, panel.w - ix * 2);
  const h = Math.max(20, panel.h - iy * 2);
  return {
    cx: panel.cx,
    cy: panel.cy,
    w,
    h,
    left: panel.cx - w / 2,
    right: panel.cx + w / 2,
    top: panel.cy - h / 2,
    bottom: panel.cy + h / 2,
  };
}

export async function addCanvasRect(
  canvas,
  clipFactory,
  {
    layerName,
    x,
    y,
    w,
    h,
    fill,
    stroke = null,
    strokeWidth = 0,
    rx = 0,
    opacity = 1,
    angle = 0,
  }
) {
  const rect = new fabric.Rect({
    id: makeId(),
    layerName,
    isAiLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    width: w,
    height: h,
    rx,
    ry: rx,
    fill,
    stroke,
    strokeWidth,
    opacity,
    angle,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(rect);
  return rect;
}

export async function addCanvasLine(
  canvas,
  clipFactory,
  { layerName, x1, y1, x2, y2, stroke, strokeWidth = 1 }
) {
  const line = new fabric.Line([x1, y1, x2, y2], {
    id: makeId(),
    layerName,
    isAiLayer: true,
    stroke,
    strokeWidth,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(line);
  return line;
}

// Textbox helper: minimum font size 9, wraps cleanly and never uses "..."
export async function addPanelTextbox(
  canvas,
  clipFactory,
  rawText,
  {
    layerName,
    x,
    y,
    maxW,
    fontSize,
    fontLabel,
    fill,
    fontWeight = "normal",
    angle = 0,
    originX = "center",
    textAlign = "center",
    charSpacing = 0,
    lineHeight = 1.15,
    maxLines = 2,
    shadow = null,
    stroke = null,
    strokeWidth = 0,
  }
) {
  if (!rawText) return null;
  const textStr = String(rawText).trim();
  if (SINGLE_WEIGHT_FONTS.includes(fontLabel)) fontWeight = "normal";
  let currentSize = Math.max(9, Math.round(fontSize));
  const boxWidth = Math.max(40, maxW || 160);

  const tObj = new fabric.Textbox(textStr, {
    id: makeId(),
    layerName,
    isAiLayer: true,
    left: x,
    top: y,
    width: boxWidth,
    originX,
    originY: "center",
    fontFamily: resolveFontFamily(fontLabel),
    fontLabel,
    fontSize: currentSize,
    fill,
    fontWeight,
    textAlign,
    charSpacing,
    lineHeight,
    angle,
    shadow,
    stroke,
    strokeWidth,
    paintFirst: "stroke",
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });

  while (
    (tObj.textLines.length > maxLines || tObj.width > boxWidth + 2) &&
    currentSize > 9
  ) {
    currentSize -= 1;
    tObj.set({ fontSize: currentSize, width: boxWidth });
    tObj.initDimensions();
  }

  tObj.setCoords();
  canvas.add(tObj);
  return tObj;
}

// Split multi-word brand names into 2-3 tight lines for stacked wordmarks
export function formatWordmarkText(brandName, orientation = "horizontal") {
  const clean = String(brandName || "Craft Studio").trim();
  if (orientation !== "stacked") return clean;
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return clean;
  if (words.length === 2) return `${words[0]}\n${words[1]}`;
  if (words.length === 3) return `${words[0]}\n${words[1]}\n${words[2]}`;
  const mid = Math.ceil(words.length / 2);
  return `${words.slice(0, mid).join(" ")}\n${words.slice(mid).join(" ")}`;
}

/**
 * Draw brand wordmark using Step V2 styles ("foil" | "boldOutline" | "emboss")
 * and orientations ("horizontal" | "stacked" | "vertical").
 */
export async function addStyledWordmark(
  canvas,
  clipFactory,
  brandName,
  {
    layerName,
    x,
    y,
    maxW,
    maxH = 120,
    fontSize = 24,
    fontLabel = "Poppins",
    palette,
    style = "Modern",
    wordmarkStyle = "foil",
    wordmarkOrientation = "horizontal",
    angle = 0,
  }
) {
  const dominant = palette?.dominant || "#0B4635";
  const accent = palette?.accent || "#C8941A";
  const accentDark = palette?.accentDark || "#8C6209";
  const cream = palette?.cream || "#FFFDF8";
  const ink = palette?.ink || "#1B1B1B";

  const isLightBg = getLuminance(dominant) > 0.25;
  const formattedText = formatWordmarkText(brandName, wordmarkOrientation);
  const effectiveAngle = wordmarkOrientation === "vertical" ? 90 : angle;
  const maxLines =
    wordmarkOrientation === "stacked"
      ? 3
      : wordmarkOrientation === "vertical"
        ? 1
        : 2;

  let fill = ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink);
  let stroke = null;
  let strokeWidth = 0;
  let shadow = null;
  let useFoilGrad = false;

  if (wordmarkStyle === "foil") {
    const canGold = !isLightBg && getContrastRatio(accent, dominant) >= 3.2;
    useFoilGrad = true;
    fill = canGold ? accent : ensureContrast(accentDark, dominant, 4.5, cream, ink);
    stroke = canGold ? accentDark : ensureContrast(ink, dominant, 4.5, cream, ink);
    strokeWidth = 0.9;
    shadow = new fabric.Shadow({
      color: isLightBg ? "rgba(0,0,0,0.28)" : "rgba(0,0,0,0.48)",
      blur: 7,
      offsetX: 1,
      offsetY: 3,
    });
  } else if (wordmarkStyle === "boldOutline") {
    const outlineDark = getContrastRatio(accentDark, cream) >= 4.2 ? accentDark : ink;
    fill = isLightBg
      ? ensureContrast(dominant === cream ? ink : accentDark, dominant, 4.5, ink, "#111111")
      : ensureContrast(cream, outlineDark, 4.5, "#FFFFFF", cream);
    stroke = isLightBg ? cream : outlineDark;
    strokeWidth = Math.max(2.5, Math.min(4.5, Math.round(fontSize * 0.14)));
    shadow = new fabric.Shadow({
      color: "rgba(0,0,0,0.5)",
      blur: 0,
      offsetX: 2.5,
      offsetY: 3,
    });
  } else {
    // "emboss": cream (or deep ink on Minimal/light bg) with light top highlight + dark bottom depth
    fill = ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink);
    stroke = isLightBg ? "rgba(255,255,255,0.85)" : lightenHex(dominant, 0.38);
    strokeWidth = 0.85;
    shadow = new fabric.Shadow({
      color: isLightBg ? "rgba(0,0,0,0.22)" : "rgba(0,0,0,0.52)",
      blur: 2,
      offsetX: 0,
      offsetY: 2.5,
    });
  }

  const wordmarkObj = await addPanelTextbox(canvas, clipFactory, formattedText, {
    layerName: layerName || `Brand: ${brandName}`,
    x,
    y,
    maxW,
    fontSize,
    fontLabel,
    fill,
    fontWeight: SINGLE_WEIGHT_FONTS.includes(fontLabel) ? "normal" : "bold",
    angle: effectiveAngle,
    lineHeight: wordmarkOrientation === "stacked" ? 0.98 : 1.05,
    maxLines,
    shadow,
    stroke,
    strokeWidth,
  });

  if (wordmarkObj && maxH > 0) {
    let curSize = wordmarkObj.fontSize || fontSize;
    while (
      wordmarkOrientation !== "vertical" &&
      (wordmarkObj.height || 0) > maxH &&
      curSize > 10
    ) {
      curSize -= 1;
      wordmarkObj.set("fontSize", curSize);
    }
    wordmarkObj.setCoords();
  }

  if (wordmarkObj && useFoilGrad) {
    const bh = Math.max(24, wordmarkObj.height || 36);
    const stopMid = isLightBg ? accentDark : accent;
    const stopHi = isLightBg ? accent : lightenHex(accent, 0.45);
    const stopEdge = isLightBg ? ink : accentDark;
    wordmarkObj.set(
      "fill",
      new fabric.Gradient({
        type: "linear",
        coords: { x1: 0, y1: -bh / 2, x2: 0, y2: bh / 2 },
        colorStops: [
          { offset: 0, color: stopHi },
          { offset: 0.25, color: stopMid },
          { offset: 0.5, color: stopEdge },
          { offset: 0.78, color: stopMid },
          { offset: 1, color: stopHi },
        ],
      })
    );
  }

  return wordmarkObj;
}

// Small print text for back and side panels (ingredients, storage, address...).
// Real packs use tiny 6 to 8 pt text, so this one may go below 9 px.
export async function addInfoText(
  canvas,
  clipFactory,
  rawText,
  {
    layerName,
    x,
    y,
    maxW,
    fontSize = 6,
    minSize = 4.5,
    fontLabel = "Inter",
    fill,
    fontWeight = "normal",
    textAlign = "left",
    originX = "left",
    originY = "top",
    lineHeight = 1.2,
    maxLines = 6,
    charSpacing = 0,
    angle = 0,
  }
) {
  if (!rawText) return null;
  if (SINGLE_WEIGHT_FONTS.includes(fontLabel)) fontWeight = "normal";
  let size = fontSize;
  const boxW = Math.max(12, maxW);
  const tObj = new fabric.Textbox(String(rawText).trim(), {
    id: makeId(),
    layerName,
    isAiLayer: true,
    left: x,
    top: y,
    width: boxW,
    originX,
    originY,
    fontFamily: resolveFontFamily(fontLabel),
    fontLabel,
    fontSize: size,
    fill,
    fontWeight,
    textAlign,
    lineHeight,
    charSpacing,
    angle,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  while ((tObj.textLines.length > maxLines || tObj.width > boxW + 1) && size > minSize) {
    size = Math.max(minSize, size - 0.5);
    tObj.set({ fontSize: size, width: boxW });
    tObj.initDimensions();
  }
  tObj.setCoords();
  canvas.add(tObj);
  return tObj;
}

// Fonts for this design: the front option's own pairing, unless the product
// needs Arabic fonts (then the plan's Arabic pairing always wins).
export async function resolveDesignFonts(ctx) {
  const planPairing = ctx?.plan?.fontPairing;
  const specPairing = ctx?.layoutSpec?.fontPairing;
  let key = null;
  if (ctx?.plan?.fontLock && FONT_PAIRINGS[planPairing]) key = planPairing;
  else if (specPairing && FONT_PAIRINGS[specPairing]) key = specPairing;
  if (!key) return ctx?.fonts || FONT_PAIRINGS.condensedModern;
  const pairing = FONT_PAIRINGS[key];
  await loadCanvasFonts(pairing);
  return pairing;
}
