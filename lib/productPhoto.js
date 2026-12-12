// Product photo tools that run in the browser (no AI key needed).
// 1. removeBackgroundLocal: cut the product out of a plain or simple background
// 2. relightProductLocal:   light the SAME photo so it matches the box's light
// 3. makeAngleVariantsLocal: quick tilted / mirrored views of the SAME photo
// Nothing here invents a new product: every pixel comes from the user's photo.

const MAX_SIDE = 1400;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = src;
  });
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function hexToRgb(hex) {
  const n = parseInt(String(hex || "#ffffff").replace("#", "").padEnd(6, "f").slice(0, 6), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

// Draw the image no bigger than maxSide
async function imageToCanvas(src, maxSide = MAX_SIDE) {
  const img = await loadImage(src);
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = makeCanvas(img.naturalWidth * k, img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// Find up to 4 typical background colours from the photo's outer edge
function borderColours(data, w, h) {
  const samples = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  const push = (x, y) => {
    const i = (y * w + x) * 4;
    samples.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
  };
  for (let x = 0; x < w; x += step) { push(x, 0); push(x, 1); push(x, h - 1); push(x, h - 2); }
  for (let y = 0; y < h; y += step) { push(0, y); push(1, y); push(w - 1, y); push(w - 2, y); }

  // Simple k-means (k = 4) on RGB
  let centres = [samples[0], samples[Math.floor(samples.length / 3)], samples[Math.floor((2 * samples.length) / 3)], samples[samples.length - 1]].map((s) => s.slice(0, 3));
  for (let iter = 0; iter < 8; iter++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0, bd = Infinity;
      centres.forEach((c, k) => {
        const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2;
        if (d < bd) { bd = d; best = k; }
      });
      sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2]; sums[best][3]++;
    }
    centres = sums.map((s, k) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centres[k]));
  }
  const transparentEdge = samples.filter((s) => s[3] < 20).length / samples.length;
  return { centres, transparentEdge };
}

// Cut the product out of its background.
// tolerance 0..1: higher removes more (use it for shadows or busy backgrounds).
export async function removeBackgroundLocal(src, { tolerance = 0.45, removeShadows = true } = {}) {
  const c = await imageToCanvas(src);
  const w = c.width, h = c.height;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const { centres, transparentEdge } = borderColours(d, w, h);

  // Photo is already a cut-out (transparent PNG): just trim it
  if (transparentEdge > 0.6) {
    return { ...cropToContent(c), alreadyClean: true, coverage: 1 };
  }

  // How far each pixel is from the nearest background colour
  const dist = new Float32Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    let best = Infinity;
    for (const k of centres) {
      // weight green more, like the eye does
      const dr = d[i] - k[0], dg = d[i + 1] - k[1], db = d[i + 2] - k[2];
      const dd = Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db) * 1.6;
      if (dd < best) best = dd;
    }
    dist[p] = best;
  }

  const T = 14 + tolerance * 70;

  // Soft shadows on the table: same colour as the background, only darker.
  // They may be removed too, but only in the lower part of the photo.
  const bgLum = centres.map((k) => 0.299 * k[0] + 0.587 * k[1] + 0.114 * k[2]);
  const shadowLike = (p) => {
    if (!removeShadows || p < w * Math.floor(h * 0.45)) return false;
    const i = p * 4;
    const sum = d[i] + d[i + 1] + d[i + 2] + 1;
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let k = 0; k < centres.length; k++) {
      const c = centres[k];
      const cs = c[0] + c[1] + c[2] + 1;
      const ratio = lum / Math.max(1, bgLum[k]);
      if (ratio < 0.5 || ratio > 1.02) continue;
      const chroma = Math.abs(d[i] / sum - c[0] / cs) + Math.abs(d[i + 1] / sum - c[1] / cs) + Math.abs(d[i + 2] / sum - c[2] / cs);
      if (chroma < 0.03 + tolerance * 0.03) return true;
    }
    return false;
  };
  // Flood fill the background from the outer edge
  const bg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let qh = 0, qt = 0;
  const seed = (p) => { if (!bg[p] && (dist[p] < T || shadowLike(p))) { bg[p] = 1; queue[qt++] = p; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (qh < qt) {
    const p = queue[qh++];
    const x = p % w, y = (p - x) / w;
    if (x > 0) seed(p - 1);
    if (x < w - 1) seed(p + 1);
    if (y > 0) seed(p - w);
    if (y < h - 1) seed(p + w);
  }

  // Keep only the main product (drop small specks left in the background)
  const label = new Int32Array(w * h).fill(-1);
  const sizes = [];
  for (let p = 0; p < w * h; p++) {
    if (bg[p] || label[p] >= 0) continue;
    const id = sizes.length;
    let n = 0; qh = 0; qt = 0;
    label[p] = id; queue[qt++] = p;
    while (qh < qt) {
      const q = queue[qh++]; n++;
      const x = q % w, y = (q - x) / w;
      const nb = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
      for (const r of nb) if (r >= 0 && !bg[r] && label[r] < 0) { label[r] = id; queue[qt++] = r; }
    }
    sizes.push(n);
  }
  const biggest = Math.max(0, ...sizes);
  if (!biggest) {
    return { error: "Could not find the product. Try a photo on a plainer background, or lower the cleanup strength." };
  }
  const keep = sizes.map((n) => n >= biggest * 0.04);

  // Soft edges: pixels near the background fade by how close their colour is to it
  const alpha = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    if (bg[p] || !keep[label[p]]) continue;
    const x = p % w, y = (p - x) / w;
    let nearBg = false;
    for (let oy = -2; oy <= 2 && !nearBg; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        if (bg[yy * w + xx]) { nearBg = true; break; }
      }
    }
    alpha[p] = nearBg ? Math.max(0, Math.min(1, (dist[p] - T * 0.55) / (T * 0.9))) : 1;
  }
  // Light 1px blur on the mask so the cut line is not jagged
  const soft = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const xx = x + ox, yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        s += alpha[yy * w + xx]; n++;
      }
      const p = y * w + x;
      soft[p] = alpha[p] === 1 ? Math.max(0.6, s / n) : s / n;
    }
  }

  // Remove the background colour that bleeds into edge pixels
  let kept = 0;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const a = soft[p];
    if (a > 0.5) kept++;
    if (a > 0 && a < 1) {
      let best = centres[0], bd = Infinity;
      for (const k of centres) {
        const dd = (d[i] - k[0]) ** 2 + (d[i + 1] - k[1]) ** 2 + (d[i + 2] - k[2]) ** 2;
        if (dd < bd) { bd = dd; best = k; }
      }
      for (let ch = 0; ch < 3; ch++) {
        d[i + ch] = Math.max(0, Math.min(255, (d[i + ch] - (1 - a) * best[ch]) / Math.max(a, 0.2)));
      }
    }
    d[i + 3] = Math.round(a * d[i + 3]);
  }
  ctx.putImageData(img, 0, 0);
  const coverage = kept / (w * h);
  const out = cropToContent(c);
  let warning = null;
  if (coverage > 0.92) warning = "Very little background was found. If the result still has a background, raise the cleanup strength.";
  if (coverage < 0.03) warning = "Most of the photo was removed. Lower the cleanup strength.";
  return { ...out, coverage, warning };
}

