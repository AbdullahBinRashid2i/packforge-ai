import { netLabel, stripQuotes } from "../packText";
import * as fabric from "fabric";
import {
  makeId,
  getLuminance,
  ensureContrast,
  hexToRgba,
  lightenHex,
  getPanelSafeRect,
  loadCanvasFonts,
  addCanvasLine,
  addPanelTextbox,
  addStyledWordmark,
} from "./helpers";
import { applyLightingFiltersToImage } from "./lighting";
import {
  makeCutoutShadow,
  createPanelCenterGlow,
  createPaperGrainLayer,
} from "../effects";
import { createPatternLayer } from "../patterns";
import { paletteForTone } from "../palettes";
import {
  addStarburstBadge,
  addRibbonBanner,
  addCornerFlourish,
  addDoubleBorderFrame,
  addDiamondDivider,
  addDottedLine,
  addSimpleIcon,
} from "../ornaments";
import { resolveDesignFonts } from "./helpers";
import { addFrontBackdrop, addContactShadow, loadHeroImage } from "./decor";
import { lightFrontPanel, finishFrontText } from "../sceneLighting";
import {
  drawPoster,
  drawBands,
  drawGiantCrop,
  drawSwoosh,
  drawScenic,
  drawFlatArt,
  drawSideStack,
  guardFrontText,
} from "./compositions";
import {
  drawLabelCard,
  drawHeroBleed,
  drawDarkEditorial,
  drawColorBlock,
} from "./frontPro";

