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
import { mulberry32 } from "../lib/random";
import { FRONT_REGISTRY } from "../lib/layouts/front";
import { SIDE_REGISTRY } from "../lib/layouts/sides";
import { BACK_REGISTRY, drawTopFlap } from "../lib/layouts/back";
import { proofFabricObject } from "../lib/printColor";
import { chooseLayoutSpec } from "../lib/layouts/chooseLayoutSpec";
import { paletteForTone } from "../lib/palettes";
import { applyLightingFiltersToImage } from "../lib/layouts/lighting";
import { createPatternLayer } from "../lib/patterns";
import { applySceneLighting, getSceneLighting } from "../lib/sceneLighting";
import {
  createPanelCenterGlow,
  createPaperGrainLayer,
  buildShadow,
  buildGradient,
  normalizeStops,
  DEFAULT_SHADOW,
  DEFAULT_MERGE,
} from "../lib/effects";
import {
  makeId,
  getContrastRatio,
  resolveFontFamily,
  loadCanvasFonts,
  getPanelSafeRect,
} from "../lib/layouts/helpers";
import { prepareTextOutlines, withOutlinedText } from "../lib/export/outlineText";
import { buildNutritionSvg } from "../lib/nutritionLabel";

// The AI back layout (lib/layouts/back.js) draws a sample nutrition table and text.
// While a real label is on the box: hide that table and any back text under the label.
// label = null shows them again. Only layers hidden here come back (pfHiddenByLabel).
// shortcut: checked when the label is placed, not while it is dragged; Layers can show/hide by hand.
const AUTO_TABLE_LAYER = /^Back: (Table|Row|Value)/;
const makeRoomForLabel = (canvas, label) => {
  const r = label?.getBoundingRect();
  canvas.getObjects().forEach((obj) => {
    const name = obj.layerName || "";
    if (!name.startsWith("Back: ")) return;
    let hide = false;
    if (r) {
      const o = obj.getBoundingRect();
      const overlaps = o.left < r.left + r.width && r.left < o.left + o.width && o.top < r.top + r.height && r.top < o.top + o.height;
      hide = AUTO_TABLE_LAYER.test(name) || overlaps;
    }
    if (hide && obj.visible !== false) obj.set({ visible: false, pfHiddenByLabel: true });
    else if (!hide && obj.pfHiddenByLabel) obj.set({ visible: true, pfHiddenByLabel: false });
  });
};

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
// Largest on-screen size of the canvas in AI Designer mode
const MAX_DISPLAY_WIDTH = 1600;
// The design (artboard) always lives in an 800x600 area. The screen can show
// more than that: in Edit Mode the canvas fills the whole window, Figma style,
// and you pan/zoom around the artboard. Exports always crop to this area.
const ARTBOARD = { x: 0, y: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT };
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 8;
const ARTBOARD_CROP = { left: 0, top: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT };
const clampZoom = (z) => Math.min(Math.max(Number(z.toFixed(3)), MIN_ZOOM), MAX_ZOOM);

// Custom properties we want Fabric to keep when saving/restoring undo history
const CUSTOM_PROPS = [
  "id",
  "layerName",
  "isDieCut",
  "isArtworkBg",
  "isBoxBg",
  "isAiLayer",
  "isHeroProduct",
  "isPatternLayer",
  "isEffectLayer",
  "isOrnamentLayer",
  "isTextureLayer",
  "isBackgroundBand",
  "globalCompositeOperation",
  "excludeFromExport",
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
  "pfFill",
  "pfShadow",
  "pfBlur",
  "pfTint",
  "pfMerge",
  "pfMergeFor",
  "pfMergeRole",
  "pfBoxLight",
  "isSceneLight",
  "isNutritionLabel",
  "nutritionData",
  "pfHiddenByLabel",
  "rx",
  "ry",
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

// Layers that are backgrounds or box parts: never shrink or move these to fit a panel
const FIT_SKIP_FLAGS = [
  "isDieCut",
  "isBoxBg",
  "isGuide",
  "isArtworkBg",
  "isBackgroundBand",
  "isPatternLayer",
  "isEffectLayer",
  "isTextureLayer",
];
// After a new box size, keep the design of each panel inside that panel.
// All the layers drawn for one panel (title, text, card, table, barcode...) are
// shrunk together as one block if they are too big, then slid back inside, so the
// layout stays the same, just smaller. Full-panel backgrounds are left alone.
function fitPanelContent(objects, safe) {
  if (!safe || !objects?.length) return;
  const items = [];
  objects.forEach((obj) => {
    if (!obj || obj.locked) return;
    if (FIT_SKIP_FLAGS.some((flag) => obj[flag])) return;
    obj.setCoords();
    const br = obj.getBoundingRect();
    if (!br.width && !br.height) return;
    // A shape that covers (almost) the whole panel is a background: don't count it
    if (br.width >= safe.w * 0.9 && br.height >= safe.h * 0.9 && obj.type === "rect") return;
    items.push({ obj, br });
  });
  if (items.length === 0) return;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  items.forEach(({ br }) => {
    minX = Math.min(minX, br.left);
    minY = Math.min(minY, br.top);
    maxX = Math.max(maxX, br.left + br.width);
    maxY = Math.max(maxY, br.top + br.height);
  });
  const blockW = Math.max(1, maxX - minX);
  const blockH = Math.max(1, maxY - minY);
  const shrink = Math.min(1, safe.w / blockW, safe.h / blockH);

  // Where the block goes: same place if it already fits, else pulled inside the panel
  const newW = blockW * shrink;
  const newH = blockH * shrink;
  let left = minX + (blockW - newW) / 2;
  let top = minY + (blockH - newH) / 2;
  left = Math.min(Math.max(left, safe.left), safe.right - newW);
  top = Math.min(Math.max(top, safe.top), safe.bottom - newH);
  if (newW > safe.w) left = safe.cx - newW / 2;
  if (newH > safe.h) top = safe.cy - newH / 2;

  if (shrink > 0.995 && Math.abs(left - minX) < 0.5 && Math.abs(top - minY) < 0.5) return;

  items.forEach(({ obj }) => {
    const c = obj.getCenterPoint();
    const nx = left + (c.x - minX) * shrink;
    const ny = top + (c.y - minY) * shrink;
    obj.set({
      scaleX: (obj.scaleX || 1) * shrink,
      scaleY: (obj.scaleY || 1) * shrink,
    });
    obj.setPositionByOrigin(new fabric.Point(nx, ny), "center", "center");
    obj.setCoords();
  });
}

// Helper to recursively apply solid fill to SVG group backgrounds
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

// ----- Style tools helpers (shadow, gradient, stroke, blend, blur) -----
const FILLABLE_TYPES = ["i-text", "text", "textbox", "rect", "circle", "ellipse", "triangle", "polygon", "path", "group"];

// Fill every child of an SVG group with the same paint (gradient sized per child)
function applyPaintRecursive(obj, makePaint) {
  if (!obj) return;
  if (typeof obj.getObjects === "function") {
    obj.getObjects().forEach((child) => applyPaintRecursive(child, makePaint));
    obj.set("dirty", true);
  } else if (obj.fill !== null && obj.fill !== "" && obj.fill !== "none") {
    obj.set("fill", makePaint(obj));
  }
}

function applyStrokeRecursive(obj, color, width) {
  if (!obj) return;
  if (typeof obj.getObjects === "function") {
    obj.getObjects().forEach((child) => applyStrokeRecursive(child, color, width));
    obj.set("dirty", true);
  } else {
    obj.set({ stroke: width > 0 ? color : null, strokeWidth: width, paintFirst: "stroke", strokeLineJoin: "round" });
  }
}

// Read back what the style card needs from a Fabric object
function readStyle(obj) {
  const sh = obj.shadow;
  const saved = obj.pfShadow || null;
  const fill = obj.fill;
  const pf = obj.pfFill || null;
  let fillMode = "solid";
  if (pf && (pf.mode === "linear" || pf.mode === "radial")) fillMode = pf.mode;
  else if (fill && typeof fill === "object" && fill.type) fillMode = fill.type === "radial" ? "radial" : "linear";
  let stops = pf?.stops;
  if (!stops && fill && typeof fill === "object" && Array.isArray(fill.colorStops)) {
    stops = fill.colorStops.map((c) => ({ color: c.color, offset: c.offset }));
  }
  const firstChild = typeof obj.getObjects === "function" ? obj.getObjects()[0] : null;
  const strokeSrc = firstChild || obj;
  return {
    fillMode,
    gradient: {
      angle: pf?.angle ?? 0,
      stops: normalizeStops(stops || ["#4B32C3", "#D63A7A"]),
    },
    shadow: sh
      ? {
          enabled: true,
          color: saved?.color || "#000000",
          opacity: saved?.opacity ?? DEFAULT_SHADOW.opacity,
          blur: sh.blur ?? 0,
          x: sh.offsetX ?? 0,
          y: sh.offsetY ?? 0,
        }
      : { enabled: false, ...DEFAULT_SHADOW, ...(saved || {}) },
    strokeColor: typeof strokeSrc.stroke === "string" ? strokeSrc.stroke : "#FFFFFF",
    strokeWidth: strokeSrc.stroke ? strokeSrc.strokeWidth ?? 0 : 0,
    blendMode: obj.globalCompositeOperation || "source-over",
    cornerRadius: obj.type === "rect" ? obj.rx || 0 : null,
    imageBlur: obj.pfBlur || 0,
    canFill: FILLABLE_TYPES.includes(obj.type),
  };
}

// Rebuild an image's filters: lighting first, then blur
function rebuildImageFilters(img) {
  applyLightingFiltersToImage(img, {
    brightness: img.lightingBrightness || 0,
    contrast: img.lightingContrast || 0,
    saturation: img.lightingSaturation || 0,
    hue: img.lightingHue || 0,
  });
  if (img.pfTint && img.pfTint.alpha > 0) {
    img.filters = [
      ...(img.filters || []),
      new fabric.filters.BlendColor({ color: img.pfTint.color, mode: "tint", alpha: img.pfTint.alpha }),
    ];
    img.applyFilters();
  }
  const blur = Number(img.pfBlur || 0);
  if (blur > 0) {
    img.filters = [...(img.filters || []), new fabric.filters.Blur({ blur })];
    img.applyFilters();
  }
}

// Star / badge outline, centred on 0,0
function starPoints(points, outer, inner) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}


