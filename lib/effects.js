import * as fabric from "fabric";
import { makeId, getLuminance, hexToRgba } from "./layouts/helpers.js";
import { mulberry32 } from "./random.js";

// Soft shadow preset for cut-out elements (hero product, starburst badges, ribbons)
export function makeCutoutShadow(isLightBg = false, strength = "medium") {
  const presets = {
    soft: { blur: isLightBg ? 10 : 14, offsetY: isLightBg ? 4 : 6, alpha: isLightBg ? 0.2 : 0.34 },
    medium: { blur: isLightBg ? 14 : 20, offsetY: isLightBg ? 6 : 10, alpha: isLightBg ? 0.24 : 0.44 },
    strong: { blur: isLightBg ? 18 : 24, offsetY: isLightBg ? 8 : 12, alpha: isLightBg ? 0.28 : 0.5 },
  };
  const cfg = presets[strength] || presets.medium;
  return new fabric.Shadow({
    color: `rgba(0, 0, 0, ${cfg.alpha})`,
    blur: cfg.blur,
    offsetX: 0,
    offsetY: cfg.offsetY,
  });
}

// Soft radial glow (~20% strength) placed in each panel center for depth
export function createPanelCenterGlow(panel, palette, clipPath = null, strength = 0.2) {
  if (!panel || panel.w < 14 || panel.h < 14) return null;

  const isLightBg = getLuminance(palette?.dominant || "#1B1B1B") > 0.28;
  const glowHex = isLightBg
    ? "#FFFFFF"
    : palette?.dominantLight || palette?.accent || "#FFFFFF";
  const r = Math.max(panel.w, panel.h) * 0.56;

  return new fabric.Rect({
    id: makeId(),
    layerName: "Panel Glow",
    isAiLayer: true,
    isEffectLayer: true,
    left: panel.cx,
    top: panel.cy,
    originX: "center",
    originY: "center",
    width: panel.w,
    height: panel.h,
    fill: new fabric.Gradient({
      type: "radial",
      coords: {
        r1: 0,
        r2: r,
        x1: panel.w / 2,
        y1: panel.h / 2,
        x2: panel.w / 2,
        y2: panel.h / 2,
      },
      colorStops: [
        { offset: 0, color: hexToRgba(glowHex, strength) },
        { offset: 0.55, color: hexToRgba(glowHex, strength * 0.35) },
        { offset: 1, color: hexToRgba(glowHex, 0) },
      ],
    }),
    clipPath,
    locked: true,
    selectable: false,
    evented: false,
    hasControls: false,
    hasBorders: false,
  });
}

// Build a lightweight crisp vector micro-grain path (zero raster texture upload glitches)
function buildPaperFiberPathD(w, h, seed = 1) {
  const rng = mulberry32((Number(seed) || 1) + 97);
  const hw = w / 2;
  const hh = h / 2;
  const count = Math.min(240, Math.max(90, Math.round((w * h) / 700)));
  let d = "";
  for (let i = 0; i < count; i++) {
    const x = (-hw + rng() * w).toFixed(1);
    const y = (-hh + rng() * h).toFixed(1);
    const len = (1.2 + rng() * 2.8).toFixed(1);
    const ang = rng() * Math.PI;
    const x2 = (Number(x) + Math.cos(ang) * Number(len)).toFixed(1);
    const y2 = (Number(y) + Math.sin(ang) * Number(len)).toFixed(1);
    d += `M ${x} ${y} L ${x2} ${y2} `;
  }
  return d;
}