// Helper to create a strict rectangular clip scoped to the front panel (never crosses fold lines)
function makePanelRectClip(panel) {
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

function makeExactPanelClip(panel) {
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

// Push a centered-origin object strictly below minTopY so multi-line wordmarks never collide with titles
function pushBelow(obj, minTopY) {
  if (!obj) return minTopY;
  const h = obj.height || 20;
  if (obj.top - h / 2 < minTopY) {
    obj.set("top", minTopY + h / 2);
    obj.setCoords();
  }
  return obj.top + h / 2;
}

// Helper to place hero product image or fallback emblem strictly inside a given slot
async function placeHeroOrIcon(
  canvas,
  {
    activeHeroUrl,
    productName,
    x,
    y,
    maxW,
    maxH,
    angle = 0,
    clipPath,
    palette,
    assets,
    rng,
    isLightBg,
    iconPool = ["cocoa", "wheat", "leaf", "star", "milk"],
  }
) {
  const safeRng = typeof rng === "function" ? rng : Math.random;
  if (activeHeroUrl) {
    const heroImg = await loadHeroImage(activeHeroUrl);
    const scale = Math.min(
      maxW / (heroImg.width || maxW),
      maxH / (heroImg.height || maxH)
    );
    heroImg.scale(scale);
    // Soft ground shadow so the product sits in the design
    addContactShadow(canvas, { palette }, {
      x,
      y: y + (heroImg.height || 0) * scale * 0.43,
      w: (heroImg.width || 0) * scale * 0.88,
      strength: isLightBg ? 0.28 : 0.48,
    });
    heroImg.set({
      id: makeId(),
      layerName: assets?.productDataUrl
        ? "User Product Photo"
        : `AI Product: ${productName}`,
      isAiLayer: true,
      isHeroProduct: true,
      left: x,
      top: y,
      originX: "center",
      originY: "center",
      angle,
      shadow: makeCutoutShadow(isLightBg, "strong"),
      clipPath,
      locked: false,
    });
    if (assets?.lighting) {
      applyLightingFiltersToImage(heroImg, assets.lighting);
    }
    canvas.add(heroImg);
    return heroImg;
  }

  const chosenIcon = iconPool[Math.floor(safeRng() * iconPool.length)];
  const iconColor = ensureContrast(
    palette.accent,
    palette.dominant,
    3.0,
    palette.cream,
    palette.ink
  );
  return addSimpleIcon(canvas, async () => clipPath, chosenIcon, {
    x,
    y,
    size: Math.min(48, Math.min(maxW, maxH) * 0.56),
    color: iconColor,
    angle,
  });
}

// Helper: shared dark/contrasting footer strip (tagline + net weight)
async function drawFrontFooter(
  canvas,
  clipFactory,
  { front, frontSafe, palette, fonts, plan, netWeight, ornamentSet, mirrored, isLightBg }
) {
  const { dominantDark, accent, cream, ink } = palette;
  const isMinimal = plan?.style === "Minimal";
  const footerH = front.h * 0.135;
  const footerY = front.cy + front.h / 2 - footerH / 2;
  const footerFadeH = Math.max(18, footerH * 0.58);
  const footerBandH = footerH + footerFadeH;

  const footerBandRect = new fabric.Rect({
    id: makeId(),
    layerName: "Front Footer Band",
    isAiLayer: true,
    isBackgroundBand: true,
    left: front.cx,
    top: front.cy + front.h / 2 - footerBandH / 2,
    originX: "center",
    originY: "center",
    width: front.w,
    height: footerBandH,
    fill: new fabric.Gradient({
      type: "linear",
      coords: { x1: 0, y1: 0, x2: 0, y2: footerBandH },
      colorStops: [
        { offset: 0, color: hexToRgba(dominantDark, 0) },
        { offset: 0.45, color: hexToRgba(dominantDark, 0.85) },
        { offset: 0.72, color: dominantDark },
        { offset: 1, color: dominantDark },
      ],
    }),
    clipPath: clipFactory ? await clipFactory() : makeExactPanelClip(front),
    locked: false,
  });
  canvas.add(footerBandRect);

  const footerTagColor = ensureContrast(cream, dominantDark, 4.5, "#FFFFFF", ink);
  const footerNetColor = ensureContrast(accent, dominantDark, 4.5, "#FFFFFF", ink);

  if (!isMinimal && ornamentSet === "playful" && plan?.tagline && frontSafe.w >= 110) {
    await addRibbonBanner(canvas, clipFactory, {
      x: frontSafe.cx,
      y: Math.min(frontSafe.bottom - 18, footerY - footerH * 0.18),
      w: Math.min(frontSafe.w * 0.72, 148),
      h: 19,
      text: plan.tagline,
      palette,
      fonts,
      angle: mirrored ? 2 : -2,
      isLightBg,
    });
  } else {
    await addPanelTextbox(canvas, clipFactory, plan?.tagline, {
      layerName: "Front: Tagline",
      x: frontSafe.cx,
      y: Math.min(frontSafe.bottom - 16, footerY - footerH * 0.14),
      maxW: frontSafe.w * 0.94,
      fontSize: Math.max(9, Math.round(frontSafe.w * 0.064)),
      fontLabel: fonts.body,
      fill: footerTagColor,
      maxLines: 2,
    });
  }

  await addPanelTextbox(canvas, clipFactory, String(netWeight).toUpperCase(), {
    layerName: "Front: Net Weight",
    x: frontSafe.cx,
    y: Math.min(frontSafe.bottom - 5, footerY + footerH * 0.24),
    maxW: frontSafe.w * 0.9,
    fontSize: Math.max(9, Math.round(frontSafe.w * 0.056)),
    fontLabel: "Poppins",
    fill: footerNetColor,
    fontWeight: "bold",
    charSpacing: 55,
    maxLines: 1,
  });
}

function getShortBadgeText(plan) {
  return String(plan?.badgeText || "FRESH")
    .split(/\s+/)
    .slice(0, 2)
    .join(" ");
}

function addHeroGlow(canvas, clipPath, { x, y, radius, accent, isLightBg }) {
  const glowMaxAlpha = isLightBg ? 0.16 : 0.28;
  const heroGlow = new fabric.Circle({
    id: makeId(),
    layerName: "Hero Glow",
    isAiLayer: true,
    isEffectLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    radius,
    fill: new fabric.Gradient({
      type: "radial",
      coords: {
        r1: 0,
        r2: radius,
        x1: radius,
        y1: radius,
        x2: radius,
        y2: radius,
      },
      colorStops: [
        { offset: 0, color: hexToRgba(accent, glowMaxAlpha) },
        { offset: 0.58, color: hexToRgba(accent, glowMaxAlpha * 0.3) },
        { offset: 1, color: hexToRgba(accent, 0) },
      ],
    }),
    clipPath,
    locked: false,
  });
  canvas.add(heroGlow);
}

// =========================================================================
// F1: HERO CENTER — Secondary brand on top, prominent product name, big centered hero
// =========================================================================
export async function drawHeroCenter(canvas, ctx) {
  const {
    panel: front,
    safe: frontSafe,
    palette,
    fonts: pairing,
    fixedFacts,
    plan,
    assets,
    layoutSpec,
    rng,
    clipFactory,
    boxRect,
  } = ctx;

  const safeRng = typeof rng === "function" ? rng : Math.random;
  const { dominant, accent, cream, ink } = palette;
  const brandName = stripQuotes(fixedFacts?.brandName || plan?.brandName) || "Craft Studio";
  const productName = stripQuotes(fixedFacts?.productName || plan?.productName) || "Artisan Box";
  const netWeight = netLabel(fixedFacts?.netWeight || plan?.netWeight, "250G");

  const isMinimal = plan?.style === "Minimal";
  const isLightBg = getLuminance(dominant) > 0.22;
  const frontTextColor = ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink);
  const isWide = front.w / (front.h || 1) >= 0.95;

  const ornamentSet = layoutSpec?.ornamentSet || "classic";
  const wordmarkStyle = layoutSpec?.wordmarkStyle || (isMinimal ? "boldOutline" : "foil");
  const wordmarkOrientation = layoutSpec?.wordmarkOrientation || "horizontal";
  const mirrored = Boolean(layoutSpec?.mirrored);

  const activeLogoUrl = assets?.logoDataUrl || assets?.logoUrl;
  const activeHeroUrl = assets?.productDataUrl || assets?.heroUrl;

  if (!isMinimal) {
    if (ornamentSet === "classic") {
      await addDoubleBorderFrame(canvas, clipFactory, { safe: frontSafe, palette });
    } else if (ornamentSet === "modern") {
      await addCornerFlourish(canvas, clipFactory, { safe: frontSafe, palette });
    }
  }

  // Wide box variant: left/right split (mirrored swaps columns)
  if (isWide) {
    const textColX = mirrored
      ? frontSafe.right - frontSafe.w * 0.26
      : frontSafe.left + frontSafe.w * 0.26;
    const heroColX = mirrored
      ? frontSafe.left + frontSafe.w * 0.25
      : frontSafe.right - frontSafe.w * 0.25;
    const textColW = frontSafe.w * 0.48;

    const wmObj = await addStyledWordmark(canvas, clipFactory, brandName, {
      layerName: `Brand: ${brandName}`,
      x: textColX,
      y: frontSafe.top + frontSafe.h * 0.16,
      maxW: textColW,
      maxH: frontSafe.h * 0.16,
      fontSize: Math.max(12, Math.round(frontSafe.h * 0.1)),
      fontLabel: pairing.brand,
      palette,
      style: plan?.style,
      wordmarkStyle,
      wordmarkOrientation: wordmarkOrientation === "vertical" ? "horizontal" : wordmarkOrientation,
    });
    const wmBottom = wmObj ? wmObj.top + (wmObj.height || 16) / 2 : frontSafe.top + 24;

    const titleY = Math.max(frontSafe.top + frontSafe.h * 0.42, wmBottom + 20);
    if (isMinimal) {
      const band = new fabric.Rect({
        id: makeId(),
        layerName: "Minimal Title Band",
        isAiLayer: true,
        isBackgroundBand: true,
        left: textColX,
        top: titleY,
        originX: "center",
        originY: "center",
        width: textColW + 10,
        height: 36,
        rx: 4,
        fill: accent,
        clipPath: clipFactory ? await clipFactory() : makeExactPanelClip(front),
        locked: false,
      });
      canvas.add(band);
    }

    const titleObj = await addPanelTextbox(canvas, clipFactory, productName, {
      layerName: `Title: ${productName}`,
      x: textColX,
      y: titleY,
      maxW: textColW,
      fontSize: Math.max(15, Math.round(frontSafe.h * 0.17)),
      fontLabel: pairing.title,
      fill: isMinimal ? ensureContrast(cream, accent, 4.5, "#FFFFFF", ink) : frontTextColor,
      fontWeight: "bold",
      maxLines: 2,
    });

    const glowR = Math.min(frontSafe.w * 0.24, frontSafe.h * 0.36);
    addHeroGlow(canvas, clipFactory ? await clipFactory() : makeExactPanelClip(front), {
      x: heroColX,
      y: frontSafe.cy - 6,
      radius: glowR,
      accent,
      isLightBg,
    });

    await placeHeroOrIcon(canvas, {
      activeHeroUrl,
      productName,
      x: heroColX,
      y: frontSafe.cy - 6,
      maxW: frontSafe.w * 0.44,
      maxH: frontSafe.h * 0.68,
      angle: Math.round(-7 + safeRng() * 14),
      clipPath: makePanelRectClip(front, boxRect),
      palette,
      assets,
      rng: safeRng,
      isLightBg,
    });

    if (!isMinimal) {
      await addStarburstBadge(canvas, clipFactory, {
        x: mirrored ? frontSafe.left + 20 : frontSafe.right - 20,
        y: frontSafe.top + 22,
        radius: 17,
        text: getShortBadgeText(plan),
        palette,
        fonts: pairing,
        angle: mirrored ? -12 : 12,
        isLightBg,
      });
    }

    const footY = titleObj ? Math.min(frontSafe.bottom - 14, titleObj.top + (titleObj.height || 24) / 2 + 24) : frontSafe.bottom - 18;
    await addPanelTextbox(canvas, clipFactory, `${plan?.tagline || ""} • ${netWeight}`.trim(), {
      layerName: "Front: Tagline",
      x: textColX,
      y: footY,
      maxW: textColW,
      fontSize: 9.5,
      fontLabel: pairing.body,
      fill: ensureContrast(accent, dominant, 4.5, "#FFFFFF", ink),
      fontWeight: "bold",
      maxLines: 2,
    });
    return;
  }

  // Tall box variant
  if (assets?.logoDataUrl && activeLogoUrl) {
    const logoImg = await fabric.FabricImage.fromURL(activeLogoUrl);
    const maxLogoW = Math.min(front.w * 0.2, front.h * 0.09);
    const lScale = Math.min(
      maxLogoW / (logoImg.width || maxLogoW),
      maxLogoW / (logoImg.height || maxLogoW)
    );
    logoImg.scale(lScale);
    logoImg.set({
      id: makeId(),
      layerName: "User Brand Logo",
      isAiLayer: true,
      left: front.cx,
      top: frontSafe.top + frontSafe.h * 0.05,
      originX: "center",
      originY: "center",
      shadow: makeCutoutShadow(isLightBg, "soft"),
      clipPath: clipFactory ? await clipFactory() : makeExactPanelClip(front),
      locked: false,
    });
    canvas.add(logoImg);
  }

  const isVerticalWm = wordmarkOrientation === "vertical";
  const contentShiftX = isVerticalWm ? (mirrored ? -frontSafe.w * 0.1 : frontSafe.w * 0.1) : 0;
  const contentCenterX = frontSafe.cx + contentShiftX;
  const contentMaxW = isVerticalWm ? frontSafe.w * 0.74 : frontSafe.w * 0.94;

  // Brand is secondary (smaller than Product Name)
  let brandBottomY = frontSafe.top + frontSafe.h * 0.12;
  if (isVerticalWm) {
    await addStyledWordmark(canvas, clipFactory, brandName, {
      layerName: `Brand: ${brandName}`,
      x: mirrored ? frontSafe.right - 12 : frontSafe.left + 12,
      y: frontSafe.top + frontSafe.h * 0.5,
      maxW: frontSafe.h * 0.42,
      maxH: 26,
      fontSize: Math.max(12, Math.round(frontSafe.w * 0.1)),
      fontLabel: pairing.brand,
      palette,
      style: plan?.style,
      wordmarkStyle,
      wordmarkOrientation: "vertical",
    });
    brandBottomY = frontSafe.top + frontSafe.h * (assets?.logoDataUrl ? 0.12 : 0.04);
  } else {
    const wmObj = await addStyledWordmark(canvas, clipFactory, brandName, {
      layerName: `Brand: ${brandName}`,
      x: frontSafe.cx,
      y: frontSafe.top + frontSafe.h * (assets?.logoDataUrl ? 0.15 : 0.095),
      maxW: frontSafe.w * 0.86,
      maxH: wordmarkOrientation === "stacked" ? frontSafe.h * 0.17 : frontSafe.h * 0.1,
      fontSize: Math.max(12, Math.round(frontSafe.w * 0.115)),
      fontLabel: pairing.brand,
      palette,
      style: plan?.style,
      wordmarkStyle,
      wordmarkOrientation,
    });
    if (wmObj) {
      const targetTop = frontSafe.top + (assets?.logoDataUrl ? frontSafe.h * 0.11 : 4);
      const halfH = (wmObj.height || 18) / 2;
      wmObj.set("top", Math.max(wmObj.top, targetTop + halfH));
      wmObj.setCoords();
      brandBottomY = wmObj.top + halfH;
    }
  }

  // Prominent Product Name (strictly larger & strictly below Brand)
  const titleBandPad = isMinimal ? 12 : 4;
  const titleY = Math.max(
    frontSafe.top + frontSafe.h * 0.22,
    brandBottomY + Math.max(12, frontSafe.h * 0.035) + titleBandPad
  );

  let minimalBand = null;
  if (isMinimal) {
    minimalBand = new fabric.Rect({
      id: makeId(),
      layerName: "Minimal Title Band",
      isAiLayer: true,
      isBackgroundBand: true,
      left: isVerticalWm ? contentCenterX : front.cx,
      top: titleY,
      originX: "center",
      originY: "center",
      width: isVerticalWm ? contentMaxW + 8 : front.w,
      height: 30,
      rx: isVerticalWm ? 4 : 0,
      fill: accent,
      clipPath: clipFactory ? await clipFactory() : makeExactPanelClip(front),
      locked: false,
    });
    canvas.add(minimalBand);
  }

  const titleColor = isMinimal
    ? ensureContrast(cream, accent, 4.5, "#FFFFFF", ink)
    : frontTextColor;

  const titleObj = await addPanelTextbox(canvas, clipFactory, productName, {
    layerName: `Title: ${productName}`,
    x: contentCenterX,
    y: titleY,
    maxW: contentMaxW * 0.92,
    fontSize: Math.max(16, Math.round(frontSafe.w * 0.155)),
    fontLabel: pairing.title,
    fill: titleColor,
    fontWeight: "bold",
    charSpacing: 30,
    lineHeight: 1.04,
    maxLines: 2,
  });

  const titleBottom = pushBelow(
    titleObj,
    brandBottomY + Math.max(10, frontSafe.h * 0.032) + (isMinimal ? 6 : 0)
  );
  if (minimalBand && titleObj) {
    minimalBand.set({
      top: titleObj.top,
      height: Math.max(26, (titleObj.height || 20) + 12),
    });
    minimalBand.setCoords();
  }
  if (!isMinimal) {
    if (ornamentSet === "classic") {
      await addDiamondDivider(canvas, clipFactory, {
        x: contentCenterX,
        y: titleBottom + 7,
        w: Math.min(contentMaxW * 0.7, 108),
        palette,
      });
    } else if (ornamentSet === "modern") {
      await addDottedLine(canvas, clipFactory, {
        x: contentCenterX,
        y: titleBottom + 7,
        w: Math.min(contentMaxW * 0.64, 96),
        palette,
      });
    } else {
      const half = Math.min(contentMaxW * 0.34, 48);
      await addCanvasLine(canvas, clipFactory, {
        layerName: "Title Divider",
        x1: contentCenterX - half,
        y1: titleBottom + 7,
        x2: contentCenterX + half,
        y2: titleBottom + 7,
        stroke: accent,
        strokeWidth: 1.8,
      });
    }
  }

  const footerTopY = front.cy + front.h / 2 - front.h * 0.135;
  const heroSlotTop = titleBottom + Math.max(12, front.h * 0.032);
  const heroSlotBottom = footerTopY - Math.max(8, front.h * 0.025);
  const availHeroH = Math.max(42, heroSlotBottom - heroSlotTop);
  const heroCenterY = heroSlotTop + availHeroH / 2;

  addHeroGlow(canvas, clipFactory ? await clipFactory() : makeExactPanelClip(front), {
    x: contentCenterX,
    y: heroCenterY,
    radius: Math.min(front.w * 0.42, availHeroH * 0.56),
    accent,
    isLightBg,
  });

  await placeHeroOrIcon(canvas, {
    activeHeroUrl,
    productName,
    x: contentCenterX,
    y: heroCenterY,
    maxW: isVerticalWm ? front.w * 0.66 : front.w * 0.82,
    maxH: availHeroH,
    angle: Math.round(-7 + safeRng() * 14),
    clipPath: makePanelRectClip(front, boxRect),
    palette,
    assets,
    rng: safeRng,
    isLightBg,
  });

  if (!isMinimal && availHeroH > 50 && frontSafe.w >= 105) {
    const badgeR = Math.max(14, Math.min(19, Math.round(frontSafe.w * 0.092)));
    await addStarburstBadge(canvas, clipFactory, {
      x: mirrored ? frontSafe.left + badgeR + 6 : frontSafe.right - badgeR - 6,
      y: Math.min(heroSlotBottom - badgeR - 4, heroSlotTop + badgeR + 4),
      radius: badgeR,
      text: getShortBadgeText(plan),
      palette,
      fonts: pairing,
      angle: mirrored ? 11 : -12,
      isLightBg,
    });
  }

  await drawFrontFooter(canvas, clipFactory, {
    front,
    frontSafe,
    palette,
    fonts: pairing,
    plan,
    netWeight,
    ornamentSet,
    mirrored,
    isLightBg,
  });
}

// =========================================================================
// F2: DIAGONAL SPLIT — Diagonal band (-12 deg), wordmark on dark, hero straddles split
// =========================================================================
export async function drawDiagonalSplit(canvas, ctx) {
  const {
    panel: front,
    safe: frontSafe,
    palette,
    fonts: pairing,
    fixedFacts,
    plan,
    assets,
    layoutSpec,
    rng,
    clipFactory,
    boxRect,
  } = ctx;

  const safeRng = typeof rng === "function" ? rng : Math.random;
  const { dominant, dominantDark, accent, cream, ink } = palette;
  const brandName = stripQuotes(fixedFacts?.brandName || plan?.brandName) || "Craft Studio";
  const productName = stripQuotes(fixedFacts?.productName || plan?.productName) || "Artisan Box";
  const netWeight = netLabel(fixedFacts?.netWeight || plan?.netWeight, "250G");

  const isLightBg = getLuminance(dominant) > 0.22;
  const wordmarkStyle = layoutSpec?.wordmarkStyle || "boldOutline";
  const ornamentSet = layoutSpec?.ornamentSet || "modern";
  const mirrored = Boolean(layoutSpec?.mirrored);
  const splitAngle = mirrored ? 12 : -12;

  const activeHeroUrl = assets?.productDataUrl || assets?.heroUrl;
  const isWide = front.w / (front.h || 1) >= 0.95;

  const panelClip = makeExactPanelClip(front);

  if (isWide) {
    // Wide variant: dark diagonal slab on one half
    const slabW = front.w * 0.72;
    const slabX = mirrored ? front.cx + front.w * 0.26 : front.cx - front.w * 0.26;
    const darkSlab = new fabric.Rect({
      id: makeId(),
      layerName: "Diagonal Dark Band",
      isAiLayer: true,
      isBackgroundBand: true,
      left: slabX,
      top: front.cy,
      originX: "center",
      originY: "center",
      width: slabW,
      height: front.h * 1.6,
      angle: splitAngle,
      fill: dominantDark,
      clipPath: panelClip,
      locked: false,
    });
    const stripeEdge = new fabric.Rect({
      id: makeId(),
      layerName: "Diagonal Accent Edge",
      isAiLayer: true,
      isBackgroundBand: true,
      left: mirrored ? front.cx - front.w * 0.08 : front.cx + front.w * 0.08,
      top: front.cy,
      originX: "center",
      originY: "center",
      width: 5,
      height: front.h * 1.6,
      angle: splitAngle,
      fill: accent,
      clipPath: panelClip,
      locked: false,
    });
    canvas.add(darkSlab, stripeEdge);

    const textColX = mirrored
      ? frontSafe.right - frontSafe.w * 0.24
      : frontSafe.left + frontSafe.w * 0.24;
    const heroColX = mirrored
      ? frontSafe.left + frontSafe.w * 0.26
      : frontSafe.right - frontSafe.w * 0.26;
    const textW = frontSafe.w * 0.45;

    const wmObj = await addStyledWordmark(canvas, clipFactory, brandName, {
      layerName: `Brand: ${brandName}`,
      x: textColX,
      y: frontSafe.top + frontSafe.h * 0.16,
      maxW: textW,
      maxH: frontSafe.h * 0.16,
      fontSize: Math.max(11, Math.round(frontSafe.h * 0.095)),
      fontLabel: pairing.brand,
      palette: { ...palette, dominant: dominantDark },
      style: plan?.style,
      wordmarkStyle,
      wordmarkOrientation: "horizontal",
    });

    const titleY = Math.max(
      frontSafe.top + frontSafe.h * 0.44,
      (wmObj ? wmObj.top + (wmObj.height || 16) / 2 : frontSafe.top + 22) + 22
    );
    await addPanelTextbox(canvas, clipFactory, productName, {
      layerName: `Title: ${productName}`,
      x: textColX,
      y: titleY,
      maxW: textW,
      fontSize: Math.max(15, Math.round(frontSafe.h * 0.165)),
      fontLabel: pairing.title,
      fill: ensureContrast(cream, dominantDark, 4.5, "#FFFFFF", ink),
      fontWeight: "bold",
      maxLines: 2,
    });

    await placeHeroOrIcon(canvas, {
      activeHeroUrl,
      productName,
      x: heroColX,
      y: frontSafe.cy,
      maxW: frontSafe.w * 0.46,
      maxH: frontSafe.h * 0.72,
      angle: mirrored ? -7 : 7,
      clipPath: makePanelRectClip(front, boxRect),
      palette,
      assets,
      rng: safeRng,
      isLightBg,
    });

    await addStarburstBadge(canvas, clipFactory, {
      x: mirrored ? frontSafe.left + 20 : frontSafe.right - 20,
      y: frontSafe.top + 20,
      radius: 17,
      text: getShortBadgeText(plan),
      palette,
      fonts: pairing,
      angle: mirrored ? -15 : 15,
      isLightBg,
    });

    await addPanelTextbox(canvas, clipFactory, `${plan?.tagline || ""} • ${netWeight}`, {
      layerName: "Front: Net Weight",
      x: textColX,
      y: frontSafe.bottom - 10,
      maxW: textW,
      fontSize: 9,
      fontLabel: pairing.body,
      fill: ensureContrast(accent, dominantDark, 4.5, "#FFFFFF", ink),
      fontWeight: "bold",
      maxLines: 1,
    });
    return;
  }

  // Tall variant: diagonal dark header band + accent slash edge + hero bridging across the split
  const darkBand = new fabric.Rect({
    id: makeId(),
    layerName: "Diagonal Dark Band",
    isAiLayer: true,
    isBackgroundBand: true,
    left: front.cx,
    top: front.cy - front.h * 0.25,
    originX: "center",
    originY: "center",
    width: front.w * 1.5,
    height: front.h * 0.66,
    angle: splitAngle,
    fill: dominantDark,
    clipPath: panelClip,
    locked: false,
  });

  const accentSlash = new fabric.Rect({
    id: makeId(),
    layerName: "Diagonal Accent Slash",
    isAiLayer: true,
    isBackgroundBand: true,
    left: front.cx,
    top: front.cy + front.h * 0.08,
    originX: "center",
    originY: "center",
    width: front.w * 1.5,
    height: 7,
    angle: splitAngle,
    fill: accent,
    clipPath: panelClip,
    locked: false,
  });
  canvas.add(darkBand, accentSlash);

  // Secondary wordmark placed cleanly on dark part
  const wmObj = await addStyledWordmark(canvas, clipFactory, brandName, {
    layerName: `Brand: ${brandName}`,
    x: frontSafe.cx,
    y: frontSafe.top + frontSafe.h * 0.085,
    maxW: frontSafe.w * 0.88,
    maxH: frontSafe.h * 0.11,
    fontSize: Math.max(12, Math.round(frontSafe.w * 0.11)),
    fontLabel: pairing.brand,
    palette: { ...palette, dominant: dominantDark },
    style: plan?.style,
    wordmarkStyle,
    wordmarkOrientation:
      layoutSpec?.wordmarkOrientation === "vertical"
        ? "horizontal"
        : layoutSpec?.wordmarkOrientation || "horizontal",
  });
  if (wmObj) {
    const h = wmObj.height || 16;
    wmObj.set("top", Math.max(wmObj.top, frontSafe.top + 4 + h / 2));
    wmObj.setCoords();
  }
  const wmBottom = wmObj ? wmObj.top + (wmObj.height || 16) / 2 : frontSafe.top + 22;

  // Prominent Product Name strictly below Brand inside the dark zone
  const titleObj = await addPanelTextbox(canvas, clipFactory, productName, {
    layerName: `Title: ${productName}`,
    x: frontSafe.cx,
    y: wmBottom + 24,
    maxW: frontSafe.w * 0.92,
    fontSize: Math.max(16, Math.round(frontSafe.w * 0.155)),
    fontLabel: pairing.title,
    fill: ensureContrast(cream, dominantDark, 4.5, "#FFFFFF", ink),
    fontWeight: "bold",
    lineHeight: 1.03,
    maxLines: 2,
  });

  const titleBottom = pushBelow(titleObj, wmBottom + 10);
  const footerTopY = front.cy + front.h / 2 - front.h * 0.135;
  const heroSlotTop = Math.max(titleBottom + 10, front.cy - front.h * 0.04);
  const heroSlotBottom = footerTopY - 8;
  const availH = Math.max(46, heroSlotBottom - heroSlotTop);
  const heroY = heroSlotTop + availH / 2;

  addHeroGlow(canvas, clipFactory ? await clipFactory() : panelClip, {
    x: frontSafe.cx,
    y: heroY,
    radius: Math.min(front.w * 0.42, availH * 0.56),
    accent,
    isLightBg,
  });

  // Hero placed over the diagonal split seam with opposite tilt angle
  await placeHeroOrIcon(canvas, {
    activeHeroUrl,
    productName,
    x: frontSafe.cx + (mirrored ? -frontSafe.w * 0.04 : frontSafe.w * 0.04),
    y: heroY,
    maxW: front.w * 0.84,
    maxH: availH,
    angle: mirrored ? -7 : 7,
    clipPath: makePanelRectClip(front, boxRect),
    palette,
    assets,
    rng: safeRng,
    isLightBg,
  });

  // 3rd angle: tilted starburst seal badge on upper opposite corner of the split
  if (availH > 46 && frontSafe.w >= 100) {
    const badgeR = Math.max(14, Math.min(19, Math.round(frontSafe.w * 0.09)));
    await addStarburstBadge(canvas, clipFactory, {
      x: mirrored ? frontSafe.left + badgeR + 6 : frontSafe.right - badgeR - 6,
      y: heroY - availH * 0.25,
      radius: badgeR,
      text: getShortBadgeText(plan),
      palette,
      fonts: pairing,
      angle: mirrored ? -16 : 16,
      isLightBg,
    });
  }

  await drawFrontFooter(canvas, clipFactory, {
    front,
    frontSafe,
    palette,
    fonts: pairing,
    plan,
    netWeight,
    ornamentSet,
    mirrored,
    isLightBg,
  });
}

// =========================================================================
// F3: BIG TYPE — Giant stacked title filling ~55% of panel, corner-cropped hero, tilted starburst
// =========================================================================
export async function drawBigType(canvas, ctx) {
  const {
    panel: front,
    safe: frontSafe,
    palette,
    fonts: pairing,
    fixedFacts,
    plan,
    assets,
    layoutSpec,
    rng,
    clipFactory,
    boxRect,
  } = ctx;

  const safeRng = typeof rng === "function" ? rng : Math.random;
  const { dominant, dominantDark, accent, cream, ink } = palette;
  const brandName = stripQuotes(fixedFacts?.brandName || plan?.brandName) || "Craft Studio";
  const productName = stripQuotes(fixedFacts?.productName || plan?.productName) || "Artisan Box";
  const netWeight = netLabel(fixedFacts?.netWeight || plan?.netWeight, "250G");

  const isLightBg = getLuminance(dominant) > 0.22;
  const wordmarkStyle = layoutSpec?.wordmarkStyle || "boldOutline";
  const mirrored = Boolean(layoutSpec?.mirrored);
  const align = mirrored ? "right" : "left";
  const textX = mirrored ? frontSafe.right : frontSafe.left;

  const activeHeroUrl = assets?.productDataUrl || assets?.heroUrl;
  const isWide = front.w / (front.h || 1) >= 0.95;

  await addCornerFlourish(canvas, clipFactory, { safe: frontSafe, palette });

  // Secondary brand tag compactly at top (contrast-safe solid fill so never washed out)
  const brandFill = ensureContrast(
    isLightBg ? ink : accent,
    dominant,
    4.5,
    "#FFFFFF",
    ink
  );
  const wmObj = await addPanelTextbox(canvas, clipFactory, brandName.toUpperCase(), {
    layerName: `Brand: ${brandName}`,
    x: textX,
    y: frontSafe.top + 10,
    maxW: frontSafe.w * 0.72,
    fontSize: Math.max(9.5, Math.round(frontSafe.w * 0.068)),
    fontLabel: pairing.brand,
    fill: brandFill,
    fontWeight: "bold",
    originX: align,
    textAlign: align,
    charSpacing: 55,
    maxLines: 1,
  });
  const wmBottom = wmObj ? wmObj.top + (wmObj.height || 12) / 2 : frontSafe.top + 16;

  // Giant stacked Product Name (~55% of the panel area/height)
  const words = String(productName).trim().split(/\s+/).filter(Boolean);
  const stackedTitle =
    words.length >= 2 ? words.slice(0, 3).join("\n") : productName;

  const giantColor = ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink);
  const giantMaxW = isWide ? frontSafe.w * 0.64 : frontSafe.w * 0.94;
  const giantFontSize = isWide
    ? Math.max(22, Math.round(frontSafe.h * 0.24))
    : Math.max(24, Math.round(frontSafe.w * 0.21));

  const titleObj = await addPanelTextbox(canvas, clipFactory, stackedTitle.toUpperCase(), {
    layerName: `Title: ${productName}`,
    x: textX,
    y: wmBottom + (isWide ? frontSafe.h * 0.28 : frontSafe.h * 0.22),
    maxW: giantMaxW,
    fontSize: giantFontSize,
    fontLabel: pairing.title,
    fill: giantColor,
    fontWeight: "bold",
    originX: align,
    textAlign: align,
    lineHeight: 0.94,
    maxLines: Math.max(3, Math.min(4, words.length + 1)),
    shadow:
      wordmarkStyle === "boldOutline"
        ? new fabric.Shadow({ color: "rgba(0,0,0,0.32)", blur: 0, offsetX: 2, offsetY: 2.5 })
        : makeCutoutShadow(isLightBg, "soft"),
    stroke: wordmarkStyle === "boldOutline" ? (isLightBg ? cream : dominantDark) : null,
    strokeWidth: wordmarkStyle === "boldOutline" ? 2 : 0,
  });

  if (titleObj) {
    const th = titleObj.height || 40;
    const minTop = wmBottom + 10;
    if (titleObj.top - th / 2 < minTop) {
      titleObj.set("top", minTop + th / 2);
      titleObj.setCoords();
    }
  }

  const titleBottom = titleObj ? titleObj.top + (titleObj.height || 50) / 2 : frontSafe.cy;

  // Cropped Hero tucked in opposite bottom corner (strictly panel-clipped so it never crosses folds)
  const heroCornerX = mirrored
    ? front.cx - front.w * 0.2
    : front.cx + front.w * 0.2;
  const heroCornerY = front.cy + front.h * (isWide ? 0.14 : 0.22);

  addHeroGlow(canvas, clipFactory ? await clipFactory() : makeExactPanelClip(front), {
    x: heroCornerX,
    y: heroCornerY,
    radius: Math.min(front.w, front.h) * 0.34,
    accent,
    isLightBg,
  });

  await placeHeroOrIcon(canvas, {
    activeHeroUrl,
    productName,
    x: heroCornerX,
    y: heroCornerY,
    maxW: front.w * (isWide ? 0.56 : 0.72),
    maxH: front.h * (isWide ? 0.78 : 0.44),
    angle: mirrored ? -11 : 11,
    clipPath: makePanelRectClip(front, boxRect),
    palette,
    assets,
    rng: safeRng,
    isLightBg,
  });

  // Tilted Starburst Badge (2nd distinct angle)
  const badgeR = Math.max(15, Math.min(22, Math.round(frontSafe.w * 0.105)));
  await addStarburstBadge(canvas, clipFactory, {
    x: mirrored ? frontSafe.left + badgeR + 6 : frontSafe.right - badgeR - 6,
    y: Math.min(frontSafe.bottom - badgeR - 36, Math.max(frontSafe.top + 38, titleBottom + 6)),
    radius: badgeR,
    text: getShortBadgeText(plan),
    palette,
    fonts: pairing,
    angle: mirrored ? 14 : -14,
    isLightBg,
  });

  // Angled accent divider (3rd distinct angle) + bottom left/right metadata inside safe rect
  const metaX = mirrored ? frontSafe.right : frontSafe.left;
  await addCanvasLine(canvas, clipFactory, {
    layerName: "BigType Accent Rule",
    x1: mirrored ? frontSafe.right - frontSafe.w * 0.38 : frontSafe.left,
    y1: frontSafe.bottom - 34,
    x2: mirrored ? frontSafe.right : frontSafe.left + frontSafe.w * 0.38,
    y2: frontSafe.bottom - 34,
    stroke: accent,
    strokeWidth: 2,
  });

  await addPanelTextbox(canvas, clipFactory, plan?.tagline, {
    layerName: "Front: Tagline",
    x: metaX,
    y: frontSafe.bottom - 22,
    maxW: frontSafe.w * 0.8,
    fontSize: 9.5,
    fontLabel: pairing.body,
    fill: ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink),
    originX: align,
    textAlign: align,
    maxLines: 1,
  });

  await addPanelTextbox(canvas, clipFactory, String(netWeight).toUpperCase(), {
    layerName: "Front: Net Weight",
    x: metaX,
    y: frontSafe.bottom - 8,
    maxW: frontSafe.w * 0.52,
    fontSize: 9.5,
    fontLabel: "Poppins",
    fill: brandFill,
    fontWeight: "bold",
    originX: align,
    textAlign: align,
    charSpacing: 45,
    maxLines: 1,
  });
}

