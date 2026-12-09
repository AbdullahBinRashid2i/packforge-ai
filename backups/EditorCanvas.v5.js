"use client";

import {
  useEffect,
  useRef,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from "react";
import * as fabric from "fabric";
import {
  buildDieCutMaskSvg,
  extractDieCutPanels,
  getSvgUnitScale,
} from "../lib/dieCutMask";
import { getFontPairing } from "../lib/fonts";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

// Custom properties we want Fabric to keep when saving/restoring undo history
const CUSTOM_PROPS = [
  "id",
  "layerName",
  "isDieCut",
  "isArtworkBg",
  "isBoxBg",
  "isAiLayer",
  "isHeroProduct",
  "fontLabel",
  "stroke",
  "strokeWidth",
  "paintFirst",
  "charSpacing",
  "skewX",
  "shadow",
  "lightingBrightness",
  "lightingContrast",
  "lightingSaturation",
  "lightingHue",
  "locked",
  "selectable",
  "evented",
  "lockMovementX",
  "lockMovementY",
  "lockRotation",
  "lockScalingX",
  "lockScalingY",
  "hasControls",
  "hasBorders",
];

// Apply non-destructive Fabric lighting & color-match filters to a product/logo image
function applyLightingFiltersToImage(imgObj, lighting = {}) {
  if (!imgObj || imgObj.type !== "image") return;
  const b = Number(lighting.brightness || 0);
  const c = Number(lighting.contrast || 0);
  const s = Number(lighting.saturation || 0);
  const h = Number(lighting.hue || 0);

  const filters = [];
  if (b !== 0) filters.push(new fabric.filters.Brightness({ brightness: b }));
  if (c !== 0) filters.push(new fabric.filters.Contrast({ contrast: c }));
  if (s !== 0) filters.push(new fabric.filters.Saturation({ saturation: s }));
  if (h !== 0) filters.push(new fabric.filters.HueRotation({ rotation: h }));

  imgObj.set({
    lightingBrightness: b,
    lightingContrast: c,
    lightingSaturation: s,
    lightingHue: h,
  });
  imgObj.filters = filters;
  imgObj.applyFilters();
}

function applyFillRecursive(obj, color) {
  if (!obj) return;
  if (typeof obj.getObjects === "function") {
    obj.getObjects().forEach((child) => applyFillRecursive(child, color));
  } else {
    obj.set({ fill: color, stroke: null });
  }
}

function readFillRecursive(obj) {
  if (!obj) return "#FFFFFF";
  if (typeof obj.getObjects === "function") {
    const first = obj.getObjects()[0];
    return typeof first?.fill === "string" ? first.fill : "#FFFFFF";
  }
  return typeof obj.fill === "string" ? obj.fill : "#FFFFFF";
}

function getLuminance(hex) {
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

function getContrastRatio(hex1, hex2) {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

function pickTextColor(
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

function ensureContrast(
  fg,
  bg,
  minRatio = 4.5,
  cream = "#FFFDF8",
  ink = "#1B1B1B"
) {
  if (getContrastRatio(fg, bg) >= minRatio) return fg;
  return pickTextColor(bg, cream, ink, minRatio);
}

function hexToRgba(hex, alpha = 1) {
  const clean = (hex || "#D9A93A").replace("#", "").trim();
  if (clean.length !== 6) return `rgba(217, 169, 58, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function lightenHex(hex, amount = 0.35) {
  const clean = (hex || "#D9A93A").replace("#", "").trim();
  if (clean.length !== 6) return "#FFF3B8";
  const parts = [0, 2, 4].map((i) => {
    const val = parseInt(clean.slice(i, i + 2), 16);
    const next = Math.min(255, Math.round(val + (255 - val) * amount));
    return next.toString(16).padStart(2, "0");
  });
  return `#${parts.join("")}`;
}

function makeId() {
  return `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Resolve next/font CSS variable names so Fabric renders all Google Fonts accurately
function resolveFontFamily(label) {
  if (typeof window === "undefined") return label;
  const styles = getComputedStyle(document.documentElement);
  const varMap = {
    Poppins: "--font-poppins",
    Inter: "--font-inter",
    "Playfair Display": "--font-playfair",
    "Abril Fatface": "--font-abril",
    "Great Vibes": "--font-great-vibes",
    "Bebas Neue": "--font-bebas",
  };
  const cssVar = varMap[label];
  if (cssVar) {
    const val = styles.getPropertyValue(cssVar).trim();
    if (val) return val;
  }
  return label;
}

async function loadCanvasFonts(pairing) {
  if (typeof document === "undefined" || !document.fonts) return;
  const labels = Array.from(
    new Set([pairing.brand, pairing.title, pairing.body, "Poppins", "Inter"])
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
function getPanelSafeRect(panel, insetPx = 10) {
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

// Client-only Fabric.js canvas component (must be loaded with ssr: false)
const EditorCanvas = forwardRef(function EditorCanvas(
  {
    selectedShape,
    zoom,
    toolMode = "select",
    showGuides = false,
    flatDimensions = null,
    onZoomChange,
    onShapeLoaded,
    onError,
    onLayersChange,
    onSelectionChange,
    onHistoryChange,
    onBoxBgChange,
  },
  ref
) {
  const wrapperRef = useRef(null);
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);
  const boxBgColorRef = useRef("#FFFFFF");
  const maskTemplateRef = useRef(null);
  const dieCutMetaRef = useRef(null);
  const lastDesignPackRef = useRef(null);
  const lastUserAssetsRef = useRef(null);
  const toolModeRef = useRef(toolMode);
  const isSpaceHeldRef = useRef(false);
  const showGuidesRef = useRef(showGuides);
  const flatDimensionsRef = useRef(flatDimensions);

  useEffect(() => {
    flatDimensionsRef.current = flatDimensions;
  }, [flatDimensions]);

  useEffect(() => {
    toolModeRef.current = toolMode;
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.selection = toolMode === "select";
    canvas.skipTargetFind = toolMode !== "select";
    if (toolMode !== "select") {
      canvas.discardActiveObject();
    }
    canvas.defaultCursor =
      toolMode === "hand" ? "grab" : toolMode === "zoom" ? "zoom-in" : "default";
    canvas.renderAll();
  }, [toolMode]);

  const createDieCutClipPath = useCallback(async () => {
    const tpl = maskTemplateRef.current;
    if (!tpl) return null;
    const clip = await tpl.clone();
    clip.set({
      absolutePositioned: true,
      selectable: false,
      evented: false,
    });
    return clip;
  }, []);

  // Stage 1 Packaging Composer: rich dominant color + center glow + gold wordmark + loose hero
  const renderFullAIDesign = useCallback(
    async (canvas, designPack, userAssets = null) => {
      if (!canvas || !designPack) return;
      const assets = userAssets || lastUserAssetsRef.current || {};
      const { backgroundUrl, heroUrl, logoUrl, plan } = designPack;
      const colors = plan?.colors || {};
      const pairing = getFontPairing(plan?.fontPairing, plan?.style || "Modern");

      // Wait for Google Fonts so Fabric renders the real display/script/serif fonts
      await loadCanvasFonts(pairing);

      const activeHeroUrl = assets.productDataUrl || heroUrl;
      const activeLogoUrl = assets.logoDataUrl || logoUrl;

      // 1. Replace any previous AI-generated layers
      const prevAi = canvas
        .getObjects()
        .filter((obj) => obj.isArtworkBg === true || obj.isAiLayer === true);
      prevAi.forEach((obj) => canvas.remove(obj));

      // 2. Dominant palette colors
      const dominant = colors.dominant || "#4A1942";
      const dominantDark = colors.dominantDark || "#2A0C26";
      const dominantLight = colors.dominantLight || "#7A2F6E";
      const accent = colors.accent || "#D9A93A";
      const accentDark = colors.accentDark || "#9A6B06";
      const cream = colors.cream || "#FFF4DC";
      const ink = colors.ink || "#1B1020";

      boxBgColorRef.current = dominant;
      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      if (boxBg) applyFillRecursive(boxBg, dominant);
      onBoxBgChange?.(dominant);

      const dieCut = canvas.getObjects().find((obj) => obj.isDieCut === true);
      const boxW = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
      const boxH = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
      const boxCX = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
      const boxCY = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;

      // Clipped Fabric Rect with wide soft radial gradient: dominantLight in center -> dominantDark at edges
      const baseRadius = Math.max(boxW, boxH) * 0.78;
      const bgGradRect = new fabric.Rect({
        id: makeId(),
        layerName: "Box Gradient Base",
        isAiLayer: true,
        left: boxCX,
        top: boxCY,
        originX: "center",
        originY: "center",
        width: boxW + 4,
        height: boxH + 4,
        fill: new fabric.Gradient({
          type: "radial",
          coords: {
            r1: 0,
            r2: baseRadius,
            x1: (boxW + 4) / 2,
            y1: (boxH + 4) / 2,
            x2: (boxW + 4) / 2,
            y2: (boxH + 4) / 2,
          },
          colorStops: [
            { offset: 0, color: dominantLight },
            { offset: 0.55, color: dominant },
            { offset: 1, color: dominantDark },
          ],
        }),
        clipPath: await createDieCutClipPath(),
        locked: true,
        selectable: false,
        evented: false,
        hasControls: false,
        hasBorders: false,
      });
      canvas.add(bgGradRect);

      // 3. Tone-on-tone AI Background texture at 0.5 opacity so radial glow shines through
      if (backgroundUrl) {
        const bgImg = await fabric.FabricImage.fromURL(backgroundUrl);
        const bgScale = Math.max(
          boxW / (bgImg.width || boxW),
          boxH / (bgImg.height || boxH)
        );
        bgImg.scale(bgScale);
        bgImg.set({
          id: makeId(),
          layerName: "AI Background",
          isArtworkBg: true,
          left: boxCX,
          top: boxCY,
          originX: "center",
          originY: "center",
          opacity: 0.5,
          clipPath: await createDieCutClipPath(),
          locked: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          dirty: true,
        });
        canvas.add(bgImg);
      }

      // Helper to map raw SVG panel bounds (accounting for viewBox origin & pt/mm unit scaling)
      const meta = dieCutMetaRef.current;
      const u = meta?.unitScale || 1;
      const vx = meta?.panels?.viewBox?.minX || 0;
      const vy = meta?.panels?.viewBox?.minY || 0;
      const mapPanel = (panel) => {
        if (!panel || !meta) return null;
        return {
          cx:
            CANVAS_WIDTH / 2 +
            ((panel.x + panel.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
          cy:
            CANVAS_HEIGHT / 2 +
            ((panel.y + panel.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
          w: panel.width * u * meta.scale,
          h: panel.height * u * meta.scale,
        };
      };

      const front = mapPanel(meta?.panels?.front) || {
        cx: boxCX,
        cy: boxCY,
        w: boxW * 0.45,
        h: boxH * 0.6,
      };
      const back = mapPanel(meta?.panels?.back);
      const leftSide = mapPanel(meta?.panels?.leftSide);
      const rightSide = mapPanel(meta?.panels?.rightSide);
      const topFlap = mapPanel(meta?.panels?.topFlap);

      const addVectorRect = async ({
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
      }) => {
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
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(rect);
      };

      const addVectorLine = async ({
        layerName,
        x1,
        y1,
        x2,
        y2,
        stroke,
        strokeWidth = 1,
      }) => {
        const line = new fabric.Line([x1, y1, x2, y2], {
          id: makeId(),
          layerName,
          isAiLayer: true,
          stroke,
          strokeWidth,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(line);
      };

      // Textbox helper: minimum font size 9, wraps cleanly or truncates with "..."
      const addPanelText = async (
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
      ) => {
        if (!rawText) return null;
        let textStr = String(rawText).trim();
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
          clipPath: await createDieCutClipPath(),
          locked: false,
        });

        while (
          (tObj.textLines.length > maxLines || tObj.width > boxWidth + 2) &&
          currentSize > 9
        ) {
          currentSize -= 1;
          tObj.set("fontSize", currentSize);
        }

        // Never truncate with "..."; at 9px let Textbox wrap onto more lines naturally
        tObj.setCoords();
        canvas.add(tObj);
        return tObj;
      };

      const dieCutObj = canvas.getObjects().find((obj) => obj.isDieCut === true);
      const flatW = flatDimensionsRef.current?.width || 313;
      const pxPerMm = (dieCutObj ? dieCutObj.getScaledWidth() : CANVAS_WIDTH) / flatW;
      const insetPx = Math.min(18, Math.max(6, Math.round(5 * pxPerMm)));

      const frontSafe = getPanelSafeRect(front, insetPx);
      const backSafe = getPanelSafeRect(back, insetPx);
      const leftSafe = getPanelSafeRect(leftSide, insetPx);
      const rightSafe = getPanelSafeRect(rightSide, insetPx);
      const topFlapSafe = getPanelSafeRect(topFlap, Math.min(insetPx, 8));

      // =========================================================================
      // 4. FRONT PANEL — Dominant color + Gold Foil Wordmark + Loose Tilted Hero
      // =========================================================================
      const frontTopY = front.cy - front.h / 2;
      const footerH = front.h * 0.13;
      const frontTextColor = ensureContrast(cream, dominant, 4.5, cream, ink);

      // Optional user-uploaded logo placed small near top as a tag
      let brandTopOffset = 0.16;
      if (assets.logoDataUrl && activeLogoUrl) {
        const logoImg = await fabric.FabricImage.fromURL(activeLogoUrl);
        const maxLogoW = Math.min(front.w * 0.24, front.h * 0.11);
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
          top: frontTopY + front.h * 0.085,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(logoImg);
        brandTopOffset = 0.22;
      }

      // Brand Wordmark (Textbox, display/script font, 5-stop foil gradient on dark boxes or crisp contrast-safe solid on light/warm boxes)
      const isMinimal = plan?.style === "Minimal";
      const isLightOrWarmBg = getLuminance(dominant) > 0.18;
      const useGradientWordmark =
        !isMinimal &&
        !isLightOrWarmBg &&
        getContrastRatio(accent, dominant) >= 4.0;
      const brandFallbackFill = ensureContrast(
        isLightOrWarmBg ? accentDark : accent,
        dominant,
        4.5,
        cream,
        ink
      );
      const accentLighter = lightenHex(accent, 0.42);
      const brandShadow =
        isMinimal || isLightOrWarmBg
          ? null
          : new fabric.Shadow({
              color: "rgba(0,0,0,0.45)",
              blur: 6,
              offsetX: 2,
              offsetY: 3,
            });

      const brandObj = await addPanelText(plan?.brandName || "Craft Studio", {
        layerName: `Brand: ${plan?.brandName || "Wordmark"}`,
        x: frontSafe.cx,
        y: frontSafe.top + frontSafe.h * (assets.logoDataUrl ? 0.19 : 0.13),
        maxW: frontSafe.w * 0.96,
        fontSize: Math.max(18, Math.round(frontSafe.w * 0.21)),
        fontLabel: pairing.brand,
        fill: useGradientWordmark ? accent : brandFallbackFill,
        fontWeight: pairing.brand === "Playfair Display" ? "bold" : "normal",
        maxLines: 2,
        lineHeight: 1.05,
        shadow: brandShadow,
        stroke: useGradientWordmark ? accentDark : null,
        strokeWidth: useGradientWordmark ? 0.8 : 0,
      });

      if (brandObj && useGradientWordmark) {
        const bh = Math.max(24, brandObj.height || 40);
        brandObj.set(
          "fill",
          new fabric.Gradient({
            type: "linear",
            coords: { x1: 0, y1: -bh / 2, x2: 0, y2: bh / 2 },
            colorStops: [
              { offset: 0, color: accentLighter },
              { offset: 0.25, color: accent },
              { offset: 0.5, color: accentDark },
              { offset: 0.75, color: accent },
              { offset: 1, color: accentLighter },
            ],
          })
        );
      }

      // Product Name under Wordmark (Minimal gets a bold accent band behind it for stronger contrast)
      const brandBottomY = brandObj
        ? brandObj.top + (brandObj.height || 24) / 2
        : frontSafe.top + frontSafe.h * 0.24;
      const titleY = Math.min(
        frontSafe.top + frontSafe.h * 0.36,
        brandBottomY + Math.max(14, frontSafe.h * 0.055)
      );

      let minimalBand = null;
      if (isMinimal) {
        minimalBand = new fabric.Rect({
          id: makeId(),
          layerName: "Minimal Title Band",
          isAiLayer: true,
          left: front.cx,
          top: titleY,
          originX: "center",
          originY: "center",
          width: front.w,
          height: 26,
          fill: accent,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(minimalBand);
      }

      const titleColor = isMinimal
        ? ensureContrast(cream, accent, 4.5, cream, ink)
        : frontTextColor;

      const titleObj = await addPanelText(plan?.productName, {
        layerName: `Title: ${plan?.productName}`,
        x: frontSafe.cx,
        y: titleY,
        maxW: isMinimal ? frontSafe.w * 0.92 : frontSafe.w * 0.74,
        fontSize: Math.max(10, Math.round(frontSafe.w * 0.095)),
        fontLabel: pairing.title,
        fill: titleColor,
        fontWeight: "bold",
        charSpacing: 50,
        maxLines: 2,
      });

      if (minimalBand && titleObj) {
        minimalBand.set("height", Math.max(22, (titleObj.height || 16) + 10));
      }

      if (!isMinimal) {
        const titleHalfW = titleObj
          ? Math.min(frontSafe.w * 0.36, (titleObj.width || 60) / 2 + 8)
          : frontSafe.w * 0.32;
        const leftLineEnd = Math.max(frontSafe.left + 8, frontSafe.cx - titleHalfW);
        const rightLineStart = Math.min(frontSafe.right - 8, frontSafe.cx + titleHalfW);
        if (leftLineEnd > frontSafe.left + 2) {
          await addVectorLine({
            layerName: "Title Accent Left",
            x1: frontSafe.left,
            y1: titleY,
            x2: leftLineEnd,
            y2: titleY,
            stroke: accent,
            strokeWidth: 1.5,
          });
        }
        if (frontSafe.right > rightLineStart + 2) {
          await addVectorLine({
            layerName: "Title Accent Right",
            x1: rightLineStart,
            y1: titleY,
            x2: frontSafe.right,
            y2: titleY,
            stroke: accent,
            strokeWidth: 1.5,
          });
        }
      }

      // Dynamic Hero Safe Slot: strictly below Title and above Footer (zero text overlap)
      const titleBottomY = titleObj
        ? titleObj.top + (titleObj.height || 18) / 2
        : titleY + 14;
      const footerTopY = front.cy + front.h / 2 - footerH;
      const heroSlotTop = titleBottomY + Math.max(10, front.h * 0.032);
      const heroSlotBottom = footerTopY - Math.max(10, front.h * 0.03);
      const availHeroH = Math.max(44, heroSlotBottom - heroSlotTop);
      const heroCenterY = heroSlotTop + availHeroH / 2;
      const heroTargetW = front.w * 0.84;

      // Subtle Hero Glow contained inside the safe slot so edges never clip harshly against folds/footer
      const heroGlowRadius = Math.min(front.w * 0.44, availHeroH * 0.58);
      const glowMaxAlpha = isLightOrWarmBg ? 0.16 : 0.3;
      const heroGlow = new fabric.Circle({
        id: makeId(),
        layerName: "Hero Glow",
        isAiLayer: true,
        left: front.cx,
        top: heroCenterY,
        originX: "center",
        originY: "center",
        radius: heroGlowRadius,
        fill: new fabric.Gradient({
          type: "radial",
          coords: {
            r1: 0,
            r2: heroGlowRadius,
            x1: heroGlowRadius,
            y1: heroGlowRadius,
            x2: heroGlowRadius,
            y2: heroGlowRadius,
          },
          colorStops: [
            { offset: 0, color: hexToRgba(accent, glowMaxAlpha) },
            { offset: 0.58, color: hexToRgba(accent, glowMaxAlpha * 0.3) },
            { offset: 1, color: hexToRgba(accent, 0) },
          ],
        }),
        clipPath: await createDieCutClipPath(),
        locked: false,
      });
      canvas.add(heroGlow);

      // Loose tilted Hero Product fit strictly inside [heroSlotTop, heroSlotBottom]
      if (activeHeroUrl) {
        const heroImg = await fabric.FabricImage.fromURL(activeHeroUrl);
        const hScale = Math.min(
          heroTargetW / (heroImg.width || heroTargetW),
          availHeroH / (heroImg.height || availHeroH)
        );
        heroImg.scale(hScale);
        const heroClip = new fabric.Rect({
          left: front.cx,
          top: boxCY,
          width: front.w + 4,
          height: boxH + 4,
          originX: "center",
          originY: "center",
          absolutePositioned: true,
        });
        heroImg.set({
          id: makeId(),
          layerName: assets.productDataUrl
            ? "User Product Photo"
            : `AI Product: ${plan?.productName || "Hero"}`,
          isAiLayer: true,
          isHeroProduct: true,
          left: front.cx,
          top: heroCenterY,
          originX: "center",
          originY: "center",
          angle: -5,
          shadow: new fabric.Shadow({
            color: isLightOrWarmBg ? "rgba(0, 0, 0, 0.24)" : "rgba(0, 0, 0, 0.45)",
            blur: isLightOrWarmBg ? 16 : 24,
            offsetX: 0,
            offsetY: isLightOrWarmBg ? 6 : 12,
          }),
          clipPath: heroClip,
          locked: false,
        });
        if (assets.lighting) {
          applyLightingFiltersToImage(heroImg, assets.lighting);
        }
        canvas.add(heroImg);
      }

      // Front Footer Band with soft vertical top feather (no hard horizontal cut edge)
      const footerY = front.cy + front.h / 2 - footerH / 2;
      const footerFadeH = Math.max(20, footerH * 0.6);
      const footerBandH = footerH + footerFadeH;
      const footerTagColor = ensureContrast(cream, dominantDark, 4.5, cream, ink);
      const footerNetColor = ensureContrast(accent, dominantDark, 4.5, cream, ink);

      const footerBandRect = new fabric.Rect({
        id: makeId(),
        layerName: "Front Footer Band",
        isAiLayer: true,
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
            { offset: 0.7, color: dominantDark },
            { offset: 1, color: dominantDark },
          ],
        }),
        clipPath: await createDieCutClipPath(),
        locked: false,
      });
      canvas.add(footerBandRect);
      await addPanelText(plan?.tagline, {
        layerName: "Front: Tagline",
        x: frontSafe.cx,
        y: Math.min(frontSafe.bottom - 16, footerY - footerH * 0.14),
        maxW: frontSafe.w * 0.94,
        fontSize: Math.max(9, Math.round(frontSafe.w * 0.066)),
        fontLabel: pairing.body,
        fill: footerTagColor,
        maxLines: 2,
      });
      await addPanelText((plan?.netWeight || "NET WT 250g").toUpperCase(), {
        layerName: "Front: Net Weight",
        x: frontSafe.cx,
        y: Math.min(frontSafe.bottom - 5, footerY + footerH * 0.24),
        maxW: frontSafe.w * 0.9,
        fontSize: Math.max(9, Math.round(frontSafe.w * 0.056)),
        fontLabel: "Poppins",
        fill: footerNetColor,
        fontWeight: "bold",
        charSpacing: 60,
        maxLines: 1,
      });

      // =========================================================================
      // 5. LEFT & RIGHT SIDE PANELS — dominantDark + accent text & stripe inside safe zone
      // =========================================================================
      const sideTextColor = ensureContrast(accent, dominantDark, 4.5, cream, ink);
      const renderSidePanel = async (side, safe, dir, label) => {
        if (!side || !safe || side.w < 22) return;
        await addVectorRect({
          layerName: `${label} Band`,
          x: side.cx,
          y: side.cy,
          w: side.w,
          h: side.h,
          fill: dominantDark,
          opacity: 0.96,
        });
        await addVectorRect({
          layerName: `${label} Accent Stripe`,
          x: side.cx + (dir === -1 ? side.w * 0.36 : -side.w * 0.36),
          y: side.cy,
          w: 2,
          h: safe.h,
          fill: accent,
        });
        await addPanelText((plan?.sideText || plan?.brandName || "").toUpperCase(), {
          layerName: `${label} Text`,
          x: safe.cx,
          y: safe.cy,
          maxW: safe.h * 0.9,
          fontSize: Math.max(9, Math.round(safe.w * 0.28)),
          fontLabel: pairing.title,
          fill: sideTextColor,
          fontWeight: "bold",
          angle: dir * 90,
          charSpacing: 50,
          maxLines: 1,
        });
      };

      await renderSidePanel(leftSide, leftSafe, -1, "Left Side");
      await renderSidePanel(rightSide, rightSafe, 1, "Right Side");

      // =========================================================================
      // 6. BACK PANEL — Cream Rounded Info Card inside Safe Zone + Measured Table & Badge
      // =========================================================================
      if (back && backSafe && back.w >= 65) {
        const cardW = backSafe.w;
        const cardH = backSafe.h;
        const cardTop = backSafe.top;
        const padX = Math.max(8, cardW * 0.06);
        const innerW = Math.max(40, cardW - padX * 2);
        const leftEdge = backSafe.cx - innerW / 2;
        const rightEdge = backSafe.cx + innerW / 2;

        const cardInk = ensureContrast(ink, cream, 4.5, cream, ink);
        const cardTitleColor = ensureContrast(dominantDark, cream, 4.5, cream, ink);

        // Cream rounded info card strictly inside safe zone
        await addVectorRect({
          layerName: "Back Info Card",
          x: backSafe.cx,
          y: cardTop + cardH / 2,
          w: cardW,
          h: cardH,
          fill: cream,
          opacity: 0.95,
          rx: 6,
        });

        const headlineObj = await addPanelText(
          plan?.backHeadline || "Crafted With Care",
          {
            layerName: "Back: Headline",
            x: backSafe.cx,
            y: cardTop + 14,
            maxW: innerW,
            fontSize: Math.max(10, Math.round(back.w * 0.085)),
            fontLabel: pairing.title,
            fill: cardTitleColor,
            fontWeight: "bold",
            maxLines: 2,
          }
        );

        const headlineBottom = headlineObj
          ? headlineObj.top + (headlineObj.height || 14) / 2
          : cardTop + 22;

        const bodyStartY = headlineBottom + 8;
        const bodyObj = await addPanelText(plan?.backBody, {
          layerName: "Back: Story",
          x: backSafe.cx,
          y: bodyStartY,
          maxW: innerW,
          fontSize: Math.max(9, Math.round(back.w * 0.054)),
          fontLabel: pairing.body,
          fill: cardInk,
          lineHeight: 1.25,
          maxLines: 3,
        });

        // Position bodyObj cleanly below headlineBottom, then measure real bottom
        let measuredBodyBottom = bodyStartY + 18;
        if (bodyObj) {
          const bh = bodyObj.height || 24;
          bodyObj.set("top", bodyStartY + bh / 2);
          bodyObj.setCoords();
          measuredBodyBottom = bodyStartY + bh;
        }

        // Measure Badge text first so pill fits cleanly without clipping
        const cardBottom = cardTop + cardH;
        const badgeLabel = (plan?.badgeText || "100% NATURAL").toUpperCase();
        const badgeTextObj = await addPanelText(badgeLabel, {
          layerName: "Back: Badge",
          x: leftEdge + innerW * 0.28,
          y: cardBottom - 18,
          maxW: innerW * 0.52,
          fontSize: Math.max(9, Math.round(back.w * 0.048)),
          fontLabel: "Poppins",
          fill: ensureContrast(ink, accent, 4.5, cream, ink),
          fontWeight: "bold",
          maxLines: 1,
        });
        const badgeW = Math.min(
          innerW * 0.56,
          Math.max(58, (badgeTextObj?.width || 56) + 16)
        );
        const badgeH = Math.max(20, (badgeTextObj?.height || 12) + 8);
        const backFootY = cardBottom - badgeH / 2 - 6;
        const badgeCenterX = leftEdge + badgeW / 2;
        if (badgeTextObj) {
          badgeTextObj.set({ left: badgeCenterX, top: backFootY });
          badgeTextObj.setCoords();
        }

        const badgePill = new fabric.Rect({
          id: makeId(),
          layerName: "Back Badge Pill",
          isAiLayer: true,
          left: badgeCenterX,
          top: backFootY,
          originX: "center",
          originY: "center",
          width: badgeW,
          height: badgeH,
          rx: 4,
          ry: 4,
          fill: accent,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(badgePill);
        if (badgeTextObj) canvas.bringObjectToFront(badgeTextObj);

        // Vector barcode bars on bottom-right
        const barAreaW = Math.min(innerW * 0.34, innerW - badgeW - 8);
        if (barAreaW >= 24) {
          const barStartX = rightEdge - barAreaW;
          const barPattern = [2, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 2];
          const barStep = barAreaW / barPattern.length;
          for (let bIdx = 0; bIdx < barPattern.length; bIdx++) {
            await addVectorRect({
              layerName: `Barcode ${bIdx + 1}`,
              x: barStartX + barStep * bIdx + barStep / 2,
              y: backFootY,
              w: Math.max(1, barPattern[bIdx] * (barStep * 0.32)),
              h: badgeH,
              fill: "#1B1B1B",
            });
          }
        }

        // Vector Nutrition / Specifications Table placed below REAL measured bottom of backBody
        const rows = Array.isArray(plan?.tableRows) ? plan.tableRows.slice(0, 4) : [];
        const tableTop = measuredBodyBottom + 8;
        const maxTableBottom = backFootY - badgeH / 2 - 8;
        const headerRowH = 20;
        const tableHeaderText = ensureContrast(cream, dominantDark, 4.5, cream, ink);
        const tableRowText = ensureContrast(ink, "#FFFFFF", 4.5, cream, ink);
        const tableValColor = ensureContrast(dominantDark, "#FFFFFF", 4.5, cream, ink);

        // Create and measure each row's texts first so cells fit without truncation
        const builtRows = [];
        let cursorY = tableTop + headerRowH;
        const availPerRow = Math.max(
          16,
          (maxTableBottom - cursorY) / Math.max(rows.length, 1)
        );
        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const [label, val] = rows[rIdx];
          const lblObj = await addPanelText(label, {
            layerName: `Table Label: ${label}`,
            x: leftEdge + 5,
            y: cursorY + availPerRow / 2,
            maxW: innerW * 0.48,
            fontSize: Math.max(9, Math.round(back.w * 0.045)),
            fontLabel: pairing.body,
            fill: tableRowText,
            originX: "left",
            textAlign: "left",
            maxLines: 2,
          });
          const valObj = await addPanelText(val, {
            layerName: `Table Value: ${val}`,
            x: rightEdge - 5,
            y: cursorY + availPerRow / 2,
            maxW: innerW * 0.44,
            fontSize: Math.max(9, Math.round(back.w * 0.045)),
            fontLabel: "Poppins",
            fill: tableValColor,
            fontWeight: "bold",
            originX: "right",
            textAlign: "right",
            maxLines: 2,
          });
          const cellH = Math.max(
            availPerRow,
            (lblObj?.height || 12) + 6,
            (valObj?.height || 12) + 6
          );
          const rowCenterY = cursorY + cellH / 2;
          if (lblObj) lblObj.set("top", rowCenterY);
          if (valObj) valObj.set("top", rowCenterY);
          builtRows.push({ rIdx, topY: cursorY, cellH, rowCenterY, lblObj, valObj });
          cursorY += cellH;
        }

        const tableH = Math.max(headerRowH + 20, cursorY - tableTop);

        const tableFrame = new fabric.Rect({
          id: makeId(),
          layerName: "Back Table Frame",
          isAiLayer: true,
          left: backSafe.cx,
          top: tableTop + tableH / 2,
          originX: "center",
          originY: "center",
          width: innerW,
          height: tableH,
          fill: "#FFFFFF",
          stroke: dominantDark,
          strokeWidth: 1,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(tableFrame);

        const tableHeaderRect = new fabric.Rect({
          id: makeId(),
          layerName: "Back Table Header",
          isAiLayer: true,
          left: backSafe.cx,
          top: tableTop + headerRowH / 2,
          originX: "center",
          originY: "center",
          width: innerW,
          height: headerRowH,
          fill: dominantDark,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(tableHeaderRect);

        await addPanelText((plan?.tableTitle || "SPECIFICATIONS").toUpperCase(), {
          layerName: "Back Table Title",
          x: leftEdge + 5,
          y: tableTop + headerRowH / 2,
          maxW: innerW - 10,
          fontSize: Math.max(9, Math.round(back.w * 0.056)),
          fontLabel: "Poppins",
          fill: tableHeaderText,
          fontWeight: "bold",
          originX: "left",
          textAlign: "left",
          charSpacing: 40,
          maxLines: 1,
        });

        for (const row of builtRows) {
          if (row.rIdx % 2 === 1) {
            await addVectorRect({
              layerName: `Table Row Bg ${row.rIdx + 1}`,
              x: backSafe.cx,
              y: row.rowCenterY,
              w: innerW - 2,
              h: row.cellH - 1,
              fill: "#F3F5F4",
            });
          }
          if (row.rIdx > 0) {
            await addVectorLine({
              layerName: `Table Divider ${row.rIdx}`,
              x1: leftEdge,
              y1: row.topY,
              x2: rightEdge,
              y2: row.topY,
              stroke: "#D4DDD8",
              strokeWidth: 0.75,
            });
          }
          if (row.lblObj) canvas.bringObjectToFront(row.lblObj);
          if (row.valObj) canvas.bringObjectToFront(row.valObj);
        }
      }

      // =========================================================================
      // 7. TOP TUCK FLAP — dominantDark band + centered inverted (180 deg) text inside safe zone
      // =========================================================================
      if (topFlap && topFlapSafe && topFlap.h >= 24) {
        const flapTextColor = ensureContrast(cream, dominantDark, 4.5, cream, ink);
        await addVectorRect({
          layerName: "Top Flap Band",
          x: topFlapSafe.cx,
          y: topFlapSafe.cy,
          w: topFlapSafe.w,
          h: topFlapSafe.h,
          fill: dominantDark,
          rx: 4,
        });
        await addPanelText((plan?.flapText || plan?.brandName || "OPEN HERE").toUpperCase(), {
          layerName: "Top Flap Text",
          x: topFlapSafe.cx,
          y: topFlapSafe.cy,
          maxW: topFlapSafe.w * 0.9,
          fontSize: Math.max(9, Math.round(topFlapSafe.h * 0.3)),
          fontLabel: "Poppins",
          fill: flapTextColor,
          fontWeight: "bold",
          angle: 180,
          charSpacing: 60,
          maxLines: 1,
        });
      }

      canvas.requestRenderAll();
    },
    [createDieCutClipPath, onBoxBgChange]
  );

  // Undo / Redo history stacks
  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const isRestoringRef = useRef(false);

  // Keep stacking order: box background at bottom, AI artwork above it, die-cut lines on top
  const keepDieCutOnTop = useCallback((canvas) => {
    if (!canvas) return;
    const objects = canvas.getObjects();
    const artworks = objects.filter((obj) => obj.isArtworkBg === true);
    const boxBgs = objects.filter((obj) => obj.isBoxBg === true);
    const dieCuts = objects.filter((obj) => obj.isDieCut === true);
    const guides = objects.filter((obj) => obj.isGuide === true);

    artworks.forEach((obj) => canvas.sendObjectToBack(obj));
    boxBgs.forEach((obj) => canvas.sendObjectToBack(obj));
    dieCuts.forEach((obj) => canvas.bringObjectToFront(obj));
    guides.forEach((obj) => canvas.bringObjectToFront(obj));
  }, []);

  // Draw or clear non-exported dotted blue safe-zone guides + panel labels
  const drawGuidesOverlay = useCallback((canvas, show) => {
    if (!canvas) return;
    canvas
      .getObjects()
      .filter((obj) => obj.isGuide === true)
      .forEach((obj) => canvas.remove(obj));

    if (!show) {
      canvas.requestRenderAll();
      return;
    }

    const meta = dieCutMetaRef.current;
    if (!meta?.panels) return;

    const dieCutObj = canvas.getObjects().find((obj) => obj.isDieCut === true);
    const flatW = flatDimensionsRef.current?.width || 313;
    const pxPerMm = (dieCutObj ? dieCutObj.getScaledWidth() : CANVAS_WIDTH) / flatW;
    const insetPx = Math.min(18, Math.max(6, Math.round(5 * pxPerMm)));

    const u = meta.unitScale || 1;
    const vx = meta.panels.viewBox?.minX || 0;
    const vy = meta.panels.viewBox?.minY || 0;
    const mapP = (panel) => {
      if (!panel) return null;
      return {
        cx:
          CANVAS_WIDTH / 2 +
          ((panel.x + panel.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
        cy:
          CANVAS_HEIGHT / 2 +
          ((panel.y + panel.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
        w: panel.width * u * meta.scale,
        h: panel.height * u * meta.scale,
      };
    };

    const entries = [
      ["FRONT", meta.panels.front],
      ["BACK", meta.panels.back],
      ["LEFT SIDE", meta.panels.leftSide],
      ["RIGHT SIDE", meta.panels.rightSide],
      ["TOP FLAP", meta.panels.topFlap],
      ["BOTTOM FLAP", meta.panels.bottomFlap],
    ];

    for (const [label, rawPanel] of entries) {
      const mapped = mapP(rawPanel);
      const safe = getPanelSafeRect(mapped, insetPx);
      if (!safe) continue;

      const rect = new fabric.Rect({
        left: safe.cx,
        top: safe.cy,
        originX: "center",
        originY: "center",
        width: safe.w,
        height: safe.h,
        fill: "transparent",
        stroke: "#2563EB",
        strokeWidth: 1.2,
        strokeDashArray: [4, 4],
        selectable: false,
        evented: false,
        excludeFromExport: true,
        isGuide: true,
      });
      const lbl = new fabric.FabricText(label, {
        left: safe.left + 4,
        top: safe.top + 4,
        fontSize: 9,
        fontFamily: "Inter, sans-serif",
        fontWeight: "bold",
        fill: "#2563EB",
        backgroundColor: "rgba(255,255,255,0.75)",
        selectable: false,
        evented: false,
        excludeFromExport: true,
        isGuide: true,
      });
      canvas.add(rect, lbl);
    }

    canvas.requestRenderAll();
  }, []);

  useEffect(() => {
    showGuidesRef.current = showGuides;
    drawGuidesOverlay(fabricRef.current, showGuides);
  }, [showGuides, drawGuidesOverlay]);

  // Build a clean array of layers for the Right Panel (top layer first)
  const syncLayers = useCallback(
    (canvas) => {
      if (!canvas) return;
      const objects = canvas
        .getObjects()
        .filter((obj) => !obj.isBoxBg && !obj.isGuide);
      const list = [...objects].reverse().map((obj) => ({
        id: obj.id,
        layerName: obj.layerName || (obj.type === "i-text" ? "Text" : "Layer"),
        type: obj.type,
        isDieCut: Boolean(obj.isDieCut),
        locked: Boolean(obj.locked || obj.isDieCut),
        visible: obj.visible !== false,
      }));
      onLayersChange?.(list);
    },
    [onLayersChange]
  );

  // Send currently selected object properties to the Right Panel
  const syncSelection = useCallback(
    (canvas) => {
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.isBoxBg) {
        onSelectionChange?.(null);
        return;
      }

      onSelectionChange?.({
        id: active.id,
        type: active.type,
        layerName: active.layerName || "Item",
        fontFamily: active.fontLabel || active.fontFamily || "Inter",
        fontSize: active.fontSize || 28,
        fill: typeof active.fill === "string" ? active.fill : "#1B1B1B",
        fontWeight: active.fontWeight || "normal",
        angle: Math.round(active.angle || 0),
        opacity: active.opacity ?? 1,
        locked: Boolean(active.locked),
        isHeroProduct: Boolean(active.isHeroProduct),
        shadowEnabled: Boolean(active.shadow),
        shadowColor: active.shadow?.color || "#000000",
        shadowBlur: active.shadow?.blur ?? 12,
        shadowOffsetY: active.shadow?.offsetY ?? 4,
        stroke: typeof active.stroke === "string" ? active.stroke : "#FFFFFF",
        strokeWidth: active.strokeWidth ?? 0,
        charSpacing: active.charSpacing ?? 0,
        skewX: active.skewX ?? 0,
        hasGradient: typeof active.fill !== "string",
        brightness: active.lightingBrightness ?? 0,
        contrast: active.lightingContrast ?? 0,
        saturation: active.lightingSaturation ?? 0,
        hue: active.lightingHue ?? 0,
      });
    },
    [onSelectionChange]
  );

  // Save a snapshot for Undo / Redo
  const saveHistory = useCallback(
    (canvas) => {
      if (!canvas || isRestoringRef.current) return;

      const snapshot = canvas.toObject(CUSTOM_PROPS);
      const nextHistory = historyRef.current.slice(
        0,
        historyIndexRef.current + 1
      );
      nextHistory.push(snapshot);

      // Keep up to 30 undo steps so memory stays light
      if (nextHistory.length > 30) {
        nextHistory.shift();
      }

      historyRef.current = nextHistory;
      historyIndexRef.current = nextHistory.length - 1;

      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },
    [onHistoryChange]
  );

  // 1. Initialize Fabric.js canvas once when component mounts
  useEffect(() => {
    if (!canvasElRef.current) return;

    const canvas = new fabric.Canvas(canvasElRef.current, {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      preserveObjectStacking: true,
      enableRetinaScaling: true,
      selection: true,
      backgroundColor: null,
    });

    fabricRef.current = canvas;

    // Photoshop-style Hand (pan) & Zoom tool interaction
    let isPanning = false;
    let lastPanPoint = { x: 0, y: 0 };

    const handleMouseDown = (opt) => {
      const e = opt.e;
      const mode = isSpaceHeldRef.current ? "hand" : toolModeRef.current;

      if (mode === "hand") {
        isPanning = true;
        lastPanPoint = { x: e.clientX, y: e.clientY };
        canvas.setCursor("grabbing");
        canvas.selection = false;
        return;
      }

      if (mode === "zoom") {
        const pointer = canvas.getScenePoint(e);
        const currentZoom = canvas.getZoom();
        const factor = e.altKey ? 0.8 : 1.25;
        const nextZoom = Math.min(Math.max(Number((currentZoom * factor).toFixed(2)), 0.4), 4);
        canvas.zoomToPoint(new fabric.Point(pointer.x, pointer.y), nextZoom);
        canvas.renderAll();
        onZoomChange?.(nextZoom);
      }
    };

    const handleMouseMove = (opt) => {
      const mode = isSpaceHeldRef.current ? "hand" : toolModeRef.current;
      if (mode === "hand") {
        canvas.setCursor(isPanning ? "grabbing" : "grab");
      } else if (mode === "zoom") {
        canvas.setCursor(opt.e?.altKey ? "zoom-out" : "zoom-in");
      }

      if (!isPanning) return;
      const e = opt.e;
      const dx = e.clientX - lastPanPoint.x;
      const dy = e.clientY - lastPanPoint.y;
      lastPanPoint = { x: e.clientX, y: e.clientY };
      canvas.relativePan(new fabric.Point(dx, dy));
    };

    const handleMouseUp = () => {
      isPanning = false;
      const mode = isSpaceHeldRef.current ? "hand" : toolModeRef.current;
      canvas.selection = mode === "select";
      if (mode === "hand") canvas.setCursor("grab");
    };

    const handleMouseWheel = (opt) => {
      const e = opt.e;
      if (!e.ctrlKey && !e.metaKey && toolModeRef.current !== "zoom") return;
      e.preventDefault();
      e.stopPropagation();

      const delta = e.deltaY;
      let nextZoom = canvas.getZoom() * (0.998 ** delta);
      nextZoom = Math.min(Math.max(Number(nextZoom.toFixed(2)), 0.4), 4);
      const ptr = canvas.getViewportPoint(e);
      canvas.zoomToPoint(new fabric.Point(ptr.x, ptr.y), nextZoom);
      onZoomChange?.(nextZoom);
    };

    canvas.on("mouse:down", handleMouseDown);
    canvas.on("mouse:move", handleMouseMove);
    canvas.on("mouse:up", handleMouseUp);
    canvas.on("mouse:wheel", handleMouseWheel);

    // Keep the 800x600 canvas responsive on smaller screens without breaking mouse clicks
    const updateDisplaySize = () => {
      if (!wrapperRef.current || !fabricRef.current) return;
      const availableWidth = wrapperRef.current.clientWidth;
      if (!availableWidth) return;

      const displayWidth = Math.min(CANVAS_WIDTH, availableWidth);
      const displayHeight = Math.round(
        (displayWidth / CANVAS_WIDTH) * CANVAS_HEIGHT
      );

      fabricRef.current.setDimensions(
        { width: displayWidth, height: displayHeight },
        { cssOnly: true }
      );
    };

    updateDisplaySize();
    const observer = new ResizeObserver(updateDisplaySize);
    if (wrapperRef.current) {
      observer.observe(wrapperRef.current);
    }

    // Canvas events for selection, layers, and undo history
    const handleSelection = () => syncSelection(canvas);
    const handleModified = () => {
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    };
    const handleTextChanged = (e) => {
      if (e.target && e.target.type === "i-text") {
        const preview = (e.target.text || "").trim().slice(0, 18);
        e.target.layerName = preview ? `Text: ${preview}` : "Text";
        syncLayers(canvas);
      }
    };

    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", handleSelection);
    canvas.on("object:modified", handleModified);
    canvas.on("text:changed", handleTextChanged);
    canvas.on("text:editing:exited", handleModified);

    // Delete key & Spacebar temporary Hand tool
    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const isTyping = tag === "input" || tag === "textarea" || tag === "select";
      const active = canvas.getActiveObject();

      if (e.code === "Space" && !isTyping && !active?.isEditing) {
        e.preventDefault();
        isSpaceHeldRef.current = true;
        canvas.selection = false;
        canvas.setCursor("grab");
        return;
      }

      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (isTyping) return;

      if (!active || active.isDieCut || active.locked || active.isEditing) {
        return;
      }

      e.preventDefault();
      canvas.remove(active);
      canvas.discardActiveObject();
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    };

    const handleKeyUp = (e) => {
      if (e.code === "Space") {
        isSpaceHeldRef.current = false;
        canvas.selection = toolModeRef.current === "select";
        canvas.setCursor(toolModeRef.current === "hand" ? "grab" : "default");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      observer.disconnect();
      canvas.dispose();
      fabricRef.current = null;
    };
  }, [saveHistory, syncLayers, syncSelection, onZoomChange]);

  // 2. Load the selected SVG box shape (from URL or raw SVG text) into the center of the canvas
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || (!selectedShape?.svgUrl && !selectedShape?.svgText)) return;

    let cancelled = false;

    async function loadShape() {
      try {
        let rawSvgText = selectedShape.svgText;
        if (!rawSvgText && selectedShape.svgUrl) {
          const resp = await fetch(selectedShape.svgUrl);
          rawSvgText = await resp.text();
        }
        if (!rawSvgText) {
          onError?.("Could not read this box shape. Please try another one.");
          return;
        }

        const result = await fabric.loadSVGFromString(rawSvgText);
        if (cancelled || !fabricRef.current) return;

        const objects = (result.objects || []).filter(Boolean);
        if (objects.length === 0) {
          onError?.("Could not read this box shape. Please try another one.");
          return;
        }

        // Compute raw SVG bounding box before grouping so we can map panels & clip masks accurately
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        objects.forEach((o) => {
          const br = o.getBoundingRect();
          minX = Math.min(minX, br.left);
          minY = Math.min(minY, br.top);
          maxX = Math.max(maxX, br.left + br.width);
          maxY = Math.max(maxY, br.top + br.height);
        });
        const svgCenterX = (minX + maxX) / 2;
        const svgCenterY = (minY + maxY) / 2;

        // Normalize real Dielines API SVG strokes so cut/fold lines are crisp and match the legend
        objects.forEach((obj) => {
          const s = typeof obj.stroke === "string" ? obj.stroke.toUpperCase() : "";
          if (s === "#00FF00") {
            obj.set({
              stroke: "#0B4635",
              strokeDashArray: [6, 4],
            });
          } else if (s === "#FF0000" || s === "#000000") {
            obj.set({
              stroke: "#1B1B1B",
            });
          }
          obj.set({
            strokeUniform: true,
            strokeWidth: Math.max(obj.strokeWidth || 1.5, 1.5),
          });
        });

        // Remove any previous die-cut shape & box background before adding the new one
        const oldDieCuts = canvas
          .getObjects()
          .filter((obj) => obj.isDieCut === true || obj.isBoxBg === true);
        oldDieCuts.forEach((obj) => canvas.remove(obj));

        const group = fabric.util.groupSVGElements(objects, result.options);

        // Scale the shape to fit nicely inside 800x600 with padding
        const padding = 50;
        const maxW = CANVAS_WIDTH - padding * 2;
        const maxH = CANVAS_HEIGHT - padding * 2;
        const scale = Math.min(
          maxW / (group.width || 1),
          maxH / (group.height || 1)
        );

        group.scale(scale);
        group.set({
          id: makeId(),
          left: CANVAS_WIDTH / 2,
          top: CANVAS_HEIGHT / 2,
          originX: "center",
          originY: "center",
          // Lock the die-cut shape by default so users cannot accidentally move it
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          isDieCut: true,
          locked: true,
          layerName: `Die-cut: ${selectedShape.name}`,
        });

        canvas.add(group);

        const boxW = group.getScaledWidth();
        const boxH = group.getScaledHeight();

        // Build exact silhouette mask from the cut lines
        const panels = extractDieCutPanels(rawSvgText);
        const unitScale = getSvgUnitScale(panels.viewBox.rawWidthAttr);
        const maskSvg = buildDieCutMaskSvg(rawSvgText);
        let maskGroup = null;

        if (maskSvg) {
          try {
            const maskRes = await fabric.loadSVGFromString(maskSvg);
            const maskObjs = (maskRes.objects || []).filter(Boolean);
            if (maskObjs.length > 0) {
              let mMinX = Infinity;
              let mMinY = Infinity;
              let mMaxX = -Infinity;
              let mMaxY = -Infinity;
              maskObjs.forEach((o) => {
                const br = o.getBoundingRect();
                mMinX = Math.min(mMinX, br.left);
                mMinY = Math.min(mMinY, br.top);
                mMaxX = Math.max(mMaxX, br.left + br.width);
                mMaxY = Math.max(mMaxY, br.top + br.height);
              });
              const mCenterX = (mMinX + mMaxX) / 2;
              const mCenterY = (mMinY + mMaxY) / 2;

              maskGroup = fabric.util.groupSVGElements(maskObjs, maskRes.options);
              // Match exact scaled bounds of the die-cut group (handles single-path pt->px ungrouped SVGs!)
              const maskScaleX = boxW / (maskGroup.width || 1);
              const maskScaleY = boxH / (maskGroup.height || 1);
              maskGroup.set({
                scaleX: maskScaleX,
                scaleY: maskScaleY,
                left: CANVAS_WIDTH / 2 + (mCenterX - svgCenterX) * scale,
                top: CANVAS_HEIGHT / 2 + (mCenterY - svgCenterY) * scale,
                originX: "center",
                originY: "center",
              });
            }
          } catch {
            maskGroup = null;
          }
        }

        if (!maskGroup) {
          maskGroup = new fabric.Rect({
            left: group.left,
            top: group.top,
            originX: "center",
            originY: "center",
            width: boxW,
            height: boxH,
          });
        }

        maskTemplateRef.current = maskGroup;
        dieCutMetaRef.current = {
          scale,
          unitScale,
          svgCenterX,
          svgCenterY,
          boxW,
          boxH,
          centerX: group.left,
          centerY: group.top,
          panels,
        };

        // Create exact-shape box background filled with the chosen box color
        const boxBg = await maskGroup.clone();
        applyFillRecursive(boxBg, boxBgColorRef.current || "#FFFFFF");
        boxBg.set({
          id: makeId(),
          layerName: "Box background",
          isBoxBg: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          locked: true,
          dirty: true,
        });
        canvas.add(boxBg);

        // If user already generated an AI box design, re-layout it cleanly onto the new shape/size!
        if (lastDesignPackRef.current) {
          await renderFullAIDesign(canvas, lastDesignPackRef.current);
        } else {
          // Re-fit and re-clip any manually placed artwork or layers to match the new silhouette
          const existingArt = canvas
            .getObjects()
            .find((obj) => obj.isArtworkBg === true);
          if (existingArt) {
            const artScale = Math.max(
              boxW / (existingArt.width || boxW),
              boxH / (existingArt.height || boxH)
            );
            existingArt.set({
              left: group.left,
              top: group.top,
              scaleX: artScale,
              scaleY: artScale,
              clipPath: await createDieCutClipPath(),
              dirty: true,
            });
          }

          const allClipped = canvas
            .getObjects()
            .filter((obj) => !obj.isDieCut && !obj.isBoxBg);
          for (const layerObj of allClipped) {
            layerObj.set({
              clipPath: await createDieCutClipPath(),
              dirty: true,
            });
          }
        }

        keepDieCutOnTop(canvas);
        drawGuidesOverlay(canvas, showGuidesRef.current);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);

        onError?.(null);
        onShapeLoaded?.(selectedShape);
      } catch (err) {
        if (!cancelled) {
          onError?.("Could not load the box shape. Please try again.");
        }
      }
    }

    loadShape();

    return () => {
      cancelled = true;
    };
  }, [
    selectedShape,
    onShapeLoaded,
    onError,
    keepDieCutOnTop,
    syncLayers,
    syncSelection,
    saveHistory,
    createDieCutClipPath,
    renderFullAIDesign,
  ]);

  // 3. Apply zoom level (+, -, Fit) when changed by toolbar buttons
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    if (Math.abs(canvas.getZoom() - zoom) < 0.005) return;

    if (zoom === 1) {
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    } else {
      const center = new fabric.Point(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
      canvas.zoomToPoint(center, zoom);
    }
    canvas.renderAll();
  }, [zoom]);

  // 4. Expose simple editor actions to the parent workspace
  useImperativeHandle(ref, () => ({
    async addText() {
      const canvas = fabricRef.current;
      if (!canvas) return;

      const textObj = new fabric.IText("Your text", {
        id: makeId(),
        layerName: "Text: Your text",
        left: CANVAS_WIDTH / 2,
        top: CANVAS_HEIGHT / 2,
        originX: "center",
        originY: "center",
        fontFamily: resolveFontFamily("Inter"),
        fontLabel: "Inter",
        fontSize: 32,
        fill: "#1B1B1B",
        fontWeight: "normal",
        clipPath: await createDieCutClipPath(),
        locked: false,
      });

      canvas.add(textObj);
      keepDieCutOnTop(canvas);
      canvas.setActiveObject(textObj);
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    async addLogo(dataUrl, fileName) {
      const canvas = fabricRef.current;
      if (!canvas) return;

      try {
        const img = await fabric.FabricImage.fromURL(dataUrl);
        // Scale down large logos so they fit comfortably on the box
        const maxLogoSize = 180;
        const scale = Math.min(
          maxLogoSize / (img.width || maxLogoSize),
          maxLogoSize / (img.height || maxLogoSize),
          1
        );

        img.scale(scale);
        img.set({
          id: makeId(),
          layerName: `Logo: ${fileName.slice(0, 18)}`,
          left: CANVAS_WIDTH / 2,
          top: CANVAS_HEIGHT / 2,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: false,
        });

        canvas.add(img);
        keepDieCutOnTop(canvas);
        canvas.setActiveObject(img);
        canvas.renderAll();
        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not add that logo image. Please try another file.");
      }
    },

    updateSelectedProp(prop, value) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      if (prop === "fontFamily") {
        active.set({
          fontLabel: value,
          fontFamily: resolveFontFamily(value),
        });
      } else {
        active.set(prop, value);
      }
      canvas.renderAll();
      syncSelection(canvas);
      syncLayers(canvas);
      saveHistory(canvas);
    },

    deleteSelected() {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      canvas.remove(active);
      canvas.discardActiveObject();
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    deleteLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      canvas.remove(target);
      if (canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    selectLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut || target.locked) return;

      canvas.setActiveObject(target);
      canvas.renderAll();
      syncSelection(canvas);
    },

    toggleLockLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      const nextLocked = !target.locked;
      target.set({
        locked: nextLocked,
        selectable: !nextLocked,
        evented: !nextLocked,
        lockMovementX: nextLocked,
        lockMovementY: nextLocked,
        lockRotation: nextLocked,
        lockScalingX: nextLocked,
        lockScalingY: nextLocked,
        hasControls: !nextLocked,
        hasBorders: !nextLocked,
      });

      if (nextLocked && canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }

      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    toggleVisibleLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target) return;

      const nextVisible = target.visible === false;
      target.set("visible", nextVisible);
      if (!nextVisible && canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }

      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    moveLayer(id, direction) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      if (direction === "up") {
        canvas.bringObjectForward(target);
      } else {
        canvas.sendObjectBackwards(target);
      }

      keepDieCutOnTop(canvas);
      canvas.renderAll();
      syncLayers(canvas);
      saveHistory(canvas);
    },

    setBackgroundColor(color) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      boxBgColorRef.current = color;
      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      if (boxBg) {
        applyFillRecursive(boxBg, color);
      }
      canvas.renderAll();
      saveHistory(canvas);
    },

    async setArtworkBackground(imageUrl) {
      const canvas = fabricRef.current;
      if (!canvas || !imageUrl) return;

      try {
        const img = await fabric.FabricImage.fromURL(imageUrl);

        // Remove any previous AI artwork background so it replaces cleanly
        const oldBg = canvas
          .getObjects()
          .filter((obj) => obj.isArtworkBg === true);
        oldBg.forEach((obj) => canvas.remove(obj));

        // Fit and clip to the exact die-cut silhouette
        const dieCut = canvas.getObjects().find((obj) => obj.isDieCut === true);
        const targetW = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
        const targetH = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
        const centerX = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
        const centerY = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;

        const scale = Math.max(
          targetW / (img.width || targetW),
          targetH / (img.height || targetH)
        );

        img.scale(scale);
        img.set({
          id: makeId(),
          layerName: "AI Artwork",
          isArtworkBg: true,
          left: centerX,
          top: centerY,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          // Locked by default so users do not drag the background by mistake
          locked: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
        });

        canvas.add(img);
        keepDieCutOnTop(canvas);
        drawGuidesOverlay(canvas, showGuidesRef.current);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not place that artwork on the canvas.");
      }
    },

    async applyFullAIDesign(designPack, userAssets = null) {
      const canvas = fabricRef.current;
      if (!canvas || !designPack) return;

      try {
        lastDesignPackRef.current = designPack;
        if (userAssets) {
          lastUserAssetsRef.current = userAssets;
        }
        await renderFullAIDesign(canvas, designPack, userAssets);

        keepDieCutOnTop(canvas);
        drawGuidesOverlay(canvas, showGuidesRef.current);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch (err) {
        console.error("[EditorCanvas] Failed to apply AI design:", err);
        onError?.("Could not place the generated design on the canvas.");
      }
    },

    applyImageLighting(lighting) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.type !== "image" || active.isDieCut || active.locked) return;

      applyLightingFiltersToImage(active, lighting);
      canvas.renderAll();
      syncSelection(canvas);
      saveHistory(canvas);
    },

    // Photoshop-style effects (Shadow, Glow, Stroke, Gradient, Spacing, Skew) for any selected object
    applyEffects(effects = {}) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      if ("shadowEnabled" in effects) {
        if (effects.shadowEnabled) {
          active.set(
            "shadow",
            new fabric.Shadow({
              color: effects.shadowColor || "rgba(0,0,0,0.35)",
              blur: Number(effects.shadowBlur ?? 12),
              offsetX: 0,
              offsetY: Number(effects.shadowOffsetY ?? 4),
            })
          );
        } else {
          active.set("shadow", null);
        }
      }

      if ("strokeWidth" in effects) {
        const sw = Number(effects.strokeWidth || 0);
        active.set({
          stroke: sw > 0 ? effects.stroke || "#FFFFFF" : null,
          strokeWidth: sw,
          paintFirst: "stroke",
        });
      }

      if ("charSpacing" in effects) {
        active.set("charSpacing", Number(effects.charSpacing || 0));
      }

      if ("skewX" in effects) {
        active.set("skewX", Number(effects.skewX || 0));
      }

      if ("gradientEnabled" in effects) {
        if (effects.gradientEnabled) {
          const w = active.width || 200;
          active.set(
            "fill",
            new fabric.Gradient({
              type: "linear",
              coords: { x1: 0, y1: 0, x2: w, y2: 0 },
              colorStops: [
                { offset: 0, color: effects.gradStart || "#0B4635" },
                { offset: 1, color: effects.gradEnd || "#C8941A" },
              ],
            })
          );
        } else {
          active.set("fill", effects.solidFill || "#1B1B1B");
        }
      }

      active.setCoords();
      canvas.renderAll();
      syncSelection(canvas);
      saveHistory(canvas);
    },

    // Add a standalone editable Vector SVG element onto the canvas
    async addVectorSvg(svgText, label = "AI Vector") {
      const canvas = fabricRef.current;
      if (!canvas || !svgText) return;

      try {
        const result = await fabric.loadSVGFromString(svgText);
        const objects = (result.objects || []).filter(Boolean);
        if (objects.length === 0) {
          onError?.("Could not read that vector element.");
          return;
        }

        const group = fabric.util.groupSVGElements(objects, result.options);
        const maxSize = 140;
        const scale = Math.min(
          maxSize / (group.width || maxSize),
          maxSize / (group.height || maxSize),
          1.5
        );
        group.scale(scale);
        group.set({
          id: makeId(),
          layerName: label.slice(0, 22),
          isAiLayer: true,
          left: CANVAS_WIDTH / 2,
          top: CANVAS_HEIGHT / 2,
          originX: "center",
          originY: "center",
          locked: false,
        });

        canvas.add(group);
        keepDieCutOnTop(canvas);
        canvas.setActiveObject(group);
        canvas.renderAll();
        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not place that vector element on the canvas.");
      }
    },

    async replaceSelectedImage(newDataUrl) {
      const canvas = fabricRef.current;
      if (!canvas || !newDataUrl) return;
      const active = canvas.getActiveObject();
      if (!active || active.type !== "image" || active.isDieCut) return;

      try {
        const oldW = active.getScaledWidth();
        const oldH = active.getScaledHeight();
        const newImg = await fabric.FabricImage.fromURL(newDataUrl);
        const newScale = Math.min(
          oldW / (newImg.width || oldW),
          oldH / (newImg.height || oldH)
        );
        newImg.scale(newScale);
        newImg.set({
          id: active.id,
          layerName: active.layerName,
          isAiLayer: active.isAiLayer,
          isHeroProduct: active.isHeroProduct,
          left: active.left,
          top: active.top,
          originX: active.originX,
          originY: active.originY,
          angle: active.angle,
          opacity: active.opacity,
          clipPath: active.clipPath,
          locked: false,
        });
        const idx = canvas.getObjects().indexOf(active);
        canvas.remove(active);
        canvas.insertAt(idx >= 0 ? idx : 1, newImg);
        keepDieCutOnTop(canvas);
        canvas.setActiveObject(newImg);
        canvas.renderAll();
        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not update the product image.");
      }
    },

    resetView() {
      const canvas = fabricRef.current;
      if (!canvas) return;
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.getObjects().forEach((obj) => obj.setCoords());
      canvas.calcOffset();
      canvas.renderAll();
      onZoomChange?.(1);
    },

    async undo() {
      const canvas = fabricRef.current;
      if (!canvas || historyIndexRef.current <= 0) return;

      isRestoringRef.current = true;
      historyIndexRef.current -= 1;
      await canvas.loadFromJSON(historyRef.current[historyIndexRef.current]);
      keepDieCutOnTop(canvas);
      canvas.renderAll();
      isRestoringRef.current = false;

      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      const restoredColor = readFillRecursive(boxBg);
      boxBgColorRef.current = restoredColor;
      onBoxBgChange?.(restoredColor);

      syncLayers(canvas);
      syncSelection(canvas);
      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },

    async redo() {
      const canvas = fabricRef.current;
      if (
        !canvas ||
        historyIndexRef.current >= historyRef.current.length - 1
      ) {
        return;
      }

      isRestoringRef.current = true;
      historyIndexRef.current += 1;
      await canvas.loadFromJSON(historyRef.current[historyIndexRef.current]);
      keepDieCutOnTop(canvas);
      canvas.renderAll();
      isRestoringRef.current = false;

      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      const restoredColor = readFillRecursive(boxBg);
      boxBgColorRef.current = restoredColor;
      onBoxBgChange?.(restoredColor);

      syncLayers(canvas);
      syncSelection(canvas);
      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },

    exportDataURL(includeDieCut = true, multiplier = 3) {
      const canvas = fabricRef.current;
      if (!canvas) return null;

      // Save current zoom/pan and selection so export is clean and full-size
      const savedVpt = [...canvas.viewportTransform];
      const prevBg = canvas.backgroundColor;
      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.backgroundColor = "#FFFFFF";

      const dieCuts = canvas.getObjects().filter((obj) => obj.isDieCut === true);
      const guides = canvas.getObjects().filter((obj) => obj.isGuide === true);
      const prevVis = dieCuts.map((obj) => obj.visible);
      const prevGuideVis = guides.map((obj) => obj.visible);

      guides.forEach((obj) => obj.set("visible", false));
      if (!includeDieCut) {
        dieCuts.forEach((obj) => obj.set("visible", false));
      }

      canvas.renderAll();
      const dataUrl = canvas.toDataURL({
        format: "png",
        multiplier,
      });

      // Restore die-cut & guide visibility, background, and user zoom
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      guides.forEach((obj, idx) => obj.set("visible", prevGuideVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      return dataUrl;
    },

    exportVectorSVG(includeDieCut = true, forPdf = false) {
      const canvas = fabricRef.current;
      if (!canvas) return null;

      const savedVpt = [...canvas.viewportTransform];
      const prevBg = canvas.backgroundColor;
      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.backgroundColor = "#FFFFFF";

      const dieCuts = canvas.getObjects().filter((obj) => obj.isDieCut === true);
      const guides = canvas.getObjects().filter((obj) => obj.isGuide === true);
      const prevVis = dieCuts.map((obj) => obj.visible);
      const prevGuideVis = guides.map((obj) => obj.visible);
      guides.forEach((obj) => obj.set("visible", false));
      if (!includeDieCut) {
        dieCuts.forEach((obj) => obj.set("visible", false));
      }

      canvas.renderAll();
      let svgText = canvas.toSVG({
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
      });

      // Restore canvas state
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      guides.forEach((obj, idx) => obj.set("visible", prevGuideVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      if (forPdf && svgText) {
        // Map Next.js hashed font-family strings to crisp built-in PDF vector fonts for svg2pdf.js
        const mapPdfFont = (rawFont) => {
          if (/georgia|times/i.test(rawFont)) return "Times";
          if (/courier/i.test(rawFont)) return "Courier";
          return "Helvetica";
        };
        svgText = svgText
          .replace(/font-family="([^"]*)"/gi, (_, f) => `font-family="${mapPdfFont(f)}"`)
          .replace(/font-family:\s*([^;"']+)/gi, (_, f) => `font-family: ${mapPdfFont(f)}`);
      }

      return svgText;
    },

    // Export ONLY the die-cut vector lines (no artwork, no text, no background) for hybrid PDF
    exportDieCutVectorSVG() {
      const canvas = fabricRef.current;
      if (!canvas) return null;

      const savedVpt = [...canvas.viewportTransform];
      const prevBg = canvas.backgroundColor;
      const objects = canvas.getObjects();
      const prevVis = objects.map((obj) => obj.visible);

      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.backgroundColor = null;

      objects.forEach((obj) => {
        obj.set("visible", obj.isDieCut === true);
      });

      canvas.renderAll();
      const svgText = canvas.toSVG({
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
      });

      objects.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      return svgText;
    },

    // Stage 3 Part B: Print-readiness preflight check
    runPreflight() {
      const canvas = fabricRef.current;
      if (!canvas) return { issues: [], counts: { errors: 0, warnings: 0, ok: 0 } };

      const issues = [];
      const dieCutObj = canvas.getObjects().find((obj) => obj.isDieCut === true);
      const flatW = flatDimensionsRef.current?.width || 313;
      const pxPerMm = (dieCutObj ? dieCutObj.getScaledWidth() : CANVAS_WIDTH) / flatW;
      const insetPx = Math.min(18, Math.max(6, Math.round(5 * pxPerMm)));

      const meta = dieCutMetaRef.current;
      const u = meta?.unitScale || 1;
      const vx = meta?.panels?.viewBox?.minX || 0;
      const vy = meta?.panels?.viewBox?.minY || 0;
      const mapP = (panel, name) => {
        if (!panel || !meta) return null;
        const mapped = {
          name,
          cx:
            CANVAS_WIDTH / 2 +
            ((panel.x + panel.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
          cy:
            CANVAS_HEIGHT / 2 +
            ((panel.y + panel.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
          w: panel.width * u * meta.scale,
          h: panel.height * u * meta.scale,
        };
        mapped.left = mapped.cx - mapped.w / 2;
        mapped.right = mapped.cx + mapped.w / 2;
        mapped.top = mapped.cy - mapped.h / 2;
        mapped.bottom = mapped.cy + mapped.h / 2;
        mapped.safe = getPanelSafeRect(mapped, insetPx);
        return mapped;
      };

      const panels = [
        mapP(meta?.panels?.front, "Front"),
        mapP(meta?.panels?.back, "Back"),
        mapP(meta?.panels?.leftSide, "Left Side"),
        mapP(meta?.panels?.rightSide, "Right Side"),
        mapP(meta?.panels?.topFlap, "Top Flap"),
        mapP(meta?.panels?.bottomFlap, "Bottom Flap"),
      ].filter(Boolean);

      // Collect fold lines from the 4 main body panels
      const bodyPanels = panels.filter((p) => !/Flap/i.test(p.name));
      const foldXs = [];
      bodyPanels.forEach((p) => {
        if (!foldXs.some((x) => Math.abs(x - p.left) < 4)) foldXs.push(p.left);
        if (!foldXs.some((x) => Math.abs(x - p.right) < 4)) foldXs.push(p.right);
      });
      const sortedFoldXs = [...foldXs].sort((a, b) => a - b);
      // Inner vertical fold lines (exclude outermost left/right edges)
      const innerFoldXs =
        sortedFoldXs.length > 2 ? sortedFoldXs.slice(1, -1) : [];
      const bodyTopY = bodyPanels.length
        ? Math.min(...bodyPanels.map((p) => p.top))
        : null;
      const bodyBottomY = bodyPanels.length
        ? Math.max(...bodyPanels.map((p) => p.bottom))
        : null;

      const findPanelForRect = (rect) => {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const exact = panels.find(
          (p) => cx >= p.left && cx <= p.right && cy >= p.top && cy <= p.bottom
        );
        if (exact) return exact;
        let best = null;
        let bestDist = Infinity;
        for (const p of panels) {
          const d = Math.hypot(cx - p.cx, cy - p.cy);
          if (d < bestDist) {
            bestDist = d;
            best = p;
          }
        }
        return best;
      };

      const allObjects = canvas.getObjects().filter((obj) => obj.visible !== false);

      const findBgColorBehind = (targetObj, targetBounds) => {
        const cx = targetBounds.left + targetBounds.width / 2;
        const cy = targetBounds.top + targetBounds.height / 2;
        const idx = allObjects.indexOf(targetObj);
        for (let i = idx - 1; i >= 0; i--) {
          const bg = allObjects[i];
          if (
            bg.isDieCut ||
            bg.isGuide ||
            bg.isBoxBg ||
            bg.isArtworkBg ||
            bg.layerName === "Box Gradient Base" ||
            bg.layerName === "Hero Glow"
          ) {
            continue;
          }
          if (bg.type === "rect" && typeof bg.fill === "string" && /^#[0-9a-f]{6}$/i.test(bg.fill)) {
            const b = bg.getBoundingRect();
            if (cx >= b.left && cx <= b.left + b.width && cy >= b.top && cy <= b.top + b.height) {
              return bg.fill;
            }
          }
        }
        return boxBgColorRef.current || "#FFFFFF";
      };

      let minTextPt = Infinity;
      let anyCutOff = false;
      let anyCrossFold = false;
      let anyOutsideSafe = false;
      let minImageDpi = Infinity;
      let hasImages = false;
      let minContrast = Infinity;

      for (const obj of allObjects) {
        if (
          obj.isDieCut ||
          obj.isBoxBg ||
          obj.isArtworkBg ||
          obj.isGuide ||
          obj.layerName === "Box Gradient Base" ||
          obj.layerName === "Hero Glow"
        ) {
          continue;
        }

        const isText =
          obj.type === "i-text" || obj.type === "text" || obj.type === "textbox";
        const isImg = obj.type === "image";
        const isBadge = obj.layerName === "Back Badge Pill";
        const bounds = obj.getBoundingRect();
        const label = obj.layerName || (isText ? "Text" : isImg ? "Image" : "Item");

        // Skip decorative full-width bands/lines for fold & safe-zone checks
        const isBackgroundBand =
          obj.type === "rect" &&
          !isBadge &&
          /Band|Stripe|Frame|Header|Row Bg|Barcode/i.test(label);

        // 1. Text size (points) & Cut-off text & Contrast
        if (isText) {
          const effectivePx = (obj.fontSize || 12) * (obj.scaleY || 1);
          const fontMm = effectivePx / pxPerMm;
          const fontPt = fontMm / 0.352778;
          if (fontPt < minTextPt) minTextPt = fontPt;

          if (fontPt < 4.5) {
            issues.push({
              severity: "error",
              category: "Text size",
              layerId: obj.id,
              message: `"${label}" is too small (${fontPt.toFixed(1)} pt). Keep text at least 4.5 pt.`,
            });
          } else if (fontPt < 6) {
            issues.push({
              severity: "warning",
              category: "Text size",
              layerId: obj.id,
              message: `"${label}" is small (${fontPt.toFixed(1)} pt). Recommended 6 pt or larger.`,
            });
          }

          if (typeof obj.text === "string" && /(\.{3}|…)/.test(obj.text)) {
            anyCutOff = true;
            issues.push({
              severity: "error",
              category: "Cut-off text",
              layerId: obj.id,
              message: `"${label}" is cut off with "...". Shorten or widen it.`,
            });
          }

          if (typeof obj.fill === "string" && /^#[0-9a-f]{6}$/i.test(obj.fill)) {
            const bgHex = findBgColorBehind(obj, bounds);
            const ratio = getContrastRatio(obj.fill, bgHex);
            if (ratio < minContrast) minContrast = ratio;
            if (ratio < 4.5) {
              issues.push({
                severity: "warning",
                category: "Contrast",
                layerId: obj.id,
                message: `"${label}" has low contrast (${ratio.toFixed(1)}:1). Aim for 4.5:1 or higher.`,
              });
            }
          }
        }

        // 2. Image resolution (effective DPI)
        if (isImg) {
          hasImages = true;
          const printedWIn = Math.max(0.05, (obj.getScaledWidth() / pxPerMm) / 25.4);
          const printedHIn = Math.max(0.05, (obj.getScaledHeight() / pxPerMm) / 25.4);
          const dpi = Math.round(
            Math.min((obj.width || 1) / printedWIn, (obj.height || 1) / printedHIn)
          );
          if (dpi < minImageDpi) minImageDpi = dpi;

          if (dpi < 100) {
            issues.push({
              severity: "error",
              category: "Image resolution",
              layerId: obj.id,
              message: `"${label}" is blurry (${dpi} DPI). Use a larger image or shrink it (need 100+ DPI).`,
            });
          } else if (dpi < 200) {
            issues.push({
              severity: "warning",
              category: "Image resolution",
              layerId: obj.id,
              message: `"${label}" resolution is ${dpi} DPI. 200+ DPI is best for printing.`,
            });
          }
        }

        // 3. Crossing fold lines (ignore background, gradients, and hero)
        if (!obj.isHeroProduct && !isBackgroundBand && (isText || isImg || isBadge)) {
          const tol = 1.5;
          const crossesV = innerFoldXs.some(
            (fx) => bounds.left < fx - tol && bounds.left + bounds.width > fx + tol
          );
          const crossesH =
            (bodyTopY !== null &&
              bounds.top < bodyTopY - tol &&
              bounds.top + bounds.height > bodyTopY + tol) ||
            (bodyBottomY !== null &&
              bounds.top < bodyBottomY - tol &&
              bounds.top + bounds.height > bodyBottomY + tol);

          if (crossesV || crossesH) {
            anyCrossFold = true;
            issues.push({
              severity: "error",
              category: "Fold line",
              layerId: obj.id,
              message: `"${label}" crosses a fold line and may bend when folded.`,
            });
          }
        }

        // 4. Outside safe rectangle (text, logos, badges)
        if (!obj.isHeroProduct && !isBackgroundBand && (isText || isImg || isBadge)) {
          const panel = findPanelForRect(bounds);
          if (panel?.safe) {
            const s = panel.safe;
            const pad = 2;
            const outside =
              bounds.left < s.left - pad ||
              bounds.top < s.top - pad ||
              bounds.left + bounds.width > s.right + pad ||
              bounds.top + bounds.height > s.bottom + pad;
            if (outside) {
              anyOutsideSafe = true;
              if (isText) anyCutOff = true;
              issues.push({
                severity: "warning",
                category: "Safe zone",
                layerId: obj.id,
                message: `"${label}" goes outside the 5 mm safe zone of ${panel.name}.`,
              });
            }
          }
        }
      }

      // Add OK summary rows for passed checks
      if (minTextPt >= 6) {
        issues.push({
          severity: "ok",
          category: "Text size",
          message:
            minTextPt === Infinity
              ? "No text objects to check."
              : `All text is readable (smallest is ${minTextPt.toFixed(1)} pt).`,
        });
      }
      if (!anyCutOff) {
        issues.push({
          severity: "ok",
          category: "Cut-off text",
          message: "No cut-off text or ellipses found.",
        });
      }
      if (!anyCrossFold) {
        issues.push({
          severity: "ok",
          category: "Fold lines",
          message: "No text, logos, or badges cross a fold line.",
        });
      }
      if (!anyOutsideSafe) {
        issues.push({
          severity: "ok",
          category: "Safe zones",
          message: "All text, logos, and badges sit inside the 5 mm safe zones.",
        });
      }
      if (!hasImages || minImageDpi >= 200) {
        issues.push({
          severity: "ok",
          category: "Image resolution",
          message: hasImages
            ? `All images are sharp (${minImageDpi}+ DPI).`
            : "No placed images to check.",
        });
      }
      if (minContrast >= 4.5) {
        issues.push({
          severity: "ok",
          category: "Contrast",
          message:
            minContrast === Infinity
              ? "Text contrast looks good."
              : `All text contrast is at least ${minContrast.toFixed(1)}:1.`,
        });
      }

      const counts = {
        errors: issues.filter((i) => i.severity === "error").length,
        warnings: issues.filter((i) => i.severity === "warning").length,
        ok: issues.filter((i) => i.severity === "ok").length,
      };

      return {
        issues,
        counts,
        bleedNote: "Bleed is not included in this draft.",
      };
    },
  }));

  return (
    <div ref={wrapperRef} className="w-full flex items-center justify-center">
      {/* Light grid background behind the Fabric canvas */}
      <div
        className="rounded-[12px] border border-primary/15 shadow-sm overflow-hidden bg-white"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(11, 70, 53, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(11, 70, 53, 0.06) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <canvas ref={canvasElRef} />
      </div>
    </div>
  );
});

export default EditorCanvas;
