// Logo clean-up for uploaded logos (runs in the browser).
// 1. If the logo has a background (white card, coloured square...), cut it
//    away, including the holes inside letters like "o", "a" and "e".
//    remove.bg is used when a key is set and AI is live, else the built-in cutter.
// 2. Light the logo like the box: the light side gets a little brighter and
//    takes the light colour, the far side a little darker, so the logo looks
//    printed on the box and not pasted on top.
// SVG logos and logos that are already transparent keep their own pixels.

import { getSupabaseAuthHeaders } from "./supabase/browser";
import { loadImage, removeBackgroundLocal, cropToContent } from "./productPhoto";

const MAX_SIDE = 1000; // logos are small on the box; keeps saved projects light

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

async function toCanvas(src) {
  const img = await loadImage(src);
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const c = makeCanvas((img.naturalWidth || img.width) * k, (img.naturalHeight || img.height) * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function hexToRgb(hex) {
  const n = parseInt(String(hex || "#ffffff").replace("#", "").padEnd(6, "f").slice(0, 6), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// Look at the outer edge of the picture: is it transparent, one plain colour, or busy?
function readBorder(d, w, h) {
  const px = [];
  const step = Math.max(1, Math.round((w + h) / 400));
  const take = (x, y) => {
    const i = (y * w + x) * 4;
    px.push([d[i], d[i + 1], d[i + 2], d[i + 3]]);
  };
  for (let x = 0; x < w; x += step) { take(x, 0); take(x, h - 1); }
  for (let y = 0; y < h; y += step) { take(0, y); take(w - 1, y); }
  const transparent = px.filter((p) => p[3] < 20).length / px.length;
  const solid = px.filter((p) => p[3] >= 20);
  if (!solid.length) return { transparent: 1, uniform: false, bg: [255, 255, 255] };
  const med = (k) => solid.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(solid.length / 2)];
  const bg = [med(0), med(1), med(2)];
  const near = solid.filter((p) => Math.hypot(p[0] - bg[0], p[1] - bg[1], p[2] - bg[2]) < 40).length / solid.length;
  return { transparent, uniform: near > 0.85, bg };
}

// Cut a plain-colour background away. Areas of background colour that are
// closed in by the logo are removed too when they are small (letter holes);
// big closed areas stay, because they are probably part of the logo (a white
// oval behind the name, for example), and so do letter holes inside them.
function cutPlainBackground(c, bg) {
  const w = c.width, h = c.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const N = w * h;
  const T = 34;
  const dist = new Float32Array(N);
  const isBg = new Uint8Array(N);
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    const dd = Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2]);
    dist[p] = dd;
    if (dd < T || d[i + 3] < 20) isBg[p] = 1;
  }
  // 0 = logo, 1 = background colour not checked, 2 = remove
  const mark = isBg;
  const stack = new Int32Array(N);
  const fill = (start, label, list) => {
    let top = 0;
    stack[top++] = start;
    mark[start] = label;
    while (top) {
      const p = stack[--top];
      if (list) list.push(p);
      const x = p % w, y = (p - x) / w;
      if (x > 0 && mark[p - 1] === 1) { mark[p - 1] = label; stack[top++] = p - 1; }
      if (x < w - 1 && mark[p + 1] === 1) { mark[p + 1] = label; stack[top++] = p + 1; }
      if (y > 0 && mark[p - w] === 1) { mark[p - w] = label; stack[top++] = p - w; }
      if (y < h - 1 && mark[p + w] === 1) { mark[p + w] = label; stack[top++] = p + w; }
    }
  };
  // outside background, reached from the edges
  for (let x = 0; x < w; x++) {
    if (mark[x] === 1) fill(x, 2);
    if (mark[(h - 1) * w + x] === 1) fill((h - 1) * w + x, 2);
  }
  for (let y = 0; y < h; y++) {
    if (mark[y * w] === 1) fill(y * w, 2);
    if (mark[y * w + w - 1] === 1) fill(y * w + w - 1, 2);
  }
  // closed-in areas: big ones are part of the logo, small ones are letter holes
  const holeMax = N * 0.04;
  const holes = [];
  const body = new Uint8Array(N); // the big kept areas
  let hasBody = false;
  for (let p = 0; p < N; p++) {
    if (mark[p] !== 1) continue;
    const list = [];
    fill(p, 3, list);
    if (list.length > holeMax) {
      hasBody = true;
      for (const q of list) body[q] = 1;
    } else {
      holes.push(list);
    }
  }
  // Walk in from the edges without crossing a kept area. What can't be reached
  // lies inside a kept area, so a letter hole there shows that area's colour.
  const reached = new Uint8Array(N);
  if (hasBody) {
    let top = 0;
    const visit = (p) => {
      if (reached[p] || body[p]) return;
      reached[p] = 1;
      stack[top++] = p;
    };
    for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (top) {
      const p = stack[--top];
      const x = p % w;
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < N - w) visit(p + w);
    }
  }
  for (const list of holes) {
    const keep = hasBody && !reached[list[0]];
    for (const q of list) mark[q] = keep ? 0 : 2;
  }
  for (let p = 0; p < N; p++) if (body[p]) mark[p] = 0;
  let removed = 0;
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    if (mark[p] === 2) {
      d[i + 3] = 0;
      removed++;
    }
  }
  // Soft, clean edges: pixels next to the cut that are partly background
  // colour get partly see-through, and the background tint is taken out.
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    if (mark[p] === 2 || dist[p] >= T * 3) continue;
    const x = p % w, y = (p - x) / w;
    const nextToCut =
      (x > 0 && mark[p - 1] === 2) || (x < w - 1 && mark[p + 1] === 2) || (y > 0 && mark[p - w] === 2) || (y < h - 1 && mark[p + w] === 2);
    if (!nextToCut) continue;
    const a = Math.max(0.15, Math.min(1, (dist[p] - T) / (T * 2) + 0.15));
    for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, (d[i + k] - bg[k] * (1 - a)) / a));
    d[i + 3] = Math.round(d[i + 3] * a);
  }
  ctx.putImageData(img, 0, 0);
  return removed / N;
}