// Create a box-wide (or panel-wide) subtle tactile paper grain overlay at opacity 0.04 - 0.07
export async function createPaperGrainLayer(
  rect,
  { rng, clipPath = null, seed = 1, visible = true, isLightBg = false } = {}
) {
  if (!rect || rect.w < 16 || rect.h < 16) return null;

  const safeRng = typeof rng === "function" ? rng : Math.random;
  const opacity = Number((0.04 + safeRng() * 0.03).toFixed(3));
  const darkD = buildPaperFiberPathD(rect.w, rect.h, seed);
  const lightD = buildPaperFiberPathD(rect.w, rect.h, Number(seed) + 31);

  const darkFibers = new fabric.Path(darkD, {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill: "transparent",
    stroke: "#1B1B1B",
    strokeWidth: 0.9,
    strokeLineCap: "round",
    opacity: isLightBg ? 0.85 : 0.7,
  });

  const lightFibers = new fabric.Path(lightD, {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill: "transparent",
    stroke: "#FFFFFF",
    strokeWidth: 0.8,
    strokeLineCap: "round",
    opacity: isLightBg ? 0.45 : 0.65,
  });

  return new fabric.Group([darkFibers, lightFibers], {
    id: makeId(),
    layerName: "Paper Grain",
    isAiLayer: true,
    isTextureLayer: true,
    isEffectLayer: true,
    left: rect.cx,
    top: rect.cy,
    originX: "center",
    originY: "center",
    opacity,
    visible: visible !== false,
    clipPath,
    locked: true,
    selectable: false,
    evented: false,
    hasControls: false,
    hasBorders: false,
  });
}

// ---------------------------------------------------------------------------
// Editor style tools (Edit Mode "Style" card): gradients, shadows, glows,
// strokes, blend modes and one-click looks. Plain helpers, so the AI layouts
// can use the same looks as the editor buttons.
// ---------------------------------------------------------------------------

// Ready-made gradients (colour stops go left to right)
export const GRADIENT_PRESETS = [
  { name: "Gold foil", stops: ["#7A5A12", "#F6D77A", "#B8862B", "#FFF1B8"] },
  { name: "Sunset", stops: ["#FF5F6D", "#FFC371"] },
  { name: "Ocean", stops: ["#0F4C81", "#38BDF8"] },
  { name: "Mint", stops: ["#0B4635", "#7EE0B5"] },
  { name: "Berry", stops: ["#4B32C3", "#D63A7A"] },
  { name: "Chrome", stops: ["#5B6470", "#F3F5F8", "#8A939E", "#E6E9EE"] },
  { name: "Fire", stops: ["#7A0B0B", "#F2541B", "#FFD23F"] },
  { name: "Night", stops: ["#0B0F2A", "#3A1C71"] },
];

// Canvas blend modes, with simple names for the menu
export const BLEND_MODES = [
  { value: "source-over", label: "Normal" },
  { value: "multiply", label: "Multiply (darker)" },
  { value: "screen", label: "Screen (lighter)" },
  { value: "overlay", label: "Overlay" },
  { value: "soft-light", label: "Soft light" },
  { value: "hard-light", label: "Hard light" },
  { value: "darken", label: "Darken" },
  { value: "lighten", label: "Lighten" },
  { value: "color-dodge", label: "Color dodge" },
  { value: "color-burn", label: "Color burn" },
  { value: "difference", label: "Difference" },
  { value: "luminosity", label: "Luminosity" },
];

export const DEFAULT_SHADOW = { color: "#000000", opacity: 0.35, blur: 14, x: 0, y: 6 };

function colorWithAlpha(color, alpha) {
  const a = Math.max(0, Math.min(1, Number(alpha ?? 1)));
  if (typeof color === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) {
    return hexToRgba(color, a);
  }
  return color || `rgba(0,0,0,${a})`;
}

// Shadow, glow or long shadow. Glow = shadow with no offset and a bright colour.
export function buildShadow(spec = {}) {
  const s = { ...DEFAULT_SHADOW, ...spec };
  return new fabric.Shadow({
    color: colorWithAlpha(s.color, s.opacity),
    blur: Number(s.blur) || 0,
    offsetX: Number(s.x) || 0,
    offsetY: Number(s.y) || 0,
    affectStroke: true,
  });
}

// Spread stops evenly when they have no position yet
export function normalizeStops(stops = []) {
  const list = (stops.length ? stops : ["#000000", "#FFFFFF"]).map((s) =>
    typeof s === "string" ? { color: s } : { ...s }
  );
  const n = list.length;
  return list
    .map((s, i) => ({
      color: s.color || "#000000",
      offset: Math.max(0, Math.min(1, s.offset ?? (n === 1 ? 0 : i / (n - 1)))),
    }))
    .sort((a, b) => a.offset - b.offset);
}

