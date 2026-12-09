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

// Client-only Fabric.js canvas component (must be loaded with ssr: false)
const EditorCanvas = forwardRef(function EditorCanvas(
  {
    selectedShape,
    zoom,
    toolMode = "select",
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

        if (tObj.textLines.length > maxLines && textStr.length > 10) {
          let trimmed = textStr;
          while (trimmed.length > 6 && tObj.textLines.length > maxLines) {
            trimmed = trimmed.slice(0, -2).trim();
            tObj.set("text", `${trimmed}...`);
          }
        }

        canvas.add(tObj);
        return tObj;
      };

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
        x: front.cx,
        y: frontTopY + front.h * brandTopOffset,
        maxW: front.w * 0.85,
        fontSize: Math.max(18, Math.round(front.w * 0.2)),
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

      // Product Name under Wordmark + thin accent lines on both sides
      const brandBottomY = brandObj
        ? brandObj.top + (brandObj.height || 24) / 2
        : frontTopY + front.h * 0.24;
      const titleY = Math.min(
        frontTopY + front.h * 0.36,
        brandBottomY + Math.max(14, front.h * 0.055)
      );

      const titleObj = await addPanelText(plan?.productName, {
        layerName: `Title: ${plan?.productName}`,
        x: front.cx,
        y: titleY,
        maxW: front.w * 0.72,
        fontSize: Math.max(10, Math.round(front.w * 0.095)),
        fontLabel: pairing.title,
        fill: frontTextColor,
        fontWeight: "bold",
        charSpacing: 60,
        maxLines: 2,
      });

      const lineSpan = front.w * 0.12;
      await addVectorLine({
        layerName: "Title Accent Left",
        x1: front.cx - front.w * 0.44,
        y1: titleY,
        x2: front.cx - front.w * 0.44 + lineSpan,
        y2: titleY,
        stroke: accent,
        strokeWidth: 1.5,
      });
      await addVectorLine({
        layerName: "Title Accent Right",
        x1: front.cx + front.w * 0.44 - lineSpan,
        y1: titleY,
        x2: front.cx + front.w * 0.44,
        y2: titleY,
        stroke: accent,
        strokeWidth: 1.5,
      });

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
        x: front.cx,
        y: footerY - footerH * 0.17,
        maxW: front.w * 0.88,
        fontSize: Math.max(9, Math.round(front.w * 0.068)),
        fontLabel: pairing.body,
        fill: footerTagColor,
        maxLines: 1,
      });
      await addPanelText((plan?.netWeight || "NET WT 250g").toUpperCase(), {
        layerName: "Front: Net Weight",
        x: front.cx,
        y: footerY + footerH * 0.24,
        maxW: front.w * 0.82,
        fontSize: Math.max(9, Math.round(front.w * 0.058)),
        fontLabel: "Poppins",
        fill: footerNetColor,
        fontWeight: "bold",
        charSpacing: 80,
        maxLines: 1,
      });

      // =========================================================================
      // 5. LEFT & RIGHT SIDE PANELS — dominantDark + accent text & stripe
      // =========================================================================
      const sideTextColor = ensureContrast(accent, dominantDark, 4.5, cream, ink);
      const renderSidePanel = async (side, dir, label) => {
        if (!side || side.w < 22) return;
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
          h: side.h * 0.86,
          fill: accent,
        });
        await addPanelText((plan?.sideText || plan?.brandName || "").toUpperCase(), {
          layerName: `${label} Text`,
          x: side.cx,
          y: side.cy,
          maxW: side.h * 0.8,
          fontSize: Math.max(9, Math.round(side.w * 0.22)),
          fontLabel: pairing.title,
          fill: sideTextColor,
          fontWeight: "bold",
          angle: dir * 90,
          charSpacing: 60,
          maxLines: 1,
        });
      };

      await renderSidePanel(leftSide, -1, "Left Side");
      await renderSidePanel(rightSide, 1, "Right Side");

      // =========================================================================
      // 6. BACK PANEL — Cream Rounded Info Card + Dynamic Table Below Measured Body
      // =========================================================================
      if (back && back.w >= 65) {
        const backTop = back.cy - back.h / 2;
        const cardW = back.w * 0.88;
        const cardH = back.h * 0.86;
        const cardTop = backTop + back.h * 0.07;
        const padX = cardW * 0.08;
        const innerW = cardW - padX * 2;
        const leftEdge = back.cx - innerW / 2;
        const rightEdge = back.cx + innerW / 2;

        const cardInk = ensureContrast(ink, cream, 4.5, cream, ink);
        const cardTitleColor = ensureContrast(dominantDark, cream, 4.5, cream, ink);

        // Cream rounded info card (NOT covering the whole panel)
        await addVectorRect({
          layerName: "Back Info Card",
          x: back.cx,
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
            x: back.cx,
            y: cardTop + cardH * 0.09,
            maxW: innerW,
            fontSize: Math.max(10, Math.round(back.w * 0.09)),
            fontLabel: pairing.title,
            fill: cardTitleColor,
            fontWeight: "bold",
            maxLines: 1,
          }
        );

        const headlineBottom = headlineObj
          ? headlineObj.top + (headlineObj.height || 14) / 2
          : cardTop + cardH * 0.15;

        const bodyStartY = headlineBottom + 10;
        const bodyObj = await addPanelText(plan?.backBody, {
          layerName: "Back: Story",
          x: back.cx,
          y: bodyStartY,
          maxW: innerW,
          fontSize: Math.max(9, Math.round(back.w * 0.056)),
          fontLabel: pairing.body,
          fill: cardInk,
          lineHeight: 1.25,
          maxLines: 3,
        });

        // Position bodyObj so its top sits cleanly below headlineBottom, then measure real bottom
        let measuredBodyBottom = bodyStartY + 18;
        if (bodyObj) {
          const bh = bodyObj.height || 24;
          bodyObj.set("top", bodyStartY + bh / 2);
          bodyObj.setCoords();
          measuredBodyBottom = bodyStartY + bh;
        }

        // Vector Nutrition / Specifications Table placed below REAL measured bottom of backBody
        const rows = Array.isArray(plan?.tableRows) ? plan.tableRows.slice(0, 4) : [];
        const cardBottom = cardTop + cardH;
        const backFootY = cardBottom - cardH * 0.09;
        const tableTop = Math.min(measuredBodyBottom + 10, backFootY - 68);
        const maxAvailTableH = Math.max(54, backFootY - cardH * 0.08 - tableTop);
        const tableH = Math.min(cardH * 0.44, maxAvailTableH);
        const headerRowH = tableH * 0.24;
        const rowH = (tableH - headerRowH) / Math.max(rows.length, 1);

        const tableHeaderText = ensureContrast(cream, dominantDark, 4.5, cream, ink);
        const tableRowText = ensureContrast(ink, "#FFFFFF", 4.5, cream, ink);
        const tableValColor = ensureContrast(dominantDark, "#FFFFFF", 4.5, cream, ink);

        await addVectorRect({
          layerName: "Back Table Frame",
          x: back.cx,
          y: tableTop + tableH / 2,
          w: innerW,
          h: tableH,
          fill: "#FFFFFF",
          stroke: dominantDark,
          strokeWidth: 1,
        });
        await addVectorRect({
          layerName: "Back Table Header",
          x: back.cx,
          y: tableTop + headerRowH / 2,
          w: innerW,
          h: headerRowH,
          fill: dominantDark,
        });
        await addPanelText((plan?.tableTitle || "SPECIFICATIONS").toUpperCase(), {
          layerName: "Back Table Title",
          x: leftEdge + 5,
          y: tableTop + headerRowH / 2,
          maxW: innerW - 10,
          fontSize: Math.max(9, Math.round(back.w * 0.06)),
          fontLabel: "Poppins",
          fill: tableHeaderText,
          fontWeight: "bold",
          originX: "left",
          textAlign: "left",
          charSpacing: 50,
          maxLines: 1,
        });

        for (let rIdx = 0; rIdx < rows.length; rIdx++) {
          const [label, val] = rows[rIdx];
          const rowY = tableTop + headerRowH + rowH * rIdx + rowH / 2;
          if (rIdx % 2 === 1) {
            await addVectorRect({
              layerName: `Table Row Bg ${rIdx + 1}`,
              x: back.cx,
              y: rowY,
              w: innerW - 2,
              h: rowH - 1,
              fill: "#F3F5F4",
            });
          }
          if (rIdx > 0) {
            await addVectorLine({
              layerName: `Table Divider ${rIdx}`,
              x1: leftEdge,
              y1: tableTop + headerRowH + rowH * rIdx,
              x2: rightEdge,
              y2: tableTop + headerRowH + rowH * rIdx,
              stroke: "#D4DDD8",
              strokeWidth: 0.75,
            });
          }
          await addPanelText(label, {
            layerName: `Table Label: ${label}`,
            x: leftEdge + 5,
            y: rowY,
            maxW: innerW * 0.46,
            fontSize: Math.max(9, Math.round(back.w * 0.048)),
            fontLabel: pairing.body,
            fill: tableRowText,
            originX: "left",
            textAlign: "left",
            maxLines: 1,
          });
          await addPanelText(val, {
            layerName: `Table Value: ${val}`,
            x: rightEdge - 5,
            y: rowY,
            maxW: innerW * 0.44,
            fontSize: Math.max(9, Math.round(back.w * 0.048)),
            fontLabel: "Poppins",
            fill: tableValColor,
            fontWeight: "bold",
            originX: "right",
            textAlign: "right",
            maxLines: 1,
          });
        }

        // Bottom Back Footer inside card: Quality Badge + Vector Barcode
        const badgeTextColor = ensureContrast(ink, accent, 4.5, cream, ink);
        await addVectorRect({
          layerName: "Back Badge Pill",
          x: leftEdge + innerW * 0.28,
          y: backFootY,
          w: innerW * 0.52,
          h: cardH * 0.085,
          fill: accent,
          rx: 4,
        });
        await addPanelText((plan?.badgeText || "QUALITY").toUpperCase(), {
          layerName: "Back: Badge",
          x: leftEdge + innerW * 0.28,
          y: backFootY,
          maxW: innerW * 0.46,
          fontSize: Math.max(9, Math.round(back.w * 0.05)),
          fontLabel: "Poppins",
          fill: badgeTextColor,
          fontWeight: "bold",
          maxLines: 1,
        });

        // Vector barcode bars on bottom-right
        const barAreaW = innerW * 0.34;
        const barStartX = rightEdge - barAreaW;
        const barPattern = [2, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 2];
        const barStep = barAreaW / barPattern.length;
        for (let bIdx = 0; bIdx < barPattern.length; bIdx++) {
          await addVectorRect({
            layerName: `Barcode ${bIdx + 1}`,
            x: barStartX + barStep * bIdx + barStep / 2,
            y: backFootY,
            w: Math.max(1, barPattern[bIdx] * (barStep * 0.32)),
            h: cardH * 0.085,
            fill: "#1B1B1B",
          });
        }
      }

      // =========================================================================
      // 7. TOP TUCK FLAP — dominantDark band + centered inverted (180 deg) text
      // =========================================================================
      if (topFlap && topFlap.h >= 24) {
        const flapTextColor = ensureContrast(cream, dominantDark, 4.5, cream, ink);
        await addVectorRect({
          layerName: "Top Flap Band",
          x: topFlap.cx,
          y: topFlap.cy,
          w: topFlap.w * 0.92,
          h: topFlap.h * 0.72,
          fill: dominantDark,
          rx: 4,
        });
        await addPanelText((plan?.flapText || plan?.brandName || "OPEN HERE").toUpperCase(), {
          layerName: "Top Flap Text",
          x: topFlap.cx,
          y: topFlap.cy,
          maxW: topFlap.w * 0.78,
          fontSize: Math.max(9, Math.round(topFlap.h * 0.22)),
          fontLabel: "Poppins",
          fill: flapTextColor,
          fontWeight: "bold",
          angle: 180,
          charSpacing: 80,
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

    artworks.forEach((obj) => canvas.sendObjectToBack(obj));
    boxBgs.forEach((obj) => canvas.sendObjectToBack(obj));
    dieCuts.forEach((obj) => canvas.bringObjectToFront(obj));
  }, []);

  // Build a clean array of layers for the Right Panel (top layer first)
  const syncLayers = useCallback(
    (canvas) => {
      if (!canvas) return;
      const objects = canvas.getObjects().filter((obj) => !obj.isBoxBg);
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
      const prevVis = dieCuts.map((obj) => obj.visible);

      if (!includeDieCut) {
        dieCuts.forEach((obj) => obj.set("visible", false));
      }

      canvas.renderAll();
      const dataUrl = canvas.toDataURL({
        format: "png",
        multiplier,
      });

      // Restore die-cut visibility, background, and user zoom
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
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
      const prevVis = dieCuts.map((obj) => obj.visible);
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