// Trim empty (transparent) space around the product
export function cropToContent(c, pad = 6) {
  const w = c.width, h = c.height;
  const d = c.getContext("2d").getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { dataUrl: c.toDataURL("image/png"), width: w, height: h };
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = makeCanvas(x1 - x0 + 1, y1 - y0 + 1);
  out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { dataUrl: out.toDataURL("image/png"), width: out.width, height: out.height };
}

// A layer the shape of the product, filled with one colour or gradient
function shapeLayer(src, fill) {
  const t = makeCanvas(src.width, src.height);
  const tc = t.getContext("2d");
  tc.drawImage(src, 0, 0);
  tc.globalCompositeOperation = "source-in";
  tc.fillStyle = fill;
  tc.fillRect(0, 0, t.width, t.height);
  return t;
}

// Gentle "clean studio" look: even out exposure and colour cast of the photo
function cleanExposure(c, amount = 1) {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  let n = 0, sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    hist[l]++; n++; sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
  }
  if (!n) return;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break; } }
  // Do not over-stretch photos that are meant to be dark or pale
  lo = Math.min(lo, 40) * amount;
  hi = 255 - (255 - Math.max(hi, 205)) * amount;
  const span = Math.max(120, hi - lo);
  // Remove part of an overall colour cast (gray-world, 35%)
  const mr = sr / n, mg = sg / n, mb = sb / n, mean = (mr + mg + mb) / 3;
  const wb = [mean / mr, mean / mg, mean / mb].map((k) => 1 + (Math.max(0.8, Math.min(1.25, k)) - 1) * 0.35 * amount);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    for (let ch = 0; ch < 3; ch++) {
      let v = ((d[i + ch] * wb[ch] - lo) / span) * 255;
      d[i + ch] = Math.max(0, Math.min(255, v));
    }
    // a touch more colour
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.max(0, Math.min(255, g + (d[i + ch] - g) * (1 + 0.08 * amount)));
  }
  ctx.putImageData(img, 0, 0);
}

