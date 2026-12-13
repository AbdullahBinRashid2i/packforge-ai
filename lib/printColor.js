// Print-safe colours: the design is made in CMYK from the start.
//
// A screen can show colours that printing ink cannot (bright neon pinks,
// pure blues...). Before, the editor used any RGB colour and only the PDF
// export turned it into CMYK, so the print looked faded next to the screen.
// Now every colour on the canvas is first turned into CMYK ink amounts and
// back (toPrintable), so the editor only ever shows colours ink can print.
// The PDF export uses screenToCmyk for the same ink amounts, so the PDF
// matches what was on screen.

import { CMYK_TABLE_B64 } from "./printColorTable";

const N = 9; // table steps per ink
let table = null;

function getTable() {
  if (table) return table;
  const bin = typeof atob === "function" ? atob(CMYK_TABLE_B64) : Buffer.from(CMYK_TABLE_B64, "base64").toString("binary");
  table = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) table[i] = bin.charCodeAt(i);
  return table;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// c, m, y, k: 0..1  ->  [r, g, b] 0..255 as a PDF viewer / press shows the ink
export function cmykToScreen(c, m, y, k) {
  const t = getTable();
  const p = [c, m, y, k].map((v) => clamp01(v) * (N - 1));
  const i0 = p.map((v) => Math.min(N - 2, Math.floor(v)));
  const f = p.map((v, d) => v - i0[d]);
  const out = [0, 0, 0];
  for (let corner = 0; corner < 16; corner++) {
    let w = 1;
    let idx = 0;
    for (let d = 0; d < 4; d++) {
      const bit = (corner >> (3 - d)) & 1;
      w *= bit ? f[d] : 1 - f[d];
      idx = idx * N + i0[d] + bit;
    }
    if (w === 0) continue;
    out[0] += w * t[idx * 3];
    out[1] += w * t[idx * 3 + 1];
    out[2] += w * t[idx * 3 + 2];
  }
  return out;
}

function err2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

// Find C, M, Y for a fixed K so the ink looks like the target (damped Gauss-Newton).
function solveCmy(target, k, start) {
  let x = start.slice();
  let cur = cmykToScreen(x[0], x[1], x[2], k);
  let e = err2(cur, target);
  let lambda = 1;
  const h = 1e-3;
  for (let it = 0; it < 20 && e > 0.25; it++) {
    const J = [0, 1, 2].map((d) => {
      const xs = x.slice();
      xs[d] = xs[d] + (xs[d] > 1 - h ? -h : h);
      const v = cmykToScreen(xs[0], xs[1], xs[2], k);
      const s = xs[d] - x[d];
      return [0, 1, 2].map((ch) => (v[ch] - cur[ch]) / s);
    }); // J[d][ch]
    const r = [0, 1, 2].map((ch) => target[ch] - cur[ch]);
    // (JtJ + lambda I) dx = Jt r
    const A = [0, 1, 2].map((i) => [0, 1, 2].map((j) => J[i][0] * J[j][0] + J[i][1] * J[j][1] + J[i][2] * J[j][2] + (i === j ? lambda : 0)));
    const g = [0, 1, 2].map((i) => J[i][0] * r[0] + J[i][1] * r[1] + J[i][2] * r[2]);
    const dx = solve3(A, g);
    if (!dx) break;
    const nx = x.map((v, i) => clamp01(v + dx[i]));
    const nv = cmykToScreen(nx[0], nx[1], nx[2], k);
    const ne = err2(nv, target);
    if (ne < e) {
      x = nx;
      cur = nv;
      e = ne;
      lambda = Math.max(1e-3, lambda / 3);
    } else {
      lambda *= 4;
      if (lambda > 1e6) break;
    }
  }
  return { cmy: x, e };
}

function solve3(A, b) {
  const [[a, b1, c], [d, e, f], [g, h, i]] = A;
  const det = a * (e * i - f * h) - b1 * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return null;
  return [
    (b[0] * (e * i - f * h) - b1 * (b[1] * i - f * b[2]) + c * (b[1] * h - e * b[2])) / det,
    (a * (b[1] * i - f * b[2]) - b[0] * (d * i - f * g) + c * (d * b[2] - b[1] * g)) / det,
    (a * (e * b[2] - b[1] * h) - b1 * (d * b[2] - b[1] * g) + b[0] * (d * h - e * g)) / det,
  ];
}