async function askServerToRemove(imageDataUrl) {
  try {
    const res = await fetch("/api/product-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
      body: JSON.stringify({ action: "remove-bg", imageDataUrl }),
    });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.mode === "api" && data.imageUrl ? data.imageUrl : null;
  } catch {
    return null;
  }
}

// Light a flat logo like the box's printed surface.
// lighting = { angle (light comes FROM: -90 top, 180 left, 0 right), strength 0..1, color "#hex" }
export async function lightLogo(src, lighting) {
  const base = await toCanvas(src);
  const w = base.width, h = base.height;
  const s = Math.max(0, Math.min(1, Number(lighting?.strength ?? 0.6))) * 0.55;
  if (s < 0.02) return src;
  const a = ((Number(lighting?.angle) || -125) * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const { r, g, b } = hexToRgb(lighting?.color || "#FFF4E0");
  const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);

  const layer = makeCanvas(w, h);
  const lc = layer.getContext("2d");
  const grad = lc.createLinearGradient(w / 2 + dx * half, h / 2 + dy * half, w / 2 - dx * half, h / 2 - dy * half);
  grad.addColorStop(0, `rgba(${r},${g},${b},${(0.8 * s).toFixed(3)})`);
  grad.addColorStop(0.5, "rgba(128,128,128,0)");
  grad.addColorStop(1, `rgba(0,0,0,${(0.55 * s).toFixed(3)})`);
  lc.fillStyle = grad;
  lc.fillRect(0, 0, w, h);

  const out = makeCanvas(w, h);
  const ctx = out.getContext("2d");
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "soft-light";
  ctx.drawImage(layer, 0, 0);
  // a touch of the light's colour over the whole logo
  ctx.globalCompositeOperation = "source-atop";
  ctx.globalAlpha = 0.16 * s;
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, w, h);
  // keep the logo's exact outline and see-through parts
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(base, 0, 0);
  return out.toDataURL("image/png");
}

// Main entry. Returns { url, removed, relit, message }.
export async function cleanUpLogo(src, { lighting = null, removeBg = true, relight = true } = {}) {
  const isSvg = /^data:image\/svg/i.test(src) || /\.svg(\?|$)/i.test(src);
  if (isSvg) return { url: src, removed: false, relit: false, message: "" };
  let url = src;
  let removed = false;
  try {
    if (removeBg) {
      const c = await toCanvas(src);
      const d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
      const border = readBorder(d, c.width, c.height);
      if (border.transparent < 0.6) {
        const fromServer = /^data:image\/(png|jpe?g);base64,/i.test(src) ? await askServerToRemove(src) : null;
        if (fromServer) {
          url = fromServer;
          removed = true;
        } else if (border.uniform) {
          const share = cutPlainBackground(c, border.bg);
          if (share > 0.01 && share < 0.97) {
            url = cropToContent(c, 4).dataUrl;
            removed = true;
          }
        } else {
          const r = await removeBackgroundLocal(src, { tolerance: 0.35, removeShadows: false });
          if (r?.dataUrl && !r.alreadyClean && r.coverage > 0.03 && r.coverage < 0.97) {
            url = r.dataUrl;
            removed = true;
          }
        }
      }
    }
  } catch {
    url = src;
    removed = false;
  }
  let relit = false;
  if (relight && lighting) {
    try {
      url = await lightLogo(url, lighting);
      relit = true;
    } catch {
      /* keep the unlit logo */
    }
  }
  const parts = [removed && "removed its background", relit && "matched it to the box light"].filter(Boolean);
  return { url, removed, relit, message: parts.length ? `Logo: ${parts.join(" and ")}` : "" };
}