// Light the cut-out product so it matches the box.
// lighting = { angle (where the light comes FROM: -90 top, 180 left, 0 right), strength 0..1, color "#hex" }
export async function relightProductLocal(src, { angle = -125, strength = 0.7, color = "#FFF4E0", clean = true } = {}) {
  const base = await imageToCanvas(src);
  const w = base.width, h = base.height;
  if (clean) cleanExposure(base);
  const s = Math.max(0, Math.min(1, Number(strength)));
  const a = (angle * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const { r, g, b } = hexToRgb(color);
  const out = makeCanvas(w, h);
  const ctx = out.getContext("2d");
  ctx.drawImage(base, 0, 0);

  // 1) Light on the side facing the light, shade on the far side
  const half = Math.abs((w / 2) * dx) + Math.abs((h / 2) * dy);
  const grad = ctx.createLinearGradient(w / 2 + dx * half, h / 2 + dy * half, w / 2 - dx * half, h / 2 - dy * half);
  grad.addColorStop(0, `rgba(${r},${g},${b},${(0.75 * s).toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},0)`);
  grad.addColorStop(0.55, "rgba(0,0,0,0)");
  grad.addColorStop(1, `rgba(0,0,0,${(0.6 * s).toFixed(3)})`);
  ctx.globalCompositeOperation = "soft-light";
  ctx.drawImage(shapeLayer(base, grad), 0, 0);

  // 2) Warm/cool colour of the light over the whole product
  ctx.globalAlpha = 0.35 * s;
  ctx.drawImage(shapeLayer(base, `rgb(${r},${g},${b})`), 0, 0);
  ctx.globalAlpha = 1;

  // 3) Rim light: a thin bright edge on the side the light comes from
  const rimW = Math.max(2, Math.round(Math.min(w, h) * 0.025));
  const rim = makeCanvas(w, h);
  const rc = rim.getContext("2d");
  rc.drawImage(base, 0, 0);
  rc.globalCompositeOperation = "destination-out";
  rc.drawImage(base, -dx * rimW, -dy * rimW);
  const rimBlur = makeCanvas(w, h);
  const bc = rimBlur.getContext("2d");
  bc.filter = `blur(${Math.max(1, rimW / 2)}px)`;
  bc.drawImage(shapeLayer(rim, `rgb(${r},${g},${b})`), 0, 0);
  bc.filter = "none";
  bc.globalCompositeOperation = "destination-in";
  bc.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.85 * s;
  ctx.drawImage(rimBlur, 0, 0);

  // 4) Soft core shadow along the far edge
  const core = makeCanvas(w, h);
  const cc = core.getContext("2d");
  cc.drawImage(base, 0, 0);
  cc.globalCompositeOperation = "destination-out";
  cc.drawImage(base, dx * rimW * 2.5, dy * rimW * 2.5);
  const coreBlur = makeCanvas(w, h);
  const cb = coreBlur.getContext("2d");
  cb.filter = `blur(${rimW * 1.5}px)`;
  cb.drawImage(shapeLayer(core, "rgb(20,16,30)"), 0, 0);
  cb.filter = "none";
  cb.globalCompositeOperation = "destination-in";
  cb.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = 0.45 * s;
  ctx.drawImage(coreBlur, 0, 0);

  // Keep the exact outline of the product
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  return out.toDataURL("image/png");
}

// Draw the photo as if turned a little (a flat card turned in 3D).
// yaw > 0 turns the right side away, pitch > 0 shows it a bit from above.
function warpView(src, { yaw = 0, pitch = 0, mirror = false }) {
  const w = src.width, h = src.height;
  const shrinkX = 1 - Math.abs(yaw) * 0.32;
  const shrinkY = 1 - Math.abs(pitch) * 0.22;
  const ow = Math.round(w * shrinkX), oh = Math.round(h * shrinkY);
  const out = makeCanvas(ow, oh);
  const ctx = out.getContext("2d");
  let source = src;
  if (mirror) {
    source = makeCanvas(w, h);
    const m = source.getContext("2d");
    m.translate(w, 0);
    m.scale(-1, 1);
    m.drawImage(src, 0, 0);
  }
  if (yaw) {
    // columns: the far side gets shorter
    const cols = Math.min(w, 400);
    const sw = w / cols;
    for (let i = 0; i < cols; i++) {
      const t = i / (cols - 1);
      const far = yaw > 0 ? t : 1 - t;
      const k = 1 - Math.abs(yaw) * 0.28 * far;
      const ch = oh * k;
      ctx.drawImage(source, i * sw, 0, sw + 0.6, h, i * (ow / cols), (oh - ch) / 2, ow / cols + 0.6, ch);
    }
  } else if (pitch) {
    // rows: the top gets narrower (seen from above, top is farther)
    const rows = Math.min(h, 400);
    const sh = h / rows;
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1);
      const k = 1 - Math.abs(pitch) * 0.2 * (1 - t);
      const cw = ow * k;
      ctx.drawImage(source, 0, i * sh, w, sh + 0.6, (ow - cw) / 2, i * (oh / rows), cw, oh / rows + 0.6);
    }
  } else {
    ctx.drawImage(source, 0, 0, ow, oh);
  }
  return out.toDataURL("image/png");
}

