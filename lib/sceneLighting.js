import * as fabric from "fabric";
import { makeId, getLuminance, hexToRgba, lightenHex } from "./layouts/helpers.js";

// Image filters (the product tint below) run on the CPU, not WebGL. On real
// GPUs Fabric's WebGL filter gave the first front option a pink, pixelated
// mosaic over the whole product photo. The CPU path is a little slower and
// always clean.
fabric.setFilterBackend(new fabric.Canvas2dFilterBackend());

// Scene lighting for AI designs.
// One imaginary light shines on the front panel. It makes:
//   "Light: Wash"  - a soft light-to-shade gradient over the background
//   "Light: Glow"  - a coloured glow behind the product (the light behind it)
//   the product's shadow falls away from the light, and the product gets a
//   faint tint of the light colour so it feels part of the box.
// Every light layer is a normal layer (name starts with "Light: "), so the
// editor can change the direction and strength later with applySceneLighting().

import { LIGHT_PREFIX, DEFAULT_LIGHTING } from "./lightingPresets.js";

export { LIGHT_PREFIX, DEFAULT_LIGHTING };

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v)));
}

function lightVec(angle) {
  const a = (Number(angle) * Math.PI) / 180;
  return { dx: Math.cos(a), dy: Math.sin(a) };
}

// Gradient coords for a w x h object, light side -> shade side
function washCoords(w, h, angle) {
  const { dx, dy } = lightVec(angle);
  const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);
  return {
    x1: w / 2 + dx * half,
    y1: h / 2 + dy * half,
    x2: w / 2 - dx * half,
    y2: h / 2 - dy * half,
  };
}

function lightColors(palette = {}) {
  const lightBg = getLuminance(palette.dominant || "#222222") > 0.3;
  const warm = "#FFF1D6";
  return {
    lightBg,
    light: lightBg ? "#FFFFFF" : lightenHex(palette.accent || palette.dominantLight || warm, 0.45),
    glow: lightBg ? lightenHex(palette.accent || "#FFFFFF", 0.55) : lightenHex(palette.accent || palette.dominantLight || warm, 0.25),
    shade: palette.dominantDark || "#000000",
  };
}

function panelRectFlags(name) {
  return {
    id: makeId(),
    layerName: `${LIGHT_PREFIX}${name}`,
    isAiLayer: true,
    isEffectLayer: true,
    isBackgroundBand: true,
    selectable: true,
    locked: false,
  };
}

function centerOf(obj) {
  const c = obj.getCenterPoint ? obj.getCenterPoint() : { x: obj.left, y: obj.top };
  return { x: c.x, y: c.y };
}

function objSize(obj) {
  return {
    w: (obj.width || 0) * Math.abs(obj.scaleX || 1),
    h: (obj.height || 0) * Math.abs(obj.scaleY || 1),
  };
}

// Light-to-shade wash across one panel
export function makeLightWash(panel, palette, lighting = DEFAULT_LIGHTING, clipPath = null) {
  const { light, shade, lightBg } = lightColors(palette);
  const w = panel.w;
  const h = panel.h;
  return new fabric.Rect({
    ...panelRectFlags("Wash"),
    left: panel.cx,
    top: panel.cy,
    originX: "center",
    originY: "center",
    width: w,
    height: h,
    opacity: clamp01(lighting.strength),
    fill: new fabric.Gradient({
      type: "linear",
      coords: washCoords(w, h, lighting.angle),
      colorStops: [
        { offset: 0, color: hexToRgba(light, lightBg ? 0.55 : 0.4) },
        { offset: 0.45, color: hexToRgba(light, 0) },
        { offset: 0.6, color: hexToRgba(shade, 0) },
        { offset: 1, color: hexToRgba(shade, lightBg ? 0.22 : 0.5) },
      ],
    }),
    clipPath,
  });
}

// Coloured glow behind the product, pushed a little towards the light
export function makeHeroGlow(hero, palette, lighting = DEFAULT_LIGHTING, clipPath = null) {
  const { glow, lightBg } = lightColors(palette);
  const { w, h } = objSize(hero);
  const r = Math.max(w, h) * 0.78;
  const c = centerOf(hero);
  const { dx, dy } = lightVec(lighting.angle);
  return new fabric.Circle({
    ...panelRectFlags("Glow"),
    left: c.x + dx * r * 0.14,
    top: c.y + dy * r * 0.14,
    originX: "center",
    originY: "center",
    radius: r,
    opacity: clamp01(lighting.strength),
    fill: new fabric.Gradient({
      type: "radial",
      coords: { x1: r, y1: r, r1: 0, x2: r, y2: r, r2: r },
      colorStops: [
        { offset: 0, color: hexToRgba(glow, lightBg ? 0.75 : 0.6) },
        { offset: 0.35, color: hexToRgba(glow, lightBg ? 0.4 : 0.28) },
        { offset: 0.7, color: hexToRgba(glow, lightBg ? 0.1 : 0.07) },
        { offset: 1, color: hexToRgba(glow, 0) },
      ],
    }),
    clipPath,
  });
}

