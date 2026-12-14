// Die-cuts the user uploads (a PNG/JPG of a die-cut, with or without a design).
// The AI reads the picture (lib/dieCutUploadService.js): which of our box
// styles it is, a size, and where each panel sits. PackForge then redraws a
// clean die-cut for that style + size (lib/dielines), and, when the upload has
// a design, cuts each panel out of the picture onto the clean die-cut so the
// 3D box shows it folded.

import { generateDieline } from "./dielines/generateDieline.js";
import { BOX_TYPES, describeSize, getBoxType } from "./dielines/boxTypes.js";
import { clampSize } from "./dielines/boxModel.js";

export const UPLOAD_TYPE_IDS = BOX_TYPES.map((t) => t.id);
export const PANEL_KEYS = ["front", "back", "left", "right", "top", "bottom", "sheet"];
const STORAGE_KEY = "pf-uploaded-diecuts";
const MAX_SAVED = 12;

// [ymin, xmin, ymax, xmax] on a 0..1000 grid (Gemini's box format), or null
function cleanBox(b) {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const n = b.map((v) => Math.min(1000, Math.max(0, Math.round(Number(v)))));
  if (n.some((v) => !Number.isFinite(v))) return null;
  if (n[2] - n[0] < 5 || n[3] - n[1] < 5) return null;
  return n;
}

// Check and fill in whatever the AI (or the mock) answered. Runs on the server
// before the answer reaches the browser, so the browser can trust its shape.
export function normalizeAnalysis(raw, hintHasDesign = false) {
  const r = raw && typeof raw === "object" ? raw : {};
  const boxType = UPLOAD_TYPE_IDS.includes(r.boxType) ? r.boxType : "reverse-tuck";
  const def = getBoxType(boxType).defaultSize;
  const s = r.size && typeof r.size === "object" ? r.size : {};
  const size = clampSize(boxType, {
    length: Number(s.length) || def.length,
    width: Number(s.width) || def.width,
    height: Number(s.height) || def.height,
  });
  const panels = {};
  const rp = r.panels && typeof r.panels === "object" ? r.panels : {};
  for (const k of PANEL_KEYS) {
    const b = cleanBox(rp[k]);
    if (b) panels[k] = b;
  }
  const hasDesign = typeof r.hasDesign === "boolean" ? r.hasDesign : Boolean(hintHasDesign);
  const name = typeof r.name === "string" ? r.name.replace(/[<>]/g, "").trim().slice(0, 40) : "";
  return {
    isDieCut: r.isDieCut !== false,
    hasDesign,
    boxType,
    size,
    panels,
    name: name || "Uploaded die-cut",
  };
}

// A saved upload -> a shape the pickers, the editor and Box3D understand
export function toUploadedShape(entry) {
  const out = generateDieline(entry.boxType, entry.size);
  if (!out.ok) return null;
  return {
    id: entry.id,
    group: "upload",
    uploaded: true,
    name: entry.name,
    subtitle: `${describeSize(entry.boxType, entry.size)} • ${entry.artUrl ? "With your design" : "Plain"}`,
    boxType: entry.boxType,
    size: entry.size,
    defaultSize: entry.size,
    svgText: out.svgText,
    flatDimensions: out.artworkDimensions,
    artUrl: entry.artUrl || null,
  };
}

const getStore = (storage) => storage || (typeof window !== "undefined" ? window.localStorage : null);

export function loadUploadedDieCuts(storage) {
  try {
    const list = JSON.parse(getStore(storage)?.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && UPLOAD_TYPE_IDS.includes(e.boxType) && e.size) : [];
  } catch {
    return [];
  }
}

function writeList(store, list) {
  // Browser storage is small: if the pictures do not fit, drop the oldest uploads
  for (let keep = list.length; keep >= 1; keep--) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, keep)));
      return { ok: true, list: list.slice(0, keep), dropped: list.length - keep };
    } catch {
      /* quota: try with one fewer */
    }
  }
  return { ok: false, error: "Could not save: this browser's storage is full. Delete an old upload and try again." };
}