// Quick other views of the SAME photo, made without AI.
// These are honest 2D tilts and a mirror, not a new photo of the product.
export async function makeAngleVariantsLocal(src) {
  const c = await imageToCanvas(src, 900);
  return [
    { id: "mirror", label: "Mirrored (text flips)", url: warpView(c, { mirror: true }) },
    { id: "turn-left", label: "Turned left", url: warpView(c, { yaw: -0.55 }) },
    { id: "turn-right", label: "Turned right", url: warpView(c, { yaw: 0.55 }) },
    { id: "from-above", label: "From a bit above", url: warpView(c, { pitch: 0.6 }) },
  ];
}

// Light colour names used by the box lighting card
export const LIGHT_TONE_COLORS = { warm: "#FFE3B3", neutral: "#FFFFFF", cool: "#D5E6FF" };
const BOX_MODE_ANGLE = { left: 180, right: 0, top: -90, front: -125, spot: -90 };

// Work out the box's light: the AI design's own light first, then the
// whole-box light from the Lighting card, then a soft top-left default.
export function boxLightingFor(sceneLighting, boxLighting) {
  const tone = boxLighting?.tone || "warm";
  const color = LIGHT_TONE_COLORS[tone] || "#FFF4E0";
  if (sceneLighting && Number.isFinite(sceneLighting.angle)) {
    return { angle: sceneLighting.angle, strength: sceneLighting.strength ?? 0.7, color, source: "design" };
  }
  if (boxLighting && boxLighting.mode && boxLighting.mode !== "off") {
    return { angle: BOX_MODE_ANGLE[boxLighting.mode] ?? -125, strength: boxLighting.strength ?? 0.6, color, source: "box" };
  }
  return { angle: -125, strength: 0.6, color: "#FFF4E0", source: "default" };
}
