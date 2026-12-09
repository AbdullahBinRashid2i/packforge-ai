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