// Shadow of the product falls away from the light
export function heroShadowFor(hero, palette, lighting = DEFAULT_LIGHTING) {
  const { lightBg } = lightColors(palette);
  const { w, h } = objSize(hero);
  const size = Math.max(w, h) || 100;
  const { dx, dy } = lightVec(lighting.angle);
  const s = clamp01(lighting.strength);
  const dist = size * (0.025 + 0.03 * s);
  return new fabric.Shadow({
    color: `rgba(0,0,0,${((lightBg ? 0.22 : 0.42) * (0.5 + s * 0.6)).toFixed(3)})`,
    blur: Math.round(size * 0.08),
    offsetX: Math.round(-dx * dist),
    offsetY: Math.round(-dy * dist + size * 0.015),
    affectStroke: false,
  });
}

// Faint tint of the light colour on the product photo
function tintHero(hero, palette, lighting) {
  if (!hero?.filters || !fabric.filters?.BlendColor) return;
  const { glow } = lightColors(palette);
  hero.filters = (hero.filters || []).filter((f) => !(f && f.pfLightTint));
  const tint = new fabric.filters.BlendColor({
    color: glow,
    mode: "tint",
    alpha: 0.12 * clamp01(lighting.strength),
  });
  tint.pfLightTint = true;
  hero.filters.push(tint);
  try {
    hero.applyFilters();
  } catch {
    // image not ready: tint is skipped, nothing else breaks
  }
}

// Called by the front layouts after a panel is drawn.
// startIndex = first object of this panel, washIndex = where the wash goes
// (just above the panel's background pattern).
export function lightFrontPanel(canvas, ctx, { startIndex = 0, washIndex = null } = {}) {
  const { panel, palette } = ctx;
  if (!canvas || !panel) return;
  const lighting = { ...DEFAULT_LIGHTING, ...(ctx.layoutSpec?.lighting || {}) };
  if (lighting.strength <= 0) return;
  const clip = () =>
    new fabric.Rect({
      left: panel.cx,
      top: panel.cy,
      width: panel.w,
      height: panel.h,
      originX: "center",
      originY: "center",
      absolutePositioned: true,
    });

  const all = canvas.getObjects();
  const mine = all.slice(startIndex);
  // old single-colour glows are replaced by the light glow
  mine
    .filter((o) => o.layerName === "Hero Glow" || o.layerName === "Panel Hero Glow")
    .forEach((o) => canvas.remove(o));

  const wash = makeLightWash(panel, palette, lighting, clip());
  const at = Math.min(washIndex ?? startIndex, canvas.getObjects().length);
  canvas.insertAt(at, wash);

  const heroes = canvas
    .getObjects()
    .slice(startIndex)
    .filter((o) => o.isHeroProduct);
  heroes.forEach((hero) => {
    const objs = canvas.getObjects();
    let idx = objs.indexOf(hero);
    // put the glow under the product's ground shadow too
    const prev = objs[idx - 1];
    if (prev && prev.layerName === "Product Shadow") idx -= 1;
    canvas.insertAt(idx, makeHeroGlow(hero, palette, lighting, clip()));
    hero.set({ shadow: heroShadowFor(hero, palette, lighting) });
    tintHero(hero, palette, lighting);
    moveGroundShadow(canvas, hero, lighting);
  });
}

function nearestGroundShadow(canvas, hero) {
  const c = centerOf(hero);
  const { w, h } = objSize(hero);
  let best = null;
  let bestD = Infinity;
  canvas.getObjects().forEach((o) => {
    if (o.layerName !== "Product Shadow") return;
    const oc = centerOf(o);
    const d = Math.hypot(oc.x - c.x, oc.y - c.y);
    if (d < bestD && d < Math.max(w, h)) {
      best = o;
      bestD = d;
    }
  });
  return best;
}

function moveGroundShadow(canvas, hero, lighting) {
  const g = nearestGroundShadow(canvas, hero);
  if (!g) return;
  const c = centerOf(hero);
  const { w } = objSize(hero);
  const { dx } = lightVec(lighting.angle);
  g.set({ left: c.x - dx * w * 0.08 * (0.5 + clamp01(lighting.strength)) });
  g.setCoords();
}

// Read the lighting back from the canvas (for the editor's Lighting card)
export function getSceneLighting(canvas) {
  if (!canvas) return null;
  const wash = canvas.getObjects().find((o) => o.layerName === `${LIGHT_PREFIX}Wash`);
  if (!wash) return null;
  const c = wash.fill?.coords;
  const angle = c ? Math.round((Math.atan2(c.y1 - c.y2, c.x1 - c.x2) * 180) / Math.PI) : DEFAULT_LIGHTING.angle;
  return { angle, strength: Number(wash.opacity ?? DEFAULT_LIGHTING.strength) };
}

