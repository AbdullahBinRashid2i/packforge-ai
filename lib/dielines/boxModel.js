// One place that turns a box shape (preset or custom) into everything the
// die-cut builder and the 3D box need: the printable SVG and the fold model.
// Parametric boxes are drawn right here in the browser (no API, instant), so
// sliders can update the die-cut and the 3D box live.

import { generateDieline } from "./generateDieline.js";
import { BOX_TYPES, getBoxType } from "./boxTypes.js";

const PT_PER_MM = 72 / 25.4;

// The main "Tuck-Top Box" comes from the Dielines API as a fixed SVG
// (100 x 50 x 150 mm, crash-lock bottom). Its pieces were measured from
// /templates/tuck-top-api.svg. Flap rectangles are a little generous: the
// die-cut silhouette trims them to the real shape in 3D.
// (Guess: crash-lock bottom flaps shown as simple fold-in flaps.)
const TUCK_TOP_API_MODEL = (() => {
  const xs = [0, 13, 113, 163, 263, 312.5];
  const yT = 64;
  const yB = 214;
  const H = yB - yT;
  const f = (id, x, y, w, h, parent, hinge, fold, stage, inset = 0) => ({
    id, x, y, w, h, parent, hinge, fold, stage, inset,
  });
  return {
    size: { length: 100, width: 50, height: 150 },
    flatWidth: 312.5,
    flatHeight: 250,
    faces: [
      f("front", xs[3], yT, 100, H, null, null, 0, 0),
      f("rightSide", xs[4], yT, 49.5, H, "front", "left", 90, 0),
      f("leftSide", xs[2], yT, 50, H, "front", "right", 90, 0),
      f("back", xs[1], yT, 100, H, "leftSide", "right", 90, 0),
      f("glue", xs[0], yT, 13, H, "back", "right", 90, 0, 0.5),
      f("topDustL", xs[2], 14, 50, 50, "leftSide", "bottom", 90, 1, 0.8),
      f("topDustR", xs[4], 14, 49.5, 50, "rightSide", "bottom", 90, 1, 0.8),
      f("topLid", xs[3], 15, 100, 49, "front", "bottom", 90, 2),
      f("topTuck", xs[3], 0, 100, 15, "topLid", "bottom", 90, 3, 0.6),
      f("botL", xs[2], yB, 50, 36, "leftSide", "top", 90, 1, 0.9),
      f("botR", xs[4], yB, 49.5, 36, "rightSide", "top", 90, 1, 0.9),
      f("botBack", xs[1], yB, 100, 36, "back", "top", 90, 2, 0.5),
      f("botFront", xs[3], yB, 100, 36, "front", "top", 90, 3, 0.1),
    ],
  };
})();

export const BUILDER_TYPES = BOX_TYPES;

// Keep a size inside the limits of its box style (and width <= length for boxes)
export function clampSize(typeId, size) {
  const type = getBoxType(typeId);
  if (!type) return size;
  const lim = type.limits;
  const c = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));
  const length = c(size.length, lim.length);
  const rawWidth = c(size.width, lim.width);
  const width = (type.kind || "box") === "box" ? Math.min(rawWidth, length) : rawWidth;
  const height = c(size.height, lim.height);
  return { length, width, height };
}

// Build a die-cut for a box style + size, right in the browser.
// Returns { ok, svgText, flatDimensions, model, name } or { ok:false, error }.
export function buildCustomDieCut(typeId, size) {
  const result = generateDieline(typeId, size);
  if (!result.ok) return result;
  const type = getBoxType(typeId);
  const { length, width, height } = result.model.size;
  return {
    ok: true,
    svgText: result.svgText,
    flatDimensions: result.artworkDimensions,
    model: result.model,
    shape: {
      id: `custom-${typeId}-${length}x${width}x${height}`,
      boxType: typeId,
      name: `${type.name} ${length}x${width}x${height} mm`,
      subtitle: `${length} x ${width} x ${height} mm • Custom size`,
      svgText: result.svgText,
      size: { length, width, height },
      flatDimensions: result.artworkDimensions,
    },
  };
}

// The 3D fold model for any shape the app can load (preset or custom).
export function getModelForShape(shape) {
  if (!shape) return null;
  if (shape.boxType) {
    const size = shape.size || shape.defaultSize;
    const r = generateDieline(shape.boxType, size || {});
    return r.ok ? r.model : null;
  }
  if (shape.id === "tuck-top-box") return TUCK_TOP_API_MODEL;
  return null;
}

// SVG text for a shape (custom shapes carry it; presets are fetched)
export async function getSvgTextForShape(shape) {
  if (!shape) return null;
  if (shape.svgText) return shape.svgText;
  if (shape.boxType) {
    const r = generateDieline(shape.boxType, shape.size || shape.defaultSize || {});
    if (r.ok) return r.svgText;
  }
  if (shape.svgUrl) {
    const res = await fetch(shape.svgUrl);
    if (res.ok) return res.text();
  }
  return null;
}

// Rewrite a die-cut SVG so its viewBox is exactly the flat sheet (0,0)-(W,H) mm,
// with no white margin. Pixel (0,0) of the image is then the corner of the
// flat sheet, the same corner the fold model uses.
// targetPx sizes the longest side (capped at 3072 so tall narrow sheets never
// exceed WebGL MAX_TEXTURE_SIZE, while boosting very thin sheets to stay sharp).
export function cropSvgToSheet(svgText, model, targetPx) {
  const wPt = model.flatWidth * PT_PER_MM;
  const hPt = model.flatHeight * PT_PER_MM;
  if (!(wPt > 0) || !(hPt > 0)) return null;
  const MAX_SIDE = 3072;
  const MIN_SHORT = 160;
  const longPt = Math.max(wPt, hPt);
  const shortPt = Math.min(wPt, hPt);
  let scale = targetPx / longPt;
  if (shortPt * scale < MIN_SHORT) {
    scale = Math.min(MAX_SIDE / longPt, MIN_SHORT / shortPt);
  }
  scale = Math.min(scale, MAX_SIDE / longPt);
  const pxWidth = Math.max(1, Math.round(wPt * scale));
  const pxHeight = Math.max(1, Math.round(hPt * scale));
  const open = svgText.match(/<svg\b[^>]*>/i);
  if (!open) return null;
  let tag = open[0]
    .replace(/\swidth\s*=\s*["'][^"']*["']/i, "")
    .replace(/\sheight\s*=\s*["'][^"']*["']/i, "")
    .replace(/\sviewBox\s*=\s*["'][^"']*["']/i, "");
  tag = tag.replace(
    /<svg\b/i,
    `<svg width="${pxWidth}" height="${pxHeight}" viewBox="0 0 ${wPt} ${hPt}" preserveAspectRatio="none"`
  );
  return { svg: svgText.replace(open[0], tag), pxWidth, pxHeight };
}