const cmykCache = new Map();

// r, g, b: 0..255  ->  [c, m, y, k] 0..1, the ink that looks closest to it.
// Colours ink can't print get the nearest printable ink.
export function screenToCmyk(r, g, b) {
  const key = (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  const hit = cmykCache.get(key);
  if (hit) return hit;
  const target = [r, g, b];
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const k0 = 1 - Math.max(R, G, B);
  const d = 1 - k0 || 1;
  const naive = [(1 - R - k0) / d, (1 - G - k0) / d, (1 - B - k0) / d].map(clamp01);
  let best = null;
  // Try a few black levels; keep the closest (prefer more black on a tie: cleaner print).
  for (const s of [1, 0.75, 0.5, 0.25, 0]) {
    const k = k0 * s;
    const start = s === 1 ? naive : naive.map((v) => clamp01(v + k0 * (1 - s)));
    const res = solveCmy(target, k, start);
    if (!best || res.e < best.e - 4) best = { ...res, k };
    if (best.e <= 1) break;
  }
  const out = [...best.cmy, best.k];
  if (cmykCache.size > 50000) cmykCache.clear();
  cmykCache.set(key, out);
  return out;
}

// Fast version for pictures: 17-step RGB cube of ink amounts, trilinear.
let inkCube = null;
export function screenToCmykFast(r, g, b) {
  if (!inkCube) {
    inkCube = new Float32Array(17 * 17 * 17 * 4);
    let o = 0;
    for (let i = 0; i < 17; i++)
      for (let j = 0; j < 17; j++)
        for (let l = 0; l < 17; l++) {
          const v = screenToCmyk((i * 255) / 16, (j * 255) / 16, (l * 255) / 16);
          for (let ch = 0; ch < 4; ch++) inkCube[o++] = v[ch];
        }
  }
  const pr = (r * 16) / 255, pg = (g * 16) / 255, pb = (b * 16) / 255;
  const r0 = Math.min(15, pr | 0), g0 = Math.min(15, pg | 0), b0 = Math.min(15, pb | 0);
  const fr = pr - r0, fg = pg - g0, fb = pb - b0;
  const out = [0, 0, 0, 0];
  for (let n = 0; n < 8; n++) {
    const dr = n >> 2, dg = (n >> 1) & 1, db = n & 1;
    const w = (dr ? fr : 1 - fr) * (dg ? fg : 1 - fg) * (db ? fb : 1 - fb);
    if (!w) continue;
    const at = (((r0 + dr) * 17 + g0 + dg) * 17 + b0 + db) * 4;
    for (let ch = 0; ch < 4; ch++) out[ch] += w * inkCube[at + ch];
  }
  return out;
}

// ---- design-time colours -----------------------------------------------

function parseColor(value) {
  if (!value || typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a, hex: true };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length >= 3) return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1, hex: false };
  }
  if (v === "white") return { r: 255, g: 255, b: 255, a: 1, hex: true };
  if (v === "black") return { r: 0, g: 0, b: 0, a: 1, hex: true };
  return null;
}

const hex2 = (n) => Math.round(n).toString(16).padStart(2, "0");
const printableCache = new Map();

// Any CSS colour -> the same colour as ink will print it (keeps alpha).
// Non-colours ("transparent", gradients objects, patterns) come back unchanged.
export function toPrintable(color) {
  if (typeof color !== "string") return color;
  const hit = printableCache.get(color);
  if (hit) return hit;
  const p = parseColor(color);
  if (!p) return color;
  const [r, g, b] = cmykToScreen(...screenToCmyk(p.r, p.g, p.b));
  const out = p.hex && p.a === 1
    ? `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase()
    : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+p.a.toFixed(3)})`;
  if (printableCache.size > 5000) printableCache.clear();
  printableCache.set(color, out);
  printableCache.set(out, out); // a printable colour stays as it is (no drift on re-runs)
  return out;
}

// 17-step RGB -> printable RGB cube, for pictures (built once, ~5k colours).
let imageCube = null;
const S = 17;
function getImageCube() {
  if (imageCube) return imageCube;
  imageCube = new Uint8ClampedArray(S * S * S * 3);
  let o = 0;
  for (let r = 0; r < S; r++)
    for (let g = 0; g < S; g++)
      for (let b = 0; b < S; b++) {
        const v = cmykToScreen(...screenToCmyk((r * 255) / (S - 1), (g * 255) / (S - 1), (b * 255) / (S - 1)));
        imageCube[o++] = v[0];
        imageCube[o++] = v[1];
        imageCube[o++] = v[2];
      }
  return imageCube;
}