// =========================================================================
// F4: ARCH WINDOW — Rounded-top lighter arch frame holding hero; pattern outside; type below/beside
// =========================================================================
export async function drawArchWindow(canvas, ctx) {
  const {
    panel: front,
    safe: frontSafe,
    palette,
    fonts: pairing,
    fixedFacts,
    plan,
    assets,
    layoutSpec,
    rng,
    clipFactory,
    boxRect,
  } = ctx;

  const safeRng = typeof rng === "function" ? rng : Math.random;
  const { dominant, dominantDark, accent, cream, ink } = palette;
  const brandName = stripQuotes(fixedFacts?.brandName || plan?.brandName) || "Craft Studio";
  const productName = stripQuotes(fixedFacts?.productName || plan?.productName) || "Artisan Box";
  const netWeight = netLabel(fixedFacts?.netWeight || plan?.netWeight, "250G");

  const isLightBg = getLuminance(dominant) > 0.25;
  const wordmarkStyle = layoutSpec?.wordmarkStyle || "foil";
  const mirrored = Boolean(layoutSpec?.mirrored);
  const activeHeroUrl = assets?.productDataUrl || assets?.heroUrl;
  const isWide = front.w / (front.h || 1) >= 0.95;

  const archFill = isLightBg
    ? lightenHex(dominant, 0.45)
    : lightenHex(dominant, 0.24);

  const archW = isWide ? frontSafe.w * 0.44 : frontSafe.w * 0.84;
  const archH = isWide ? frontSafe.h * 0.9 : frontSafe.h * 0.52;
  const archX = isWide
    ? mirrored
      ? frontSafe.right - archW / 2
      : frontSafe.left + archW / 2
    : frontSafe.cx;
  const archY = isWide ? frontSafe.cy : frontSafe.top + archH / 2 + 4;

  const archR = archW / 2;
  const halfH = archH / 2;
  const archPathD = `M ${(-archR).toFixed(1)} ${halfH.toFixed(1)} L ${(-archR).toFixed(1)} ${(-halfH + archR).toFixed(1)} A ${archR.toFixed(1)} ${archR.toFixed(1)} 0 0 1 ${archR.toFixed(1)} ${(-halfH + archR).toFixed(1)} L ${archR.toFixed(1)} ${halfH.toFixed(1)} Z`;

  const archFrame = new fabric.Path(archPathD, {
    id: makeId(),
    layerName: "Arch Window Frame",
    isAiLayer: true,
    isBackgroundBand: true,
    left: archX,
    top: archY,
    originX: "center",
    originY: "center",
    fill: archFill,
    stroke: accent,
    strokeWidth: 2,
    shadow: makeCutoutShadow(isLightBg, "soft"),
    clipPath: clipFactory ? await clipFactory() : makeExactPanelClip(front),
    locked: false,
  });
  canvas.add(archFrame);

  // Subtle arch clip for hero inside the window
  const heroArchClip = new fabric.Path(archPathD, {
    left: archX,
    top: archY,
    originX: "center",
    originY: "center",
    absolutePositioned: true,
  });

  await placeHeroOrIcon(canvas, {
    activeHeroUrl,
    productName,
    x: archX,
    y: archY + archH * 0.04,
    maxW: archW * 0.88,
    maxH: archH * 0.84,
    angle: Math.round(-6 + safeRng() * 12),
    clipPath: heroArchClip,
    palette: { ...palette, dominant: archFill },
    assets,
    rng: safeRng,
    isLightBg: true,
  });

  // Tilted Starburst Seal on arch shoulder (angle #2)
  if (frontSafe.w >= 100) {
    const badgeR = Math.max(13, Math.min(18, Math.round(frontSafe.w * 0.088)));
    await addStarburstBadge(canvas, clipFactory, {
      x: mirrored ? archX - archW * 0.42 : archX + archW * 0.42,
      y: archY - archH * 0.32,
      radius: badgeR,
      text: getShortBadgeText(plan),
      palette,
      fonts: pairing,
      angle: mirrored ? -12 : 12,
      isLightBg,
    });
  }

  // Wordmark + Product Name placed below arch (tall) or beside arch (wide)
  const textX = isWide
    ? mirrored
      ? frontSafe.left + frontSafe.w * 0.25
      : frontSafe.right - frontSafe.w * 0.25
    : frontSafe.cx;
  const textMaxW = isWide ? frontSafe.w * 0.48 : frontSafe.w * 0.94;
  const textStartY = isWide ? frontSafe.top + frontSafe.h * 0.22 : archY + archH / 2 + 20;

  const frontTextColor = ensureContrast(cream, dominant, 4.5, "#FFFFFF", ink);

  // Prominent Product Name first
  const titleObj = await addPanelTextbox(canvas, clipFactory, productName, {
    layerName: `Title: ${productName}`,
    x: textX,
    y: textStartY,
    maxW: textMaxW,
    fontSize: Math.max(15, Math.round((isWide ? frontSafe.h : frontSafe.w) * 0.148)),
    fontLabel: pairing.title,
    fill: frontTextColor,
    fontWeight: "bold",
    lineHeight: 1.04,
    maxLines: 2,
  });

  if (titleObj && !isWide) {
    const th = titleObj.height || 20;
    titleObj.set("top", archY + archH / 2 + 12 + th / 2);
    titleObj.setCoords();
  }

  const titleBottom = titleObj
    ? titleObj.top + (titleObj.height || 20) / 2
    : textStartY + 18;

  // Secondary Brand wordmark below product title
  await addStyledWordmark(canvas, clipFactory, brandName, {
    layerName: `Brand: ${brandName}`,
    x: textX,
    y: Math.min(frontSafe.bottom - 38, titleBottom + 16),
    maxW: textMaxW * 0.86,
    maxH: 32,
    fontSize: Math.max(11, Math.round(frontSafe.w * 0.105)),
    fontLabel: pairing.brand,
    palette,
    style: plan?.style,
    wordmarkStyle,
    wordmarkOrientation: "horizontal",
  });

  if (isWide) {
    await addPanelTextbox(canvas, clipFactory, `${plan?.tagline || ""} • ${netWeight}`, {
      layerName: "Front: Net Weight",
      x: textX,
      y: frontSafe.bottom - 14,
      maxW: textMaxW,
      fontSize: 9,
      fontLabel: pairing.body,
      fill: ensureContrast(accent, dominant, 4.5, "#FFFFFF", ink),
      fontWeight: "bold",
      maxLines: 1,
    });
  } else {
    await drawFrontFooter(canvas, clipFactory, {
      front,
      frontSafe,
      palette,
      fonts: pairing,
      plan,
      netWeight,
      ornamentSet: layoutSpec?.ornamentSet || "classic",
      mirrored,
      isLightBg,
    });
  }

  // Keep clip reference used cleanly even on tall boxes
  void boxRect;
  void dominantDark;
}