// shortcut: saved in this browser only (localStorage), so uploads do not follow
// the user to another computer; move to a Supabase table + Storage when needed.
export function saveUploadedDieCut(entry, storage) {
  const store = getStore(storage);
  if (!store) return { ok: false, error: "Could not save in this browser." };
  const boxType = UPLOAD_TYPE_IDS.includes(entry?.boxType) ? entry.boxType : null;
  if (!boxType) return { ok: false, error: "Unknown die-cut style." };
  const clean = {
    id: entry.id || `upload-${Date.now().toString(36)}`,
    name: String(entry.name || "Uploaded die-cut").slice(0, 40),
    boxType,
    size: clampSize(boxType, entry.size || {}),
    artUrl: typeof entry.artUrl === "string" && entry.artUrl.startsWith("data:image/") ? entry.artUrl : null,
    createdAt: entry.createdAt || new Date().toISOString(),
  };
  const list = [clean, ...loadUploadedDieCuts(store).filter((e) => e.id !== clean.id)].slice(0, MAX_SAVED);
  const res = writeList(store, list);
  return res.ok ? { ...res, entry: clean } : res;
}

export function deleteUploadedDieCut(id, storage) {
  const store = getStore(storage);
  if (!store) return [];
  const list = loadUploadedDieCuts(store).filter((e) => e.id !== id);
  writeList(store, list);
  return list;
}

// ---------- Browser only ----------

// Quick guess (no AI): does the picture have a printed design, or only lines?
// Share of pixels that are clearly coloured or dark and not thin lines.
export function guessHasDesign(img) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 64, 64);
  const d = ctx.getImageData(0, 0, 64, 64).data;
  let inked = 0;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]);
    const min = Math.min(d[i], d[i + 1], d[i + 2]);
    if (d[i + 3] > 128 && (max < 200 || max - min > 60)) inked++;
  }
  return inked / (64 * 64) > 0.2;
}

// Paint the design from the upload onto the clean die-cut sheet (same flat
// coordinates the 3D fold model uses). Returns a JPEG data URL or null.
const FACE_FOR = {
  front: ["front"],
  back: ["back"],
  left: ["leftSide"],
  right: ["rightSide"],
  top: ["topLid", "topOuter"],
  bottom: ["bottomLid", "botOuter"],
};

export function composeDesignSheet(img, analysis, size, pxWidth = 1400) {
  const out = generateDieline(analysis.boxType, size);
  if (!out.ok) return null;
  const { model } = out;
  const p = analysis.panels || {};
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const src = (b) => [(b[1] / 1000) * iw, (b[0] / 1000) * ih, ((b[3] - b[1]) / 1000) * iw, ((b[2] - b[0]) / 1000) * ih];
  const k = pxWidth / model.flatWidth;
  const c = document.createElement("canvas");
  c.width = pxWidth;
  c.height = Math.round(model.flatHeight * k);
  const ctx = c.getContext("2d");

  // Labels, cans and pouches print as one piece: stretch the whole sheet
  if (model.kind && model.kind !== "box") {
    const b = p.sheet || p.front;
    if (!b) return null;
    ctx.drawImage(img, ...src(b), 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.88);
  }
  if (!p.front) return null;

  // Flaps and glue tab get the front panel's average colour
  const avg = document.createElement("canvas");
  avg.width = avg.height = 1;
  const actx = avg.getContext("2d", { willReadFrequently: true });
  actx.drawImage(img, ...src(p.front), 0, 0, 1, 1);
  const [r, g, b] = actx.getImageData(0, 0, 1, 1).data;
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, c.width, c.height);

  for (const [key, ids] of Object.entries(FACE_FOR)) {
    // A side the AI could not find shows the front design's colour
    if (!p[key]) continue;
    for (const f of model.faces.filter((face) => ids.includes(face.id))) {
      ctx.drawImage(img, ...src(p[key]), f.x * k, f.y * k, f.w * k, f.h * k);
    }
  }
  return c.toDataURL("image/jpeg", 0.88);
}