// Turn ImageData pixels into printable colours, in place (trilinear in the cube).
export function proofPixels(data) {
  const cube = getImageCube();
  const sc = (S - 1) / 255;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const pr = data[i] * sc, pg = data[i + 1] * sc, pb = data[i + 2] * sc;
    const r0 = Math.min(S - 2, pr | 0), g0 = Math.min(S - 2, pg | 0), b0 = Math.min(S - 2, pb | 0);
    const fr = pr - r0, fg = pg - g0, fb = pb - b0;
    for (let ch = 0; ch < 3; ch++) {
      const at = (r, g, b) => cube[((r * S + g) * S + b) * 3 + ch];
      const c00 = at(r0, g0, b0) * (1 - fb) + at(r0, g0, b0 + 1) * fb;
      const c01 = at(r0, g0 + 1, b0) * (1 - fb) + at(r0, g0 + 1, b0 + 1) * fb;
      const c10 = at(r0 + 1, g0, b0) * (1 - fb) + at(r0 + 1, g0, b0 + 1) * fb;
      const c11 = at(r0 + 1, g0 + 1, b0) * (1 - fb) + at(r0 + 1, g0 + 1, b0 + 1) * fb;
      data[i + ch] = (c00 * (1 - fg) + c01 * fg) * (1 - fr) + (c10 * (1 - fg) + c11 * fg) * fr;
    }
  }
  return data;
}

// Make one Fabric object (and its children) use only printable colours.
// Only changed values are written, so calling it on every render is cheap.
// Pictures get their pixels converted once (flag printProofed).
function proofStops(paint) {
  let changed = false;
  paint.colorStops.forEach((st) => {
    const p = toPrintable(st.color);
    if (p !== st.color) {
      st.color = p;
      changed = true;
    }
  });
  return changed;
}

export function proofFabricObject(obj) {
  if (!obj) return;
  for (const key of ["fill", "stroke", "backgroundColor"]) {
    const v = obj[key];
    if (typeof v === "string" && v) {
      const p = toPrintable(v);
      if (p !== v) obj.set(key, p);
    } else if (v && Array.isArray(v.colorStops) && proofStops(v)) {
      obj.dirty = true;
    }
  }
  if (obj.shadow && typeof obj.shadow.color === "string") {
    const p = toPrintable(obj.shadow.color);
    if (p !== obj.shadow.color) {
      obj.shadow.color = p;
      obj.dirty = true;
    }
  }
  if (Array.isArray(obj.pfFill?.stops)) obj.pfFill.stops.forEach((st) => (st.color = toPrintable(st.color)));
  if (obj.styles && typeof obj.styles === "object") {
    // per-character text colours
    Object.values(obj.styles).forEach((line) =>
      Object.values(line || {}).forEach((st) => {
        for (const key of ["fill", "stroke"]) {
          if (st && typeof st[key] === "string" && toPrintable(st[key]) !== st[key]) {
            st[key] = toPrintable(st[key]);
            obj.dirty = true;
          }
        }
      })
    );
  }
  if (typeof obj.getObjects === "function") obj.getObjects().forEach(proofFabricObject);
  if (obj.type === "image" || obj.isType?.("image")) proofFabricImage(obj);
}

function proofFabricImage(img) {
  if (img.printProofed || typeof document === "undefined") return;
  const el = img.getElement?.();
  const w = el?.naturalWidth || el?.width;
  const h = el?.naturalHeight || el?.height;
  if (!w || !h) return;
  try {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const c2 = cv.getContext("2d", { willReadFrequently: true });
    c2.drawImage(el, 0, 0, w, h);
    const id = c2.getImageData(0, 0, w, h);
    proofPixels(id.data);
    c2.putImageData(id, 0, 0);
    const keep = { width: img.width, height: img.height, cropX: img.cropX, cropY: img.cropY };
    img.printProofed = true;
    img.setElement(cv);
    img.set({ ...keep, dirty: true });
  } catch {
    // shortcut: cross-origin pictures can't be read; they stay as they are and only the export converts them
    img.printProofed = true;
  }
}