// Every front gets: the fonts of its option (or Arabic fonts), then the
// style's background treatment (theme pattern, giant motif, waves, blobs...)
function withDesign(drawFn, { ownBackdrop = false, noBackdrop = false } = {}) {
  return async (canvas, ctx) => {
    const fonts = await resolveDesignFonts(ctx);
    const next = { ...ctx, fonts };
    const startIndex = canvas.getObjects().length;
    if (noBackdrop) {
      // the composition paints its own full background
    } else if (ownBackdrop) {
      addFrontBackdrop(canvas, { ...next, layoutSpec: { ...(ctx.layoutSpec || {}), backdrop: "pattern" } });
    } else {
      addFrontBackdrop(canvas, next);
    }
    // compositions paint their own background first: the light goes just above it
    const washIndex = noBackdrop ? startIndex + 1 : canvas.getObjects().length;
    const result = await drawFn(canvas, next);
    // Light the scene: light wash, glow behind the product, matching shadows
    try {
      lightFrontPanel(canvas, next, { startIndex, washIndex });
      finishFrontText(canvas, next, { startIndex });
      guardFrontText(canvas, next, startIndex);
    } catch (e) {
      console.warn("lighting skipped", e);
    }
    return result;
  };
}

export const FRONT_REGISTRY = {
  heroCenter: withDesign(drawHeroCenter),
  diagonalSplit: withDesign(drawDiagonalSplit),
  bigType: withDesign(drawBigType),
  archWindow: withDesign(drawArchWindow),
  labelCard: withDesign(drawLabelCard),
  heroBleed: withDesign(drawHeroBleed),
  darkEditorial: withDesign(drawDarkEditorial),
  colorBlock: withDesign(drawColorBlock, { ownBackdrop: true }),
  poster: withDesign(drawPoster, { noBackdrop: true }),
  bands: withDesign(drawBands, { noBackdrop: true }),
  giantCrop: withDesign(drawGiantCrop, { noBackdrop: true }),
  swoosh: withDesign(drawSwoosh, { noBackdrop: true }),
  scenic: withDesign(drawScenic, { noBackdrop: true }),
  flatArt: withDesign(drawFlatArt, { noBackdrop: true }),
  sideStack: withDesign(drawSideStack, { noBackdrop: true }),
};