// Change direction and/or strength of every light on the canvas.
// Returns false when the design has no light layers (older designs).
export function applySceneLighting(canvas, lighting = {}) {
  if (!canvas) return false;
  const current = getSceneLighting(canvas);
  if (!current) return false;
  const next = { ...current, ...lighting };
  const strength = clamp01(next.strength);
  const { dx, dy } = lightVec(next.angle);
  const heroes = canvas.getObjects().filter((o) => o.isHeroProduct);

  canvas.getObjects().forEach((o) => {
    if (o.layerName === `${LIGHT_PREFIX}Wash`) {
      const w = o.width || 1;
      const h = o.height || 1;
      o.set({
        opacity: strength,
        fill: new fabric.Gradient({
          type: "linear",
          coords: washCoords(w, h, next.angle),
          colorStops: (o.fill?.colorStops || []).map((s) => ({ offset: s.offset, color: s.color })),
        }),
      });
      o.dirty = true;
    } else if (o.layerName === `${LIGHT_PREFIX}Glow`) {
      const r = (o.radius || 50) * Math.abs(o.scaleX || 1);
      const oc = centerOf(o);
      // the product this glow belongs to = nearest hero
      let hero = null;
      let bestD = Infinity;
      heroes.forEach((hh) => {
        const hc = centerOf(hh);
        const d = Math.hypot(hc.x - oc.x, hc.y - oc.y);
        if (d < bestD) {
          bestD = d;
          hero = hh;
        }
      });
      const base = hero ? centerOf(hero) : oc;
      o.set({
        opacity: strength,
        originX: "center",
        originY: "center",
        left: base.x + dx * r * 0.14,
        top: base.y + dy * r * 0.14,
      });
      o.setCoords();
    }
  });

  heroes.forEach((hero) => {
    const { w, h } = objSize(hero);
    const size = Math.max(w, h) || 100;
    const dist = size * (0.025 + 0.03 * strength);
    const old = hero.shadow || {};
    hero.set({
      shadow: new fabric.Shadow({
        color: old.color || "rgba(0,0,0,0.35)",
        blur: old.blur ?? Math.round(size * 0.08),
        offsetX: Math.round(-dx * dist),
        offsetY: Math.round(-dy * dist + size * 0.015),
      }),
    });
    moveGroundShadow(canvas, hero, { angle: next.angle, strength });
    hero.dirty = true;
  });
  canvas.requestRenderAll();
  return true;
}
export { LIGHT_DIRECTIONS, pickLighting } from "./lightingPresets.js";

// Finishing touches on the front text, from the editor's style looks:
// gold foil title on dark premium/festive packs, and a soft lift shadow on
// the title that falls away from the light like the product's shadow.
const FOIL_STOPS = ["#B8862B", "#F6D77A", "#C9973A", "#FFF1B8", "#B8862B"];
export function finishFrontText(canvas, ctx, { startIndex = 0 } = {}) {
  const { palette = {}, layoutSpec = {}, plan = {} } = ctx;
  const style = plan.style || layoutSpec.style || "Modern";
  const lighting = { ...DEFAULT_LIGHTING, ...(layoutSpec.lighting || {}) };
  const { dx, dy } = lightVec(lighting.angle);
  const darkBg = getLuminance(palette.dominant || "#222222") <= 0.3;
  const foil =
    (style === "Premium" || style === "Festive" || style === "Vintage") &&
    darkBg &&
    layoutSpec.frontArchetype !== "labelCard";
  canvas
    .getObjects()
    .slice(startIndex)
    .filter((o) => typeof o.layerName === "string" && o.layerName.startsWith("Title: ") && o.type !== "group")
    .forEach((t) => {
      const fs = Number(t.fontSize) || 24;
      // foil only on light lettering (= the title sits on a dark area)
      if (foil && typeof t.fill === "string" && /^#/.test(t.fill) && getLuminance(t.fill) > 0.45) {
        const w = Math.max(1, t.width || 100);
        const h = Math.max(1, t.height || 30);
        const n = FOIL_STOPS.length;
        t.set({
          fill: new fabric.Gradient({
            type: "linear",
            coords: { x1: 0, y1: 0, x2: w * 0.6, y2: h },
            colorStops: FOIL_STOPS.map((c, i) => ({ offset: i / (n - 1), color: c })),
          }),
        });
      }
      if (!t.shadow && !t.stroke) {
        const d = Math.max(1, fs * 0.05);
        t.set({
          shadow: new fabric.Shadow({
            color: darkBg ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.18)",
            blur: Math.round(fs * 0.12),
            offsetX: Math.round(-dx * d),
            offsetY: Math.round(-dy * d),
          }),
        });
      }
      t.dirty = true;
    });
}