// ----- "Merge into design": make a product photo look lit by the box -----
// The photo gets helper layers that follow it: a glow behind it, a soft
// ground shadow, a light/shade layer and an edge colour blend clipped to the
// product's own shape, plus a colour-match tint and a shadow cast away from
// the light. All helpers carry pfMergeFor = the photo's id.
const LIGHT_DIRS = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  front: { x: -0.55, y: -0.8 },
};

// light = "left" | "right" | "top" | "front" or an angle in degrees
// (where the light comes FROM: 180 = left, -90 = top, 0 = right)
function lightDirOf(light) {
  if (typeof light === "number" && Number.isFinite(light)) {
    const a = (light * Math.PI) / 180;
    return { x: Math.cos(a), y: Math.sin(a) };
  }
  return LIGHT_DIRS[light] || LIGHT_DIRS.front;
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (n, sh) => (n >> sh) & 255;
  const m = (sh) => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t);
  return "#" + [m(16), m(8), m(0)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function rgbaHex(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

// Average colour of the design right around the photo (photo hidden)
function sampleSurroundColor(canvas, img) {
  try {
    const r = img.getBoundingRect();
    const pad = Math.max(12, Math.max(r.width, r.height) * 0.25);
    const area = {
      left: Math.max(0, r.left - pad),
      top: Math.max(0, r.top - pad),
      width: Math.min(CANVAS_WIDTH, r.width + pad * 2),
      height: Math.min(CANVAS_HEIGHT, r.height + pad * 2),
    };
    const hidden = canvas.getObjects().filter((o) => (o === img || o.pfMergeFor === img.id || o.isGuide || o.isDieCut) && o.visible);
    hidden.forEach((o) => o.set("visible", false));
    const savedVpt = [...canvas.viewportTransform];
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    const el = canvas.toCanvasElement(0.2, area);
    canvas.setViewportTransform(savedVpt);
    hidden.forEach((o) => o.set("visible", true));
    const data = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
    let rr = 0, gg = 0, bb = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      rr += data[i]; gg += data[i + 1]; bb += data[i + 2]; n++;
    }
    if (!n) return null;
    return "#" + [rr / n, gg / n, bb / n].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function copyTransform(target, img) {
  target.set({
    left: img.left,
    top: img.top,
    originX: img.originX,
    originY: img.originY,
    angle: img.angle || 0,
    flipX: img.flipX,
    flipY: img.flipY,
  });
}

// Move / resize the helper layers so they sit on the photo again
function layoutMergeLayers(canvas, img) {
  if (!img || !img.pfMerge) return;
  const helpers = canvas.getObjects().filter((o) => o.pfMergeFor === img.id);
  if (!helpers.length) return;
  const c = img.getCenterPoint();
  const w = img.getScaledWidth();
  const h = img.getScaledHeight();
  helpers.forEach((o) => {
    if (o.pfMergeRole === "glow") {
      const size = Math.max(w, h) * 1.8;
      o.set({ width: size, height: size, left: c.x, top: c.y, originX: "center", originY: "center", scaleX: 1, scaleY: 1 });
      o.fill.coords = { x1: size / 2, y1: size / 2, r1: 0, x2: size / 2, y2: size / 2, r2: size / 2 };
    } else if (o.pfMergeRole === "ground") {
      const gw = w * 1.05;
      const gh = Math.max(8, h * 0.12);
      // square with a round fade, squashed flat = soft oval shadow
      o.set({ width: gw, height: gw, left: c.x, top: c.y + h / 2 - gh * 0.3, originX: "center", originY: "center", scaleX: 1, scaleY: gh / gw });
      o.fill.coords = { x1: gw / 2, y1: gw / 2, r1: 0, x2: gw / 2, y2: gw / 2, r2: gw / 2 };
    } else {
      // light & edge layers: same size and transform as the photo
      o.set({ width: img.width, height: img.height, scaleX: img.scaleX, scaleY: img.scaleY });
      copyTransform(o, img);
      if (o.clipPath) {
        o.clipPath.set({ scaleX: img.scaleX, scaleY: img.scaleY });
        copyTransform(o.clipPath, img);
      }
    }
    o.set("dirty", true);
    o.setCoords();
  });
}

function removeMergeLayers(canvas, imgId) {
  canvas.getObjects().filter((o) => o.pfMergeFor === imgId).forEach((o) => canvas.remove(o));
}

async function buildMergeLayers(canvas, img, settings) {
  const m = { ...DEFAULT_MERGE, ...settings };
  removeMergeLayers(canvas, img.id);

  const surround = sampleSurroundColor(canvas, img) || "#808080";
  const dir = lightDirOf(m.light);
  const lightColor = "#FFF4E0";
  const glowColor = mixHex(surround, "#FFFFFF", 0.55);
  const helperBase = {
    pfMergeFor: img.id,
    isEffectLayer: true,
    locked: true,
    selectable: false,
    evented: false,
    hasControls: false,
    hasBorders: false,
    excludeFromExport: false,
  };

  // Colour match (tint the photo toward the box colours) + cast shadow away from the light
  img.set("pfTint", m.colorMatch > 0 ? { color: surround, alpha: m.colorMatch * 0.4 } : null);
  rebuildImageFilters(img);
  const reach = Math.max(img.getScaledWidth(), img.getScaledHeight());
  img.set(
    "shadow",
    new fabric.Shadow({
      color: `rgba(0,0,0,${(0.2 + m.strength * 0.35).toFixed(2)})`,
      blur: Math.round(reach * 0.08),
      offsetX: Math.round(-dir.x * reach * 0.04 * (0.5 + m.strength)),
      offsetY: Math.round(-dir.y * reach * 0.04 * (0.5 + m.strength)) + Math.round(reach * 0.015),
    })
  );

  const imgIndex = canvas.getObjects().indexOf(img);
  const below = [];
  const above = [];

  // AI designs already draw a "Light: Glow" behind the product: don't add a second one
  const hasAiGlow = canvas.getObjects().some((o) => o.layerName === "Light: Glow");
  if (m.glow > 0 && !hasAiGlow) {
    below.push(
      new fabric.Rect({
        ...helperBase,
        id: makeId(),
        layerName: "Product glow",
        pfMergeRole: "glow",
        width: 10,
        height: 10,
        fill: new fabric.Gradient({
          type: "radial",
          coords: { x1: 5, y1: 5, r1: 0, x2: 5, y2: 5, r2: 5 },
          colorStops: [
            { offset: 0, color: rgbaHex(glowColor, 0.85 * m.glow) },
            { offset: 0.45, color: rgbaHex(glowColor, 0.35 * m.glow) },
            { offset: 1, color: rgbaHex(glowColor, 0) },
          ],
        }),
        clipPath: img.clipPath ? await img.clipPath.clone() : null,
      })
    );
  }
  // AI designs already draw a "Product Shadow" under the product
  const hasAiGround = canvas.getObjects().some((o) => o.layerName === "Product Shadow");
  if (m.ground > 0 && !hasAiGround) {
    below.push(
      new fabric.Rect({
        ...helperBase,
        id: makeId(),
        layerName: "Product ground shadow",
        pfMergeRole: "ground",
        width: 10,
        height: 10,
        fill: new fabric.Gradient({
          type: "radial",
          coords: { x1: 5, y1: 5, r1: 0, x2: 5, y2: 5, r2: 5 },
          colorStops: [
            { offset: 0, color: `rgba(0,0,0,${(0.55 * m.ground).toFixed(3)})` },
            { offset: 0.6, color: `rgba(0,0,0,${(0.18 * m.ground).toFixed(3)})` },
            { offset: 1, color: "rgba(0,0,0,0)" },
          ],
        }),
        clipPath: img.clipPath ? await img.clipPath.clone() : null,
      })
    );
  }

  const makeShapeClip = async () => {
    const clip = await img.clone();
    clip.set({ shadow: null, clipPath: null, absolutePositioned: true, opacity: 1 });
    return clip;
  };

  if (m.strength > 0) {
    const w = img.width;
    const h = img.height;
    const half = Math.abs((w / 2) * dir.x) + Math.abs((h / 2) * dir.y);
    const len = Math.hypot(dir.x, dir.y) || 1;
    const dx = dir.x / len;
    const dy = dir.y / len;
    above.push(
      new fabric.Rect({
        ...helperBase,
        id: makeId(),
        layerName: "Product light",
        pfMergeRole: "light",
        width: w,
        height: h,
        globalCompositeOperation: "soft-light",
        fill: new fabric.Gradient({
          type: "linear",
          coords: { x1: w / 2 + dx * half, y1: h / 2 + dy * half, x2: w / 2 - dx * half, y2: h / 2 - dy * half },
          colorStops: [
            { offset: 0, color: rgbaHex(lightColor, 0.9 * m.strength) },
            { offset: 0.45, color: rgbaHex(lightColor, 0) },
            { offset: 1, color: `rgba(0,0,0,${(0.85 * m.strength).toFixed(3)})` },
          ],
        }),
        clipPath: await makeShapeClip(),
      })
    );
  }
  if (m.edge > 0) {
    const w = img.width;
    const h = img.height;
    const r = Math.hypot(w, h) / 2;
    above.push(
      new fabric.Rect({
        ...helperBase,
        id: makeId(),
        layerName: "Product edge blend",
        pfMergeRole: "edge",
        width: w,
        height: h,
        fill: new fabric.Gradient({
          type: "radial",
          coords: { x1: w / 2, y1: h / 2, r1: 0, x2: w / 2, y2: h / 2, r2: r },
          colorStops: [
            { offset: 0, color: rgbaHex(surround, 0) },
            { offset: 0.5, color: rgbaHex(surround, 0) },
            { offset: 1, color: rgbaHex(surround, 0.9 * m.edge) },
          ],
        }),
        clipPath: await makeShapeClip(),
      })
    );
  }

  below.forEach((o, i) => canvas.insertAt(imgIndex + i, o));
  const newIndex = canvas.getObjects().indexOf(img);
  above.forEach((o, i) => canvas.insertAt(newIndex + 1 + i, o));
  img.set("pfMerge", m);
  layoutMergeLayers(canvas, img);
}

// ----- Box lighting: one soft light layer over the whole printed sheet -----
const LIGHT_TONES = { warm: "#FFE3B3", neutral: "#FFFFFF", cool: "#D5E6FF" };

// Client-only Fabric.js canvas component (must be loaded with ssr: false)
const EditorCanvas = forwardRef(function EditorCanvas(
  {
    selectedShape,
    zoom,
    toolMode = "select",
    showGuides = false,
    showTexture = true,
    flatDimensions = null,
    fullscreen = false,
    viewInsets = null,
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
  const pixelRatioRef = useRef(null);
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);
  const boxBgColorRef = useRef("#FFFFFF");
  const maskTemplateRef = useRef(null);
  const dieCutMetaRef = useRef(null);
  const lastDesignPackRef = useRef(null);
  const lastLayoutSpecRef = useRef(null);
  const lastSeedRef = useRef(null);
  const lastFixedFactsRef = useRef(null);
  const lastShapeRef = useRef(selectedShape);
  const lastUserAssetsRef = useRef(null);
  const toolModeRef = useRef(toolMode);
  const isSpaceHeldRef = useRef(false);
  const showGuidesRef = useRef(showGuides);
  const showTextureRef = useRef(showTexture);
  const flatDimensionsRef = useRef(flatDimensions);
  // View (pan + zoom) state. baseScale = zoom level that counts as "100%".
  const fullscreenRef = useRef(fullscreen);
  const viewInsetsRef = useRef(viewInsets);
  const baseScaleRef = useRef(1);
  const viewTouchedRef = useRef(false);
  const updateSizeRef = useRef(null);
  const fitViewRef = useRef(null);
  const styleHistoryTimerRef = useRef(null);
  const mergeQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    lastShapeRef.current = selectedShape;
  }, [selectedShape]);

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
      // The front option's colour tone (rich / deep / light) colours the whole box
      const colors = paletteForTone(plan?.colors || {}, designPack.layoutSpec?.tone) || {};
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

      const dieCutObj = canvas.getObjects().find((obj) => obj.isDieCut === true);
      const flatW = flatDimensionsRef.current?.width || 313;
      const pxPerMm = (dieCutObj ? dieCutObj.getScaledWidth() : CANVAS_WIDTH) / flatW;
      const insetPx = Math.min(18, Math.max(6, Math.round(5 * pxPerMm)));

      const frontSafe = getPanelSafeRect(front, insetPx);
      const backSafe = getPanelSafeRect(back, insetPx);
      const leftSafe = getPanelSafeRect(leftSide, insetPx);
      const rightSafe = getPanelSafeRect(rightSide, insetPx);
      const topFlapSafe = getPanelSafeRect(topFlap, Math.min(insetPx, 8));

      const seed = Number(designPack.seed) || 1;
      const layoutSpec =
        designPack.layoutSpec ||
        chooseLayoutSpec(
          plan?.style || "Modern",
          { frontAspect: front.w / (front.h || 1) },
          seed
        );
      lastSeedRef.current = seed;
      lastLayoutSpecRef.current = layoutSpec;

      const rng = mulberry32(seed);
      const palette = {
        dominant,
        dominantDark,
        dominantLight,
        accent,
        accentDark,
        cream,
        ink,
      };
      const fixedFacts = lastFixedFactsRef.current || null;
      const mergedAssets = {
        ...assets,
        heroUrl: assets.productDataUrl || heroUrl,
        logoUrl: assets.logoDataUrl || logoUrl,
      };
      const boxRect = { cx: boxCX, cy: boxCY, w: boxW, h: boxH };
      const patternId = layoutSpec.patternId || "lattice";

      // Step V2: Soft radial glow (~20% strength) + code-made tone-on-tone vector pattern on each panel
      for (const panel of [front, leftSide, rightSide, back]) {
        if (!panel) continue;
        const glow = createPanelCenterGlow(
          panel,
          palette,
          await createDieCutClipPath(),
          0.2
        );
        if (glow) canvas.add(glow);

        const pat = createPatternLayer(patternId, panel, palette, rng);
        if (pat) canvas.add(pat);
      }
      // Top flap: no centre glow (its rectangle edge showed on the short lid); drawTopFlap adds soft light

      // Dispatch Front, Sides, Back, and Top Flap to the layout registries
      const frontDraw =
        FRONT_REGISTRY[layoutSpec.frontArchetype] || FRONT_REGISTRY.heroCenter;
      let drawnFrom = canvas.getObjects().length;
      await frontDraw(canvas, {
        panel: front,
        safe: frontSafe,
        palette,
        fonts: pairing,
        fixedFacts,
        plan,
        assets: mergedAssets,
        layoutSpec,
        rng,
        clipFactory: createDieCutClipPath,
        boxRect,
      });
      fitPanelContent(canvas.getObjects().slice(drawnFrom), frontSafe);

      const leftDraw =
        SIDE_REGISTRY[layoutSpec.sideStyleLeft] || SIDE_REGISTRY.stripeVertical;
      drawnFrom = canvas.getObjects().length;
      await leftDraw(canvas, {
        panel: leftSide,
        safe: leftSafe,
        dir: -1,
        label: "Left Side",
        palette,
        fonts: pairing,
        fixedFacts,
        plan,
        assets: mergedAssets,
        layoutSpec,
        rng,
        clipFactory: createDieCutClipPath,
        boxRect,
      });
      fitPanelContent(canvas.getObjects().slice(drawnFrom), leftSafe);

      const rightDraw =
        SIDE_REGISTRY[layoutSpec.sideStyleRight] || SIDE_REGISTRY.stripeVertical;
      drawnFrom = canvas.getObjects().length;
      await rightDraw(canvas, {
        panel: rightSide,
        safe: rightSafe,
        dir: 1,
        label: "Right Side",
        palette,
        fonts: pairing,
        fixedFacts,
        plan,
        assets: mergedAssets,
        layoutSpec,
        rng,
        clipFactory: createDieCutClipPath,
        boxRect,
      });
      fitPanelContent(canvas.getObjects().slice(drawnFrom), rightSafe);

      const backDraw =
        BACK_REGISTRY[layoutSpec.backStyle] || BACK_REGISTRY.centeredCard;
      drawnFrom = canvas.getObjects().length;
      await backDraw(canvas, {
        panel: back,
        safe: backSafe,
        palette,
        fonts: pairing,
        fixedFacts,
        plan,
        assets: mergedAssets,
        layoutSpec,
        rng,
        clipFactory: createDieCutClipPath,
        boxRect,
      });
      fitPanelContent(canvas.getObjects().slice(drawnFrom), backSafe);

      drawnFrom = canvas.getObjects().length;
      await drawTopFlap(canvas, {
        panel: topFlap,
        safe: topFlapSafe,
        palette,
        fonts: pairing,
        fixedFacts,
        plan,
        assets: mergedAssets,
        layoutSpec,
        rng,
        clipFactory: createDieCutClipPath,
        boxRect,
      });
      fitPanelContent(canvas.getObjects().slice(drawnFrom), topFlapSafe);

      // Step V2: Box-wide paper grain overlay (opacity 0.04 - 0.07, blend multiply)
      const grainLayer = await createPaperGrainLayer(boxRect, {
        rng,
        clipPath: await createDieCutClipPath(),
        seed,
        visible: showTextureRef.current,
      });
      if (grainLayer) canvas.add(grainLayer);

      canvas.requestRenderAll();
    },
    [createDieCutClipPath, onBoxBgChange]
  );

  // Undo / Redo history stacks
  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const isRestoringRef = useRef(false);

  // Keep stacking order: box background at bottom, texture near top artwork, die-cut lines on top
  const keepDieCutOnTop = useCallback((canvas) => {
    if (!canvas) return;
    const objects = canvas.getObjects();
    const artworks = objects.filter((obj) => obj.isArtworkBg === true);
    const boxBgs = objects.filter((obj) => obj.isBoxBg === true);
    const textures = objects.filter((obj) => obj.isTextureLayer === true);
    const dieCuts = objects.filter((obj) => obj.isDieCut === true);
    const guides = objects.filter((obj) => obj.isGuide === true);

    artworks.forEach((obj) => canvas.sendObjectToBack(obj));
    boxBgs.forEach((obj) => canvas.sendObjectToBack(obj));
    textures.forEach((obj) => canvas.bringObjectToFront(obj));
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

  useEffect(() => {
    showTextureRef.current = showTexture;
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas
      .getObjects()
      .filter((obj) => obj.isTextureLayer === true)
      .forEach((obj) => obj.set("visible", showTexture));
    canvas.requestRenderAll();
  }, [showTexture]);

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
        style: readStyle(active),
        merge: active.type === "image" ? active.pfMerge || null : undefined,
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

    // Design in CMYK: before each draw, every colour and picture on the board
    // is kept to what ink can print (lib/printColor.js), so screen = print.
    canvas.on("before:render", () => {
      canvas.getObjects().forEach((o) => {
        if (!o.isDieCut && !o.isGuide) proofFabricObject(o);
      });
    });

    // Sharp drawing on high-DPI screens (canvas size = on-screen size)
    canvas.getRetinaScaling = () =>
      Math.min(3, pixelRatioRef.current || window.devicePixelRatio || 1);

    // "100%" zoom = the artboard (or die-cut, in full screen) fits the view
    const reportZoom = () =>
      onZoomChange?.(Number((canvas.getZoom() / (baseScaleRef.current || 1)).toFixed(3)));

    const fitView = () => {
      const W = canvas.getWidth();
      const H = canvas.getHeight();
      if (!W || !H) return;
      let rect = { ...ARTBOARD, left: 0, top: 0 };
      let pad = 0;
      const ins = fullscreenRef.current
        ? { top: 0, right: 0, bottom: 0, left: 0, ...(viewInsetsRef.current || {}) }
        : { top: 0, right: 0, bottom: 0, left: 0 };
      // Both modes fit the die-cut itself, so the design fills the view
      {
        pad = fullscreenRef.current ? 40 : 24;
        const dc = canvas.getObjects().find((o) => o.isDieCut === true);
        if (dc) {
          const br = dc.getBoundingRect();
          rect = { left: br.left, top: br.top, width: br.width, height: br.height };
        } else {
          rect = { left: 0, top: 0, width: CANVAS_WIDTH, height: CANVAS_HEIGHT };
        }
      }
      const availW = Math.max(80, W - ins.left - ins.right - pad * 2);
      const availH = Math.max(80, H - ins.top - ins.bottom - pad * 2);
      const s = Math.min(availW / rect.width, availH / rect.height);
      // Remember the fit scale: this is what the toolbar shows as 100%
      baseScaleRef.current = s;
      const tx = ins.left + pad + (availW - rect.width * s) / 2 - rect.left * s;
      const ty = ins.top + pad + (availH - rect.height * s) / 2 - rect.top * s;
      canvas.setViewportTransform([s, 0, 0, s, tx, ty]);
      viewTouchedRef.current = false;
      canvas.requestRenderAll();
      reportZoom();
    };
    fitViewRef.current = fitView;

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
        const pointer = canvas.getViewportPoint(e);
        const base = baseScaleRef.current || 1;
        const factor = e.altKey ? 0.8 : 1.25;
        const nextZoom = clampZoom((canvas.getZoom() / base) * factor);
        canvas.zoomToPoint(new fabric.Point(pointer.x, pointer.y), nextZoom * base);
        viewTouchedRef.current = true;
        canvas.renderAll();
        reportZoom();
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
      viewTouchedRef.current = true;
    };

    const handleMouseUp = () => {
      isPanning = false;
      const mode = isSpaceHeldRef.current ? "hand" : toolModeRef.current;
      canvas.selection = mode === "select";
      if (mode === "hand") canvas.setCursor("grab");
    };

    const handleMouseWheel = (opt) => {
      const e = opt.e;
      const wantsZoom = e.ctrlKey || e.metaKey || toolModeRef.current === "zoom";
      if (!wantsZoom) {
        // Full screen (Figma style): scroll / two-finger swipe moves the canvas
        if (!fullscreenRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        canvas.relativePan(new fabric.Point(-dx, -dy));
        viewTouchedRef.current = true;
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      // Ctrl + wheel (or trackpad pinch) zooms around the mouse pointer
      const base = baseScaleRef.current || 1;
      const step = Math.max(-60, Math.min(60, e.deltaY));
      const nextZoom = clampZoom((canvas.getZoom() / base) * 0.992 ** step);
      const ptr = canvas.getViewportPoint(e);
      canvas.zoomToPoint(new fabric.Point(ptr.x, ptr.y), nextZoom * base);
      viewTouchedRef.current = true;
      reportZoom();
    };

    canvas.on("mouse:down", handleMouseDown);
    canvas.on("mouse:move", handleMouseMove);
    canvas.on("mouse:up", handleMouseUp);
    canvas.on("mouse:wheel", handleMouseWheel);

    // Size the canvas to its space on screen.
    // AI Designer: a 4:3 board that fits the window height.
    // Edit Mode (fullscreen): the whole window is the canvas.
    const updateDisplaySize = () => {
      const wrap = wrapperRef.current;
      if (!wrap || !fabricRef.current) return;
      let displayWidth;
      let displayHeight;
      if (fullscreenRef.current) {
        displayWidth = Math.floor(wrap.clientWidth);
        displayHeight = Math.floor(wrap.clientHeight);
      } else {
        // AI Designer: use all the space the page gives (full width, down to
        // the bottom of the window), not a small fixed 4:3 board
        const availableWidth = Math.floor(wrap.clientWidth);
        const top = wrap.getBoundingClientRect().top + window.scrollY;
        const maxHeight = Math.max(420, window.innerHeight - top - 56);
        displayWidth = Math.min(availableWidth, MAX_DISPLAY_WIDTH);
        displayHeight = Math.min(Math.floor(maxHeight), Math.round(displayWidth * 1.1));
      }
      if (!displayWidth || !displayHeight) return;

      const c = fabricRef.current;
      const prevW = c.getWidth();
      const prevH = c.getHeight();
      pixelRatioRef.current = window.devicePixelRatio || 1;
      if (prevW !== displayWidth || prevH !== displayHeight) {
        c.setDimensions({ width: displayWidth, height: displayHeight });
      }
      if (!viewTouchedRef.current) {
        fitView();
      } else {
        // Keep what the user was looking at centred after a resize
        c.relativePan(
          new fabric.Point((displayWidth - prevW) / 2, (displayHeight - prevH) / 2)
        );
      }
      c.calcOffset();
      c.requestRenderAll();
    };
    updateSizeRef.current = updateDisplaySize;

    // Dot grid behind the canvas follows pan and zoom (full screen only)
    const syncGrid = () => {
      const wrap = wrapperRef.current;
      if (!wrap || !fullscreenRef.current) return;
      const v = canvas.viewportTransform;
      const size = Math.max(6, 24 * v[0]);
      wrap.style.backgroundSize = `${size}px ${size}px`;
      wrap.style.backgroundPosition = `${v[4]}px ${v[5]}px`;
    };
    canvas.on("after:render", syncGrid);

    updateDisplaySize();
    const observer = new ResizeObserver(updateDisplaySize);
    if (wrapperRef.current) {
      observer.observe(wrapperRef.current);
    }
    window.addEventListener("resize", updateDisplaySize);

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
    const handleFollow = (e) => {
      const t = e.target;
      if (t && t.pfMerge) layoutMergeLayers(canvas, t);
    };
    const handleRemoved = (e) => {
      const t = e.target;
      if (isRestoringRef.current || !t || !t.pfMerge) return;
      if (canvas.getObjects().includes(t)) return;
      removeMergeLayers(canvas, t.id);
    };
    canvas.on("object:moving", handleFollow);
    canvas.on("object:scaling", handleFollow);
    canvas.on("object:rotating", handleFollow);
    canvas.on("object:modified", handleFollow);
    canvas.on("object:removed", handleRemoved);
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
      window.removeEventListener("resize", updateDisplaySize);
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
        const prevMeta = dieCutMetaRef.current;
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

        // The user's own layers (text, images, shapes they added): move and resize them
        // with the box, so a smaller or bigger box keeps them in the same place on it.
        if (
          prevMeta?.boxW &&
          prevMeta?.boxH &&
          (Math.abs(prevMeta.boxW - boxW) > 0.5 || Math.abs(prevMeta.boxH - boxH) > 0.5)
        ) {
          const rx = boxW / prevMeta.boxW;
          const ry = boxH / prevMeta.boxH;
          const k = Math.min(rx, ry);
          canvas
            .getObjects()
            .filter(
              (obj) =>
                !obj.isAiLayer &&
                !FIT_SKIP_FLAGS.some((flag) => obj[flag])
            )
            .forEach((obj) => {
              const c = obj.getCenterPoint();
              const nx = group.left + (c.x - prevMeta.centerX) * rx;
              const ny = group.top + (c.y - prevMeta.centerY) * ry;
              obj.set({
                scaleX: (obj.scaleX || 1) * k,
                scaleY: (obj.scaleY || 1) * k,
              });
              obj.setPositionByOrigin(new fabric.Point(nx, ny), "center", "center");
              obj.setCoords();
            });
        }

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
        fitViewRef.current?.();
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
    const base = baseScaleRef.current || 1;
    if (Math.abs(canvas.getZoom() / base - zoom) < 0.005) return;

    if (zoom === 1) {
      fitViewRef.current?.();
    } else {
      const center = new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2);
      canvas.zoomToPoint(center, clampZoom(zoom) * base);
      viewTouchedRef.current = true;
    }
    canvas.renderAll();
  }, [zoom]);

  // 3b. Switch between the boxed AI Designer canvas and the full-screen Edit canvas
  useEffect(() => {
    fullscreenRef.current = fullscreen;
    viewInsetsRef.current = viewInsets;
    viewTouchedRef.current = false;
    const id = requestAnimationFrame(() => updateSizeRef.current?.());
    return () => cancelAnimationFrame(id);
  }, [fullscreen, viewInsets]);

  // 4. Expose simple editor actions to the parent workspace
  // Nutrition label: draw it and place it. place.panel "auto" = the app picks the panel,
  // size and spot with the least overlap on the other design layers; anything else is manual.
  const putNutritionLabel = async (data) => {
    const canvas = fabricRef.current;
    if (!canvas || !data) return false;
    try {
      const fontLabel = data.style?.font || "Arial";
      const family = resolveFontFamily(fontLabel);
      await loadCanvasFonts({ body: fontLabel }).catch(() => {});
      const ctx2d = document.createElement("canvas").getContext("2d");
      const measure = (text, size, bold) => {
        ctx2d.font = `${bold ? "bold " : ""}${size}px ${family}`;
        return ctx2d.measureText(text).width;
      };
      const { svg } = buildNutritionSvg(data, { fontFamily: family, measure });
      const result = await fabric.loadSVGFromString(svg);
      const objects = (result.objects || []).filter(Boolean);
      if (!objects.length) throw new Error("empty label");
      const group = fabric.util.groupSVGElements(objects, result.options);
      const gw = group.width || 1;
      const gh = group.height || 1;

      const old = canvas.getObjects().find((obj) => obj.isNutritionLabel);
      const auto = (data.place?.panel || "auto") === "auto";
      const manualSame =
        !auto && old && JSON.stringify(old.nutritionData?.place) === JSON.stringify(data.place);

      const meta = dieCutMetaRef.current;
      const panels = meta?.panels || {};
      const mapPanel = (p) => {
        if (!p || !meta) return null;
        const u = meta.unitScale || 1;
        const vx = panels.viewBox?.minX || 0;
        const vy = panels.viewBox?.minY || 0;
        return {
          cx: CANVAS_WIDTH / 2 + ((p.x + p.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
          cy: CANVAS_HEIGHT / 2 + ((p.y + p.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
          w: p.width * u * meta.scale,
          h: p.height * u * meta.scale,
        };
      };

      let at;
      let scale;
      if (manualSame) {
        at = old.getCenterPoint();
        scale = old.getScaledWidth() / gw;
      } else if (auto) {
        // What the label should avoid: visible content layers, not backgrounds, patterns or the auto table
        const content = canvas
          .getObjects()
          .filter(
            (o) =>
              o !== old &&
              o.visible !== false &&
              !AUTO_TABLE_LAYER.test(o.layerName || "") &&
              !["isDieCut", "isBoxBg", "isArtworkBg", "isPatternLayer", "isTextureLayer", "isEffectLayer", "isGuide", "isSceneLight", "isBackgroundBand", "isAiLayer"].some((f) => o[f]) &&
              !/Info Card/.test(o.layerName || "")
          )
          .map((o) => o.getBoundingRect());
        const overlap = (a, b) =>
          Math.max(0, Math.min(a.l + a.w, b.left + b.width) - Math.max(a.l, b.left)) *
          Math.max(0, Math.min(a.t + a.h, b.top + b.height) - Math.max(a.t, b.top));
        let best = null;
        for (const [name, bias] of [["back", 0], ["leftSide", 0.12], ["rightSide", 0.12], ["front", 0.6]]) {
          const box = mapPanel(panels[name]);
          if (!box || box.w < 40 || box.h < 60) continue;
          // As big as fits (up to 85% wide, 90% tall), then also a smaller try for a free spot
          const fit = Math.min((box.w * 0.85) / gw, (box.h * 0.9) / gh);
          for (const k of [1, 0.8, 0.65]) {
            const sc = fit * k;
            const w = gw * sc;
            const h = gh * sc;
            const slotsX = box.w - w > 8 ? [-1, 0, 1] : [0];
            const slotsY = box.h - h > 8 ? [-1, -0.5, 0, 0.5, 1] : [0];
            for (const fx of slotsX) {
              for (const fy of slotsY) {
                const cx = box.cx + fx * ((box.w - w) / 2) * 0.92;
                const cy = box.cy + fy * ((box.h - h) / 2) * 0.92;
                const rect = { l: cx - w / 2, t: cy - h / 2, w, h };
                const hit = content.reduce((sum, c) => sum + overlap(rect, c), 0) / (w * h);
                // overlap hurts most; then smaller size and side panels
                const score = hit * 10 + bias + (1 - k) * 0.5 + (fx !== 0 || fy !== 0 ? 0.01 : 0);
                if (!best || score < best.score) best = { score, cx, cy, sc };
              }
            }
          }
        }
        if (best) {
          at = { x: best.cx, y: best.cy };
          scale = best.sc;
        } else {
          at = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
          scale = (CANVAS_WIDTH * 0.3) / gw;
        }
      } else {
        const box = mapPanel(panels[data.place?.panel] || panels.back || panels.front) || {
          cx: CANVAS_WIDTH / 2, cy: CANVAS_HEIGHT / 2, w: CANVAS_WIDTH * 0.3, h: CANVAS_HEIGHT * 0.5,
        };
        const size = Math.min(0.95, Math.max(0.2, Number(data.place?.size) || 0.6));
        scale = Math.min((box.w * size) / gw, (box.h * 0.92) / gh);
        const room = Math.max(0, (box.h - gh * scale) / 2 - box.h * 0.04);
        const spot = data.place?.spot;
        at = { x: box.cx, y: box.cy + (spot === "top" ? -room : spot === "bottom" ? room : 0) };
      }

      group.scale(scale);
      group.set({
        id: old?.id || makeId(),
        layerName: "Nutrition label",
        isNutritionLabel: true,
        nutritionData: data,
        left: at.x,
        top: at.y,
        originX: "center",
        originY: "center",
        angle: manualSame ? old.angle : 0,
        clipPath: await createDieCutClipPath(),
        locked: false,
      });
      if (old) {
        const index = canvas.getObjects().indexOf(old);
        canvas.remove(old);
        canvas.insertAt(index, group);
      } else {
        canvas.add(group);
      }
      group.setCoords();
      makeRoomForLabel(canvas, group);
      keepDieCutOnTop(canvas);
      canvas.setActiveObject(group);
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
      return true;
    } catch (err) {
      console.error("[EditorCanvas] nutrition label:", err);
      onError?.("Could not place the nutrition label on the box.");
      return false;
    }
  };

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
        // Start in the middle of the FRONT panel, about a third of its width,
        // so the logo never lies across a fold line.
        const meta = dieCutMetaRef.current;
        const p = meta?.panels?.front;
        let at = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
        let maxW = 180;
        let maxH = 180;
        if (p) {
          const u = meta.unitScale || 1;
          const vx = meta.panels.viewBox?.minX || 0;
          const vy = meta.panels.viewBox?.minY || 0;
          at = {
            x: CANVAS_WIDTH / 2 + ((p.x + p.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
            y: CANVAS_HEIGHT / 2 + ((p.y + p.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
          };
          maxW = p.width * u * meta.scale * 0.35;
          maxH = p.height * u * meta.scale * 0.35;
        }
        img.scale(Math.min(maxW / (img.width || maxW), maxH / (img.height || maxH)));
        img.set({
          id: makeId(),
          layerName: `Logo: ${fileName.slice(0, 18)}`,
          left: at.x,
          top: at.y,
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

    // Product photo studio: put the cleaned product on the FRONT panel.
    // merge = true also runs "Merge into design" so it picks up the box light.
    // If the design already has a product picture (AI hero), the photo takes its
    // place and the old picture is hidden (it stays in Layers). Returns true then.
    async addProductPhoto(dataUrl, name = "Product", { merge = true, replaceHero = true } = {}) {
      const canvas = fabricRef.current;
      if (!canvas || !dataUrl) return;
      try {
        const img = await fabric.FabricImage.fromURL(dataUrl);
        const meta = dieCutMetaRef.current;
        let box = null;
        if (meta?.panels?.front) {
          const u = meta.unitScale || 1;
          const vx = meta.panels.viewBox?.minX || 0;
          const vy = meta.panels.viewBox?.minY || 0;
          const p = meta.panels.front;
          box = {
            cx: CANVAS_WIDTH / 2 + ((p.x + p.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
            cy: CANVAS_HEIGHT / 2 + ((p.y + p.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
            w: p.width * u * meta.scale,
            h: p.height * u * meta.scale,
          };
        }
        let maxW = box ? box.w * 0.62 : 220;
        let maxH = box ? box.h * 0.5 : 220;
        let at = box ? { x: box.cx, y: box.cy + box.h * 0.12 } : { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
        const hero = replaceHero
          ? canvas.getObjects().find((o) => o.isHeroProduct && o.visible !== false && !o.isDieCut)
          : null;
        if (hero) {
          const c = hero.getCenterPoint();
          maxW = hero.getScaledWidth() * 1.05;
          maxH = hero.getScaledHeight() * 1.05;
          at = { x: c.x, y: c.y };
          hero.set("visible", false);
        }
        img.scale(Math.min(maxW / (img.width || maxW), maxH / (img.height || maxH)));
        img.set({
          id: makeId(),
          layerName: `Product: ${String(name).slice(0, 18)}`,
          left: at.x,
          top: at.y,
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
        if (merge) await this.mergeImageIntoDesign({});
        return Boolean(hero);
      } catch {
        onError?.("Could not add that product photo. Please try another file.");
        return false;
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
        // A real nutrition label survives a new design: keep it above the new art
        const label = canvas.getObjects().find((obj) => obj.isNutritionLabel);
        if (label) {
          canvas.bringObjectToFront(label);
          makeRoomForLabel(canvas, label);
          // Auto-placed labels find a new free spot on the new design
          if ((label.nutritionData?.place?.panel || "auto") === "auto") {
            await putNutritionLabel(label.nutritionData);
          }
        }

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
      if (active.pfBlur > 0 || active.pfTint) rebuildImageFilters(active);
      canvas.renderAll();
      syncSelection(canvas);
      saveHistory(canvas);
    },

    // Style card: one call for fill (solid / gradient), shadow & glow, stroke,
    // opacity, blend mode, corner radius and image blur. Only the keys given
    // change. Slider drags are grouped into one undo step.
    applyStyle(style = {}) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      if (style.fill) {
        const f = style.fill;
        if (f.mode === "solid") {
          const color = f.color || "#1B1B1B";
          if (typeof active.getObjects === "function") applyPaintRecursive(active, () => color);
          else active.set("fill", color);
          active.set("pfFill", null);
        } else if (active.type !== "image" && active.type !== "line") {
          const spec = {
            type: f.mode === "radial" ? "radial" : "linear",
            angle: Number(f.angle) || 0,
            stops: normalizeStops(f.stops),
          };
          if (typeof active.getObjects === "function") {
            applyPaintRecursive(active, (child) => buildGradient(child, spec));
          } else {
            active.set("fill", buildGradient(active, spec));
          }
          active.set("pfFill", { mode: f.mode, angle: spec.angle, stops: spec.stops });
        }
      }

      if (style.shadow) {
        const sh = style.shadow;
        if (sh.enabled === false) {
          active.set("shadow", null);
        } else {
          const spec = { ...DEFAULT_SHADOW, ...(active.pfShadow || {}), ...sh };
          delete spec.enabled;
          active.set({ shadow: buildShadow(spec), pfShadow: spec });
        }
      }

      if (style.stroke) {
        const width = Math.max(0, Number(style.stroke.width ?? active.strokeWidth ?? 0));
        const color = style.stroke.color || (typeof active.stroke === "string" ? active.stroke : "#FFFFFF");
        if (typeof active.getObjects === "function") {
          applyStrokeRecursive(active, color, width);
        } else {
          active.set({
            stroke: width > 0 ? color : null,
            strokeWidth: active.type === "line" ? Math.max(1, width) : width,
            paintFirst: "stroke",
            strokeLineJoin: "round",
            strokeUniform: active.type !== "i-text" && active.type !== "textbox" && active.type !== "text",
          });
          if (active.type === "line" && style.stroke.color) active.set("stroke", style.stroke.color);
        }
      }

      if ("opacity" in style) active.set("opacity", Math.max(0.05, Math.min(1, Number(style.opacity))));
      if (style.blendMode) active.set("globalCompositeOperation", style.blendMode);

      if ("cornerRadius" in style && active.type === "rect") {
        const r = Math.max(0, Number(style.cornerRadius) || 0);
        active.set({ rx: r, ry: r });
      }

      if ("imageBlur" in style && active.type === "image") {
        active.set("pfBlur", Math.max(0, Math.min(1, Number(style.imageBlur) || 0)));
        rebuildImageFilters(active);
      }

      active.set("dirty", true);
      active.setCoords();
      canvas.requestRenderAll();
      syncSelection(canvas);
      clearTimeout(styleHistoryTimerRef.current);
      styleHistoryTimerRef.current = setTimeout(() => saveHistory(canvas), 300);
    },

    // "Merge into design" for the selected photo. settings = null removes it.
    mergeImageIntoDesign(settings = {}) {
      // Run one at a time so fast slider moves never double the helper layers
      mergeQueueRef.current = mergeQueueRef.current
        .then(() => this.mergeImageNow(settings))
        .catch((err) => console.warn("[EditorCanvas] merge failed:", err));
      return mergeQueueRef.current;
    },

    async mergeImageNow(settings = {}) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const img = canvas.getActiveObject();
      if (!img || img.type !== "image" || img.locked || img.isArtworkBg) return;

      if (settings === null) {
        removeMergeLayers(canvas, img.id);
        img.set({ pfMerge: null, pfTint: null });
        rebuildImageFilters(img);
      } else {
        const scene = getSceneLighting(canvas);
        const start = img.pfMerge || (scene ? { light: scene.angle } : {});
        await buildMergeLayers(canvas, img, { ...start, ...settings });
      }
      keepDieCutOnTop(canvas);
      canvas.setActiveObject(img);
      canvas.requestRenderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      clearTimeout(styleHistoryTimerRef.current);
      styleHistoryTimerRef.current = setTimeout(() => saveHistory(canvas), 300);
    },

    // The AI design's own light (lib/sceneLighting.js): null when the design has none
    getSceneLighting() {
      return getSceneLighting(fabricRef.current);
    },

    setSceneLighting(lighting) {
      const canvas = fabricRef.current;
      if (!canvas) return false;
      const ok = applySceneLighting(canvas, lighting);
      if (ok) {
        // Photos blended with "Merge into design" follow the same light
        const angle = getSceneLighting(canvas)?.angle;
        const merged = canvas.getObjects().filter((o) => o.type === "image" && o.pfMerge);
        mergeQueueRef.current = merged.reduce(
          (chain, img) => chain.then(() => buildMergeLayers(canvas, img, { ...img.pfMerge, light: angle })).then(() => keepDieCutOnTop(canvas)),
          mergeQueueRef.current
        ).then(() => canvas.requestRenderAll()).catch(() => {});
        syncLayers(canvas);
        clearTimeout(styleHistoryTimerRef.current);
        styleHistoryTimerRef.current = setTimeout(() => saveHistory(canvas), 300);
      }
      return ok;
    },

    getBoxLighting() {
      const canvas = fabricRef.current;
      const layer = canvas?.getObjects().find((o) => o.isSceneLight);
      return layer?.pfBoxLight || { mode: "off", strength: 0.5, tone: "warm" };
    },

    // Light the whole box from one side (or a spotlight). mode "off" removes it.
    async setBoxLighting(spec = {}) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const cfg = { mode: "off", strength: 0.5, tone: "warm", ...spec };
      canvas.getObjects().filter((o) => o.isSceneLight).forEach((o) => canvas.remove(o));

      if (cfg.mode !== "off") {
        const dieCut = canvas.getObjects().find((o) => o.isDieCut === true);
        const cx = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
        const cy = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;
        const w = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
        const h = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
        const k = Math.max(0, Math.min(1, Number(cfg.strength)));
        const light = LIGHT_TONES[cfg.tone] || LIGHT_TONES.neutral;
        let fill;
        if (cfg.mode === "spot") {
          fill = new fabric.Gradient({
            type: "radial",
            coords: { x1: w / 2, y1: h * 0.42, r1: 0, x2: w / 2, y2: h * 0.42, r2: Math.hypot(w, h) * 0.55 },
            colorStops: [
              { offset: 0, color: rgbaHex(light, 0.95 * k) },
              { offset: 0.4, color: rgbaHex(light, 0.15 * k) },
              { offset: 1, color: `rgba(0,0,0,${(0.9 * k).toFixed(3)})` },
            ],
          });
        } else {
          const d = LIGHT_DIRS[cfg.mode] || LIGHT_DIRS.left;
          const half = Math.abs((w / 2) * d.x) + Math.abs((h / 2) * d.y);
          fill = new fabric.Gradient({
            type: "linear",
            coords: { x1: w / 2 + d.x * half, y1: h / 2 + d.y * half, x2: w / 2 - d.x * half, y2: h / 2 - d.y * half },
            colorStops: [
              { offset: 0, color: rgbaHex(light, 0.95 * k) },
              { offset: 0.5, color: rgbaHex(light, 0.05 * k) },
              { offset: 1, color: `rgba(0,0,0,${(0.8 * k).toFixed(3)})` },
            ],
          });
        }
        const layer = new fabric.Rect({
          id: makeId(),
          layerName: "Box lighting",
          isSceneLight: true,
          isEffectLayer: true,
          pfBoxLight: cfg,
          left: cx,
          top: cy,
          originX: "center",
          originY: "center",
          width: w,
          height: h,
          fill,
          globalCompositeOperation: "soft-light",
          clipPath: await createDieCutClipPath(),
          locked: true,
          selectable: false,
          evented: false,
          hasControls: false,
          hasBorders: false,
        });
        canvas.add(layer);
      }
      keepDieCutOnTop(canvas);
      canvas.requestRenderAll();
      syncLayers(canvas);
      clearTimeout(styleHistoryTimerRef.current);
      styleHistoryTimerRef.current = setTimeout(() => saveHistory(canvas), 300);
    },

    // Add a ready-made element: shapes, badges, banners, and full-box overlays
    async addElement(kind = "rect", color = "#4B32C3") {
      const canvas = fabricRef.current;
      if (!canvas) return;

      const dieCut = canvas.getObjects().find((o) => o.isDieCut === true);
      const cx = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
      const cy = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;
      const bw = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
      const bh = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
      const base = {
        id: makeId(),
        left: cx,
        top: cy,
        originX: "center",
        originY: "center",
        clipPath: await createDieCutClipPath(),
        locked: false,
      };

      let obj = null;
      let style = null;
      switch (kind) {
        case "rect":
          obj = new fabric.Rect({ ...base, layerName: "Rectangle", width: 160, height: 100, fill: color });
          break;
        case "rounded":
          obj = new fabric.Rect({ ...base, layerName: "Rounded box", width: 170, height: 70, rx: 22, ry: 22, fill: color });
          break;
        case "circle":
          obj = new fabric.Circle({ ...base, layerName: "Circle", radius: 55, fill: color });
          break;
        case "badge":
          obj = new fabric.Polygon(starPoints(14, 62, 52), {
            ...base,
            layerName: "Badge",
            fill: "#E8B23A",
          });
          style = { shadow: { enabled: true, opacity: 0.3, blur: 10, x: 0, y: 5 } };
          break;
        case "star":
          obj = new fabric.Polygon(starPoints(5, 50, 21), { ...base, layerName: "Star", fill: "#F6C343" });
          break;
        case "banner": {
          const w = 220;
          const h = 46;
          const n = 16;
          obj = new fabric.Polygon(
            [
              { x: -w / 2 - n, y: -h / 2 },
              { x: w / 2 + n, y: -h / 2 },
              { x: w / 2, y: 0 },
              { x: w / 2 + n, y: h / 2 },
              { x: -w / 2 - n, y: h / 2 },
              { x: -w / 2, y: 0 },
            ],
            { ...base, layerName: "Ribbon banner", fill: "#D63A7A" }
          );
          style = { shadow: { enabled: true, opacity: 0.25, blur: 8, x: 0, y: 4 } };
          break;
        }
        case "line":
          obj = new fabric.Line([-90, 0, 90, 0], {
            ...base,
            layerName: "Line",
            stroke: "#1B1B1B",
            strokeWidth: 3,
            strokeLineCap: "round",
          });
          break;
        case "shade":
          // Dark fade at the bottom of the whole box: makes text and the product pop
          obj = new fabric.Rect({ ...base, layerName: "Overlay: dark fade", width: bw, height: bh, fill: "#000000" });
          style = {
            fill: { mode: "linear", angle: 90, stops: [{ color: "rgba(0,0,0,0)", offset: 0.35 }, { color: "rgba(0,0,0,0.55)", offset: 1 }] },
            blendMode: "multiply",
          };
          break;
        case "light":
          // Soft spotlight in the middle of the box
          obj = new fabric.Rect({ ...base, layerName: "Overlay: spotlight", width: bw, height: bh, fill: "#FFFFFF" });
          style = {
            fill: { mode: "radial", stops: [{ color: "rgba(255,255,255,0.75)", offset: 0 }, { color: "rgba(255,255,255,0)", offset: 0.55 }] },
            blendMode: "soft-light",
          };
          break;
        case "tint":
          // Colour wash over everything (change its colour, blend and opacity)
          obj = new fabric.Rect({ ...base, layerName: "Overlay: colour tint", width: bw, height: bh, fill: color, opacity: 0.35 });
          style = { blendMode: "overlay" };
          break;
        default:
          return;
      }

      if (kind === "shade" || kind === "light") {
        // Overlays sit above the background art but under text, logos and the product
        const all = canvas.getObjects();
        const firstFront = all.findIndex(
          (o) =>
            !o.isDieCut &&
            !o.isGuide &&
            (o.isHeroProduct ||
              o.type === "i-text" ||
              o.type === "textbox" ||
              o.type === "text" ||
              (o.type === "image" && !o.isArtworkBg))
        );
        if (firstFront >= 0) canvas.insertAt(firstFront, obj);
        else canvas.add(obj);
      } else {
        canvas.add(obj);
      }
      keepDieCutOnTop(canvas);
      canvas.setActiveObject(obj);
      if (style) this.applyStyle(style);
      clearTimeout(styleHistoryTimerRef.current);
      canvas.renderAll();
      syncLayers(canvas);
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

    // Nutrition label: add it, or redraw it with new values / look.
    setNutritionLabel: (data) => putNutritionLabel(data),

    removeNutritionLabel() {
      const canvas = fabricRef.current;
      const old = canvas?.getObjects().find((obj) => obj.isNutritionLabel);
      if (!old) return;
      canvas.remove(old);
      makeRoomForLabel(canvas, null);
      canvas.discardActiveObject();
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    // Values of the label on the box (for saved projects), or null
    getNutritionLabel() {
      return fabricRef.current?.getObjects().find((obj) => obj.isNutritionLabel)?.nutritionData || null;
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
      fitViewRef.current?.();
      canvas.getObjects().forEach((obj) => obj.setCoords());
      canvas.calcOffset();
      canvas.renderAll();
    },

    // Images of each box panel (front, back, sides, top, bottom) for the 3D box preview.
    // Returns null when the die-cut panels are not known yet.
    getBoxFaces(maxSide = 420) {
      const canvas = fabricRef.current;
      const meta = dieCutMetaRef.current;
      if (!canvas || !meta?.panels) return null;
      const u = meta.unitScale || 1;
      const vx = meta.panels.viewBox?.minX || 0;
      const vy = meta.panels.viewBox?.minY || 0;
      const toRect = (panel) => {
        if (!panel || !panel.width || !panel.height) return null;
        const w = panel.width * u * meta.scale;
        const h = panel.height * u * meta.scale;
        const cx = CANVAS_WIDTH / 2 + ((panel.x + panel.width / 2 - vx) * u - meta.svgCenterX) * meta.scale;
        const cy = CANVAS_HEIGHT / 2 + ((panel.y + panel.height / 2 - vy) * u - meta.svgCenterY) * meta.scale;
        return { left: cx - w / 2, top: cy - h / 2, width: w, height: h, cx };
      };
      const rects = {
        front: toRect(meta.panels.front),
        back: toRect(meta.panels.back),
        left: toRect(meta.panels.leftSide),
        right: toRect(meta.panels.rightSide),
        top: toRect(meta.panels.topFlap),
        bottom: toRect(meta.panels.bottomFlap),
      };
      if (!rects.front) return null;

      const savedVpt = [...canvas.viewportTransform];
      const active = canvas.getActiveObject();
      const hidden = canvas
        .getObjects()
        .filter((o) => (o.isDieCut || o.isGuide) && o.visible);
      hidden.forEach((o) => o.set("visible", false));
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);

      const multiplier = Math.min(3, maxSide / Math.max(rects.front.width, rects.front.height));
      const images = {};
      Object.entries(rects).forEach(([key, r]) => {
        if (!r) return;
        try {
          images[key] = canvas.toDataURL({
            format: "jpeg",
            quality: 0.86,
            multiplier,
            left: r.left,
            top: r.top,
            width: r.width,
            height: r.height,
          });
        } catch {
          // Leave this face plain
        }
      });

      // The whole flat design cut to the die-cut sheet, for the folded 3D box
      // (components/Box3DViewer.js wraps it on the real panels and flaps).
      let sheetUrl = null;
      const sheetDieCut = canvas.getObjects().find((o) => o.isDieCut === true);
      if (sheetDieCut) {
        const sw = sheetDieCut.getScaledWidth();
        const sh = sheetDieCut.getScaledHeight();
        const sl = sheetDieCut.originX === "center" ? sheetDieCut.left - sw / 2 : sheetDieCut.left;
        const st = sheetDieCut.originY === "center" ? sheetDieCut.top - sh / 2 : sheetDieCut.top;
        const prevBg = canvas.backgroundColor;
        canvas.backgroundColor = null;
        try {
          sheetUrl = canvas.toDataURL({
            format: "png",
            left: sl,
            top: st,
            width: sw,
            height: sh,
            multiplier: Math.min(4, 1600 / Math.max(1, sw)),
          });
        } catch {
          sheetUrl = null;
        }
        canvas.backgroundColor = prevBg;
      }

      hidden.forEach((o) => o.set("visible", true));
      canvas.setViewportTransform(savedVpt);
      if (active) canvas.setActiveObject(active);
      canvas.requestRenderAll();

      // Words the customer can read on the front, top to bottom (for the poster caption)
      const words = (o) => (o.getObjects ? o.getObjects().flatMap(words) : typeof o.text === "string" ? [o.text] : []);
      const frontText = canvas
        .getObjects()
        .filter((o) => o.visible && o.opacity > 0.3)
        .map((o) => ({ c: o.getCenterPoint(), found: words(o) }))
        .filter(({ c, found }) => found.length && Math.abs(c.x - rects.front.cx) < rects.front.width / 2 && c.y > rects.front.top && c.y < rects.front.top + rects.front.height)
        .sort((a, b) => a.c.y - b.c.y)
        .flatMap(({ found }) => found);

      // Proportions of the box, from the panel sizes (front = length x height)
      const length = rects.front.width;
      const height = rects.front.height;
      const width = rects.left?.width || rects.right?.width || length * 0.4;
      // Lid flap hinged on the back panel shows upside down on the flat sheet
      const backCx = rects.back?.cx;
      const lidOnBack =
        rects.top && backCx !== undefined &&
        Math.abs(rects.top.cx - backCx) < Math.abs(rects.top.cx - rects.front.cx);
      // Real size in mm when the flat size is known
      const dieCutObj = canvas.getObjects().find((o) => o.isDieCut === true);
      const flatW = flatDimensionsRef.current?.width;
      const mmPerPx = dieCutObj && flatW ? flatW / dieCutObj.getScaledWidth() : null;
      return {
        images,
        dims: { length, width, height },
        mm: mmPerPx
          ? {
              length: Math.round(length * mmPerPx),
              width: Math.round(width * mmPerPx),
              height: Math.round(height * mmPerPx),
            }
          : null,
        topFlipped: Boolean(lidOnBack),
        color: boxBgColorRef.current || "#FFFFFF",
        sheetUrl,
        frontText,
      };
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

    getCanvasJSON() {
      const canvas = fabricRef.current;
      if (!canvas) return null;
      return canvas.toObject(CUSTOM_PROPS);
    },

    async loadCanvasJSON(snapshot) {
      const canvas = fabricRef.current;
      if (!canvas || !snapshot) return false;

      isRestoringRef.current = true;
      await canvas.loadFromJSON(snapshot);
      keepDieCutOnTop(canvas);
      drawGuidesOverlay(canvas, showGuidesRef.current);
      canvas.discardActiveObject();
      canvas.renderAll();
      isRestoringRef.current = false;

      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      const restoredColor = readFillRecursive(boxBg);
      boxBgColorRef.current = restoredColor;
      onBoxBgChange?.(restoredColor);

      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
      return true;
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
        ...ARTBOARD_CROP,
      });

      // Restore die-cut & guide visibility, background, and user zoom
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      guides.forEach((obj, idx) => obj.set("visible", prevGuideVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      return dataUrl;
    },

    // Vector export. Text is turned into outlines (shapes) with the real font
    // files, so the SVG/PDF looks exactly like the editor on any computer,
    // even one without these fonts. (Before, the file only named the fonts,
    // so other computers swapped in Times and the text moved and spilled.)
    async exportVectorSVG(includeDieCut = true, forPdf = false) {
      const canvas = fabricRef.current;
      if (!canvas) return null;
      const outlineInfo = await prepareTextOutlines(canvas);
      if (outlineInfo.missing.length) {
        console.warn("[export] fonts not found, kept as live text:", outlineInfo.missing);
      }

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
      let { result: svgText } = withOutlinedText(() =>
        canvas.toSVG({
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          viewBox: ARTBOARD,
        })
      );

      // Restore canvas state
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      guides.forEach((obj, idx) => obj.set("visible", prevGuideVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      if (forPdf && svgText) {
        // Only text that could not be outlined is left: map its Next.js hashed
        // font names to built-in PDF fonts so svg2pdf.js can still write it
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

    // Solid colours used in the artwork (for the CMYK print colour list)
    getDesignColors() {
      const canvas = fabricRef.current;
      if (!canvas) return [];
      const area = new Map();
      const add = (color, weight) => {
        if (typeof color !== "string") return;
        const key = color.trim().toLowerCase();
        if (!key || key === "transparent" || key === "none") return;
        area.set(key, (area.get(key) || 0) + weight);
      };
      const walk = (objs) => {
        objs.forEach((obj) => {
          if (!obj.visible || obj.isDieCut || obj.isGuide) return;
          if (typeof obj.getObjects === "function" && !(obj instanceof fabric.FabricText)) {
            walk(obj.getObjects());
            return;
          }
          const size = Math.max(1, obj.getScaledWidth() * obj.getScaledHeight());
          add(obj.fill, obj instanceof fabric.FabricText ? size * 4 : size);
          if (obj.stroke && obj.strokeWidth) add(obj.stroke, size * 0.1);
          if (obj.fill && obj.fill.colorStops) {
            obj.fill.colorStops.forEach((stop) => add(stop.color, size / obj.fill.colorStops.length));
          }
        });
      };
      walk(canvas.getObjects());
      return Array.from(area.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([color]) => color);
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
        viewBox: ARTBOARD,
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
          obj.isPatternLayer ||
          obj.isEffectLayer ||
          obj.isTextureLayer ||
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

        // Skip decorative full-width bands/lines/ornament borders for fold & safe-zone checks
        const isBackgroundBand =
          Boolean(obj.isBackgroundBand) ||
          (obj.type === "rect" &&
            !isBadge &&
            /Band|Stripe|Frame|Header|Row Bg|Barcode/i.test(label));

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

    getPanelAspects() {
      const front = dieCutMetaRef.current?.panels?.front;
      if (front && front.width && front.height) {
        return {
          frontAspect: Number((front.width / front.height).toFixed(3)),
          frontWidth: front.width,
          frontHeight: front.height,
        };
      }
      return { frontAspect: 0.67, frontWidth: 100, frontHeight: 150 };
    },

    // Stage V Saving API (for Supabase integration by teammate)
    getProjectJSON() {
      const canvas = fabricRef.current;
      const plan = lastDesignPackRef.current?.plan || null;
      return {
        version: 1,
        seed: lastSeedRef.current || lastDesignPackRef.current?.seed || null,
        layoutSpec:
          lastLayoutSpecRef.current ||
          lastDesignPackRef.current?.layoutSpec ||
          null,
        designPack: lastDesignPackRef.current || null,
        palette: plan?.colors || null,
        style: plan?.style || null,
        boxSize: flatDimensionsRef.current || null,
        selectedShape: lastShapeRef.current || null,
        fixedFacts: lastFixedFactsRef.current || null,
        showTexture: showTextureRef.current,
        canvasObjects: canvas ? canvas.toObject(CUSTOM_PROPS) : null,
      };
    },

    async loadProjectJSON(json) {
      const canvas = fabricRef.current;
      if (!canvas || !json) return false;

      try {
        if (json.designPack) lastDesignPackRef.current = json.designPack;
        if (json.layoutSpec) lastLayoutSpecRef.current = json.layoutSpec;
        if (json.seed) lastSeedRef.current = json.seed;
        if (json.fixedFacts) lastFixedFactsRef.current = json.fixedFacts;

        if (json.canvasObjects) {
          isRestoringRef.current = true;
          await canvas.loadFromJSON(json.canvasObjects);
          keepDieCutOnTop(canvas);
          drawGuidesOverlay(canvas, showGuidesRef.current);
          canvas.renderAll();
          isRestoringRef.current = false;

          const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
          const restoredColor = readFillRecursive(boxBg);
          boxBgColorRef.current = restoredColor;
          onBoxBgChange?.(restoredColor);

          syncLayers(canvas);
          syncSelection(canvas);
          saveHistory(canvas);
          return true;
        }

        if (json.designPack) {
          await renderFullAIDesign(canvas, json.designPack);
          keepDieCutOnTop(canvas);
          drawGuidesOverlay(canvas, showGuidesRef.current);
          canvas.renderAll();
          syncLayers(canvas);
          syncSelection(canvas);
          saveHistory(canvas);
          return true;
        }
        return false;
      } catch {
        isRestoringRef.current = false;
        return false;
      }
    },

    getThumbnailDataUrl() {
      const canvas = fabricRef.current;
      if (!canvas) return null;

      const savedVpt = [...canvas.viewportTransform];
      const prevBg = canvas.backgroundColor;
      const guides = canvas.getObjects().filter((obj) => obj.isGuide === true);
      const prevGuideVis = guides.map((obj) => obj.visible);

      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.backgroundColor = "#FFFFFF";
      guides.forEach((obj) => obj.set("visible", false));
      canvas.renderAll();

      const thumb = canvas.toDataURL({ format: "png", multiplier: 0.45, ...ARTBOARD_CROP });

      guides.forEach((obj, idx) => obj.set("visible", prevGuideVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();
      return thumb;
    },
  }));

  return (
    <div
      ref={wrapperRef}
      className={
        fullscreen
          ? "absolute inset-0 overflow-hidden pf-canvas-dots"
          : "w-full flex items-center justify-center"
      }
    >
      <div
        className={
          fullscreen
            ? "w-full h-full"
            : "pf-stage w-full rounded-[20px] border border-primary/10 shadow-sm overflow-hidden"
        }
      >
        <canvas ref={canvasElRef} />
      </div>
    </div>
  );
});

export default EditorCanvas;