// Fabric draws most layers through its own helper canvases first (object
// cache, clip path, image filter) and then copies them onto the preview.
// Chrome keeps big helper canvases on the graphics card; on some GPUs the
// copy back returns garbage tiles: that was the pink pixel mosaic on the
// first "Choose your front" option. While a preview is drawn, every canvas
// Fabric makes is a CPU canvas (willReadFrequently), so there is no copy back.
let cpuDepth = 0;
let gpuEnv = null;
export async function withCpuCanvases(run) {
  if (typeof document === "undefined") return run();
  if (cpuDepth++ === 0) {
    gpuEnv = fabric.getEnv();
    const doc = gpuEnv.document;
    const cpuDoc = new Proxy(doc, {
      get(target, key) {
        if (key === "createElement") {
          return (tag, options) => {
            const el = target.createElement(tag, options);
            if (String(tag).toLowerCase() === "canvas") el.getContext("2d", { willReadFrequently: true });
            return el;
          };
        }
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    fabric.setEnv({ ...gpuEnv, document: cpuDoc });
  }
  try {
    return await run();
  } finally {
    if (--cpuDepth === 0) fabric.setEnv(gpuEnv);
  }
}

// Render ONLY the front panel on an offscreen StaticCanvas (used by Choose Your Front & /dev/variety)
export function renderFrontOnly(options) {
  const palette = paletteForTone(options.palette, options.layoutSpec?.tone);
  return withCpuCanvases(() => drawFrontOnly({ ...options, palette }));
}

async function drawFrontOnly({
  width = 240,
  height = 360,
  palette,
  fonts,
  fixedFacts = null,
  plan,
  assets = {},
  layoutSpec,
  rng,
  showTexture = true,
}) {
  if (typeof document === "undefined") return null;

  await loadCanvasFonts(fonts);

  // Lock 2D context to CPU software mode so Chromium never returns corrupted GPU tiles on batch #1
  const canvasEl = document.createElement("canvas");
  canvasEl.width = width;
  canvasEl.height = height;
  canvasEl.getContext("2d", { willReadFrequently: true });

  const staticCanvas = new fabric.StaticCanvas(canvasEl, {
    width,
    height,
    backgroundColor: palette.dominant,
    enableRetinaScaling: false,
  });

  try {
    const baseRadius = Math.max(width, height) * 0.65;
    const bgGrad = new fabric.Rect({
      left: width / 2,
      top: height / 2,
      originX: "center",
      originY: "center",
      width: width + 2,
      height: height + 2,
      fill: new fabric.Gradient({
        type: "radial",
        coords: {
          r1: 0,
          r2: baseRadius,
          x1: (width + 2) / 2,
          y1: (height + 2) / 2,
          x2: (width + 2) / 2,
          y2: (height + 2) / 2,
        },
        colorStops: [
          { offset: 0, color: palette.dominantLight },
          { offset: 0.55, color: palette.dominant },
          { offset: 1, color: palette.dominantDark },
        ],
      }),
    });
    staticCanvas.add(bgGrad);

    const panel = { cx: width / 2, cy: height / 2, w: width, h: height };
    const safe = getPanelSafeRect(panel, Math.max(8, Math.round(Math.min(width, height) * 0.05)));

    const glowLayer = createPanelCenterGlow(panel, palette, null, 0.2);
    if (glowLayer) staticCanvas.add(glowLayer);

    const patternLayer = createPatternLayer(
      layoutSpec?.patternId || "lattice",
      panel,
      palette,
      rng
    );
    if (patternLayer) staticCanvas.add(patternLayer);

    const drawFn =
      FRONT_REGISTRY[layoutSpec?.frontArchetype] || FRONT_REGISTRY.heroCenter;

    await drawFn(staticCanvas, {
      panel,
      safe,
      palette,
      fonts,
      fixedFacts,
      plan,
      assets,
      layoutSpec,
      rng,
      clipFactory: null,
      boxRect: panel,
    });

    if (showTexture !== false) {
      const grainLayer = await createPaperGrainLayer(panel, {
        rng,
        seed: layoutSpec?.seed || 1,
        visible: true,
        isLightBg: getLuminance(palette?.dominant || "#1B1B1B") > 0.25,
      });
      if (grainLayer) staticCanvas.add(grainLayer);
    }

    staticCanvas.renderAll();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    return staticCanvas.toDataURL({ format: "png", multiplier: 1.5 });
  } finally {
    staticCanvas.dispose();
  }
}