// Linear (with angle) or radial gradient sized to the object (pixel units,
// measured from the object's top-left, like Fabric expects)
export function buildGradient(obj, spec = {}) {
  const w = Math.max(1, obj?.width || 100);
  const h = Math.max(1, obj?.height || 100);
  const stops = normalizeStops(spec.stops);
  const colorStops = stops.map((s) => ({ offset: s.offset, color: s.color }));
  const cx = w / 2;
  const cy = h / 2;

  if (spec.type === "radial") {
    const r = Math.sqrt(w * w + h * h) / 2;
    return new fabric.Gradient({
      type: "radial",
      coords: { x1: cx, y1: cy, r1: 0, x2: cx, y2: cy, r2: r },
      colorStops,
    });
  }

  // Angle: 0 = left to right, 90 = top to bottom
  const rad = ((Number(spec.angle) || 0) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const half = Math.abs(cx * dx) + Math.abs(cy * dy);
  return new fabric.Gradient({
    type: "linear",
    coords: {
      x1: cx - dx * half,
      y1: cy - dy * half,
      x2: cx + dx * half,
      y2: cy + dy * half,
    },
    colorStops,
  });
}

// CSS version of the same gradient, for the little preview bar in the panel
export function gradientToCss(spec = {}) {
  const stops = normalizeStops(spec.stops)
    .map((s) => `${s.color} ${Math.round(s.offset * 100)}%`)
    .join(", ");
  if (spec.type === "radial") return `radial-gradient(circle, ${stops})`;
  return `linear-gradient(${(Number(spec.angle) || 0) + 90}deg, ${stops})`;
}

// One-click looks. Each is a "style" object the editor's applyStyle() understands.
export const STYLE_PRESETS = [
  {
    name: "Soft shadow",
    style: { shadow: { enabled: true, color: "#000000", opacity: 0.3, blur: 18, x: 0, y: 8 } },
  },
  {
    name: "Hard shadow",
    style: { shadow: { enabled: true, color: "#000000", opacity: 0.85, blur: 0, x: 4, y: 4 } },
  },
  {
    name: "Neon glow",
    style: { shadow: { enabled: true, color: "#FFE45C", opacity: 0.95, blur: 24, x: 0, y: 0 } },
  },
  {
    name: "White glow",
    style: { shadow: { enabled: true, color: "#FFFFFF", opacity: 0.9, blur: 16, x: 0, y: 0 } },
  },
  {
    name: "Outline",
    style: { stroke: { color: "#FFFFFF", width: 3 } },
  },
  {
    name: "Sticker",
    style: {
      stroke: { color: "#FFFFFF", width: 6 },
      shadow: { enabled: true, color: "#000000", opacity: 0.35, blur: 10, x: 0, y: 5 },
    },
  },
  {
    name: "Gold foil",
    style: {
      fill: { mode: "linear", angle: 60, stops: GRADIENT_PRESETS[0].stops },
      shadow: { enabled: true, color: "#3A2A05", opacity: 0.45, blur: 6, x: 0, y: 3 },
    },
  },
  {
    name: "Emboss",
    style: {
      shadow: { enabled: true, color: "#FFFFFF", opacity: 0.55, blur: 1, x: -1, y: -1 },
      stroke: { color: "rgba(0,0,0,0.2)", width: 0.5 },
    },
  },
  {
    name: "Clear",
    style: {
      shadow: { enabled: false },
      stroke: { width: 0 },
      blendMode: "source-over",
      opacity: 1,
      imageBlur: 0,
    },
  },
];

// "Merge into design" defaults for a product photo (0 = off, 1 = strongest).
// light: where the light comes from (left, right, top, front)
export const DEFAULT_MERGE = { light: "front", strength: 0.7, colorMatch: 0.35, glow: 0.6, ground: 0.55, edge: 0.45 };
